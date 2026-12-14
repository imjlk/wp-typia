export function BannerLinks({ attributes, fallback }: { attributes: { buttonUrl?: string }; fallback: string }) {
  const buttonUrl = attributes.buttonUrl ?? '';
  const props = { href: fallback };
  return (
    <>
      {buttonUrl ? <a href={buttonUrl}>Buy</a> : null}
      <a href={attributes.buttonUrl}>Details</a>
      <a href={buttonUrl ? buttonUrl : fallback}>Conditional</a>
      <a href={attributes.buttonUrl || '#'}>Fallback</a>
      <a href={`/posts/${buttonUrl}`}>Post</a>
      <a {...props}>Spread</a>
      <a href="#target">Section</a>
      <a>Missing</a>
      <a href="">Empty</a>
      <a href={'#'}>Placeholder</a>
      <a href="javascript:void(0)">Invalid</a>
      <a href={undefined}>Absent</a>
      <a href={`#`}>Template</a>
    </>
  );
}
