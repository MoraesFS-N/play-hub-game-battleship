export type SocketGrant = { url: string; token: string };

export function followMatch(
  grant: () => Promise<SocketGrant>,
  revision: () => number,
  blocked: () => boolean,
  refresh: () => Promise<void>,
  status: (connected: boolean) => void,
) {
  let active = true,
    connected = false,
    attempts = 0;
  let socket: WebSocket | undefined;
  let retry: number | undefined, queued: number | undefined, handshake: number | undefined;
  let pending = -1,
    force = false;
  function update(version?: number) {
    if (!active) return;
    if (version === undefined) force = true;
    else pending = Math.max(pending, version);
    window.clearTimeout(queued);
    if (document.hidden || (!force && pending <= revision())) return;
    if (blocked()) {
      queued = window.setTimeout(() => update(pending), 80);
      return;
    }
    force = false;
    pending = -1;
    void refresh();
  }
  function reconnect() {
    window.clearTimeout(handshake);
    if (!active) return;
    connected = false;
    status(false);
    if (revision() < 0 && !blocked()) update();
    retry = window.setTimeout(connect, Math.min(30000, 1000 * 2 ** Math.min(attempts++, 5)));
  }
  async function connect() {
    try {
      const { url, token } = await grant();
      if (!active) return;
      const endpoint = new URL(url);
      const local = ['localhost', '127.0.0.1'].includes(location.hostname);
      if (
        !token ||
        endpoint.username ||
        endpoint.password ||
        (endpoint.protocol !== 'wss:' && !(local && endpoint.protocol === 'ws:'))
      )
        throw new Error();
      const ws = (socket = new WebSocket(endpoint.href));
      handshake = window.setTimeout(() => ws.close(), 8000);
      ws.onopen = () => ws.send(token);
      ws.onerror = () => ws.close();
      ws.onclose = reconnect;
      ws.onmessage = (event) => {
        if (!active || typeof event.data !== 'string') return;
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (msg?.type === 'ready') {
          window.clearTimeout(handshake);
          connected = true;
          attempts = 0;
          status(true);
          update();
        } else if (msg?.type === 'changed') update();
        else if (msg?.type === 'revision' && Number.isSafeInteger(msg.revision)) update(msg.revision);
      };
    } catch {
      reconnect();
    }
  }
  const initial = window.setTimeout(() => {
    if (revision() < 0 && !blocked()) update();
  }, 1000);
  let ticks = 0;
  const poll = window.setInterval(() => {
    if (!connected || ++ticks >= 12) {
      ticks = 0;
      update();
    }
  }, 2500);
  const resume = () => {
    if (!document.hidden) update();
  };
  document.addEventListener('visibilitychange', resume);
  void connect();
  return () => {
    active = false;
    document.removeEventListener('visibilitychange', resume);
    for (const timer of [initial, retry, queued, handshake]) window.clearTimeout(timer);
    window.clearInterval(poll);
    socket?.close();
  };
}
