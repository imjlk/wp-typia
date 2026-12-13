package wordpress

import (
	"fmt"
	"regexp"
	"strings"

	shimast "github.com/microsoft/typescript-go/shim/ast"
	"github.com/samchon/ttsc/packages/lint/rule"
)

const disallowedWpdsTokenSetMessage = "Do not set CSS custom properties using the Design System tokens namespace (i.e. beginning with --wpds-*). Use `ThemeProvider` from `@wordpress/theme` instead."

var (
	wpdsTokenBoundaryRegex = regexp.MustCompile(
		`(^|[^A-Za-z0-9_])--wpds-`,
	)
	wpdsDeclarationRegex = regexp.MustCompile(
		`(^|[^A-Za-z0-9_])--wpds-[A-Za-z0-9_-]+` +
			ecmaScriptWhitespaceClass + `*:`,
	)
	wpdsDynamicEndRegex     = regexp.MustCompile(`--wpds-[A-Za-z0-9_-]*$`)
	wpdsDeclarationEndRegex = regexp.MustCompile(
		`^[A-Za-z0-9_-]*` + ecmaScriptWhitespaceClass + `*:`,
	)
	wpdsTokenOccurrenceRegex = regexp.MustCompile(
		`(^|[^A-Za-z0-9_])(var\(` + ecmaScriptWhitespaceClass +
			`*)?(--wpds-[A-Za-z0-9_-]+)`,
	)
)

type noSettingDsTokens struct{}

func (noSettingDsTokens) Name() string {
	return "wordpress/no-setting-ds-tokens"
}
func (noSettingDsTokens) Visits() []shimast.Kind {
	return []shimast.Kind{
		shimast.KindPropertyAssignment,
		shimast.KindMethodDeclaration,
		shimast.KindGetAccessor,
		shimast.KindSetAccessor,
		shimast.KindStringLiteral,
		shimast.KindNoSubstitutionTemplateLiteral,
		shimast.KindTemplateExpression,
	}
}
func (noSettingDsTokens) NeedsTypeChecker() bool       { return false }
func (noSettingDsTokens) VisitsDeclarationFiles() bool { return false }
func (noSettingDsTokens) AcceptsTtscLintOptions() bool { return false }

func (noSettingDsTokens) Check(ctx *rule.Context, node *shimast.Node) {
	switch node.Kind {
	case shimast.KindPropertyAssignment,
		shimast.KindMethodDeclaration,
		shimast.KindGetAccessor,
		shimast.KindSetAccessor:
		nameNode, name, ok := staticObjectMemberName(node)
		if ok &&
			strings.HasPrefix(name, "--wpds-") {
			ctx.Report(nameNode, disallowedWpdsTokenSetMessage)
		}
	case shimast.KindStringLiteral,
		shimast.KindNoSubstitutionTemplateLiteral:
		value, ok := stringLiteralText(node)
		if ok && wpdsDeclarationRegex.MatchString(value) {
			ctx.Report(node, disallowedWpdsTokenSetMessage)
		}
	case shimast.KindTemplateExpression:
		quasis, ok := templateQuasiTexts(node)
		if !ok || !containsWpdsBoundary(quasis) {
			return
		}
		for index, value := range quasis {
			if wpdsDeclarationRegex.MatchString(value) ||
				(index+1 < len(quasis) &&
					wpdsDynamicEndRegex.MatchString(value) &&
					wpdsDeclarationEndRegex.MatchString(quasis[index+1])) {
				ctx.Report(node, disallowedWpdsTokenSetMessage)
				return
			}
		}
	}
}

type wpdsTokenOccurrence struct {
	bare        bool
	declaration bool
	token       string
}

type noUnknownDsTokens struct{}

func (noUnknownDsTokens) Name() string {
	return "wordpress/no-unknown-ds-tokens"
}
func (noUnknownDsTokens) Visits() []shimast.Kind {
	return []shimast.Kind{
		shimast.KindStringLiteral,
		shimast.KindNoSubstitutionTemplateLiteral,
		shimast.KindTemplateExpression,
	}
}
func (noUnknownDsTokens) NeedsTypeChecker() bool       { return false }
func (noUnknownDsTokens) VisitsDeclarationFiles() bool { return false }
func (noUnknownDsTokens) AcceptsTtscLintOptions() bool { return false }

func (noUnknownDsTokens) Check(ctx *rule.Context, node *shimast.Node) {
	if node.Kind == shimast.KindTemplateExpression {
		checkDynamicWpdsTokens(ctx, node)
		return
	}
	value, ok := stringLiteralText(node)
	if !ok || !wpdsTokenBoundaryRegex.MatchString(value) {
		return
	}
	reportInvalidWpdsTokens(
		ctx,
		node,
		collectWpdsTokenOccurrences(value),
		!isObjectPropertyKey(node),
	)
}

func checkDynamicWpdsTokens(ctx *rule.Context, node *shimast.Node) {
	quasis, ok := templateQuasiTexts(node)
	if !ok || !containsWpdsBoundary(quasis) {
		return
	}
	hasDynamic := false
	occurrences := make([]wpdsTokenOccurrence, 0)
	for index, value := range quasis {
		isFollowedByExpression := index+1 < len(quasis)
		if isFollowedByExpression && wpdsDynamicEndRegex.MatchString(value) {
			hasDynamic = true
		}
		quasiOccurrences := collectWpdsTokenOccurrences(value)
		if isFollowedByExpression {
			if len(quasiOccurrences) > 0 {
				last := quasiOccurrences[len(quasiOccurrences)-1]
				if strings.HasSuffix(value, last.token) {
					quasiOccurrences = quasiOccurrences[:len(quasiOccurrences)-1]
				}
			}
		}
		occurrences = append(occurrences, quasiOccurrences...)
	}
	if hasDynamic {
		ctx.Report(
			node,
			"Design System tokens must not be dynamically constructed, as they cannot be statically verified for correctness or processed automatically to inject fallbacks.",
		)
	}
	reportInvalidWpdsTokens(ctx, node, occurrences, true)
}

