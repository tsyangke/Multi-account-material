/** 平台列表类接口在写操作后可能存在短暂最终一致延迟 */
export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function pollUntil<T>(
  fetcher: () => Promise<T>,
  isSettled: (value: T) => boolean,
  opts: { maxAttempts?: number; delaysMs?: number[] } = {},
): Promise<{ value: T; settled: boolean }> {
  const maxAttempts = opts.maxAttempts ?? 4;
  const delays = opts.delaysMs ?? [0, 600, 1200, 2000];

  let last: T | null = null;
  for (let i = 0; i < maxAttempts; i++) {
    if (i > 0) await sleep(delays[Math.min(i, delays.length - 1)] ?? 1000);
    last = await fetcher();
    if (isSettled(last)) return { value: last, settled: true };
  }
  return { value: last as T, settled: false };
}
