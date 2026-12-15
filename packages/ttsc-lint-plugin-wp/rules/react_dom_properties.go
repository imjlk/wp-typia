package wordpress

import (
	"fmt"
	"strings"

	shimast "github.com/microsoft/typescript-go/shim/ast"
	"github.com/samchon/ttsc/packages/lint/rule"
)

// The WordPress preset uses the default no-unknown-property options.
// Inspect authored attributes only. A spread may contain block supports
// or custom directives and has no JSX property name to correct.
type noUnknownProperty struct{}

func (noUnknownProperty) Name() string { return "wordpress/no-unknown-property" }
func (noUnknownProperty) Visits() []shimast.Kind {
	return []shimast.Kind{shimast.KindJsxOpeningElement, shimast.KindJsxSelfClosingElement}
}
func (noUnknownProperty) NeedsTypeChecker() bool       { return false }
func (noUnknownProperty) VisitsDeclarationFiles() bool { return false }
func (noUnknownProperty) AcceptsTtscLintOptions() bool { return false }

func reactNameTable(names string) map[string]string {
	index := make(map[string]string)
	for _, name := range strings.Fields(names) {
		index[strings.ToLower(name)] = name
	}
	return index
}

func canonicalProperty(name string) string {
	if alias := reactPropertyAliases[name]; alias != "" {
		return alias
	}
	return reactPropertyNames[strings.ToLower(name)]
}

func conflictingProperty(ctx *rule.Context, attrs, prop *shimast.Node, canonical string) bool {
	for _, sibling := range wpJsxAttributeList(attrs) {
		if sibling == prop || sibling.Kind != shimast.KindJsxAttribute {
			continue
		}
		name := sourceNodeText(ctx.File, sibling.AsJsxAttribute().Name())
		if name == canonical || canonicalProperty(name) == canonical {
			return true
		}
	}
	return false
}

func (noUnknownProperty) Check(ctx *rule.Context, node *shimast.Node) {
	tagNode, attrs := jsxOpeningParts(node)
	tag := identifierText(tagNode)
	if tag == "" || tag[0] < 'a' || tag[0] > 'z' || strings.Contains(tag, "-") ||
		tag == "fbt" || tag == "fbs" || wpJsxAttribute(attrs, "is") != nil {
		return
	}
	for _, prop := range wpJsxAttributeList(attrs) {
		if prop.Kind != shimast.KindJsxAttribute {
			continue
		}
		key := prop.AsJsxAttribute().Name()
		actual := sourceNodeText(ctx.File, key)
		if actual == "" || reactARIA[actual] != "" {
			continue
		}
		lower := strings.ToLower(actual)
		if strings.HasPrefix(actual, "data-") && !strings.HasPrefix(lower, "data-xml") && !strings.Contains(actual, ":") {
			continue
		}
		name := actual
		if normalized := reactPropertyCase[lower]; normalized != "" {
			name = normalized
		}
		if tags := reactPropertyTags[name]; tags != "" {
			if !containsString(strings.Split(tags, ", "), tag) {
				ctx.Report(prop, fmt.Sprintf("Invalid property '%s' found on tag '%s', but it is only allowed on: %s", actual, tag, tags))
			}
			continue
		}
		canonical := canonicalProperty(name)
		if name == canonical {
			continue
		}
		message := fmt.Sprintf("Unknown property '%s' found", actual)
		if canonical == "" {
			ctx.Report(prop, message)
			continue
		}
		message += fmt.Sprintf(", use '%s' instead", canonical)
		// A correction must never shadow a second prop already on the tag.
		start, end, ok := sourceNodeRange(ctx.File, key)
		if !ok || conflictingProperty(ctx, attrs, prop, canonical) {
			ctx.Report(prop, message)
			continue
		}
		ctx.ReportFix(prop, message, rule.TextEdit{Pos: start, End: end, Text: canonical})
	}
}

func init() {
	rule.Register(noUnknownProperty{})
}
