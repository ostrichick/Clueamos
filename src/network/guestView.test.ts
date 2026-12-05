import { describe, expect, it } from 'vitest';
import { initGame } from '@/engine/engine';
import { guestView } from './guestView';

describe('guestView', () => {
  it('never sends the answer, opponent hands, RNG seed or private card logs during play', () => {
    const game = initGame({ seed: 1337 });
    const cardId = game.players[0].hand[0].id;
    game.logs.push({
      id: 'private', turn: 1, type: 'disprove', timestamp: 1,
      message: 'Card shown', metadata: { responderId: game.players[0].id, shownCardId: cardId },
    });

    const view = guestView(game);
    expect(view.solution).not.toEqual(game.solution);
    expect(view.players[1].hand).toEqual(game.players[1].hand);
    expect(view.players[0].hand).toEqual([]);
    expect(view.players.slice(2).every(p => p.hand.length === 0)).toBe(true);
    expect(view.seed).toBeUndefined();
    expect(view.rngCounter).toBeUndefined();
    expect(view.logs.at(-1)?.metadata?.shownCardId).toBeUndefined();
    expect(JSON.stringify(view.logs)).not.toContain(cardId);
  });

  it('keeps the shown card when the guest asked or responded, but not for other exchanges', () => {
    const game = initGame({ seed: 1337 });
    const cardId = game.players[0].hand[0].id;
    const makeLog = (id: string, askerId: string, responderId: string) => ({
      id, turn: 1, type: 'disprove' as const, timestamp: 1,
      message: 'Card shown',
      metadata: { askerId, responderId, shownCardId: cardId },
    });
    game.logs.push(
      makeLog('guest-asked', 'p2', 'p1'),
      makeLog('guest-responded', 'p1', 'p2'),
      makeLog('others-only', 'p1', 'ai_1'),
    );

    const view = guestView(game);
    expect(view.logs.find(l => l.id === 'guest-asked')?.metadata?.shownCardId).toBe(cardId);
    expect(view.logs.find(l => l.id === 'guest-responded')?.metadata?.shownCardId).toBe(cardId);
    expect(view.logs.find(l => l.id === 'others-only')?.metadata?.shownCardId).toBeUndefined();
  });

  it('reveals the solution only after the match ends', () => {
    const game = initGame({ seed: 1337 });
    expect(guestView({ ...game, phase: 'GAME_OVER' }).solution).toEqual(game.solution);
  });
});
