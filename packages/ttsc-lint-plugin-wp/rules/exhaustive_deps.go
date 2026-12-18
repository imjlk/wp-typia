package wordpress

import (
	"regexp"
	"sort"
	"strconv"
	"strings"

	shimast "github.com/microsoft/typescript-go/shim/ast"
	"github.com/samchon/ttsc/packages/lint/rule"
)

// WordPress configures the React rule with additionalHooks. Resolve captures
// with the checker so a module import, a shadowing parameter and a shorthand
// property with the same spelling are three distinct bindings.
type exhaustiveDeps struct{}

func init()                                         { rule.Register(exhaustiveDeps{}) }
func (exhaustiveDeps) Name() string                 { return "wordpress/exhaustive-deps" }
func (exhaustiveDeps) Visits() []shimast.Kind       { return []shimast.Kind{shimast.KindSourceFile} }
func (exhaustiveDeps) NeedsTypeChecker() bool       { return true }
func (exhaustiveDeps) VisitsDeclarationFiles() bool { return false }
func (exhaustiveDeps) AcceptsTtscLintOptions() bool { return true }

func (exhaustiveDeps) Check(ctx *rule.Context, file *shimast.Node) {
	var options struct{ AdditionalHooks string }
	if ctx.DecodeOptions(&options) != nil {
		ctx.Report(file, "Invalid wordpress/exhaustive-deps options")
		return
	}
	var additional *regexp.Regexp
	if options.AdditionalHooks != "" {
		var err error
		additional, err = regexp.Compile(options.AdditionalHooks)
		if err != nil {
			ctx.Report(file, "Invalid wordpress/exhaustive-deps additionalHooks pattern")
			return
		}
	}
	if ctx.Checker == nil {
		return
	}
	walkAllNodes(file, func(node *shimast.Node) {
		call := wpAsCallExpression(node)
		if call == nil || call.Arguments == nil {
			return
		}
		target := translationUnwrap(call.Expression)
		name := calleeName(target)
		if name == "" {
			return
		}
		qualified := target.Kind == shimast.KindPropertyAccessExpression
		if qualified && identifierText(target.AsPropertyAccessExpression().Expression) != "React" {
			return
		}
		index := 0
		effect := false
		switch name {
		case "useImperativeHandle":
			index = 1
		case "useEffect", "useLayoutEffect", "useInsertionEffect":
			effect = true
		case "useMemo", "useCallback":
		default:
			if qualified || additional == nil || !additional.MatchString(name) {
				return
			}
			effect = strings.HasSuffix(name, "Effect")
		}
		scope := closestFunctionNode(node)
		if scope == nil {
			return
		}
		if qualified {
			name = "React." + name
		}
		hook := hookAnalysis{
			ctx: ctx, scope: scope, name: "React Hook " + name, effect: effect,
			stable: make(map[*shimast.Node]bool),
		}
		hook.check(target, call.Arguments.Nodes, index)
	})
}

type hookAnalysis struct {
	ctx     *rule.Context
	scope   *shimast.Node
	name    string
	effect  bool
	stable  map[*shimast.Node]bool
	written map[*shimast.Node]bool
}

