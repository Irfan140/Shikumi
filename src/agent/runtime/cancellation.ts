// Providers and third-party tools may take time to acknowledge an abort.
// Stop waiting immediately, and keep a rejection handler on their pending work.
export function interruptible<T>(
  work: Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  if (!signal) return work;
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
    work
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  });
}

export async function* interruptibleStream<T>(
  source: AsyncIterable<T>,
  signal?: AbortSignal,
) {
  const iterator = source[Symbol.asyncIterator]();
  try {
    while (true) {
      signal?.throwIfAborted();
      const next = await interruptible(iterator.next(), signal);
      if (next.done) return;
      yield next.value;
    }
  } finally {
    const closed = iterator.return?.();
    if (signal?.aborted) closed?.catch(() => {});
    else await closed;
  }
}
