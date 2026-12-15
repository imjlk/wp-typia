package wordpress

import (
	"strings"
	"sync"
	"weak"

	shimast "github.com/microsoft/typescript-go/shim/ast"
	shimscanner "github.com/microsoft/typescript-go/shim/scanner"
	"github.com/samchon/ttsc/packages/lint/rule"
)

// Each check has its own severity. The WordPress preset fixes the JSDoc
// dialect and options, so all enabled checks share one parse per source file.
type docRule string

func init() {
	for _, check := range []docRule{
		"check-access",
		"check-alignment",
		"check-line-alignment",
		"check-param-names",
		"check-property-names",
		"check-types",
		"escape-inline-tags",
		"implements-on-classes",
		"multiline-blocks",
		"no-multi-asterisks",
		"no-undefined-types",
		"require-next-type",
		"require-param",
		"require-param-type",
		"require-property",
		"require-property-type",
		"require-returns-check",
		"require-returns-type",
		"require-throws-type",
		"require-yields-check",
		"require-yields-type",
		"tag-lines",
		"ts-no-empty-object-type",
		"valid-types",
	} {
		rule.Register(check)
	}
}
func (r docRule) Name() string               { return "wordpress/jsdoc-" + string(r) }
func (docRule) Visits() []shimast.Kind       { return []shimast.Kind{shimast.KindSourceFile} }
func (docRule) NeedsTypeChecker() bool       { return false }
func (docRule) VisitsDeclarationFiles() bool { return false }
func (docRule) AcceptsTtscLintOptions() bool { return false }

type docIssue struct {
	start, end int
	message    string
}
type docIssues map[docRule][]docIssue

// Keep a bounded cache for concurrently linted files. Retain only ranges
// and messages, never the AST (or a checker and its program).
var docCache struct {
	sync.Mutex
	next    int
	entries [8]struct {
		file   weak.Pointer[shimast.SourceFile]
		issues docIssues
	}
}

func (r docRule) Check(ctx *rule.Context, file *shimast.Node) {
	if ctx.File == nil || !strings.Contains(ctx.File.Text(), "/**") {
		return
	}
	for _, issue := range cachedDocIssues(ctx.File, file)[r] {
		ctx.ReportRange(issue.start, issue.end, issue.message)
	}
}

func cachedDocIssues(file *shimast.SourceFile, node *shimast.Node) docIssues {
	key := weak.Make(file)
	docCache.Lock()
	for _, entry := range docCache.entries {
		if entry.file == key {
			docCache.Unlock()
			return entry.issues
		}
	}
	docCache.Unlock()
	issues := analyzeDocs(file.Text(), node)
	docCache.Lock()
	entry := &docCache.entries[docCache.next]
	entry.file, entry.issues = key, issues
	docCache.next = (docCache.next + 1) % len(docCache.entries)
	docCache.Unlock()
	return issues
}

type docLine struct {
	pos     int
	raw     string
	content string
}

type docTag struct {
	line                              int
	tag, body, typ, name, description string
	// Source columns after the delimiter, before optional name normalization.
	typeCol, typeLen, nameLine, nameCol, descCol int
	rawName                                      string
}

type docBlock struct {
	node   *shimast.Node
	lines  []docLine
	tags   []docTag
	issues docIssues
	indent int
}

func (b *docBlock) report(check docRule, index int, message string) {
	if index >= len(b.lines) {
		index = len(b.lines) - 1
	}
	line := b.lines[index]
	start := line.pos + len(line.raw) - len(strings.TrimLeft(line.raw, " \t"))
	end := line.pos + len(line.raw)
	if end <= start {
		start = line.pos
	}
	b.issues[check] = append(b.issues[check], docIssue{start, end, message})
}

func (b *docBlock) has(names ...string) bool {
	for _, tag := range b.tags {
		if containsString(names, tag.tag) {
			return true
		}
	}
	return false
}

func analyzeDocs(text string, file *shimast.Node) docIssues {
	issues := make(docIssues)
	defined := map[string]bool{}
	seen := map[int]bool{}
	factory := shimast.NewNodeFactory(shimast.NodeFactoryHooks{})
	var blocks []*docBlock
	// Read only trivia at AST boundaries. Raw scans also find examples in
	// string literals, template text, regular expressions and JSX children.
	walkAllNodes(file, func(node *shimast.Node) {
		switch node.Kind {
		case shimast.KindSourceFile, shimast.KindJsxText, shimast.KindJsxTextAllWhiteSpaces:
			return
		case shimast.KindFunctionDeclaration, shimast.KindClassDeclaration, shimast.KindInterfaceDeclaration,
			shimast.KindTypeAliasDeclaration, shimast.KindImportClause, shimast.KindImportSpecifier,
			shimast.KindNamespaceImport, shimast.KindEnumDeclaration, shimast.KindModuleDeclaration,
			shimast.KindTypeParameter, shimast.KindVariableDeclaration:
			defined[identifierText(node.Name())] = true
		}
		pos := node.Pos()
		if pos < 0 || pos >= len(text) || seen[pos] {
			return
		}
		seen[pos] = true
		token := shimscanner.SkipTrivia(text, pos)
		if token <= pos || token > len(text) || !strings.Contains(text[pos:token], "/**") {
			return
		}
		collect := func(comment shimast.CommentRange) {
			start, end := comment.Pos(), comment.End()
			if comment.Kind != shimast.KindMultiLineCommentTrivia || start < pos || end > token || end-start < 5 {
				return
			}
			raw := text[start:end]
			if !strings.HasPrefix(raw, "/**") || strings.HasPrefix(raw, "/***") || !strings.HasSuffix(raw, "*/") {
				return
			}
			block := parseDocBlock(text, start, end, issues)
			gap := text[end:token]
			if strings.TrimSpace(gap) == "" && strings.Count(gap, "\n") <= 1 {
				block.node = docOwner(node)
			}
			for _, tag := range block.tags {
				switch tag.tag {
				case "typedef", "callback", "class", "interface", "namespace", "enum", "alias", "name", "external":
					if tag.name != "" {
						defined[tag.name] = true
					}
				}
			}
			blocks = append(blocks, block)
		}
		if pos > 0 {
			for c := range shimscanner.GetTrailingCommentRanges(factory, text, pos) {
				collect(c)
			}
		}
		for c := range shimscanner.GetLeadingCommentRanges(factory, text, pos) {
			collect(c)
		}
	})
	for _, b := range blocks {
		b.checkLayout()
		b.checkTags()
		b.checkSignature()
		b.checkTypes(defined)
	}
	return issues
}

