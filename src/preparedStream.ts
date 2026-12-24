// A feed preview and player can join the same request before it fails.
// Recheck the cache after awaiting it so only one caller starts a retry.
export type Prepared<T> = { expires: number; stream: Promise<T> };
export async function resolveStream<T extends object>(
  find: () => Prepared<T> | undefined,
  request: () => Prepared<T>,
) {
  const hit = find();
  if (hit) {
    try {
      const stream = await hit.stream;
      if (hit.expires > Date.now()) return { ...stream, prepared: true };
    } catch {
      /* Retry a failed preload on demand. */
    }
  }
  const replacement = hit && find();
  const entry = replacement && replacement !== hit ? replacement : request();
  return { ...(await entry.stream), prepared: false };
}
