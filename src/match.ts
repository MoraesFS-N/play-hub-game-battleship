import type { Livery } from './livery';
import type { Shot } from './tactical';
import type { Ship } from './placement';
export type RevealedShip = { ship: Ship; modelIndex: number };
export type Match = {
  report?: { opponent: Ship[]; shots: (Shot & { mine: boolean })[]; seconds: number | null } | null;
  options?: {
    scene: string;
    turnSeconds: number;
    remainingMs: number | null;
    roundId: string;
    rematch: 'NONE' | 'SENT' | 'RECEIVED';
    livery: Livery;
    opponentLivery: Livery;
  };
  id: string;
  revision: number;
  rules: { boardSize: number; fleet: number[]; rulesVersion?: number };
  state: {
    phase: 'SETUP' | 'IN_PROGRESS' | 'FINISHED';
    yourTurn: boolean;
    winner: boolean;
    fleet: Ship[];
    outgoing: Shot[];
    incoming: Shot[];
    opponentReady: boolean;
    sunkOpponentShips?: RevealedShip[];
    draw?: boolean;
  };
};
