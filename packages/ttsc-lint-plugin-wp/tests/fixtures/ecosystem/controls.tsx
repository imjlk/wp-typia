import { Link, Button } from '@wordpress/ui';

export function Controls({ activate, role }: { activate: () => void; role: string }) {
  return (
    <>
      <Link onClick={activate}>Open</Link>
      <Button onClick={activate}>Next</Button>
      <button type="button" onClick={activate}>Save</button>
      <a href="/posts" onClick={activate}>Posts</a>
      <a href={undefined} onClick={activate}>Optional</a>
      <video controls={false} onClick={activate} />
      <audio onClick={activate} />
      <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={50} />
      <div role="slider" tabIndex={0} aria-valuenow={4} />
      <div role="button" tabIndex={0} onClick={activate} onKeyDown={activate} />
      <span aria-hidden="true" onClick={activate} />
      <div role="none" onClick={activate} />
      <div role="presentation" onClick={activate} />
      <div role={role} tabIndex={0} onClick={activate} onKeyUp={activate} />
      <input type="hidden" onClick={activate} />
      <input type="checkbox" aria-checked={false} />
      <div onMouseOver={activate} onFocus={activate} />
      <div role="button" tabIndex={0} aria-checked={undefined} />
      <span onMouseDown={undefined} />
      <section aria-label="Details" onMouseDown={activate} />
      <div onClick={activate} />
      <div onClick={activate} onKeyPress={activate} />
      <div role="button" onClick={activate} />
      <div aria-hidden={false} onClick={activate} />
      <a onClick={activate}>More</a>
      <span onMouseDown={activate} />
      <p onClick={activate}>More</p>
      <button aria-checked={true}>Invalid</button>
      <div role="button" aria-checked="true" />
      <div role="progressbar" aria-pressed="true" />
      <input type="radio" aria-valuemax={10} />
      <Link role="button" aria-checked="false" />
    </>
  );
}
