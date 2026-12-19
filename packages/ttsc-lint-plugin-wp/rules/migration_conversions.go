package wordpress

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"

	shimast "github.com/microsoft/typescript-go/shim/ast"
	"github.com/samchon/ttsc/packages/lint/rule"
)

// The wp-typia CLI classifies each conversion against both manifests. Only
// inspect literal edits here. Neither a rule nor its transforms should run
// inside the editor or compiler.
type migrationConversions struct{}

func (migrationConversions) Name() string                 { return "wordpress/migration-conversions" }
func (migrationConversions) AcceptsTtscLintOptions() bool { return false }

const conversionChecksFile = "src/migrations/generated/conversion-checks.json"

var migrationRulePath = regexp.MustCompile(`^src/migrations/rules/((?:[^/]+/)?(v[1-9][0-9]*)-to-(v[1-9][0-9]*))\.ts$`)

func (migrationConversions) ProjectInputs(_ *rule.ProjectInputContext) []rule.ProjectInput {
	return []rule.ProjectInput{
		{Kind: rule.ProjectInputGlob, Pattern: "src/migrations/fixtures/**/v*-to-v*.json"},
		{Kind: rule.ProjectInputFile, Pattern: conversionChecksFile},
	}
}

type conversionCheck struct {
	Kind            string   `json:"kind"`
	RequiredMembers []string `json:"requiredMembers"`
	Safety          string   `json:"safety"`
}

type conversionIndex struct {
	Format float64                               `json:"format"`
	Rules  map[string]map[string]conversionCheck `json:"rules"`
}

// Like doctor, reject duplicate keys at every depth. Unmarshalling alone
// would merge repeated objects and could reactivate a historical edge.
func uniqueConversionKeys(decoder *json.Decoder) bool {
	token, err := decoder.Token()
	if err != nil {
		return false
	}
	delim, container := token.(json.Delim)
	if !container {
		return true
	}
	keys := make(map[string]bool)
	for decoder.More() {
		if delim == '{' {
			key, err := decoder.Token()
			name, ok := key.(string)
			if err != nil || !ok || keys[name] {
				return false
			}
			keys[name] = true
		}
		if !uniqueConversionKeys(decoder) {
			return false
		}
	}
	_, err = decoder.Token()
	return err == nil
}

func (migrationConversions) Check(ctx *rule.ProjectContext) {
	project := ctx.Identity.PhysicalProjectRoot
	var root *os.Root
	var index conversionIndex
	for _, f := range ctx.Sources {
		// TypeScript 7.1 returns a string-based path type here; 7.0 returns string.
		rel, err := filepath.Rel(project, string(f.FileName()))
		if err != nil {
			continue
		}
		name := filepath.ToSlash(rel)
		edge := migrationRulePath.FindStringSubmatch(name)
		if edge == nil {
			continue
		}
		declarations := migrationExports(f)
		anchor := declarations["conversions"]
		if anchor == nil {
			anchor = declarations["transforms"]
		}
		// Deleting both exports must still leave a diagnostic on the rule.
		if anchor == nil && f.Statements != nil && len(f.Statements.Nodes) > 0 {
			anchor = f.Statements.Nodes[0]
		}
		if root == nil {
			root, err = os.OpenRoot(project)
			if err != nil {
				ctx.Report("Cannot read the migration project root.")
				return
			}
			defer root.Close()
			// Existing projects may predate the CLI's conversion index.
			data, err := root.ReadFile(conversionChecksFile)
			if !os.IsNotExist(err) && (err != nil || json.Unmarshal(data, &index) != nil ||
				index.Format != 1 || index.Rules == nil || !uniqueConversionKeys(json.NewDecoder(bytes.NewReader(data)))) {
				ctx.Report("Cannot read " + conversionChecksFile + ". Run wp-typia migrate scaffold --all.")
				return
			}
		}
		checks, current := index.Rules[edge[1]+".ts"]
		if index.Rules != nil && !current {
			continue
		} // Inactive historical edge.
		fixture := "src/migrations/fixtures/" + edge[1] + ".json"
		reasons := migrationReasons(root, fixture, edge[2], edge[3])
		overrides := migrationProperties(declarations["transforms"])
		conversions := migrationProperties(declarations["conversions"])
		report := func(node *shimast.Node, message string) {
			pos, _, _ := sourceNodeRange(f, node)
			line := 1 + strings.Count(f.Text()[:pos], "\n")
			ctx.Report(fmt.Sprintf("%s:%d %s", name, line, message))
		}
		// A missing whole table leaves no property for TypeScript to check.
		// A transform at that path can still supply the replacement.
		// As in migrate doctor, a missing safe conversion or value map is an
		// error, and a missing lossy one is left to migrate doctor --strict.
		for _, path := range migrationKeys(checks) {
			check := checks[path]
			required := check.Safety == "safe" || (check.Kind == "valueMap" && len(check.RequiredMembers) > 0)
			if required && conversions[path] == nil && overrides[path] == nil {
				report(anchor, fmt.Sprintf("Add conversions[%q] (%s) or a transform for it.", path, check.Kind))
			}
		}
		for _, path := range migrationKeys(conversions) {
			if overrides[path] != nil {
				continue
			}
			node := conversions[path]
			fields := migrationProperties(node)
			kind, _ := stringLiteralText(fields["kind"])
			check, known := checks[path]
			if current && (!known || check.Kind != kind) {
				report(node, fmt.Sprintf("Review conversions[%q] and run wp-typia migrate scaffold --all.", path))
			}
			if kind == "valueMap" {
				members := migrationProperties(fields["map"])
				if members == nil {
					report(node, fmt.Sprintf("Use a literal map for conversions[%q].", path))
					continue
				}
				for _, key := range migrationKeys(members) {
					if members[key].Kind == shimast.KindNullKeyword {
						report(members[key], fmt.Sprintf("Fill conversions[%q].map[%q].", path, key))
					}
				}
				if check.Kind == kind {
					for _, key := range check.RequiredMembers {
						if members[key] == nil {
							report(node, fmt.Sprintf("Missing saved value in conversions[%q].map[%q].", path, key))
						}
					}
				}
			}
			lossy := check.Kind == kind && check.Safety == "lossy"
			if !current {
				lossy = kind == "truncate" || kind == "clamp" || kind == "firstItem"
			}
			if lossy && strings.TrimSpace(reasons[path]) == "" {
				report(node, fmt.Sprintf("Record a reason for %s in approvedLossy[%q] in %s.", kind, path, fixture))
			}
		}
	}
}

