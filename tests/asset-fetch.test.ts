import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fetchAssetBuffer } from '../src/asset-fetch.ts';

const realFetch = globalThis.fetch;

/** Serves `chunks` with `gapMs` between them, then stays silent when `stall` is set. */
function serve(chunks: number[][], gapMs: number, stall = false, status = 200) {
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        init?.signal?.addEventListener('abort', () => controller.error(new Error('aborted')));
        for (const chunk of chunks) {
          await new Promise(resolve => setTimeout(resolve, gapMs));
          controller.enqueue(new Uint8Array(chunk));
        }
        if (!stall) controller.close();
      },
    });
    return new Response(body, { status });
  }) as typeof fetch;
}

test('a slow but steady asset download outlives the stall limit and arrives whole', async () => {
  serve([[1, 2], [3], [4, 5, 6], [7], [8]], 40);
  try {
    const started = performance.now();
    const buffer = await fetchAssetBuffer('model.glb', 120);
    assert.ok(performance.now() - started > 120, 'the download should take longer than the stall limit');
    assert.deepEqual([...new Uint8Array(buffer)], [1, 2, 3, 4, 5, 6, 7, 8]);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('a download that goes silent is abandoned so the fallback model can take over', async () => {
  serve([[1]], 1, true);
  try {
    await assert.rejects(fetchAssetBuffer('model.glb', 60));
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('a missing asset is reported with its status', async () => {
  serve([], 0, false, 404);
  try {
    await assert.rejects(fetchAssetBuffer('model.glb', 60), /HTTP 404/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('the menu waits for the shrine gate only when the shrine is the saved arena', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  assert.match(main, /selectedMap === 'shrine' \? \[pilotV5Assets\.preload\(\)\] : \[\]/);
  assert.match(main, /await loader\.complete\(\);\s+if \(view instanceof GameRenderer\) void pilotV5Assets\.preload\(\)\.then\(upgradeShrineGate\)/);
});
