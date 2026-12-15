import { createResource, createSignal, onCleanup, onMount } from 'solid-js';

export function createNow(interval = 1000) {
  const [now, setNow] = createSignal(Date.now());

  onMount(() => {
    const timer = window.setInterval(() => setNow(Date.now()), interval);
    onCleanup(() => window.clearInterval(timer));
  });

  return now;
}

export function createPolled<T, K>(
  source: () => K,
  fetcher: (key: K) => Promise<T>,
  interval: number,
) {
  const [tick, setTick] = createSignal(0);
  const [data] = createResource(
    () => ({ key: source(), tick: tick() }),
    async ({ key }) => ({ key, value: await fetcher(key) }),
  );

  const current = () => {
    const entry = data.latest;
    return entry && entry.key === source() ? entry.value : undefined;
  };

  const refresh = () => setTick((value) => value + 1);

  onMount(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    const timer = window.setInterval(refreshIfVisible, interval);
    document.addEventListener('visibilitychange', refreshIfVisible);

    onCleanup(() => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    });
  });

  return { data, current, refresh };
}
