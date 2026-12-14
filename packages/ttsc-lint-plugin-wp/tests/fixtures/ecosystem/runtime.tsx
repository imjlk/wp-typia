import { useSelect } from '@wordpress/data';
import { useActionState, useEffect, useReducer, useRef, useTransition } from '@wordpress/element';

export function useTypedPost(postId?: number, row?: { postId: number }) {
  useSelect(() => postId, [postId!]);
  useSelect(() => row!.postId, [row!.postId]);
  useSelect(() => postId, [postId as number]);
  useSelect(() => row!.postId, []);
  useSelect(() => postId, [postId satisfies number | undefined]);
}

function increment(count: number) { return count + 1; }

export function useSubmit() {
  const [state, submit, pending] = useActionState(increment, 0);
  useEffect(() => { submit(); }, []);
  return { state, pending };
}

export function Controls({ activate }: { activate: () => void }) {
  return (
    <>
      <a href={undefined} onClick={activate} aria-checked="true">Optional</a>
      <area href={undefined as undefined} onClick={activate} alt="Map" />
      <video controls={false} onClick={activate} />
      <audio onClick={activate} />
      <video controls={undefined} onClick={activate} />
      <audio controls={false as const} onClick={activate} />
    </>
  );
}

export function useCallbacks(callback: () => void) {
  useEffect(callback, [callback!]);
  useEffect(callback, [callback as () => void]);
  useEffect(callback, [callback satisfies () => void]);
  let publish = () => {};
  publish = callback;
  useEffect(() => { publish(); }, []);
  useEffect(publish, []);
  useEffect(publish, [publish]);
}

export function useChangedBindings(callback: () => void, replacement: { current: number }) {
  useEffect(callback, undefined as undefined);
  let ref = useRef(0);
  ref = replacement;
  useEffect(() => { void ref.current; }, []);
  let [, start] = useTransition();
  start = callback;
  useEffect(() => { start(callback); }, [callback]);
  let [, dispatch] = useReducer((state: number) => state, 0);
  [dispatch] = [callback];
  useEffect(() => { dispatch(); }, []);
}
