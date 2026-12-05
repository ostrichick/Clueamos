import { describe, expect, it } from 'vitest';
import { initGame } from '@/engine/engine';
import { translations } from '@/i18n/translations';
import { formatLog } from '@/i18n/logFormatter';
import type { LogEntry } from '@/engine/types';

function makeLog(overrides: Partial<LogEntry>): LogEntry {
  return {
    id: 'log_test',
    turn: 1,
    message: 'fallback',
    type: 'event',
    timestamp: 1,
    ...overrides,
  };
}

describe('formatLog', () => {
  const players = initGame({ seed: 11, locale: 'ko' }).players;

  it('renders roll/move/suggestion events in the viewer locale', () => {
    const roll = makeLog({
      metadata: { actorId: players[0].id, kind: 'roll', dice: [2, 3], diceValue: 5, reachableCount: 4 },
    });
    expect(formatLog(roll, translations.ko, players, 'ko')).toContain('주사위');
    expect(formatLog(roll, translations.en, players, 'en')).toContain('rolled');
    expect(formatLog(roll, translations.es, players, 'es')).toContain('tiró');

    const move = makeLog({
      type: 'move',
      metadata: { actorId: players[0].id, roomId: 'room_library' },
    });
    expect(formatLog(move, translations.ko, players, 'ko')).toContain(translations.ko.cards.room_library.name);
    expect(formatLog(move, translations.en, players, 'en')).toContain(translations.en.cards.room_library.name);

    const suggestion = makeLog({
      type: 'suggestion',
      metadata: {
        askerId: players[0].id,
        suspectId: 'suspect_white',
        locationId: 'room_library',
        weaponId: 'weapon_poison',
      },
    });
    expect(formatLog(suggestion, translations.en, players, 'en')).toContain(translations.en.cards.suspect_white.name);
    expect(formatLog(suggestion, translations.ko, players, 'ko')).toContain(translations.ko.cards.suspect_white.name);
  });

  it('does not put the private shown card into a disprove summary', () => {
    const card = players[0].hand[0];
    const log = makeLog({
      type: 'disprove',
      id: 'log_disprove',
      metadata: {
        askerId: players[0].id,
        responderId: players[1].id,
        shownCardId: card.id,
        suspectId: 'suspect_white',
        locationId: 'room_library',
        weaponId: 'weapon_poison',
      },
    });
    const rendered = formatLog(log, translations.ko, players, 'ko');
    expect(rendered).not.toContain(translations.ko.cards[card.id].name);
    expect(rendered).not.toContain(translations.ko.cards[card.id].name.replace(/^\S+\s+/, ''));
  });

  it('uses the localized start and no-disprove messages', () => {
    const start = makeLog({ id: 'log_0' });
    expect(formatLog(start, translations.en, players, 'en')).toBe(translations.en.logMessages.start);
    expect(formatLog(start, translations.ko, players, 'ko')).toBe(translations.ko.logMessages.start);

    const none = makeLog({
      type: 'disprove',
      metadata: { askerId: players[0].id, responderId: 'none' },
    });
    expect(formatLog(none, translations.en, players, 'en')).toBe(translations.en.logMessages.noDisprove);
  });
});
