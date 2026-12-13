package wordpress

import (
	"regexp"
	"strconv"
	"strings"

	shimast "github.com/microsoft/typescript-go/shim/ast"
	"github.com/samchon/ttsc/packages/lint/rule"
)

type validSprintf struct{}

// Keep both expressions byte-for-byte compatible with the WordPress 29.0.0
// rule. Its accepted specifier sets intentionally differ; changing them to a
// normalized PHP set would break the upstream parity contract.
var sprintfPlaceholderPattern = regexp.MustCompile(
	`%((([0-9]+)\$)|(\(([$_a-zA-Z][$_a-zA-Z0-9]*)\)))?[ +0#-]*[0-9]*(\.([0-9]+|\*))?(ll|[lhqL])?[cduxXefgsp]`,
)

var sprintfUnorderedPlaceholderPattern = regexp.MustCompile(
	`%[+-]?((0|'.)?-?[0-9]*(\.([ 0]|'.)?[0-9]+)?|[ ]?-?[0-9]+(\.([ 0]|'.)?[0-9]+)?)[bcdeEfFgGosuxX]`,
)

func (validSprintf) Name() string { return "wordpress/valid-sprintf" }
func (validSprintf) Visits() []shimast.Kind {
	return []shimast.Kind{shimast.KindCallExpression}
}
func (validSprintf) NeedsTypeChecker() bool       { return false }
func (validSprintf) VisitsDeclarationFiles() bool { return false }
func (validSprintf) AcceptsTtscLintOptions() bool { return false }

func (validSprintf) Check(ctx *rule.Context, node *shimast.Node) {
	call := node.AsCallExpression()
	if call == nil || calleeName(call.Expression) != "sprintf" {
		return
	}
	if call.Arguments == nil || len(call.Arguments.Nodes) == 0 {
		ctx.Report(node, "sprintf must be called with a format string")
		return
	}
	arguments := call.Arguments.Nodes
	if len(arguments) < 2 {
		if arguments[0].Kind == shimast.KindSpreadElement {
			return
		}
		ctx.Report(node, "sprintf must be called with placeholder value argument(s)")
		return
	}

	candidates, known := sprintfCandidates(ctx.File, arguments[0])
	if !known {
		return
	}
	if len(candidates) == 0 {
		ctx.Report(node, "sprintf must be called with a valid format string")
		return
	}

	placeholderCount := -1
	for _, candidate := range candidates {
		matches := sprintfPlaceholders(candidate)
		if placeholderCount >= 0 && placeholderCount != len(matches) {
			ctx.Report(node, "sprintf format string options must have the same number of placeholders")
			return
		}
		if len(matches) > 1 && hasUnorderedSprintfPlaceholder(candidate) {
			ctx.Report(node, "Multiple sprintf placeholders should be ordered. Mix of ordered and non-ordered placeholders found.")
			return
		}
		if len(matches) == 0 {
			ctx.Report(node, "sprintf format string must contain at least one placeholder")
			return
		}
		if placeholderCount < 0 {
			placeholderCount = len(matches)
		}
	}
}

func sprintfCandidates(file *shimast.SourceFile, node *shimast.Node) ([]string, bool) {
	if node == nil {
		return []string{}, true
	}
	if node.Kind == shimast.KindIdentifier {
		return nil, false
	}
	// Upstream accepts only ESTree Literal here. A direct TemplateLiteral is
	// intentionally invalid even when it has no substitutions.
	if value, ok := stringLiteralText(node); ok && node.Kind == shimast.KindStringLiteral {
		return []string{value}, true
	}
	if node.Kind != shimast.KindCallExpression {
		return []string{}, true
	}
	call := node.AsCallExpression()
	if call == nil || call.Arguments == nil {
		return nil, false
	}
	indexes := translationArgumentIndexes(calleeName(call.Expression))
	if len(indexes) == 0 {
		return nil, false
	}
	candidates := make([]string, 0, len(indexes))
	for _, index := range indexes {
		if index >= len(call.Arguments.Nodes) {
			continue
		}
		if value, ok := translationTextContent(file, call.Arguments.Nodes[index]); ok {
			candidates = append(candidates, value)
		}
	}
	if len(candidates) == 0 {
		return nil, false
	}
	return candidates, true
}

