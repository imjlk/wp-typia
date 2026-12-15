package wordpress

import (
	"strconv"
	"strings"

	shimast "github.com/microsoft/typescript-go/shim/ast"
)

func (b *docBlock) checkSignature() {
	fn := wpAsFunctionLike(b.node)
	if fn == nil {
		return
	}
	// Explicit tags require types even on overrides.
	for _, tag := range b.tags {
		if tag.typ != "" || tag.typeLen > 2 {
			continue
		}
		switch tag.tag {
		case "param":
			b.report("require-param-type", tag.line, "Missing JSDoc @param \""+tag.name+"\" type.")
		case "return":
			b.report("require-returns-type", tag.line, "Missing JSDoc @return type.")
		}
	}
	if b.has("override", "inheritdoc", "inheritDoc", "augments", "extends", "type") {
		return
	}
	if fn.Kind != shimast.KindGetAccessor && fn.Kind != shimast.KindSetAccessor {
		b.checkParameters(fn)
	}
	body := functionBodyNode(fn)
	if body == nil || b.has("abstract", "virtual", "class", "constructor", "interface") {
		return
	}
	returns, yields := body.Kind != shimast.KindBlock, false
	if modifiers := fn.Modifiers(); modifiers != nil {
		for _, m := range modifiers.Nodes {
			if m.Kind == shimast.KindAsyncKeyword {
				returns = true
			}
		}
	}
	walkWithinFunction(body, body, func(node *shimast.Node) {
		switch node.Kind {
		case shimast.KindReturnStatement:
			if node.AsReturnStatement().Expression != nil {
				returns = true
			}
		case shimast.KindYieldExpression:
			if node.AsYieldExpression().Expression != nil {
				yields = true
			}
		}
	})
	for _, name := range []string{"return", "yield"} {
		var declarations []docTag
		for _, tag := range b.tags {
			if tag.tag == name {
				declarations = append(declarations, tag)
			}
		}
		if len(declarations) == 0 {
			continue
		}
		check := docRule("require-" + name + "s-check")
		present := returns
		if name == "yield" {
			present = yields
		}
		typ := declarations[0].typ
		if len(declarations) > 1 {
			b.report(check, 0, "Found more than one @"+name+" declaration.")
		} else if typ == "never" && present {
			b.report(check, 0, "JSDoc @"+name+" declaration set with \"never\" but "+name+" expression is present in function.")
		} else if !present && !docAllowsNoValue(typ) {
			b.report(check, 0, "JSDoc @"+name+" declaration present but "+name+" expression not available in function.")
		}
	}
}

func docAllowsNoValue(typ string) bool {
	for _, part := range strings.Split(typ, "|") {
		switch strings.Trim(part, "() \t") {
		case "void", "undefined", "never", "Promise<void>", "Promise<undefined>":
			return true
		}
	}
	return false
}

func (b *docBlock) checkParameters(fn *shimast.Node) {
	var roots []docTag
	documented := map[string]bool{}
	for _, tag := range b.tags {
		if tag.tag != "param" {
			continue
		}
		documented[tag.name] = true
		if !strings.Contains(tag.name, ".") {
			roots = append(roots, tag)
		}
	}
	var expected, required, actual []string
	for _, tag := range roots {
		actual = append(actual, tag.name)
	}
	checkNames := b.checkPaths("param")
	destructured := 0
	for _, param := range fn.Parameters() {
		binding := param.Name()
		if binding == nil {
			continue
		}
		name := identifierText(binding)
		if name == "this" && !documented[name] {
			continue
		}
		var root docTag
		if len(expected) < len(roots) {
			root = roots[len(expected)]
		}
		if name == "" {
			name = root.name
			if name == "" {
				name = "root" + strconv.Itoa(destructured)
				destructured++
			}
		}
		expected = append(expected, name)
		// Named contract types document their fields separately.
		var children []string
		if root.typ == "" || strings.EqualFold(root.typ, "object") ||
			(binding.Kind == shimast.KindArrayBindingPattern && strings.EqualFold(root.typ, "array")) {
			if typ := param.Type(); typ != nil && typ.Kind == shimast.KindTypeLiteral {
				children = docMemberPaths(typ, name)
			} else if binding.Kind == shimast.KindObjectBindingPattern || binding.Kind == shimast.KindArrayBindingPattern {
				children = docBindingPaths(binding, name)
			}
		}
		// An object rest binding still needs a documented parameter, even
		// though its dynamic keys have no individual documentation paths.
		restOnly := false
		if binding.Kind == shimast.KindObjectBindingPattern {
			items := binding.Elements()
			restOnly = len(items) == 1 && items[0].Kind == shimast.KindBindingElement && items[0].AsBindingElement().DotDotDotToken != nil
		}
		if restOnly || len(children) > 0 || identifierText(binding) != "" {
			required = append(required, name)
		}
		required = append(required, children...)
		if checkNames && root.name == name {
			for _, path := range children {
				if !documented[path] {
					b.report("check-param-names", root.line, "Missing @param \""+path+"\"")
				}
			}
		}
	}
	for _, name := range required {
		if !documented[name] {
			b.report("require-param", 0, "Missing JSDoc @param \""+name+"\" declaration.")
		}
	}
	if !checkNames {
		return
	}
	for i, tag := range roots {
		if i >= len(expected) {
			b.report("check-param-names", tag.line, "@param \""+tag.name+"\" does not match an existing function parameter.")
			return
		}
		if expected[i] != tag.name {
			b.report("check-param-names", tag.line, "Expected @param names to be \""+strings.Join(expected, ", ")+"\". Got \""+strings.Join(actual, ", ")+"\".")
			return
		}
	}
}

func docBindingPaths(binding *shimast.Node, root string) []string {
	var paths []string
	for index, node := range binding.Elements() {
		// The WordPress preset treats a top-level array as positional
		// parameters, including holes and the final rest slot.
		if binding.Kind == shimast.KindArrayBindingPattern && binding.Parent != nil && binding.Parent.Kind == shimast.KindParameter {
			paths = append(paths, root+"."+strconv.Quote(strconv.Itoa(index)))
			continue
		}
		if node.Kind != shimast.KindBindingElement {
			continue
		}
		elem := node.AsBindingElement()
		if elem.DotDotDotToken != nil {
			continue
		}
		name := identifierText(elem.Name())
		if elem.PropertyName != nil {
			name = identifierText(elem.PropertyName)
			if key, ok := stringLiteralText(elem.PropertyName); ok {
				name = "'" + key + "'"
			}
		}
		if binding.Kind == shimast.KindArrayBindingPattern {
			name = strconv.Itoa(index)
		}
		if name == "" {
			continue
		}
		path := root + "." + name
		paths = append(paths, path)
		if child := elem.Name(); child != nil && (child.Kind == shimast.KindObjectBindingPattern || child.Kind == shimast.KindArrayBindingPattern) {
			paths = append(paths, docBindingPaths(child, path)...)
		}
	}
	return paths
}

func docMemberPaths(typ *shimast.Node, root string) []string {
	var paths []string
	members := typ.AsTypeLiteralNode().Members
	if members == nil {
		return nil
	}
	for _, m := range members.Nodes {
		if m.Kind != shimast.KindPropertySignature || identifierText(m.Name()) == "" {
			continue
		}
		path := root + "." + identifierText(m.Name())
		paths = append(paths, path)
		if child := m.Type(); child != nil && child.Kind == shimast.KindTypeLiteral {
			paths = append(paths, docMemberPaths(child, path)...)
		}
	}
	return paths
}