func (h *hookAnalysis) check(target *shimast.Node, args []*shimast.Node, index int) {
	if len(args) <= index {
		h.ctx.Report(target, h.name+" requires an effect callback. Did you forget to pass a callback to the hook?")
		return
	}
	callback := wpUnwrapValue(args[index])
	var deps *shimast.Node
	if len(args) > index+1 {
		deps = wpUnwrapValue(args[index+1])
	}
	if deps == nil || identifierText(deps) == "undefined" {
		deps = nil
		// useSelect(store) and useSelect(callback) are both legal overloads.
		if name := calleeName(target); name == "useCallback" || name == "useMemo" {
			h.ctx.Report(target, h.name+" does nothing when called with only one argument. Did you forget to pass an array of dependencies?")
		}
		if !h.effect || wpAsFunctionLike(callback) == nil {
			return
		}
	}
	if callback == nil {
		return
	}
	if callback.Kind == shimast.KindIdentifier {
		if deps != nil && deps.Kind == shimast.KindArrayLiteralExpression {
			for _, entry := range deps.Elements() {
				if identifierText(wpUnwrapValue(entry)) == identifierText(callback) {
					return
				}
			}
		}
		declaration := h.localDeclaration(callback)
		if declaration == nil {
			return
		}
		if hookVariableCallback(declaration) || h.isReassigned(declaration) {
			h.report(target, map[string]bool{identifierText(callback): true}, "a missing", "include")
			return
		}
		callback = hookFunction(declaration)
	}
	if wpAsFunctionLike(callback) == nil {
		h.ctx.Report(target, h.name+" received a function whose dependencies are unknown. Pass an inline function instead.")
		return
	}
	if h.effect && callback.Modifiers() != nil {
		for _, modifier := range callback.Modifiers().Nodes {
			if modifier.Kind == shimast.KindAsyncKeyword {
				h.ctx.Report(callback, "Effect callbacks are synchronous to prevent race conditions. Put the async function inside the effect.")
			}
		}
	}

	if h.effect {
		h.checkCleanup(callback)
	}
	captures := map[string]string{}
	directSetter := ""
	walkAllNodes(callback, func(node *shimast.Node) {
		if !hookReference(node) {
			return
		}
		declaration := h.localDeclaration(node)
		if declaration == nil || declaration == callback || hookInside(declaration, callback) {
			return
		}
		if deps == nil {
			// A setter reached later by a nested event handler does not run
			// on each render. Only consider this effect's own references.
			if directSetter == "" && closestFunctionNode(node) == callback && hookTupleBinding(declaration) == "useState" && h.isStable(declaration) {
				directSetter = identifierText(node)
			}
			return
		}
		path, display := hookCapturePath(node)
		if h.isStable(declaration) {
			// An explicit dependency on a stable value is still allowed.
			if _, found := captures[path]; !found {
				captures[path] = ""
			}
			return
		}
		captures[path] = display
	})
	if deps == nil {
		if directSetter != "" {
			h.ctx.Report(target, h.name+" contains a call to '"+directSetter+"'. Without a list of dependencies, this can lead to an infinite chain of updates. Provide the effect's dependencies.")
		}
		return
	}
	supplied := map[string]bool{}
	outer := map[string]bool{}
	duplicates := map[string]bool{}
	if deps.Kind != shimast.KindArrayLiteralExpression {
		h.ctx.Report(deps, h.name+" was passed a dependency list that is not an array literal. This means we can't statically verify whether you've passed the correct dependencies.")
	} else {
		for _, item := range deps.Elements() {
			if item.Kind == shimast.KindOmittedExpression {
				continue
			}
			if item.Kind == shimast.KindSpreadElement {
				h.ctx.Report(item, h.name+" has a spread element in its dependency array. This means we can't statically verify whether you've passed the correct dependencies.")
				continue
			}
			switch item.Kind {
			case shimast.KindNumericLiteral, shimast.KindStringLiteral, shimast.KindTrueKeyword, shimast.KindFalseKeyword, shimast.KindNullKeyword:
				text := sourceNodeText(h.ctx.File, item)
				hint := "You can safely remove it."
				if value, ok := stringLiteralText(item); ok && captures[value] != "" {
					hint = "Did you mean to include " + value + " in the array instead?"
				}
				h.ctx.Report(item, "The "+text+" literal is not a valid dependency because it never changes. "+hint)
				continue
			}
			path, root := hookDependencyPath(item)
			if root == nil {
				h.ctx.Report(item, h.name+" has a complex expression in the dependency array. Extract it to a separate variable so it can be statically checked.")
				continue
			}
			if supplied[path] {
				duplicates[path] = true
			}
			supplied[path] = true
			outer[path] = h.localDeclaration(root) == nil
		}
	}

	missing, used, unnecessary := map[string]bool{}, map[string]bool{}, map[string]bool{}
	for path, display := range captures {
		// The shortest supplied prefix covers every deeper read. If the
		// callback also reads that prefix directly, report it just once.
		covered := false
		for _, prefix := range hookPrefixes(path) {
			if supplied[prefix] {
				used[prefix] = true
				covered = true
				break
			}
			if prefix != path && captures[prefix] != "" {
				covered = true
				break
			}
		}
		if !covered && display != "" {
			missing[display] = true
		}
	}
	for path := range supplied {
		if !used[path] && (!h.effect || outer[path] || strings.HasSuffix(path, ".current")) {
			label := path
			if display := captures[path]; display != "" {
				label = display
			}
			unnecessary[label] = true
		}
	}
	switch {
	case len(missing) > 0:
		h.report(deps, missing, "a missing", "include")
	case len(unnecessary) > 0:
		h.report(deps, unnecessary, "an unnecessary", "exclude")
	case len(duplicates) > 0:
		h.report(deps, duplicates, "a duplicate", "omit")
	default:
		if deps.Kind == shimast.KindArrayLiteralExpression {
			for _, item := range deps.Elements() {
				if dependency := wpUnwrapValue(item); dependency != nil && dependency.Kind == shimast.KindIdentifier {
					h.checkConstruction(dependency, deps)
				}
			}
		}
	}
}