func reportInvalidWpdsTokens(
	ctx *rule.Context,
	node *shimast.Node,
	occurrences []wpdsTokenOccurrence,
	includeBareTokens bool,
) {
	unknown := orderedWpdsTokens(occurrences, func(occurrence wpdsTokenOccurrence) bool {
		return !knownWpdsTokens[occurrence.token]
	})
	bare := orderedWpdsTokens(occurrences, func(occurrence wpdsTokenOccurrence) bool {
		return includeBareTokens && knownWpdsTokens[occurrence.token] &&
			occurrence.bare && !occurrence.declaration
	})
	if len(unknown) > 0 {
		ctx.Report(
			node,
			"The following CSS variables are not valid Design System tokens: "+
				formatWpdsTokenNames(unknown),
		)
	}
	if len(bare) > 0 {
		ctx.Report(
			node,
			"Design System tokens must be wrapped in `var()` for build-time fallback injection to work: "+
				formatWpdsTokenNames(bare),
		)
	}
}

func collectWpdsTokenOccurrences(value string) []wpdsTokenOccurrence {
	matches := wpdsTokenOccurrenceRegex.FindAllStringSubmatchIndex(value, -1)
	occurrences := make([]wpdsTokenOccurrence, 0, len(matches))
	for _, match := range matches {
		if len(match) < 8 || match[6] < 0 || match[7] < 0 {
			continue
		}
		token := value[match[6]:match[7]]
		rest := value[match[7]:]
		occurrences = append(occurrences, wpdsTokenOccurrence{
			bare:        match[4] < 0,
			declaration: wpdsDeclarationEndRegex.MatchString(rest),
			token:       token,
		})
	}
	return occurrences
}

func orderedWpdsTokens(
	occurrences []wpdsTokenOccurrence,
	accept func(wpdsTokenOccurrence) bool,
) []string {
	seen := map[string]bool{}
	result := make([]string, 0)
	for _, occurrence := range occurrences {
		if !accept(occurrence) || seen[occurrence.token] {
			continue
		}
		seen[occurrence.token] = true
		result = append(result, occurrence.token)
	}
	return result
}

func formatWpdsTokenNames(tokens []string) string {
	quoted := make([]string, 0, len(tokens))
	for _, token := range tokens {
		quoted = append(quoted, fmt.Sprintf("'%s'", token))
	}
	return strings.Join(quoted, ", ")
}

func containsWpdsBoundary(values []string) bool {
	for _, value := range values {
		if wpdsTokenBoundaryRegex.MatchString(value) {
			return true
		}
	}
	return false
}

func templateQuasiTexts(node *shimast.Node) ([]string, bool) {
	expression := node.AsTemplateExpression()
	if expression == nil || expression.Head == nil ||
		expression.TemplateSpans == nil {
		return nil, false
	}
	head := expression.Head.AsTemplateHead()
	if head == nil {
		return nil, false
	}
	values := []string{head.Text}
	for _, spanNode := range expression.TemplateSpans.Nodes {
		span := spanNode.AsTemplateSpan()
		if span == nil || span.Literal == nil {
			return nil, false
		}
		switch span.Literal.Kind {
		case shimast.KindTemplateMiddle:
			values = append(values, span.Literal.AsTemplateMiddle().Text)
		case shimast.KindTemplateTail:
			values = append(values, span.Literal.AsTemplateTail().Text)
		default:
			return nil, false
		}
	}
	return values, true
}

func isObjectPropertyKey(node *shimast.Node) bool {
	if node == nil || node.Parent == nil {
		return false
	}
	nameNode := node
	member := node.Parent
	if member.Kind == shimast.KindComputedPropertyName {
		computed := member.AsComputedPropertyName()
		if computed == nil || computed.Expression != node || member.Parent == nil {
			return false
		}
		nameNode = member
		member = member.Parent
	}
	if member.Parent == nil ||
		member.Parent.Kind != shimast.KindObjectLiteralExpression {
		return false
	}
	switch member.Kind {
	case shimast.KindPropertyAssignment,
		shimast.KindMethodDeclaration,
		shimast.KindGetAccessor,
		shimast.KindSetAccessor:
		return member.Name() == nameNode
	default:
		return false
	}
}

func staticObjectMemberName(
	member *shimast.Node,
) (*shimast.Node, string, bool) {
	if member == nil || member.Parent == nil ||
		member.Parent.Kind != shimast.KindObjectLiteralExpression {
		return nil, "", false
	}
	nameNode := member.Name()
	valueNode := nameNode
	if nameNode != nil && nameNode.Kind == shimast.KindComputedPropertyName {
		computed := nameNode.AsComputedPropertyName()
		if computed == nil {
			return nil, "", false
		}
		valueNode = computed.Expression
	}
	value, ok := stringLiteralText(valueNode)
	return valueNode, value, ok
}

func init() {
	rule.Register(noSettingDsTokens{})
	rule.Register(noUnknownDsTokens{})
}

var knownWpdsTokens = func() map[string]bool {
	tokens := map[string]bool{}
	for _, token := range strings.Fields(knownWpdsTokenList) {
		tokens[token] = true
	}
	return tokens
}()
