package wordpress

import (
	shimast "github.com/microsoft/typescript-go/shim/ast"
	"github.com/samchon/ttsc/packages/lint/rule"
)

type reactDeprecated struct{}

func (reactDeprecated) Name() string                 { return "wordpress/no-deprecated" }
func (reactDeprecated) NeedsTypeChecker() bool       { return false }
func (reactDeprecated) VisitsDeclarationFiles() bool { return false }
func (reactDeprecated) AcceptsTtscLintOptions() bool { return false }
func (reactDeprecated) Visits() []shimast.Kind {
	return []shimast.Kind{
		shimast.KindPropertyAccessExpression, shimast.KindImportDeclaration, shimast.KindVariableDeclaration,
		shimast.KindMethodDeclaration, shimast.KindPropertyDeclaration, shimast.KindPropertyAssignment,
		shimast.KindShorthandPropertyAssignment, shimast.KindGetAccessor, shimast.KindSetAccessor,
	}
}

func reactModuleName(expr *shimast.Node) string {
	if expr == nil || expr.Kind != shimast.KindStringLiteral {
		return ""
	}
	module, _ := stringLiteralText(expr)
	switch module {
	case "react":
		return "React"
	case "react-dom":
		return "ReactDOM"
	case "react-dom/server":
		return "ReactDOMServer"
	case "react-addons-perf":
		return "ReactPerf"
	}
	return ""
}

func reactBindingSource(init *shimast.Node) string {
	init = translationUnwrap(init)
	if init == nil {
		return ""
	}
	switch name := identifierText(init); name {
	case "React", "ReactDOM", "ReactDOMServer", "Perf", "ReactPerf":
		return name
	}
	if init.Kind == shimast.KindCallExpression {
		args := init.AsCallExpression().Arguments
		if args != nil && len(args.Nodes) > 0 {
			return reactModuleName(args.Nodes[0])
		}
	}
	return ""
}

func reportReactDeprecation(ctx *rule.Context, node *shimast.Node, name string) {
	if detail, ok := reactDeprecations[name]; ok {
		ctx.Report(node, name+" is deprecated since React "+detail)
	}
}

func reactKey(name *shimast.Node) *shimast.Node {
	if name != nil && name.Kind == shimast.KindComputedPropertyName {
		return name.AsComputedPropertyName().Expression
	}
	return name
}

func (reactDeprecated) Check(ctx *rule.Context, node *shimast.Node) {
	switch node.Kind {
	case shimast.KindPropertyAccessExpression:
		// JSX tag names are not JavaScript member expressions. Do not
		// treat a matching tag or unrelated aliases as a React API call.
		name := sourceNodeText(ctx.File, node)
		if _, known := reactDeprecations[name]; !known {
			return
		}
		outer := node
		for outer.Parent != nil && outer.Parent.Kind == shimast.KindPropertyAccessExpression {
			outer = outer.Parent
		}
		if outer.Parent != nil {
			switch outer.Parent.Kind {
			case shimast.KindJsxOpeningElement, shimast.KindJsxClosingElement, shimast.KindJsxSelfClosingElement:
				return
			}
		}
		reportReactDeprecation(ctx, node, name)
	case shimast.KindImportDeclaration:
		decl := node.AsImportDeclaration()
		module := reactModuleName(decl.ModuleSpecifier)
		if module == "" || decl.ImportClause == nil {
			return
		}
		bindings := decl.ImportClause.AsImportClause().NamedBindings
		if bindings == nil || bindings.Kind != shimast.KindNamedImports {
			return
		}
		named := bindings.AsNamedImports()
		if named == nil || named.Elements == nil {
			return
		}
		for _, item := range named.Elements.Nodes {
			spec := item.AsImportSpecifier()
			key := spec.PropertyName
			if key == nil {
				key = spec.Name()
			}
			reportReactDeprecation(ctx, item, module+"."+identifierText(key))
		}
	case shimast.KindVariableDeclaration:
		decl := node.AsVariableDeclaration()
		if decl.Name() == nil || decl.Name().Kind != shimast.KindObjectBindingPattern {
			return
		}
		module := reactBindingSource(decl.Initializer)
		if module == "" {
			return
		}
		for _, item := range decl.Name().Elements() {
			if item == nil || item.Kind != shimast.KindBindingElement {
				continue
			}
			binding := item.AsBindingElement()
			if binding.DotDotDotToken != nil {
				continue
			}
			key := binding.PropertyName
			if key == nil {
				key = binding.Name()
			}
			reportReactDeprecation(ctx, item, module+"."+identifierText(reactKey(key)))
		}
	default:
		key := reactKey(node.Name())
		name := identifierText(key)
		if _, ok := reactDeprecations[name]; ok && isReactComponentOwner(node.Parent) {
			reportReactDeprecation(ctx, key, name)
		}
	}
}

func init() {
	rule.Register(reactDeprecated{})
}
