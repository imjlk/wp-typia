package wordpress

import (
	"regexp"
	"strings"

	shimast "github.com/microsoft/typescript-go/shim/ast"
	"github.com/samchon/ttsc/packages/lint/rule"
)

type i18nPluralPlaceholder struct{}

func (i18nPluralPlaceholder) Name() string { return "wordpress/i18n-plural-placeholder" }
func (i18nPluralPlaceholder) Visits() []shimast.Kind {
	return []shimast.Kind{shimast.KindCallExpression}
}
func (i18nPluralPlaceholder) NeedsTypeChecker() bool       { return false }
func (i18nPluralPlaceholder) VisitsDeclarationFiles() bool { return false }
func (i18nPluralPlaceholder) AcceptsTtscLintOptions() bool { return false }

var pluralComponentPlaceholder = regexp.MustCompile(
	`<[A-Za-z][\w-]*` + ecmaScriptWhitespaceClass + `*/>`,
)

func (i18nPluralPlaceholder) Check(ctx *rule.Context, node *shimast.Node) {
	call := node.AsCallExpression()
	if call == nil {
		return
	}
	switch calleeName(call.Expression) {
	case "_n", "_nx":
	default:
		return
	}
	// Either plural form may carry the count. Ignore the context and domain.
	forms := translationCandidateArguments(call, false)
	if len(forms) != 2 {
		return
	}
	for _, form := range forms {
		text, ok := translationTextContent(ctx.File, form)
		if !ok || pluralComponentPlaceholder.MatchString(text) ||
			sprintfPlaceholderPattern.MatchString(strings.ReplaceAll(text, "%%", "")) {
			return
		}
	}
	ctx.Report(node, "Plural translatable strings should include a placeholder for the number, such as %d. "+
		"If the strings do not show the number, choose between them with a `1 === count` check instead.")
}

func init() {
	rule.Register(i18nPluralPlaceholder{})
}
