import { it, expect, vi, afterEach } from 'vitest';
import { followMatch } from './live';
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it('ignora avisos antigos, agrupa revisões e recupera a conexão', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('document', new EventTarget());
  vi.stubGlobal('location', { hostname: 'localhost' });
  class Socket {
    onmessage!: (event: { data: string }) => void;
    onclose!: () => void;
    close() {
      this.onclose();
    }
    send() {}
  }
  let current!: Socket;
  vi.stubGlobal(
    'WebSocket',
    vi.fn(function () {
      return (current = new Socket());
    }),
  );
  let busy = false,
    revision = -1;
  const grant = vi.fn(async () => ({ url: 'ws://localhost/ws/rooms', token: 'ticket' }));
  const refresh = vi.fn(async () => {
    revision++;
  });
  const stop = followMatch(
    grant,
    () => revision,
    () => busy,
    refresh,
    () => {},
  );
  const message = (type: string, revision?: number) =>
    current.onmessage({ data: JSON.stringify({ type, revision }) });
  await vi.advanceTimersByTimeAsync(1);
  message('ready');
  message('revision', 0);
  busy = true;
  message('revision', 1);
  message('revision', 1);
  revision = 1;
  busy = false;
  await vi.advanceTimersByTimeAsync(90);
  expect(refresh).toHaveBeenCalledTimes(1);
  message('revision', 2);
  expect(refresh).toHaveBeenCalledTimes(2);
  current.close();
  await vi.advanceTimersByTimeAsync(1100);
  expect(grant).toHaveBeenCalledTimes(2);
  message('ready');
  expect(refresh).toHaveBeenCalledTimes(3);
  stop();
  expect(vi.getTimerCount()).toBe(0);
});
