import type { GameState, LogEntry } from '@/engine/types';

/** Strip a private shown card unless the guest was the asker or responder. */
export function redactLogForGuest(log: LogEntry): LogEntry {
  if (!log.metadata?.shownCardId) return log;
  // The guest may see the exact card only when they were the asker or the
  // responder. Other players (including AI-only exchanges) must stay private.
  const guestInvolved =
    log.metadata.askerId === 'p2' || log.metadata.responderId === 'p2';
  if (guestInvolved) return log;
  const { shownCardId: _privateCard, ...publicMetadata } = log.metadata;
  void _privateCard;
  return { ...log, metadata: publicMetadata };
}

/** State delivered to player 2. The host retains the complete case file. */
export function guestView(state: GameState): GameState {
  const finished = state.phase === 'GAME_OVER';
  return {
    ...state,
    solution: finished ? state.solution : { suspectId: '', locationId: '', weaponId: '' },
    seed: undefined,
    rngCounter: undefined,
    players: state.players.map(player => ({
      ...player,
      hand: player.roleType === 'p2' ? player.hand : [],
    })),
    logs: state.logs.map(redactLogForGuest),
  };
}
