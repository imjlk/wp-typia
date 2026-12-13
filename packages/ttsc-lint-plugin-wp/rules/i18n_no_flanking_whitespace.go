package wordpress

import (
	"fmt"

	shimast "github.com/microsoft/typescript-go/shim/ast"
	"github.com/samchon/ttsc/packages/lint/rule"
)

type i18nNoFlankingWhitespace struct{}

func (i18nNoFlankingWhitespace) Name() string {
	return "wordpress/i18n-no-flanking-whitespace"
}
func (i18nNoFlankingWhitespace) Visits() []shimast.Kind {
	return []shimast.Kind{shimast.KindCallExpression}
}
func (i18nNoFlankingWhitespace) NeedsTypeChecker() bool       { return false }
func (i18nNoFlankingWhitespace) VisitsDeclarationFiles() bool { return false }
func (i18nNoFlankingWhitespace) AcceptsTtscLintOptions() bool { return false }

func (i18nNoFlankingWhitespace) Check(
	ctx *rule.Context,
	node *shimast.Node,
) {
	call := node.AsCallExpression()
	for _, argument := range translationCandidateArguments(call, true) {
		value, ok := translationTextContent(ctx.File, argument)
		if !ok || value == "" {
			continue
		}
		whitespace, found := firstFlankingWhitespace(value)
		if !found {
			continue
		}
		message := "Translations should not contain flanking whitespace"
		if problem := flankingWhitespaceProblem(whitespace); problem != "" {
			message += fmt.Sprintf(" (%s)", problem)
		}
		// Trimming a translated string can change a lookup key or remove
		// intentional spacing across concatenated strings.
		ctx.Report(node, message)
	}
}

func flankingWhitespaceProblem(value rune) string {
	switch value {
	case '\t':
		return "\\t"
	case '\n':
		return "\\n"
	case '\r':
		return "\\r"
	case ' ':
		return "whitespace"
	default:
		return ""
	}
}

func init() {
	rule.Register(i18nNoFlankingWhitespace{})
}
