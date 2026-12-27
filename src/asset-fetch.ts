/** How long a model download may receive no data before it counts as stuck. */
export const ASSET_STALL_MS = 30000;

/**
 * Downloads a binary asset and gives up only when no data arrives for `stallMs`.
 * A fixed total deadline aborts healthy downloads on slow connections, which
 * silently swaps the real models for their procedural fallbacks.
 */
export async function fetchAssetBuffer(url: string, stallMs = ASSET_STALL_MS): Promise<ArrayBuffer> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const watch = () => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(), stallMs);
  };
  watch();
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`${url} HTTP ${response.status}`);
    if (!response.body) return await response.arrayBuffer();
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      watch();
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.byteLength;
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return bytes.buffer;
  } finally {
    clearTimeout(timer);
  }
}
