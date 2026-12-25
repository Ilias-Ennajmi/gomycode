import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchT } from '@/client/net';

describe('fetchT', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('rejects when the server never answers, so the poll can reschedule', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', (_: unknown, init: RequestInit) =>
      new Promise((_r, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted')))));
    const p = fetchT('/api/state', {}, 8000);
    const caught = p.catch((e: Error) => e.message);
    await vi.advanceTimersByTimeAsync(8001);
    expect(await caught).toBe('aborted');
  });

  it('passes a normal answer through', async () => {
    vi.stubGlobal('fetch', async () => new Response('ok'));
    const res = await fetchT('/x');
    expect(await res.text()).toBe('ok');
  });
});