func (h *hookAnalysis) report(node *shimast.Node, names map[string]bool, label, verb string) {
	values := make([]string, 0, len(names))
	for name := range names {
		values = append(values, "'"+name+"'")
	}
	sort.Strings(values)
	problem := label + " dependency: " + values[0] + ". Either " + verb + " it"
	if len(values) > 1 {
		_, adjective, _ := strings.Cut(label, " ")
		last := len(values) - 1
		join := " and "
		if last > 1 {
			join = ", and "
		}
		problem = adjective + " dependencies: " + strings.Join(values[:last], ", ") + join + values[last] + ". Either " + verb + " them"
	}
	h.ctx.Report(node, h.name+" has "+problem+" or remove the dependency array.")
}

func hookInside(node, scope *shimast.Node) bool {
	for current := node; current != nil; current = current.Parent {
		if current == scope {
			return true
		}
	}
	return false
}

func hookReference(node *shimast.Node) bool {
	if node.Kind != shimast.KindIdentifier || node.Parent == nil || shimast.IsPartOfTypeNode(node) {
		return false
	}
	switch node.Parent.Kind {
	case shimast.KindPropertyAccessExpression:
		if hookJSXMember(node.Parent) {
			return node.Parent.AsPropertyAccessExpression().Expression == node
		}
	case shimast.KindShorthandPropertyAssignment, shimast.KindTypeOfExpression:
		return true
	case shimast.KindJsxOpeningElement, shimast.KindJsxSelfClosingElement:
		name := identifierText(node)
		return name != "" && name[0] >= 'A' && name[0] <= 'Z'
	}
	return isDomGlobalsReference(node)
}

func (h *hookAnalysis) localDeclaration(node *shimast.Node) *shimast.Node {
	var symbol *shimast.Symbol
	if node.Parent != nil && node.Parent.Kind == shimast.KindShorthandPropertyAssignment {
		symbol = h.ctx.Checker.GetShorthandAssignmentValueSymbol(node.Parent)
	} else {
		symbol = h.ctx.Checker.GetSymbolAtLocation(node)
	}
	if symbol != nil {
		for _, decl := range symbolDeclarations(h.ctx.Checker.GetMergedSymbol(symbol).Declarations) {
			if decl != h.scope && hookInside(decl, h.scope) {
				return decl
			}
		}
	}
	return nil
}

