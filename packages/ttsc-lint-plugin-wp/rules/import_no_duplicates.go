package wordpress

import (
	"strings"

	shimast "github.com/microsoft/typescript-go/shim/ast"
	"github.com/samchon/ttsc/packages/lint/rule"
)

type importNoDuplicates struct{}

func (importNoDuplicates) Name() string                 { return "wordpress/import-no-duplicates" }
func (importNoDuplicates) Visits() []shimast.Kind       { return []shimast.Kind{shimast.KindSourceFile} }
func (importNoDuplicates) NeedsTypeChecker() bool       { return true }
func (importNoDuplicates) VisitsDeclarationFiles() bool { return false }
func (importNoDuplicates) AcceptsTtscLintOptions() bool { return false }

type wpImportGroup struct {
	binding   string
	specifier string
	resolved  *shimast.Symbol
}

// WordPress uses import/no-duplicates for TypeScript. Type declarations
// and namespace bindings can legitimately accompany a value import.
func wpImportBinding(clause *shimast.Node) string {
	if clause == nil {
		return "value"
	}
	bindings := clause.AsImportClause().NamedBindings
	if clause.IsTypeOnly() {
		if bindings == nil {
			return "default-type"
		}
		return "named-type"
	}
	if bindings != nil {
		switch bindings.Kind {
		case shimast.KindNamespaceImport:
			return "namespace"
		case shimast.KindNamedImports:
			for _, specifier := range bindings.AsNamedImports().Elements.Nodes {
				if specifier.AsImportSpecifier().IsTypeOnly {
					return "named-type"
				}
			}
		}
	}
	return "value"
}

func (importNoDuplicates) Check(ctx *rule.Context, _ *shimast.Node) {
	if ctx == nil || ctx.File == nil || ctx.File.Statements == nil {
		return
	}
	seen := make(map[wpImportGroup]*shimast.Node)
	for _, stmt := range ctx.File.Statements.Nodes {
		if stmt.Kind != shimast.KindImportDeclaration {
			continue
		}
		decl := stmt.AsImportDeclaration()
		node := decl.ModuleSpecifier
		name, ok := stringLiteralText(node)
		if !ok {
			continue
		}
		group := wpImportGroup{binding: wpImportBinding(decl.ImportClause), specifier: name}
		// Use the project's resolver for relative imports, including extension
		// substitution. Distinct unresolved filenames must stay distinct.
		if ctx.Checker != nil && (strings.HasPrefix(name, "./") || strings.HasPrefix(name, "../")) && !strings.ContainsAny(name, "?#") {
			if s := ctx.Checker.GetSymbolAtLocation(node); s != nil {
				for _, d := range symbolDeclarations(s.Declarations) {
					if d.Kind == shimast.KindSourceFile {
						group.resolved = s
						group.specifier = ""
						break
					}
				}
			}
		}
		if first, found := seen[group]; found {
			if first != nil {
				prev, _ := stringLiteralText(first)
				ctx.Report(first, "'"+prev+"' imported multiple times.")
				seen[group] = nil
			}
			ctx.Report(node, "'"+name+"' imported multiple times.")
		} else {
			seen[group] = node
		}
	}
}

func init() { rule.Register(importNoDuplicates{}) }
