// Keep invalid DOM property spellings in JavaScript so React type errors
// cannot hide a missing lint diagnostic in a project's unchecked JS.
export function Properties(props) {
  return (
    <>
      <div class="banner" tabindex="1" foo="legacy" />
      <div class="legacy" className="active" />
      <div class="first" classname="second" />
      <input htmlFor="bad" checked={false} />
      <label for="button">Label</label>
      <div checked={true} aria-foo="unknown" data-xml-id="bad" />
      <svg><use xlink:href="#star" stroke-width="2" /></svg>
      <date-picker localTime="yes" />
      <button is="fancy-button" pluginLabel="test" />
      <div {...props} data-wp-bind--hidden="context.hide" aria-label="Ready" />
      <input type="text" readOnly />
      <svg><path strokeWidth={2} /></svg>
    </>
  );
}