// A local callback read from a prop or returned by another hook has a
// binding we can depend on, even when its function body is unavailable.
func hookVariableCallback(decl *shimast.Node) bool {
	if decl.Kind == shimast.KindVariableDeclaration {
		return hookFunction(decl) == nil
	}
	if decl.Kind != shimast.KindBindingElement {
		return false
	}
	for owner := decl.Parent; owner != nil; owner = owner.Parent {
		switch owner.Kind {
		case shimast.KindVariableDeclaration:
			return true
		case shimast.KindParameter:
			return false
		}
	}
	return false
}

func hookFunction(decl *shimast.Node) *shimast.Node {
	if decl.Kind == shimast.KindVariableDeclaration {
		return wpAsFunctionLike(wpUnwrapValue(decl.AsVariableDeclaration().Initializer))
	}
	return wpAsFunctionLike(decl)
}

func (h *hookAnalysis) isStable(decl *shimast.Node) bool {
	if stable, ok := h.stable[decl]; ok {
		return stable
	}
	h.stable[decl] = false
	stable := h.stableBinding(decl)
	h.stable[decl] = stable
	return stable
}

// Only a direct second binding is a setter. A rest array is allocated
// again at each render even if the setter inside it stays stable.
func hookTupleBinding(decl *shimast.Node) string {
	if decl.Kind != shimast.KindBindingElement || decl.AsBindingElement().DotDotDotToken != nil || decl.AsBindingElement().Initializer != nil {
		return ""
	}
	pattern := decl.Parent
	if pattern == nil || pattern.Kind != shimast.KindArrayBindingPattern || pattern.Parent == nil || pattern.Parent.Kind != shimast.KindVariableDeclaration {
		return ""
	}
	elements := pattern.Elements()
	if len(elements) < 2 || elements[1] != decl {
		return ""
	}
	call := wpAsCallExpression(wpUnwrapValue(pattern.Parent.AsVariableDeclaration().Initializer))
	if call == nil {
		return ""
	}
	// Reading the optional pending flag does not change dispatch identity.
	hook := hookInitializer(call.Expression)
	if len(elements) == 2 || (len(elements) == 3 && hook == "useActionState") {
		return hook
	}
	return ""
}

// Walk outward through destructuring targets, but not through property reads
// or index expressions. Only assignments to the same symbol invalidate it.
func hookWrite(node *shimast.Node) bool {
	for parent := node.Parent; parent != nil; parent = parent.Parent {
		switch parent.Kind {
		case shimast.KindBinaryExpression:
			binary := parent.AsBinaryExpression()
			return binary.Left == node && binary.OperatorToken != nil && wpIsAssignmentOperator(binary.OperatorToken.Kind)
		case shimast.KindPrefixUnaryExpression:
			op := parent.AsPrefixUnaryExpression().Operator
			return op == shimast.KindPlusPlusToken || op == shimast.KindMinusMinusToken
		case shimast.KindPostfixUnaryExpression:
			return true
		case shimast.KindForInStatement, shimast.KindForOfStatement:
			return parent.Initializer() == node
		case shimast.KindPropertyAssignment:
			if parent.AsPropertyAssignment().Initializer != node {
				return false
			}
		case shimast.KindShorthandPropertyAssignment:
			if parent.Name() != node {
				return false
			}
		case shimast.KindArrayLiteralExpression, shimast.KindObjectLiteralExpression,
			shimast.KindSpreadElement, shimast.KindSpreadAssignment:
		default:
			if !wpIsValueWrapper(parent) {
				return false
			}
		}
		node = parent
	}
	return false
}

