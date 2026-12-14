package wordpress

import (
	"strings"

	shimast "github.com/microsoft/typescript-go/shim/ast"
	"github.com/samchon/ttsc/packages/lint/rule"
)

type accessibilityRule string

const (
	validAnchor        accessibilityRule = "wordpress/anchor-is-valid"
	clickEvents        accessibilityRule = "wordpress/click-events-have-key-events"
	staticInteractions accessibilityRule = "wordpress/no-static-element-interactions"
	supportedARIA      accessibilityRule = "wordpress/role-supports-aria-props"
)

const (
	staticTag byte = iota + 1
	interactiveTag
	structuralTag
)

func init() {
	rule.Register(validAnchor)
	rule.Register(clickEvents)
	rule.Register(staticInteractions)
	rule.Register(supportedARIA)
}

func (r accessibilityRule) Name() string { return string(r) }
func (accessibilityRule) Visits() []shimast.Kind {
	return []shimast.Kind{shimast.KindJsxOpeningElement, shimast.KindJsxSelfClosingElement}
}
func (accessibilityRule) NeedsTypeChecker() bool         { return false }
func (accessibilityRule) VisitsDeclarationFiles() bool   { return false }
func (r accessibilityRule) AcceptsTtscLintOptions() bool { return r == staticInteractions }

type accessibleAttribute struct {
	name    string
	literal string
	dynamic bool
	absent  bool
	isFalse bool // JSX {false} differs from the non-empty string "false".
}

type accessibleProps map[string]accessibleAttribute

// Presence matters even for null handlers in click-events-have-key-events.
// The static interaction and ARIA rules instead ignore nullish values.
func readAccessibleProps(attrs *shimast.Node) accessibleProps {
	props := accessibleProps{}
	for _, child := range wpJsxAttributeList(attrs) {
		if child.Kind != shimast.KindJsxAttribute {
			continue
		}
		attr := child.AsJsxAttribute()
		name := identifierText(attr.Name())
		key := strings.ToLower(name)
		if _, ok := props[key]; ok && key != "href" {
			continue
		}
		prop := accessibleAttribute{name: name}
		expr := attr.Initializer
		if expr != nil && expr.Kind == shimast.KindJsxExpression {
			expr = wpUnwrapValue(expr.AsJsxExpression().Expression)
		}
		switch {
		case expr == nil || expr.Kind == shimast.KindTrueKeyword:
			prop.literal = "true"
			prop.absent = key == "href" // React omits booleans on href.
		case expr.Kind == shimast.KindFalseKeyword:
			prop.literal = "false"
			prop.isFalse = true
			prop.absent = key == "href"
		case expr.Kind == shimast.KindNullKeyword || identifierText(expr) == "undefined":
			prop.absent = true
		default:
			value, literal := stringLiteralText(expr)
			prop.literal = value
			prop.dynamic = !literal
		}
		props[key] = prop
	}
	return props
}

func (props accessibleProps) hasHref() bool {
	href, ok := props["href"]
	return ok && !href.absent
}

// A computed href is a destination whose value we cannot check here.
// Only report missing destinations and demonstrably invalid literals.
func (props accessibleProps) checkAnchor(ctx *rule.Context, node, attrs *shimast.Node) {
	href := props["href"]
	if href.dynamic {
		return
	}
	// A spread may supply a destination only if no later href replaces it.
	list := wpJsxAttributeList(attrs)
	for i := len(list) - 1; i >= 0; i-- {
		attr := list[i]
		if attr.Kind == shimast.KindJsxSpreadAttribute {
			return
		}
		if attr.Kind == shimast.KindJsxAttribute && strings.EqualFold(identifierText(attr.AsJsxAttribute().Name()), "href") {
			break
		}
	}
	missing := !props.hasHref()
	if !missing {
		value := strings.ToLower(strings.TrimSpace(href.literal))
		if value != "" && value != "#" && !strings.HasPrefix(value, "javascript:") {
			return
		}
	}
	if props["onclick"].name != "" {
		ctx.Report(node, "Anchor used as a button. Use a button for actions or supply a navigation target.")
	} else if missing {
		ctx.Report(node, "The href attribute is required for an anchor to be keyboard accessible. Supply a navigation target.")
	} else {
		ctx.Report(node, "The href attribute requires a valid value to be accessible. Supply a navigation target.")
	}
}

