import { useEffect, useState } from "react";
import type { QueryReply } from "../../main/agent-api";

export interface QueryState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
}

/** Runs a read-only query again whenever `deps` change. A late answer to an older request is dropped; the last good data stays while reloading. */
export function useQuery<T>(run: () => Promise<QueryReply<T>>, deps: readonly unknown[]): QueryState<T> {
  const [state, setState] = useState<QueryState<T>>({ data: null, error: null, loading: true });
  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    run().then(
      (r) => {
        if (!live) return;
        setState(r.ok ? { data: r.data, error: null, loading: false } : { data: null, error: r.error, loading: false });
      },
      () => {
        if (live) setState({ data: null, error: "Could not read the data.", loading: false });
      },
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}