// The initializer only describes the callback while its binding is unchanged.
// Resolve write targets once, by declaration, so a shadowed name is harmless.
func (h *hookAnalysis) isReassigned(decl *shimast.Node) bool {
	if decl.Kind == shimast.KindVariableDeclaration && shimast.IsConst(decl) {
		return false
	}
	if h.written == nil {
		h.written = make(map[*shimast.Node]bool)
		walkAllNodes(h.scope, func(id *shimast.Node) {
			if id.Kind == shimast.KindIdentifier && hookWrite(id) {
				if target := h.localDeclaration(id); target != nil {
					h.written[target] = true
				}
			}
		})
	}
	return h.written[decl]
}

func (h *hookAnalysis) stableBinding(decl *shimast.Node) bool {
	switch hookTupleBinding(decl) {
	case "useState", "useActionState", "useReducer", "useTransition":
		return shimast.IsConst(decl.Parent.Parent) || !h.isReassigned(decl)
	}
	if decl.Kind == shimast.KindVariableDeclaration {
		value := wpUnwrapValue(decl.AsVariableDeclaration().Initializer)
		if value == nil {
			return false
		}
		switch value.Kind {
		case shimast.KindStringLiteral, shimast.KindNumericLiteral, shimast.KindNullKeyword:
			return shimast.IsConst(decl)
		case shimast.KindCallExpression:
			switch hookInitializer(value.AsCallExpression().Expression) {
			case "useRef", "useEffectEvent":
				return !h.isReassigned(decl)
			}
		}
	}
	fn := hookFunction(decl)
	if fn == nil || h.isReassigned(decl) {
		return false
	}
	captured := false
	walkAllNodes(fn, func(id *shimast.Node) {
		if captured || !hookReference(id) {
			return
		}
		other := h.localDeclaration(id)
		if other != nil && other != decl && !hookInside(other, fn) && !h.isStable(other) {
			captured = true
		}
	})
	return !captured
}

func hookInitializer(expr *shimast.Node) string {
	if expr.Kind == shimast.KindPropertyAccessExpression && identifierText(expr.AsPropertyAccessExpression().Expression) != "React" {
		return ""
	}
	return calleeName(expr)
}

func hookOuterValue(node *shimast.Node) *shimast.Node {
	for wpIsValueWrapper(node.Parent) {
		node = node.Parent
	}
	return node
}

func hookCapturePath(node *shimast.Node) (string, string) {
	path := identifierText(node)
	display := path
	parent := hookOuterValue(node).Parent
	for parent != nil && parent.Kind == shimast.KindPropertyAccessExpression {
		access := parent.AsPropertyAccessExpression()
		key := identifierText(access.Name())
		if key == "" || key == "current" || hookJSXMember(parent) {
			break
		}
		// A method call or assignment depends on the receiver, even
		// when the method or assignment target has a type assertion.
		outer := hookOuterValue(parent)
		if next := outer.Parent; next != nil {
			if call := wpAsCallExpression(next); call != nil && call.Expression == outer {
				break
			}
			if next.Kind == shimast.KindBinaryExpression {
				binary := next.AsBinaryExpression()
				if binary.Left == outer && wpIsAssignmentOperator(binary.OperatorToken.Kind) {
					break
				}
			}
		}
		path += "." + key
		if access.QuestionDotToken != nil {
			display += "?"
		}
		display += "." + key
		parent = outer.Parent
	}
	return path, display
}

// Type assertions disappear before React compares dependency values.
// Keep calls, arithmetic and other computations visible to the checker.
func hookDependencyPath(node *shimast.Node) (string, *shimast.Node) {
	node = wpUnwrapValue(node)
	suffix := ""
	for node != nil && node.Kind == shimast.KindPropertyAccessExpression {
		access := node.AsPropertyAccessExpression()
		suffix = "." + identifierText(access.Name()) + suffix
		node = wpUnwrapValue(access.Expression)
	}
	if identifierText(node) == "" {
		return "", nil
	}
	return identifierText(node) + suffix, node
}

func hookPrefixes(path string) []string {
	prefixes := []string{}
	for i, c := range path {
		if c == '.' {
			prefixes = append(prefixes, path[:i])
		}
	}
	return append(prefixes, path)
}

