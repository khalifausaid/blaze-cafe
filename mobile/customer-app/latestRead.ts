// One channel per resource. Superseded requests cannot update a newer screen.
export function latestRead(timeoutMs = 4000) {
  let pending: AbortController | undefined;

  function cancel() {
    const previous = pending;
    pending = undefined;
    previous?.abort();
  }

  async function run<T>(
    read: (signal: AbortSignal) => Promise<T>,
    accept: (result: T) => void,
    failed: () => void,
  ) {
    cancel();
    const current = new AbortController();
    pending = current;
    const timer = setTimeout(() => {
      if (pending !== current) return;
      cancel();
      failed();
    }, timeoutMs);
    try {
      const result = await read(current.signal);
      if (pending === current) accept(result);
    } catch {
      if (pending === current) failed();
    } finally {
      clearTimeout(timer);
      if (pending === current) pending = undefined;
    }
  }

  return { run, cancel };
}
