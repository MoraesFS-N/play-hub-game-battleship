import { it, expect, vi, afterEach } from 'vitest';
import { gameClient, RevisionConflict, SessionEnded } from './client';

afterEach(() => {
  vi.unstubAllGlobals();
});
it('compartilha CSRF entre operações simultâneas e preserva o ticket', async () => {
  const fetch = vi.fn(async (url: string, options: RequestInit) => {
    if (url.endsWith('/csrf')) return Response.json({ headerName: 'X-CSRF', token: 'abc' });
    expect(options.headers).toMatchObject({ 'X-CSRF': 'abc', 'X-Game-Ticket': 'ticket' });
    return Response.json({});
  });
  vi.stubGlobal('fetch', fetch);
  const request = gameClient('/game/id', 'ticket', vi.fn());
  await Promise.all([request('/commands', {}), request('/socket-ticket', {})]);
  expect(fetch).toHaveBeenCalledTimes(3);
});
it('permite ressincronizar conflitos e encerra uma única vez após remoção', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 409 }))
    .mockResolvedValue(new Response(null, { status: 404 }));
  vi.stubGlobal('fetch', fetch);
  const stop = vi.fn(),
    request = gameClient('/game/id', 'ticket', stop);
  await expect(request('')).rejects.toThrow(RevisionConflict);
  await expect(request('')).rejects.toThrow(SessionEnded);
  await expect(request('')).rejects.toThrow(SessionEnded);
  expect(stop).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledTimes(2);
});