func docOwner(node *shimast.Node) *shimast.Node {
	switch node.Kind {
	case shimast.KindVariableStatement:
		list := node.AsVariableStatement().DeclarationList
		if list == nil {
			return nil
		}
		declarations := list.AsVariableDeclarationList().Declarations
		if declarations == nil || len(declarations.Nodes) == 0 {
			return nil
		}
		return docOwner(declarations.Nodes[0])
	case shimast.KindVariableDeclaration:
		return wpUnwrapValue(node.AsVariableDeclaration().Initializer)
	case shimast.KindPropertyAssignment:
		return wpUnwrapValue(node.AsPropertyAssignment().Initializer)
	case shimast.KindPropertyDeclaration:
		return wpUnwrapValue(node.AsPropertyDeclaration().Initializer)
	case shimast.KindExportAssignment:
		return wpUnwrapValue(node.AsExportAssignment().Expression)
	}
	return node
}

func parseDocBlock(text string, start, end int, issues docIssues) *docBlock {
	lineStart := strings.LastIndexByte(text[:start], '\n') + 1
	b := &docBlock{issues: issues, indent: start - lineStart}
	pos := start
	for _, raw := range strings.Split(text[start:end], "\n") {
		line := strings.TrimSuffix(raw, "\r")
		content := strings.TrimSpace(line)
		if pos == start {
			content = strings.TrimPrefix(content, "/**")
		} else if !strings.HasPrefix(content, "*/") {
			content = strings.TrimPrefix(content, "*")
		}
		content = strings.TrimSpace(strings.TrimSuffix(content, "*/"))
		b.lines = append(b.lines, docLine{pos, line, content})
		pos += len(raw) + 1
	}
	inFence := false
	for i, line := range b.lines {
		if strings.HasPrefix(line.content, "```") {
			inFence = !inFence
		}
		if inFence || !strings.HasPrefix(line.content, "@") {
			continue
		}
		tag, rest := docWord(line.content)
		if tag == "@" {
			continue
		}
		t := docTag{line: i, nameLine: i, tag: tag[1:], body: rest}
		// An inline link in e.g. @see is prose, not a bracketed type.
		if strings.HasPrefix(rest, "{") && !strings.HasPrefix(rest, "{@") {
			t.typeCol = len(line.content) - len(rest)
			for next := i + 1; docDelimiterEnd(rest, '{', '}') < 0 && next < len(b.lines)-1; next++ {
				more := b.lines[next].content
				if strings.HasPrefix(more, "@") {
					break
				}
				// The alignment check works on physical tokens. Keep
				// continuation indentation beyond the usual "* " prefix.
				raw := strings.TrimSpace(b.lines[next].raw)
				rest += "\n" + strings.TrimPrefix(strings.TrimPrefix(raw, "*"), " ")
			}
			if stop := docDelimiterEnd(rest, '{', '}'); stop > 0 {
				t.typ = strings.TrimSpace(rest[1:stop])
				parts := strings.Split(rest[:stop+1], "\n")
				t.nameLine += len(parts) - 1
				for _, part := range parts {
					t.typeLen = max(t.typeLen, docWidth(part))
				}
				rest = strings.TrimSpace(rest[stop+1:])
			}
		}
		nameLine := b.lines[t.nameLine].content
		t.nameCol = len(nameLine) - len(rest)
		t.rawName, t.description = docWord(rest)
		t.name = docName(t.rawName)
		if strings.HasPrefix(rest, "{") && t.typeLen == 0 {
			t.name = ""
		}
		t.descCol = len(nameLine) - len(t.description)
		b.tags = append(b.tags, t)
	}
	return b
}

func docDelimiterEnd(s string, open, close byte) int {
	depth := 0
	var quote byte
	for i := 0; i < len(s); i++ {
		ch := s[i]
		if quote != 0 {
			if ch == '\\' {
				i++
			} else if ch == quote {
				quote = 0
			}
			continue
		}
		switch ch {
		case '\'', '"', 96:
			quote = ch
		case open:
			depth++
		case close:
			depth--
			if depth == 0 {
				return i
			}
		}
	}
	return -1
}

func docWord(s string) (string, string) {
	if strings.HasPrefix(s, "\"") {
		if label, rest, ok := strings.Cut(s[1:], "\""); ok {
			return label, strings.TrimSpace(rest)
		}
	}
	if strings.HasPrefix(s, "[") {
		if end := docDelimiterEnd(s, '[', ']'); end >= 0 {
			return s[:end+1], strings.TrimSpace(s[end+1:])
		}
	}
	if idx := strings.IndexAny(s, " \t"); idx >= 0 {
		return s[:idx], strings.TrimSpace(s[idx:])
	}
	return s, ""
}

func docName(s string) string {
	if strings.HasPrefix(s, "[") && strings.HasSuffix(s, "]") {
		s, _, _ = strings.Cut(s[1:len(s)-1], "=")
	}
	return s
}
