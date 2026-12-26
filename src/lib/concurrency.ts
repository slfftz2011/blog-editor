/** 受控并发遍历，用于批量调用 GitHub API 时避免触发限流 */
export async function forEachWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  const limit = Math.min(Math.max(concurrency, 1), items.length)
  let cursor = 0
  async function loop() {
    while (cursor < items.length) {
      const item = items[cursor++]
      await worker(item)
    }
  }
  await Promise.all(Array.from({ length: limit }, () => loop()))
}
