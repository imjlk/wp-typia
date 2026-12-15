import {
  render as renderBlock,
  hydrate,
  unmountComponentAtNode as unmount,
} from 'react-dom';
import { PropTypes, createClass } from 'react';
import { render as renderElement } from '@wordpress/element';
import * as React from 'react';
import ReactDOM from 'react-dom';

const { hydrate: reuse, render: paint, ...others } = ReactDOM;
const { createClass: old } = require('react');
const { render: paintAgain } = require('react-dom');
const { renderToNodeStream: stream } = require('react-dom/server');
const { render: factory } = choose('react-dom');
const { ['render']: subscript } = ReactDOM;
// prettier-ignore
const { 'render': str } = ReactDOM;

ReactDOM.render(null, node);
ReactDOM.hydrate(null, node);
ReactDOM.unmountComponentAtNode(node);
ReactDOM['render'](child);
ReactDOM?.render(child);
// The reference rule uses the source text of member expressions.
// prettier-ignore
ReactDOM . render(child);
React.PropTypes.component;
React.addons.LinkedStateMixin;
ReactDOMServer.renderToNodeStream(card);

export class Banner extends React.Component {
  componentWillMount() {
    this.transferPropsTo(null);
  }
  componentWillReceiveProps = function (next) {
    useIt(next);
  };
  static componentWillUpdate() {}
  get componentWillUpdate() {
    return 1;
  }
  render() {
    return null;
  }
}
export class Child extends Component {
  componentWillUpdate() {}
}
export class Other {
  componentWillMount() {}
}
export const card = createReactClass({
  componentWillReceiveProps() {},
  render() {
    return null;
  },
});
export const another = React.createClass({
  componentWillUpdate() {},
  render() {
    return null;
  },
});
export const unused = { componentWillMount() {} };
export class Pure extends React.PureComponent {
  componentWillUpdate() {}
}
export class Alias extends Other.Component {
  componentWillMount() {}
}

const { render: dynamicPackage } = require(`react-dom`);
const { printDOM } = Perf;
ReactDOM.createRoot(node);
renderElement(null, node);
const product = <React.DOM.button />;
const safe = { componentWillUpdate() {} };
const current = createReactClass({
  componentDidMount() {},
  render() {
    return null;
  },
});
const modern = React.createElement('p');
const newRoot = { render: () => {} };
newRoot.render();

// Preserve these groups to exercise the native parser's extra AST nodes.
// prettier-ignore
export const grouped = ((createReactClass))(({
  componentWillMount() {},
  render() {},
}));
// prettier-ignore
export const groupedArgument = createReactClass(({
  componentWillUpdate() {},
  render() {},
}));
// prettier-ignore
export const unrelated = other(({
  componentWillMount() {},
  render() {},
}));
