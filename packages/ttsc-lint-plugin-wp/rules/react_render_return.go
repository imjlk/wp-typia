package wordpress

import (
	shimast "github.com/microsoft/typescript-go/shim/ast"
	"github.com/samchon/ttsc/packages/lint/rule"
)

type requireRenderReturn struct{}

func (requireRenderReturn) Name() string { return "wordpress/require-render-return" }
func (requireRenderReturn) Visits() []shimast.Kind {
	return []shimast.Kind{shimast.KindMethodDeclaration, shimast.KindPropertyDeclaration, shimast.KindPropertyAssignment}
}
func (requireRenderReturn) NeedsTypeChecker() bool       { return false }
func (requireRenderReturn) VisitsDeclarationFiles() bool { return false }
func (requireRenderReturn) AcceptsTtscLintOptions() bool { return false }

// Match React's default pragma. An unrelated object or an implements
// clause with a render method does not define a class component.
func reactClassName(expr *shimast.Node) string {
	expr = translationUnwrap(expr)
	if expr == nil {
		return ""
	}
	if expr.Kind == shimast.KindPropertyAccessExpression {
		access := expr.AsPropertyAccessExpression()
		if identifierText(translationUnwrap(access.Expression)) != "React" {
			return ""
		}
		return identifierText(access.Name())
	}
	return identifierText(expr)
}

func isReactComponentOwner(owner *shimast.Node) bool {
	if owner == nil {
		return false
	}
	switch owner.Kind {
	case shimast.KindObjectLiteralExpression:
		// Skip only the parentheses espree omits around a component spec.
		parent := owner.Parent
		for parent != nil && parent.Kind == shimast.KindParenthesizedExpression {
			parent = parent.Parent
		}
		return parent != nil && parent.Kind == shimast.KindCallExpression &&
			reactClassName(parent.AsCallExpression().Expression) == "createReactClass"
	case shimast.KindClassDeclaration, shimast.KindClassExpression:
		return owner.ForEachChild(func(child *shimast.Node) bool {
			if child.Kind != shimast.KindHeritageClause {
				return false
			}
			heritage := child.AsHeritageClause()
			if heritage.Token != shimast.KindExtendsKeyword || heritage.Types == nil {
				return false
			}
			for _, base := range heritage.Types.Nodes {
				if base.Kind == shimast.KindExpressionWithTypeArguments {
					base = base.AsExpressionWithTypeArguments().Expression
				}
				switch reactClassName(base) {
				case "Component", "PureComponent":
					return true
				}
			}
			return false
		})
	}
	return false
}

func (requireRenderReturn) Check(ctx *rule.Context, node *shimast.Node) {
	name := node.Name()
	literal, _ := stringLiteralText(name)
	if (identifierText(name) != "render" && literal != "render") || !isReactComponentOwner(node.Parent) {
		return
	}
	fn := node
	switch node.Kind {
	case shimast.KindPropertyAssignment:
		fn = wpUnwrapValue(node.AsPropertyAssignment().Initializer)
	case shimast.KindPropertyDeclaration:
		fn = wpUnwrapValue(node.AsPropertyDeclaration().Initializer)
	}
	body := functionBodyNode(fn)
	if body == nil || body.Kind != shimast.KindBlock {
		// Expression-bodied arrows return their value implicitly.
		return
	}
	returned := false
	walkWithinFunction(body, body, func(child *shimast.Node) {
		if child.Kind == shimast.KindReturnStatement {
			returned = true
		}
	})
	if !returned {
		ctx.Report(node, "Your render method should have a return statement")
	}
}

func init() {
	rule.Register(requireRenderReturn{})
}