// Reject approvals copied from a different edge and non-string values.
func migrationReasons(root *os.Root, file, from, to string) map[string]string {
	data, err := root.ReadFile(filepath.FromSlash(file))
	var fixture map[string]any
	if err != nil || json.Unmarshal(data, &fixture) != nil || fixture["fromVersion"] != from || fixture["toVersion"] != to {
		return nil
	}
	reasons := map[string]string{}
	approvals, _ := fixture["approvedLossy"].(map[string]any)
	for path, value := range approvals {
		reasons[path], _ = value.(string)
	}
	return reasons
}

func migrationExports(file *shimast.SourceFile) map[string]*shimast.Node {
	result := map[string]*shimast.Node{}
	if file.Statements == nil {
		return result
	}
	for _, stmt := range file.Statements.Nodes {
		if stmt.Kind != shimast.KindVariableStatement || stmt.Modifiers() == nil ||
			!slices.ContainsFunc(stmt.Modifiers().Nodes, func(n *shimast.Node) bool { return n.Kind == shimast.KindExportKeyword }) {
			continue
		}
		list := stmt.AsVariableStatement().DeclarationList
		if list == nil || list.AsVariableDeclarationList().Declarations == nil {
			continue
		}
		for _, decl := range list.AsVariableDeclarationList().Declarations.Nodes {
			name := identifierText(decl.Name())
			result[name] = wpUnwrapValue(decl.AsVariableDeclaration().Initializer)
		}
	}
	return result
}

func migrationKeys[T any](fields map[string]T) []string {
	keys := make([]string, 0, len(fields))
	for key := range fields {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	return keys
}

func migrationProperties(node *shimast.Node) map[string]*shimast.Node {
	if node == nil || node.Kind != shimast.KindObjectLiteralExpression {
		return nil
	}
	values := map[string]*shimast.Node{}
	node.ForEachChild(func(prop *shimast.Node) bool {
		if prop.Kind != shimast.KindPropertyAssignment || prop.Name() == nil {
			return false
		}
		key := identifierText(prop.Name())
		if key == "" {
			if literal, ok := stringLiteralText(prop.Name()); ok {
				key = literal
			} else if prop.Name().Kind == shimast.KindNumericLiteral {
				key = prop.Name().AsNumericLiteral().Text
			} else {
				return false
			}
		}
		if value := wpUnwrapValue(prop.AsPropertyAssignment().Initializer); value != nil {
			values[key] = value
		}
		return false
	})
	return values
}

func init() { rule.RegisterProject(migrationConversions{}) }
