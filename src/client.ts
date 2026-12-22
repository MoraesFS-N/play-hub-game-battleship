import type { Match } from './match';
export class RevisionConflict extends Error {}
export class SessionEnded extends Error {}

export function gameClient(base: string, ticket: string, stop: (reason: string) => void) {
  let csrf: Promise<Record<string, string>> | undefined;
  let ended: SessionEnded | undefined;
  function end(message: string): never {
    if (!ended) {
      ended = new SessionEnded(message);
      stop(message);
    }
    throw ended;
  }
  async function headers() {
    const response = await fetch('/api/auth/csrf', { credentials: 'same-origin', cache: 'no-store' });
    if (response.status === 401) end('Sua sessão expirou. Entre novamente.');
    if (!response.ok) throw new Error('Não foi possível iniciar a jogada.');
    const { headerName, token } = await response.json();
    return { [headerName]: token, 'Content-Type': 'application/json' };
  }
  return async function request<T = Match>(path: string, body?: unknown): Promise<T> {
    if (ended) throw ended;
    const auth =
      body === undefined
        ? {}
        : await (csrf ??= headers().catch((error) => {
            csrf = undefined;
            throw error;
          }));
    if (ended) throw ended;
    const response = await fetch(base + path, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { ...auth, ...(ticket ? { 'X-Game-Ticket': ticket } : {}) },
      ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
    });
    if (response.status === 409) throw new RevisionConflict('A partida mudou. Atualizando o tabuleiro.');
    if (response.status === 404 && path !== '/socket-ticket') end('A partida foi encerrada. Volte à sala.');
    if (response.status === 401 || response.status === 403)
      end(
        base.includes('/practice/')
          ? 'Treino expirado. Volte ao catálogo.'
          : 'Acesso expirado. Volte à sala e entre novamente.',
      );
    if (!response.ok) throw new Error('Não foi possível concluir a jogada. Tente novamente.');
    return response.json() as Promise<T>;
  };
}
