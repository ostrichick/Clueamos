import { describe, expect, it } from 'vitest';
import { isAFKBlocked, type AFKBlockState } from './useAFKMonitor';

function state(overrides: Partial<AFKBlockState> = {}): AFKBlockState {
  return {
    gamePhase: 'PLAYING_ROLL',
    hasDisprovePrompt: false,
    hasTurnReview: false,
    hasActiveVisual: false,
    hasPrivateClue: false,
    isRollingDice: false,
    ...overrides,
  };
}

describe('isAFKBlocked', () => {
  it('runs on a normal acting turn', () => {
    expect(isAFKBlocked(state())).toBe(false);
  });

  it('pauses for the asker waiting on a disproof', () => {
    expect(isAFKBlocked(state({ gamePhase: 'WAITING_DISPROVE' }))).toBe(true);
  });

  it('watches the disprover even while the asking visual is open', () => {
    expect(isAFKBlocked(state({
      gamePhase: 'WAITING_DISPROVE',
      hasDisprovePrompt: true,
      hasActiveVisual: true,
      visualPhase: 'asking',
    }))).toBe(false);
  });

  it('pauses for an asking visual when there is no disprove prompt', () => {
    expect(isAFKBlocked(state({ hasActiveVisual: true, visualPhase: 'asking' }))).toBe(true);
  });

  it('pauses for a private clue, turn review, or dice animation', () => {
    expect(isAFKBlocked(state({ hasPrivateClue: true }))).toBe(true);
    expect(isAFKBlocked(state({ hasTurnReview: true }))).toBe(true);
    expect(isAFKBlocked(state({ isRollingDice: true }))).toBe(true);
  });
});
