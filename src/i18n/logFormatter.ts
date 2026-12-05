import type { LogEntry, Player } from '@/engine/types';
import type { SupportedLocale, TranslationStrings } from '@/i18n/translations';
import { getPlayerDisplayName } from '@/engine/engine';

function format(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? ''));
}

/**
 * Render a log entry in the viewer's own language.
 *
 * The engine keeps a human-readable `message` for backward compatibility, but
 * online players can use different locales. Structured metadata lets each
 * client render the same event in its own language without mutating the
 * host's authoritative log.
 */
export function formatLog(
  log: LogEntry,
  t: TranslationStrings,
  players: Player[],
  locale: SupportedLocale,
): string {
  const nameOf = (id?: string): string => {
    const player = players.find(p => p.id === id);
    return player ? getPlayerDisplayName(player, locale) : t.smartHintUnknown;
  };
  const cardName = (id?: string): string => {
    if (!id) return '';
    return t.cards[id]?.name || t.rooms[id]?.name || id;
  };

  if (log.id === 'log_0') return t.logMessages.start;

  switch (log.type) {
    case 'event': {
      if (log.metadata?.reason === 'timeout') return t.logMessages.timeout;
      if (log.metadata?.reason === 'all_eliminated') return t.logMessages.allEliminated;
      if (log.metadata?.kind === 'roll' && log.metadata.dice && log.metadata.diceValue !== undefined) {
        return format(t.logMessages.roll, {
          name: nameOf(log.metadata.actorId),
          d1: log.metadata.dice[0],
          d2: log.metadata.dice[1],
          value: log.metadata.diceValue,
          count: log.metadata.reachableCount ?? 0,
        });
      }
      if (log.metadata?.kind === 'summon') {
        return format(t.logMessages.summon, {
          name: nameOf(log.metadata.summonedId),
          location: cardName(log.metadata.locationId),
        });
      }
      if (log.metadata?.kind === 'wait') {
        return format(t.logMessages.wait, { name: nameOf(log.metadata.actorId) });
      }
      return log.message;
    }
    case 'move':
      if (log.metadata?.actorId && log.metadata?.roomId) {
        return format(t.logMessages.move, {
          name: nameOf(log.metadata.actorId),
          room: cardName(log.metadata.roomId),
        });
      }
      return log.message;
    case 'suggestion':
      if (log.metadata?.askerId) {
        return format(t.logMessages.suggestion, {
          asker: nameOf(log.metadata.askerId),
          suspect: cardName(log.metadata.suspectId),
          location: cardName(log.metadata.locationId),
          weapon: cardName(log.metadata.weaponId),
        });
      }
      return log.message;
    case 'disprove':
      if (log.metadata?.responderId === 'none') return t.logMessages.noDisprove;
      if (log.metadata?.responderId && log.metadata?.askerId) {
        return format(t.logMessages.disproved, {
          responder: nameOf(log.metadata.responderId),
          asker: nameOf(log.metadata.askerId),
        });
      }
      return log.message;
    case 'accusation':
      if (log.metadata?.actorId && log.metadata?.result) {
        return format(
          log.metadata.result === 'win' ? t.logMessages.win : t.logMessages.fail,
          { name: nameOf(log.metadata.actorId) },
        );
      }
      return log.message;
    default:
      return log.message;
  }
}