func (r accessibilityRule) Check(ctx *rule.Context, node *shimast.Node) {
	tag, attrs := jsxOpeningParts(node)
	name := identifierText(tag)
	if r == validAnchor {
		if name == "a" {
			readAccessibleProps(attrs).checkAnchor(ctx, node, attrs)
		}
		return
	}
	kind := accessibleTags[name]
	// Custom components can declare an explicit ARIA role, but we cannot
	// infer their rendered HTML element or keyboard behavior.
	if (kind == 0 && r != supportedARIA) || attrs == nil || attrs.AsJsxAttributes().Properties == nil || len(attrs.AsJsxAttributes().Properties.Nodes) == 0 {
		return
	}
	props := readAccessibleProps(attrs)
	if r == supportedARIA {
		props.checkRole(ctx, node, name)
		return
	}
	role := props["role"]
	if role.literal == "presentation" || role.literal == "none" || props["aria-hidden"].literal == "true" ||
		(name == "input" && strings.EqualFold(props["type"].literal, "hidden")) {
		return
	}
	// The generated tag table assumes native media controls. Without
	// them, keep the media semantics but require keyboard handling.
	if name == "audio" || name == "video" {
		if controls, ok := props["controls"]; !ok || controls.absent || controls.isFalse {
			kind = structuralTag
		}
	}
	if kind == interactiveTag || ((name == "a" || name == "area") && props.hasHref()) {
		return
	}
	if r == clickEvents {
		if props["onclick"].name != "" && props["onkeydown"].name == "" && props["onkeyup"].name == "" && props["onkeypress"].name == "" {
			ctx.Report(node, "Visible, non-interactive elements with click handlers must have at least one keyboard listener.")
		}
		return
	}
	if kind == structuralTag || (name == "section" && (props["aria-label"].name != "" || props["aria-labelledby"].name != "")) {
		return
	}
	for _, name := range strings.Fields(strings.ToLower(role.literal)) {
		if _, ok := ariaRoleProps[name]; ok {
			return
		}
	}
	var options struct {
		AllowExpressionValues bool
		Handlers              []string
	}
	if ctx.DecodeOptions(&options) != nil {
		ctx.Report(node, "Invalid wordpress/no-static-element-interactions options")
		return
	}
	if role.dynamic && options.AllowExpressionValues {
		return
	}
	if options.Handlers == nil {
		options.Handlers = defaultInteractionHandlers
	}
	for _, handler := range options.Handlers {
		if attr, ok := props[strings.ToLower(handler)]; ok && !attr.absent {
			ctx.Report(node, "Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element.")
			return
		}
	}
}

var defaultInteractionHandlers = []string{
	"onFocus", "onBlur", "onKeyDown", "onKeyPress", "onKeyUp", "onClick", "onContextMenu", "onDblClick", "onDoubleClick", "onDrag", "onDragEnd", "onDragEnter", "onDragExit", "onDragLeave", "onDragOver", "onDragStart", "onDrop", "onMouseDown", "onMouseEnter", "onMouseLeave", "onMouseMove", "onMouseOut", "onMouseOver", "onMouseUp",
}

func (props accessibleProps) checkRole(ctx *rule.Context, node *shimast.Node, tag string) {
	explicit, ok := props["role"]
	role := explicit.literal
	if !ok {
		role = props.implicitRole(tag)
	}
	mask, known := ariaRoleProps[role]
	if !known {
		return
	}
	for _, prop := range props {
		bit := ariaAttributes[prop.name]
		if prop.absent || bit == 0 || bit&mask != 0 {
			continue
		}
		message := "The attribute " + prop.name + " is not supported by the role " + role + "."
		if !ok {
			message += " This role is implicit on the element " + tag + "."
		}
		ctx.Report(node, message)
	}
}

func (props accessibleProps) implicitRole(tag string) string {
	kind := strings.ToLower(props["type"].literal)
	switch tag {
	case "a", "area", "link":
		if props.hasHref() {
			return "link"
		}
	case "menu":
		if kind == "toolbar" {
			return "toolbar"
		}
	case "menuitem":
		switch kind {
		case "command":
			return "menuitem"
		case "checkbox", "radio":
			return "menuitem" + kind
		}
	case "img":
		if alt, ok := props["alt"]; ok && !alt.dynamic && !alt.absent && alt.literal == "" {
			return ""
		}
		if strings.Contains(props["src"].literal, ".svg") {
			return ""
		}
	case "input":
		switch kind {
		case "button", "reset", "image", "submit":
			return "button"
		case "radio", "checkbox":
			return kind
		case "range":
			return "slider"
		}
	}
	return implicitRoles[tag]
}
