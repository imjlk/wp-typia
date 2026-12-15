package wordpress

import (
	"regexp"
	"strings"

	shimast "github.com/microsoft/typescript-go/shim/ast"
	shimcore "github.com/microsoft/typescript-go/shim/core"
	shimparser "github.com/microsoft/typescript-go/shim/parser"
)

var preferredDocTypes = map[string]string{
	"String": "string", "Boolean": "boolean", "Number": "number", "object": "Object",
	"Symbol": "symbol", "Undefined": "undefined", "Null": "null", "BigInt": "bigint",
}
var knownDocTypes = func() map[string]bool {
	result := map[string]bool{}
	for _, name := range strings.Fields(wpJsdocKnownTypes + " null undefined void string boolean object function symbol number bigint any never unknown const this true false global window self globalThis Iterator IteratorObject Awaited ConstructorParameters ThisParameterType OmitThisParameter Uppercase Lowercase Capitalize Uncapitalize") {
		result[name] = true
	}
	return result
}()

var docLink = regexp.MustCompile(`\{@(?:link|linkcode|linkplain)\s+([a-zA-Z_$][\w$.]*)(?:[}\s|])`)

func (b *docBlock) checkTypes(defined map[string]bool) {
	templates := map[string]bool{}
	for _, tag := range b.tags {
		if tag.tag == "template" {
			// The optional constraint has already been consumed as tag.typ.
			for _, name := range strings.Split(tag.rawName+" "+tag.description, ",") {
				word, _ := docWord(strings.TrimSpace(name))
				templates[docName(word)] = true
			}
		}
	}
	checkName := func(name string, line int) {
		if name == "" {
			return
		}
		root, _, _ := strings.Cut(name, ".")
		if defined[root] || templates[root] || knownDocTypes[root] || (root != "" && root[0] >= 'A' && root[0] <= 'Z' && domGlobalNames[root]) {
			return
		}
		b.report("no-undefined-types", line, "The type '"+name+"' is undefined.")
	}
	for i, line := range b.lines {
		for _, match := range docLink.FindAllStringSubmatch(line.content, -1) {
			checkName(match[1], i)
		}
	}
	for _, tag := range b.tags {
		switch tag.tag {
		case "type", "param", "property", "prop", "arg", "argument", "typedef", "return", "returns",
			"throws", "exception", "yield", "yields", "next", "this", "enum", "implements", "extends", "augments",
			"const", "constant", "member", "var", "satisfies", "template", "namespace":
		default:
			continue
		}
		if (tag.tag == "param" || tag.tag == "property") && (strings.HasPrefix(tag.name, "...") || strings.HasSuffix(tag.name, "...")) {
			b.report("valid-types", tag.line, "Syntax error in namepath: "+tag.name)
		}
		if tag.typ == "" {
			if strings.HasPrefix(tag.body, "{") && docDelimiterEnd(tag.body, '{', '}') < 0 {
				b.report("valid-types", tag.line, "Invalid name: unpaired curlies")
			}
			continue
		}
		b.checkType(tag, checkName)
	}
}

// Parse the type as TypeScript so object keys, literal strings, generics and
// import('...').Type are distinguished from references to local types. Strip
// common JSDoc optionality, nullability and dotted generic notation first.
func (b *docBlock) checkType(tag docTag, checkName func(string, int)) {
	expr := strings.TrimSpace(tag.typ)
	if expr == "*" || expr == "?" || expr == "const" {
		return
	}
	expr = strings.TrimPrefix(expr, "...")
	expr = strings.TrimSuffix(expr, "=")
	expr = strings.Trim(expr, "!?")
	expr = strings.ReplaceAll(expr, ".<", "<")
	signature := strings.TrimLeft(expr, "( ")
	if strings.HasPrefix(signature, "function(") || strings.HasPrefix(signature, "function (") {
		// Closure function types are not TS function type syntax.
		if !strings.Contains(expr, ")") {
			b.report("valid-types", tag.line, "Syntax error in type: "+tag.typ)
		}
		return
	}
	if (tag.tag == "return" || tag.tag == "returns") && (strings.Contains(expr, " is ") || strings.HasPrefix(expr, "asserts ")) {
		expr = "() => " + expr
	}
	file := shimparser.ParseSourceFile(shimast.SourceFileParseOptions{FileName: "/jsdoc.ts"}, "type Documented = "+expr+";", shimcore.ScriptKindTS)
	if len(file.Diagnostics()) > 0 || file.Statements == nil || len(file.Statements.Nodes) != 1 || file.Statements.Nodes[0].Kind != shimast.KindTypeAliasDeclaration {
		b.report("valid-types", tag.line, "Syntax error in type: "+tag.typ)
		return
	}
	typ := file.Statements.Nodes[0].AsTypeAliasDeclaration().Type
	walkAllNodes(typ, func(node *shimast.Node) {
		switch node.Kind {
		case shimast.KindTypeLiteral:
			members := node.AsTypeLiteralNode().Members
			if members == nil || len(members.Nodes) == 0 {
				b.report("ts-no-empty-object-type", tag.line, "No empty object type.")
			}
		case shimast.KindTypeReference:
			name := sourceNodeText(file, node.AsTypeReferenceNode().TypeName)
			if !docTypeParameter(node, name) {
				if name != tag.name || (tag.tag != "param" && tag.tag != "property") {
					checkName(name, tag.line)
				}
				b.checkPreferred(tag, name)
			}
		case shimast.KindObjectKeyword:
			if tag.typ == "object" {
				b.checkPreferred(tag, "object")
			}
		}
	})
}

// Only the matching branch of a conditional type sees its inferred names.
// Generic function parameters stay within their own signature.
func docTypeParameter(node *shimast.Node, name string) bool {
	for child := node; child.Parent != nil; child = child.Parent {
		owner := child.Parent
		if owner.Kind == shimast.KindConditionalType {
			condition := owner.AsConditionalTypeNode()
			if child == condition.TrueType && docInfers(condition.ExtendsType, name) {
				return true
			}
		}
		if owner.FunctionLikeData() == nil {
			continue
		}
		for _, param := range owner.TypeParameters() {
			if identifierText(param.Name()) == name {
				return true
			}
		}
	}
	return false
}

func docInfers(pattern *shimast.Node, name string) bool {
	// An inner conditional introduces a separate scope, even when it is
	// nested inside the outer conditional's extends clause.
	if pattern == nil || pattern.Kind == shimast.KindConditionalType {
		return false
	}
	if pattern.Kind == shimast.KindInferType {
		param := pattern.AsInferTypeNode().TypeParameter
		return param != nil && identifierText(param.Name()) == name
	}
	return pattern.ForEachChild(func(child *shimast.Node) bool {
		return docInfers(child, name)
	})
}

func (b *docBlock) checkPreferred(tag docTag, name string) {
	replacement := preferredDocTypes[name]
	if replacement == "" {
		return
	}
	label := "@" + tag.tag
	switch tag.tag {
	case "param", "arg", "argument", "property", "prop", "typedef", "member", "var", "const", "constant":
		if tag.name != "" {
			label += " \"" + tag.name + "\""
		}
	}
	b.report("check-types", tag.line, "Invalid JSDoc "+label+" type \""+name+"\"; prefer: \""+replacement+"\".")
}
