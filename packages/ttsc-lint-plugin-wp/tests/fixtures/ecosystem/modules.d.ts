declare module '@wordpress/data' {
  export const store: { name: string };
  type Selector = (source: typeof store) => { getPost(id: number): string };
  export function useSelect<T>(fn: (select: Selector) => T, deps?: readonly unknown[]): T;
  export function useSelect(source: typeof store): void;
  export const useSuspenseSelect: typeof useSelect;
}

declare module '@wordpress/element' {
  export function useEffect(fn: () => void, deps?: readonly unknown[]): void;
  export function useCallback<T>(fn: () => T, deps: readonly unknown[]): () => T;
  export function useMemo<T>(fn: () => T, deps?: readonly unknown[]): T;
  export function useRef(value: number): { current: number };
  export function useActionState(fn: (previous: number) => number, initial: number): [number, () => void, boolean];
  export function useState(value: number): [number, (value: number) => void];
  export function useReducer(reducer: (state: number) => number, initial: number): [number, () => void];
  export function useTransition(): [boolean, (callback: () => void) => void];
}

declare namespace JSX {
  interface IntrinsicElements {
    [tag: string]: Record<string, unknown>;
  }
}

declare module '@wordpress/ui' {
  export const Link: (props: Record<string, unknown>) => null;
  export const Button: typeof Link;
}