// The upstream helper uses JavaScript + for literal operands. Track whether
// the result really is a string: 1 + 2 cannot be translated on its own, but
// 'Entry ' + (1 + 2) is static text. false is upstream's dynamic-value sentinel.
type translationOperand struct {
	text        string
	number      float64
	stringValue bool
}

func translationAddition(file *shimast.SourceFile, node *shimast.Node) (translationOperand, bool) {
	node = translationUnwrap(node)
	if node == nil {
		return translationOperand{}, false
	}
	switch node.Kind {
	case shimast.KindBinaryExpression:
		expr := node.AsBinaryExpression()
		if expr == nil || expr.OperatorToken == nil || expr.OperatorToken.Kind != shimast.KindPlusToken {
			return translationOperand{}, false
		}
		left, ok := translationAddition(file, expr.Left)
		if !ok {
			return translationOperand{}, false
		}
		right, ok := translationAddition(file, expr.Right)
		if !ok {
			return translationOperand{}, false
		}
		if left.stringValue || right.stringValue {
			return translationOperand{text: left.text + right.text, stringValue: true}, true
		}
		sum := left.number + right.number
		return translationOperand{text: strconv.FormatFloat(sum, 'f', -1, 64), number: sum}, true
	case shimast.KindNumericLiteral:
		literal := node.AsNumericLiteral()
		if literal == nil {
			return translationOperand{}, false
		}
		number, err := strconv.ParseFloat(literal.Text, 64)
		return translationOperand{text: literal.Text, number: number}, err == nil
	case shimast.KindTrueKeyword:
		return translationOperand{text: "true", number: 1}, true
	case shimast.KindNullKeyword:
		return translationOperand{text: "null"}, true
	default:
		value, ok := translationTextContent(file, node)
		return translationOperand{text: value, stringValue: ok}, ok
	}
}

func translationTextContent(file *shimast.SourceFile, node *shimast.Node) (string, bool) {
	node = translationUnwrap(node)
	if node == nil {
		return "", false
	}
	if node.Kind == shimast.KindNoSubstitutionTemplateLiteral {
		raw := sourceNodeText(file, node)
		if len(raw) >= 2 && raw[0] == '`' && raw[len(raw)-1] == '`' {
			return raw[1 : len(raw)-1], true
		}
		return "", false
	}
	if value, ok := stringLiteralText(node); ok {
		return value, true
	}
	if node.Kind == shimast.KindBinaryExpression {
		value, ok := translationAddition(file, node)
		return value.text, ok && value.stringValue
	}
	if node.Kind != shimast.KindTemplateExpression {
		return "", false
	}
	template := node.AsTemplateExpression()
	if template == nil || template.Head == nil || template.TemplateSpans == nil {
		return "", false
	}
	var builder strings.Builder
	head := template.Head.AsTemplateHead()
	if head == nil {
		return "", false
	}
	builder.WriteString(templateLiteralRawText(head.RawText, head.Text))
	for _, spanNode := range template.TemplateSpans.Nodes {
		span := spanNode.AsTemplateSpan()
		if span == nil || span.Literal == nil {
			return "", false
		}
		builder.WriteString(
			templateLiteralRawText(span.Literal.RawText(), span.Literal.Text()),
		)
	}
	return builder.String(), true
}

func templateLiteralRawText(raw, cooked string) string {
	if raw != "" || cooked == "" {
		return raw
	}
	return cooked
}

func sprintfPlaceholders(value string) []string {
	indexes := sprintfPlaceholderPattern.FindAllStringIndex(value, -1)
	matches := make([]string, 0, len(indexes))
	for _, index := range indexes {
		if index[0] > 0 && value[index[0]-1] == '%' {
			continue
		}
		matches = append(matches, value[index[0]:index[1]])
	}
	return matches
}

func hasUnorderedSprintfPlaceholder(value string) bool {
	for _, index := range sprintfUnorderedPlaceholderPattern.FindAllStringIndex(value, -1) {
		if index[0] == 0 || value[index[0]-1] != '%' {
			return true
		}
	}
	return false
}

func init() {
	rule.Register(validSprintf{})
}
