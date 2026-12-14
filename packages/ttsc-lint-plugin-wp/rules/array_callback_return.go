package wordpress

import (
	shimast "github.com/microsoft/typescript-go/shim/ast"
	"github.com/samchon/ttsc/packages/lint/rule"
)

// The recommended preset requires a value for callbacks that produce or
// select items. forEach is a side-effect iterator and has no such contract.
type arrayCallbackReturn struct{}

func (arrayCallbackReturn) Name() string { return "wordpress/array-callback-return" }
func (arrayCallbackReturn) Visits() []shimast.Kind {
	return []shimast.Kind{shimast.KindArrowFunction, shimast.KindFunctionExpression}
}
func (arrayCallbackReturn) NeedsTypeChecker() bool       { return true }
func (arrayCallbackReturn) VisitsDeclarationFiles() bool { return false }
func (arrayCallbackReturn) AcceptsTtscLintOptions() bool { return false }

func (arrayCallbackReturn) Check(ctx *rule.Context, fn *shimast.Node) {
	body := functionBodyNode(fn)
	if body == nil || body.Kind != shimast.KindBlock {
		return
	}
	method := wpArrayCallbackMethod(fn)
	if method == "" {
		return
	}

	label := "arrow function"
	if fn.Kind == shimast.KindFunctionExpression {
		if fn.AsFunctionExpression().AsteriskToken != nil {
			return
		}
		label = "function"
		if name := identifierText(fn.Name()); name != "" {
			label += " '" + name + "'"
		}
	}
	if modifiers := fn.Modifiers(); modifiers != nil {
		for _, modifier := range modifiers.Nodes {
			if modifier.Kind == shimast.KindAsyncKeyword {
				if method != "Array.fromAsync()" {
					return
				}
				label = "async " + label
			}
		}
	}

	// The TypeScript binder computes reachability through branches, loops,
	// switch, throw and finally. Bare returns still need their own diagnostic.
	missing := method + " expects a return value from " + label + "."
	hasReturn := false
	walkWithinFunction(fn, body, func(n *shimast.Node) {
		if n.Kind == shimast.KindReturnStatement {
			hasReturn = true
			if n.AsReturnStatement().Expression == nil {
				ctx.Report(n, missing)
			}
		}
	})
	if fn.Flags&shimast.NodeFlagsHasImplicitReturn != 0 {
		if hasReturn {
			ctx.Report(fn, method+" expects a value to be returned at the end of "+label+".")
		} else {
			ctx.Report(fn, missing)
		}
	}
}

func wpArrayCallbackMethod(fn *shimast.Node) string {
	arg := fn
	for arg.Parent != nil {
		parent := arg.Parent
		switch parent.Kind {
		case shimast.KindParenthesizedExpression:
		case shimast.KindConditionalExpression:
			if parent.AsConditionalExpression().Condition == arg {
				return ""
			}
		case shimast.KindBinaryExpression:
			switch parent.AsBinaryExpression().OperatorToken.Kind {
			case shimast.KindAmpersandAmpersandToken, shimast.KindBarBarToken, shimast.KindQuestionQuestionToken:
			default:
				return ""
			}
		case shimast.KindCallExpression:
			call := parent.AsCallExpression()
			object, name, ok := staticMemberParts(translationUnwrap(call.Expression))
			if !ok || call.Arguments == nil {
				return ""
			}
			args := call.Arguments.Nodes
			if len(args) > 0 && args[0] == arg {
				switch name {
				case "every", "filter", "find", "findIndex", "findLast", "findLastIndex",
					"flatMap", "map", "reduce", "reduceRight", "some", "sort", "toSorted":
					return "Array.prototype." + name + "()"
				}
			}
			if len(args) > 1 && args[1] == arg {
				receiver := identifierText(translationUnwrap(object))
				if name == "fromAsync" && receiver == "Array" {
					return "Array.fromAsync()"
				}
				if name == "from" {
					switch receiver {
					case "Array", "Int8Array", "Uint8Array", "Uint8ClampedArray", "Int16Array",
						"Uint16Array", "Int32Array", "Uint32Array", "Float16Array", "Float32Array",
						"Float64Array", "BigInt64Array", "BigUint64Array":
						return "Array.from()"
					}
				}
			}
			return ""
		default:
			return ""
		}
		arg = parent
	}
	return ""
}

func init() { rule.Register(arrayCallbackReturn{}) }