func (h *hookAnalysis) checkConstruction(dependency, deps *shimast.Node) {
	decl := h.localDeclaration(dependency)
	if decl == nil {
		return
	}
	value := decl
	if decl.Kind == shimast.KindVariableDeclaration {
		value = wpUnwrapValue(decl.AsVariableDeclaration().Initializer)
		if value == nil {
			return
		}
	}
	kind, memo, operation := "", "useMemo", "initialization"
	switch value.Kind {
	case shimast.KindFunctionExpression, shimast.KindArrowFunction, shimast.KindFunctionDeclaration:
		if h.isReassigned(decl) {
			return
		}
		kind, memo, operation = "function", "useCallback", "definition"
	case shimast.KindObjectLiteralExpression:
		kind = "object"
	case shimast.KindArrayLiteralExpression:
		kind = "array"
	case shimast.KindNewExpression:
		kind = "object construction"
	case shimast.KindRegularExpressionLiteral:
		kind = "regular expression"
	case shimast.KindJsxSelfClosingElement, shimast.KindJsxElement:
		kind = "JSX element"
	default:
		return
	}
	if start, _, ok := sourceNodeRange(h.ctx.File, deps); ok {
		line := strconv.Itoa(1 + strings.Count(h.ctx.File.Text()[:start], "\n"))
		name := identifierText(dependency)
		h.ctx.Report(decl, "The '"+name+"' "+kind+" makes the dependencies of "+strings.TrimPrefix(h.name, "React Hook ")+" Hook (at line "+line+") change on every render. Wrap the "+operation+" of '"+name+"' in its own "+memo+"() Hook.")
	}
}

func hookJSXMember(node *shimast.Node) bool {
	for node.Parent != nil && node.Parent.Kind == shimast.KindPropertyAccessExpression {
		node = node.Parent
	}
	return node.Parent != nil && domGlobalsIsJsxTagName(node)
}

// Reading ref.current again on cleanup can target a different DOM node. A
// write to this exact binding indicates a ref that the author manages.
func (h *hookAnalysis) checkCleanup(callback *shimast.Node) {
	reads := map[*shimast.Node]*shimast.Node{}
	walkAllNodes(callback, func(node *shimast.Node) {
		root := hookRefObject(node)
		if root == nil {
			return
		}
		for fn := closestFunctionNode(node); fn != nil && fn != callback; fn = closestFunctionNode(fn) {
			if fn.Parent != nil && fn.Parent.Kind == shimast.KindReturnStatement && closestFunctionNode(fn) == callback {
				if decl := h.localDeclaration(root); decl != nil && !hookInside(decl, callback) {
					reads[decl] = node
				}
				return
			}
		}
	})
	if len(reads) == 0 {
		return
	}
	walkAllNodes(h.scope, func(node *shimast.Node) {
		if node.Kind != shimast.KindBinaryExpression {
			return
		}
		binary := node.AsBinaryExpression()
		if binary.OperatorToken == nil || !wpIsAssignmentOperator(binary.OperatorToken.Kind) {
			return
		}
		if obj := hookRefObject(binary.Left); obj != nil {
			delete(reads, h.localDeclaration(obj))
		}
	})
	for _, node := range reads {
		name := identifierText(hookRefObject(node)) + ".current"
		h.ctx.Report(node.AsPropertyAccessExpression().Name(), "The ref value '"+name+"' will likely have changed by the time this effect cleanup function runs. Copy '"+name+"' to a variable inside the effect and use that variable in the cleanup function.")
	}
}

func hookRefObject(node *shimast.Node) *shimast.Node {
	if node == nil || node.Kind != shimast.KindPropertyAccessExpression {
		return nil
	}
	prop := node.AsPropertyAccessExpression()
	if identifierText(prop.Name()) != "current" || identifierText(prop.Expression) == "" {
		return nil
	}
	return prop.Expression
}
