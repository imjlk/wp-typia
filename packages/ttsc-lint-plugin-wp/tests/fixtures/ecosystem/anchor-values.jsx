export function SpreadLinks(props) {
  return (
    <>
      <a {...props} href={undefined}>Cleared</a>
      <a {...props} href="#">Reset</a>
      <a href="#" {...props}>Overridden</a>
      <a href={undefined} {...props}>Possible</a>
      <a href>Shorthand</a>
      <a href={false}>False</a>
      <a href={true}>True</a>
      <a href="false">Literal false</a>
      <a href="true">Literal true</a>
    </>
  );
}
