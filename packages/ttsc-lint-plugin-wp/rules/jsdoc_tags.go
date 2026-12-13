package wordpress

import (
	"regexp"
	"strings"
	"unicode/utf8"

	shimast "github.com/microsoft/typescript-go/shim/ast"
)

var docInline = regexp.MustCompile("(^|[[:space:]])@([a-zA-Z0-9_]+)")
var docCodeSpan = regexp.MustCompile("`+[^`]*`+")

func (b *docBlock) checkLayout() {
	last := len(b.lines) - 1
	if last > 0 {
		switch {
		case b.lines[0].content != "":
			b.report("multiline-blocks", 0, "Should have no text on the \"0th\" line (after the `/**`).")
		case b.lines[last].content != "":
			b.report("multiline-blocks", 0, "Should have no text on the final line (before the `*/`).")
		}
		if len(b.tags) > 0 && last > 1 && b.lines[last-1].content == "" {
			first := last - 1
			for first > 1 && b.lines[first-1].content == "" {
				first--
			}
			b.report("tag-lines", first, "Expected 0 trailing lines")
		}
	}
	if strings.HasSuffix(b.lines[last].raw, "**/") {
		b.report("no-multi-asterisks", last, "Should be no multiple asterisks on end lines.")
	}
	misaligned := false
	fenced := false
	for i, line := range b.lines {
		if i > 0 {
			trimmed := strings.TrimLeft(line.raw, " \t")
			if strings.HasPrefix(trimmed, "*") && len(line.raw)-len(trimmed) != b.indent+1 && !misaligned {
				b.report("check-alignment", i, "Expected JSDoc block to be aligned.")
				misaligned = true
			}
		}
		text := line.content
		if strings.HasPrefix(text, "```") {
			fenced = !fenced
		}
		if fenced {
			continue
		}
		if strings.HasPrefix(text, "@") {
			_, text = docWord(text)
		}
		text = docCodeSpan.ReplaceAllString(text, "")
		for _, match := range docInline.FindAllStringSubmatchIndex(text, -1) {
			name := text[match[4]:match[5]]
			if strings.HasPrefix(text[match[5]:], "/") && strings.Contains(text[:match[4]], "{@link") {
				continue
			}
			b.report("escape-inline-tags", i, "Unexpected inline JSDoc tag. Did you mean to use {@"+name+"}, \\@"+name+", or `@"+name+"`?")
		}
	}
	if misaligned || b.unalignedColumns() {
		b.report("check-line-alignment", 0, "Expected JSDoc block lines to be aligned.")
	}
}

// WordPress sets widths in UTF-16 code units, including the raw type
// delimiters, optional names and their default values.
func docWidth(s string) int {
	units := utf8.RuneCountInString(s)
	for _, r := range s {
		if r > 0xffff {
			units++
		}
	}
	return units
}

func (b *docBlock) unalignedColumns() bool {
	if len(b.lines) == 1 {
		return false
	}
	var rows []docTag
	tagWidth, typeWidth, nameWidth := 0, 0, 0
	anyTypes := false
	namedWidth := 0
	for _, tag := range b.tags {
		if tag.typ != "" {
			anyTypes = true
		}
		switch tag.tag {
		case "template", "typedef", "callback", "class", "namespace", "deprecated", "interface":
			if tag.name != "" {
				namedWidth = max(namedWidth, len(tag.tag)+1)
			}
		}
		switch tag.tag {
		case "param", "arg", "argument", "property", "prop":
			if tag.name == "" || tag.nameCol < 0 {
				continue
			}
			rows = append(rows, tag)
			tagWidth = max(tagWidth, 1+len(tag.tag))
			if tag.typ != "" {
				typeWidth = max(typeWidth, tag.typeLen)
			}
			nameWidth = max(nameWidth, docWidth(tag.rawName))
		}
	}
	for _, row := range rows {
		nameCol := tagWidth + 1
		if anyTypes {
			// Keep both gaps when only a return/throws tag supplies a type.
			nameCol += typeWidth + 1
		} else {
			nameCol = max(tagWidth, namedWidth) + 1
		}
		if row.typ != "" && row.typeCol != tagWidth+1 {
			return true
		}
		// Only the opening line carries a tag. Names on a multiline
		// type's closing line are not padded to the widest type.
		if row.nameLine != row.line {
			continue
		}
		source := b.lines[row.nameLine].content
		if row.nameCol > len(source) || row.descCol > len(source) {
			continue
		}
		if docWidth(source[:row.nameCol]) != nameCol ||
			(row.description != "" && docWidth(source[:row.descCol]) != nameCol+nameWidth+1) {
			return true
		}
	}
	return false
}

func (b *docBlock) checkTags() {
	access, levels := 0, 0
	objectType := false
	missingType := map[string]bool{}
	for _, tag := range b.tags {
		switch tag.tag {
		case "access":
			access++
			switch tag.body {
			case "package", "private", "protected", "public":
			default:
				b.report("check-access", tag.line, "Missing valid JSDoc @access level.")
			}
		case "package", "private", "protected", "public":
			levels++
		case "implements":
			if wpAsFunctionLike(b.node) != nil && b.node.Kind != shimast.KindConstructor && !b.has("class", "constructor") {
				b.report("implements-on-classes", tag.line, "@implements used on a non-constructor function")
			}
		case "typedef", "namespace":
			if tag.typ == "Object" || tag.typ == "object" {
				objectType = true
			}
		case "property", "prop":
			if tag.typ == "" {
				b.report("require-property-type", tag.line, "Missing JSDoc @property \""+tag.name+"\" type.")
			}
		case "next", "throws", "yield", "yields":
			if tag.typ == "" {
				name := tag.tag
				if name == "yield" {
					name = "yields"
				}
				if !missingType[name] {
					b.report(docRule("require-"+name+"-type"), 0, "@"+name+" should have a type")
					missingType[name] = true
				}
			}
		}
	}
	if access > 0 && levels > 0 {
		b.report("check-access", 0, "The @access tag may not be used with specific access-control tags (@package, @private, @protected, or @public).")
	}
	if access > 1 || levels > 1 {
		b.report("check-access", 0, "At most one access-control tag may be present on a JSDoc block.")
	}
	if objectType && !b.has("property", "prop") {
		b.report("require-property", 0, "Missing JSDoc @property.")
	}
	b.checkPaths("property")
}

func (b *docBlock) checkPaths(kind string) bool {
	check := docRule("check-" + kind + "-names")
	label := kind
	if kind == "param" {
		label = "parameter"
	}
	names := map[string]bool{}
	root := ""
	for _, tag := range b.tags {
		if tag.tag != kind || tag.name == "" {
			continue
		}
		if names[tag.name] {
			b.report(check, tag.line, "Duplicate @"+kind+" \""+tag.name+"\"")
			return false
		}
		names[tag.name] = true
		parent, _, nested := strings.Cut(tag.name, ".")
		if !nested {
			root = tag.name
			continue
		}
		parent = strings.TrimSuffix(parent, "[]")
		if root == "" {
			b.report(check, tag.line, "@"+kind+" path declaration (\""+tag.name+"\") appears before any real "+label+".")
			return false
		}
		if strings.TrimSuffix(root, "[]") != parent {
			b.report(check, tag.line, "@"+kind+" path declaration (\""+tag.name+"\") root node name (\""+parent+"\") does not match previous real "+label+" name (\""+root+"\").")
			return false
		}
	}
	return true
}
