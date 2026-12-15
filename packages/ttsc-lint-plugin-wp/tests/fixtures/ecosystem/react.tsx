declare const React: { Component: new () => object; PureComponent: new () => object };
declare const Component: typeof React.Component;
declare const PureComponent: typeof React.PureComponent;
declare const Other: typeof React;
declare const createReactClass: (spec: object) => object;
declare const Control: (props: Record<string, unknown>) => null;
declare const ui: { Control: typeof Control };

export class Missing extends Component {
  render() {
    const nested = () => { return null; };
    nested();
  }
}
export class Empty extends React.PureComponent {
  render = () => {};
}
export const Expression = class extends React.Component {
  render() { function nested() { return null; } nested(); }
};
export const Classic = createReactClass({ render: function () {} });
export class Present extends PureComponent {
  render = () => <div />;
}
export class Conditional extends Component {
  render() { if (Math.random()) return null; return <span />; }
}
export class Unrelated extends Other.Component { render() {} }
export const helpers = { render() {} };

export function TypedProperties(props: Record<string, unknown>) {
  return (
    <>
      <Control class="custom" />
      <ui.Control customLabel="yes" />
      <div {...props} data-wp-bind--hidden="context.hide" aria-label="Ready" />
      <svg><path strokeWidth={2} /></svg>
      <div aria-foo="unknown" data-xml-id="bad" />
    </>
  );
}

declare const ReactDOM: { render: (child: unknown, node: unknown) => void };
export function mountLegacyEditor(child: unknown, node: unknown) {
  ReactDOM.render(child, node);
}

export class OldInspector extends React.Component {
  componentWillMount() {}
  componentWillReceiveProps() {}
  componentWillUpdate() {}
  render() { return null; }
}

export class NewInspector extends React.Component {
  componentDidMount() {}
  componentDidUpdate() {}
  render() { return null; }
}

// Grouped superclasses and namespaces still identify the same component.
export class GroupedInspector extends ((React.Component)) {
  componentWillMount() {}
  render() {}
}
export class GroupedReact extends (React).PureComponent {
  componentWillReceiveProps() {}
  render() {}
}
export class GroupedOther extends (Other.Component) {
  componentWillMount() {}
  render() {}
}
