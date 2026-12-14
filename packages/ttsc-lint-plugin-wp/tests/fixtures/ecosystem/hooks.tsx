import { useSelect, useSuspenseSelect, store } from '@wordpress/data';
import { useActionState, useCallback, useEffect, useMemo, useRef, useState } from '@wordpress/element';
import { formatPost } from './helpers';

type Attributes = { postId: number; title: string };

export function useMissing(postId: number, attributes: Attributes) {
  useSelect((select) => select(store).getPost(postId), []);
  useSuspenseSelect(() => attributes.postId, []);
  useEffect(() => { void postId; }, []);
  useCallback(() => ({ postId }), []);
  useMemo(() => attributes.title.toLowerCase(), []);
}

export function useStableImport(postId: number, attributes: Attributes) {
  const [value, setValue] = useState(0);
  const ref = useRef(0);
  const key = 'post';
  const prefix = () => key + ref.current;
  useEffect(() => { setValue(postId); }, [postId]);
  useEffect(() => { void formatPost(postId); }, [postId]);
  useSelect(() => prefix() + value, [value]);
  useSelect((select) => select(store).getPost(attributes.postId), [attributes]);
  useSuspenseSelect(() => formatPost(attributes.postId), [attributes.postId] as const);
  useSelect(() => attributes.title, [attributes.title]);
  useSelect(() => postId);
  useSelect(store);
}

export function useNested(postId: number, { title }: Attributes) {
  useSelect(() => [1].map(() => ({ title, postId })), []);
  useSelect(() => [1].map((postId) => ({ postId })), []);
  useSelect(() => {
    const title = 'nested';
    const local: typeof postId = 0;
    return { title, local };
  }, []);
  const read = () => postId;
  useSuspenseSelect(read, []);
  useSelect(() => read(), [read]);
  useSelect(() => title, [title, title]);
  useSelect(() => postId, [postId, title]);
  useEffect(() => { void postId; }, [postId, title]);
}

export function useCases(attributes: Attributes, postId: number, deps: number[]) {
  useSelect(() => attributes?.postId, []);
  useSelect(() => attributes?.postId, [attributes.postId]);
  useSuspenseSelect(() => postId, [ ...deps ]);
  useSelect(() => postId, deps);
  useSelect(() => postId, [postId * 2]);
  useMemo(() => postId);
}

export function useUnstable(postId: number) {
  const attributes = { postId };
  const keys = [postId];
  useSelect(() => attributes.postId, [attributes]);
  useEffect(() => { void keys; }, [keys]);
  useSelect(() => postId, [postId, 'postId']);
}

type Ref = { current: { focus: () => void } };

export function useCleanup(ref: Ref, other: Ref) {
  useEffect(() => {
    return () => ref.current.focus();
  }, [ref]);
  useEffect(() => {
    const element = ref.current;
    return () => element.focus();
  }, [ref]);
  useEffect(() => {
    other.current = ref.current;
    return () => other.current.focus();
  }, [ref, other]);
}

export function usePanel(Stack: { Screen: () => null }) {
  useMemo(() => <Stack.Screen />, []);
  useMemo(() => <Stack.Screen />, [Stack]);
}

export function useSuppliedReader(props: { load: () => number }) {
  const { load } = props;
  useCallback(load, []);
  useCallback(load, [load]);
  useSelect(load, []);
  const read = props.load;
  useSelect(read, []);
  useMemo(() => props?.load, [props, props?.load]);
}

export function useEffects(postId: number, onPublish: (id: number) => void) {
  const [count, setCount] = useState(0);
  useEffect(async () => { void postId; });
  useEffect(async () => { void postId; }, [postId]);
  useEffect(() => setCount(count + 1));
  useEffect(() => { if (postId) setCount(postId); }, undefined);
  useEffect(() => { Promise.resolve().then(() => setCount(postId)); });
  useEffect(() => { onPublish(postId); });
  useEffect(() => { setCount(postId); }, [postId]);

  const [, ...rest] = useState(0);
  useEffect(() => { rest[0](1); }, []);
  let [, publish] = useState(0);
  publish = onPublish;
  useEffect(() => { publish(1); }, []);
  let [, update] = useState(0);
  [update] = [onPublish];
  useEffect(() => { update(2); }, []);
  let [, save] = useState(0);
  function other(save: (id: number) => void) { save = onPublish; save(1); }
  other(save);
  useEffect(() => { save(1); }, []);
}

export function useTypedPost(postId: number | undefined, row: Attributes | null) {
  useSelect(() => row!.postId, [row]);
  useSelect(() => postId, [(postId! * 2)!]);
  useSelect(() => postId!, []);
  useSelect(() => postId, [postId]);
}

function increment(count: number) { return count + 1; }

export function useSubmit(other: () => void) {
  const [, dispatch] = useActionState(increment, 0);
  useEffect(() => { dispatch(); }, []);
  const [state, submit, pending] = useActionState(increment, 0);
  useEffect(() => { void state; }, []);
  useEffect(() => { void pending; }, []);
  useEffect(() => { submit(); }, [submit]);
  const [, ...rest] = useActionState(increment, 0);
  useEffect(() => { rest[0](); }, []);
  let [, save, busy] = useActionState(increment, 0);
  (save as typeof other) = other;
  useEffect(() => { save(); }, []);
  const [, set = other] = useState(0);
  useEffect(() => { set(1); }, []);
  return busy;
}

export function useWrappedRead(row: { read?: () => number }) {
  useSelect(() => row!.read!(), [row.read]);
  useSelect(() => row!.read!(), [row]);
}

export function useExplicitCallback(callback: () => void, alternate: () => void, swap: boolean) {
  useEffect(callback, [callback]);
  useEffect(callback, [swap ? callback : alternate]);
  useEffect(callback, []);
  useCallback(callback, [callback]);
}

export function useReassigned(onPublish: () => void) {
  let publish = (() => {}) satisfies (() => void);
  publish = onPublish;
  useEffect(() => { publish(); }, []);
  useEffect(publish, []);
  useEffect(() => { publish(); }, [publish]);

  let unchanged = () => {};
  function shadow(unchanged: () => void) { unchanged = onPublish; unchanged(); }
  shadow(unchanged);
  useEffect(() => { unchanged(); }, []);
  useEffect(unchanged, []);
}
