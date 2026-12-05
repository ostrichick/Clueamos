'use client';

import { useEffect, useRef, useState } from 'react';
import type { LogEntry, Player } from '@/engine/types';
import type { translations } from '@/i18n/translations';
import type { NoteMark, MatrixMark } from '@/components/notebook/DeductionNotebook';
import { SUSPECTS, WEAPONS } from '@/engine/data';
import { sounds } from '@/utils/sounds';

type T = (typeof translations)['en'];

interface NotebookState {
  myPlayer: Player | undefined;
  t: T;
  logs: LogEntry[];
}

/**
 * 개인 추리 수첩 상태: 체크리스트/매트릭스 마킹, 가설 초안 선택, 손패 연동 상태 판별.
 * 새 게임 시작(log_0 교체) 시 자동 초기화한다. 상태 소유권은 이 훅에 있다.
 */
export function useNotebookState({ myPlayer, t, logs }: NotebookState) {
  const [userNotes, setUserNotes] = useState<Record<string, NoteMark>>({});
  const [matrixNotes, setMatrixNotes] = useState<Record<string, Record<string, MatrixMark>>>({});
  // null = still using the hand-aware default. A manual choice is preserved.
  const [selectedSuspect, setSelectedSuspect] = useState<string | null>(null);
  const [selectedWeapon, setSelectedWeapon] = useState<string | null>(null);

  const handIds = new Set(myPlayer?.hand?.map(card => card.id) ?? []);
  const autoSuspect = SUSPECTS.find(s => !handIds.has(s.id))?.id || SUSPECTS[0].id;
  const autoWeapon = WEAPONS.find(w => !handIds.has(w.id))?.id || WEAPONS[0].id;
  const selectedSuspectValue = selectedSuspect ?? autoSuspect;
  const selectedWeaponValue = selectedWeapon ?? autoWeapon;

  // 새 게임 시작 시 이전 메모 자동 초기화
  const lastGameTimestampRef = useRef<number | null>(null);
  useEffect(() => {
    const initialLog = logs[0];
    if (initialLog && initialLog.id === 'log_0') {
      if (lastGameTimestampRef.current !== initialLog.timestamp) {
        lastGameTimestampRef.current = initialLog.timestamp;
        setUserNotes({});
        setMatrixNotes({});
      }
    }
  }, [logs]);

  const resetNotes = () => {
    setUserNotes({});
    setMatrixNotes({});
    setSelectedSuspect(null);
    setSelectedWeapon(null);
  };

  const toggleNote = (cardId: string) => {
    sounds.playDisprove();
    setUserNotes(prev => {
      const current = prev[cardId] || 'EMPTY';
      // Cycle: EMPTY (-) -> NO (x) -> UNKNOWN (?) -> YES (v) -> EMPTY (-)
      let next: NoteMark;
      if (current === 'EMPTY') {
        next = 'NO';
      } else if (current === 'NO') {
        next = 'UNKNOWN';
      } else if (current === 'UNKNOWN') {
        next = 'YES';
      } else {
        next = 'EMPTY';
      }
      return { ...prev, [cardId]: next };
    });
  };

  const toggleMatrixCell = (cardId: string, playerId: string) => {
    sounds.playDisprove();
    setMatrixNotes(prev => {
      const cardMap = prev[cardId] || {};
      const current = cardMap[playerId] || '-';
      // Cycle: - -> X -> ? -> O -> -
      let next: MatrixMark;
      if (current === '-') {
        next = 'X';
      } else if (current === 'X') {
        next = '?';
      } else if (current === '?') {
        next = 'O';
      } else {
        next = '-';
      }
      return {
        ...prev,
        [cardId]: {
          ...cardMap,
          [playerId]: next,
        },
      };
    });
  };

  // 카드 추리 상태 판별 (스마트 수첩 및 내 손패와 드롭다운 동기화)
  const getEffectiveCardStatus = (cardId: string): { mark: NoteMark; tag: string; label: string } => {
    const isMyCard = myPlayer?.hand?.some(c => c.id === cardId);
    const note = userNotes[cardId] || 'EMPTY';
    if (note === 'NO') {
      return { mark: 'NO', tag: isMyCard ? ` [${t.handBadge} ✕]` : t.noteExcludedTag, label: isMyCard ? `✕ (${t.handBadge})` : t.noteExcluded };
    }
    if (note === 'YES') {
      return { mark: 'YES', tag: t.noteConfirmedTag, label: t.noteConfirmed };
    }
    if (note === 'UNKNOWN') {
      return { mark: 'UNKNOWN', tag: t.noteUnknownTag, label: t.noteUnknown };
    }
    if (isMyCard) {
      return { mark: 'EMPTY', tag: ` [${t.handBadge}]`, label: `- (${t.handBadge})` };
    }
    return { mark: 'EMPTY', tag: '', label: t.noteEmpty };
  };

  // 이미 배제된(X 표시) 카드가 기본 선택되어 있을 경우 미제외 후보로 자동 전환
  const activeSuspect = (getEffectiveCardStatus(selectedSuspectValue).mark === 'NO')
    ? (SUSPECTS.find(s => getEffectiveCardStatus(s.id).mark !== 'NO')?.id || selectedSuspectValue)
    : selectedSuspectValue;

  const activeWeapon = (getEffectiveCardStatus(selectedWeaponValue).mark === 'NO')
    ? (WEAPONS.find(w => getEffectiveCardStatus(w.id).mark !== 'NO')?.id || selectedWeaponValue)
    : selectedWeaponValue;

  return {
    userNotes,
    setUserNotes,
    matrixNotes,
    setMatrixNotes,
    resetNotes,
    toggleNote,
    toggleMatrixCell,
    selectedSuspect: selectedSuspectValue,
    setSelectedSuspect,
    selectedWeapon: selectedWeaponValue,
    setSelectedWeapon,
    activeSuspect,
    activeWeapon,
    getEffectiveCardStatus,
  };
}
