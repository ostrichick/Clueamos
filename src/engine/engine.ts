import { 
  type Card, 
  type Player, 
  type Solution, 
  type GameState, 
  type GamePhase,
  type Suggestion, 
  type LogEntry,
  type PlayerRoleType 
} from './types';
import { SUSPECTS, LOCATION_CARDS, WEAPONS, LOCATIONS, ALL_CARDS, CHARACTER_PROFILES } from './data';
import { calculateReachablePaths } from './boardGrid';
import { translations, type SupportedLocale } from '../i18n/translations';
import { type RNG, mulberry32 } from '../utils/rng';

// 비밀 통로 (Clue의 대표 요소: 모서리 방 간 직통 통로!)
// 서재 <-> 주방, 연회장 <-> 옥상 정원
// 주의: 이동 가능 판정은 boardGrid.ts BOARD_ROOMS.secretPassage가 담당하고,
// 이 맵은 GameBoard의 비밀통로 표시/클릭용이다. 방 추가 시 양쪽을 함께 갱신할 것.
export const SECRET_PASSAGES: Record<string, string> = {
  room_library: 'room_kitchen',
  room_kitchen: 'room_library',
  room_ballroom: 'room_rooftop',
  room_rooftop: 'room_ballroom',
};

// 로그 ID 고유성 보장 (같은 밀리초에 여러 로그가 생겨도 React key가 겹치지 않도록)
let logSequence = 0;
const nextLogSequence = () => ++logSequence;

// Fisher-Yates 셔플 유틸리티 (rng 미지정 시 Math.random 사용)
export function shuffle<T>(array: T[], rng?: RNG): T[] {
  const rand = rng || Math.random;
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export interface InitGameOptions {
  initialPhase?: GamePhase;
  isSinglePlayer?: boolean;
  player1CharacterId?: string;
  player2CharacterId?: string;
  player1Name?: string;
  player2Name?: string;
  locale?: SupportedLocale;
  maxTurns?: number;
  aiPlayerCount?: number;
  /** Optional exact AI character order, used by the lobby preview. */
  aiCharacterIds?: string[];
  seed?: number;
}

/**
 * 플레이어 표시 이름 헬퍼 (로케일별 실시간 포맷팅)
 * 형식: 캐릭터이름+이모지(player 1), (player 2), (AI 1), (AI 2), (AI 3), (AI 4), (AI 5)
 */
export function getPlayerDisplayName(player: Player, locale: SupportedLocale = 'en'): string {
  const t = translations[locale] || translations.en;
  const charCard = t.cards[player.characterId];
  const charName = charCard?.name || player.name;

  if (player.roleType === 'p1') {
    return `${charName} (${t.player} 1)`;
  }
  if (player.roleType === 'p2') {
    return `${charName} (${t.player} 2)`;
  }
  if (player.roleType === 'ai1') {
    return `${charName} (${t.aiLabel} 1)`;
  }
  if (player.roleType === 'ai2') {
    return `${charName} (${t.aiLabel} 2)`;
  }
  if (player.roleType === 'ai3') {
    return `${charName} (${t.aiLabel} 3)`;
  }
  if (player.roleType === 'ai4') {
    return `${charName} (${t.aiLabel} 4)`;
  }
  if (player.roleType === 'ai5') {
    return `${charName} (${t.aiLabel} 5)`;
  }
  return player.name;
}

/**
 * 게임 초기화 함수
 */
export function initGame(options?: InitGameOptions): GameState {
  const isSingle = Boolean(options?.isSinglePlayer);
  const locale = options?.locale || 'en';
  const t = translations[locale] || translations.en;
  const p1CharId = options?.player1CharacterId || 'suspect_scarlett';
  let p2CharId = options?.player2CharacterId;
  if (!p2CharId || p2CharId === p1CharId) {
    p2CharId = p1CharId === 'suspect_mustard' ? 'suspect_scarlett' : 'suspect_mustard';
  }
  const maxTurns = options?.maxTurns || 16;
  const rng: RNG | undefined = options?.seed !== undefined ? mulberry32(options.seed) : undefined;

  // 1. 카테고리별 셔플 (용의자, 장소, 흉기 3대 요소)
  const shuffledSuspects = shuffle(SUSPECTS, rng);
  const shuffledLocations = shuffle(LOCATION_CARDS, rng);
  const shuffledWeapons = shuffle(WEAPONS, rng);

  // 정답 봉투 (비밀 격리 3장)
  const solution: Solution = {
    suspectId: shuffledSuspects[0].id,
    locationId: shuffledLocations[0].id,
    weaponId: shuffledWeapons[0].id,
  };

  // 나머지 카드 묶음 (20 - 3 = 17장)
  const remainingCards: Card[] = [
    ...shuffledSuspects.slice(1),
    ...shuffledLocations.slice(1),
    ...shuffledWeapons.slice(1),
  ];

  const shuffledDeck = shuffle(remainingCards, rng);

  // 2. 플레이어 캐릭터 및 AI 무작위 캐릭터 할당
  const rawPlayers: Omit<Player, 'name'>[] = [];

  const p1Profile = CHARACTER_PROFILES[p1CharId] || CHARACTER_PROFILES.suspect_scarlett;
  rawPlayers.push({
    id: 'p1',
    characterId: p1CharId,
    roleType: 'p1',
    type: 'human',
    avatar: p1Profile.avatar,
    color: p1Profile.color,
    currentRoomId: p1Profile.defaultRoomId,
    hand: [],
    isEliminated: false,
    score: 0,
  });

  // Keep the shuffle call (and therefore seeded RNG consumption) stable, but
  // honour the lobby's exact AI order when it is provided so the preview matches.
  const orderAiSuspects = (shuffled: Card[], count: number): Card[] => {
    const requested = options?.aiCharacterIds;
    if (!requested || requested.length === 0) return shuffled;
    const picked = requested
      .map(id => shuffled.find(s => s.id === id))
      .filter((s): s is Card => Boolean(s));
    return picked.length >= count ? picked : shuffled;
  };

  if (!isSingle) {
    // 멀티플레이어 / 로컬 2인: P1(사람), P2(사람), 그리고 0~4명의 AI 탐정 추가
    const p2Profile = CHARACTER_PROFILES[p2CharId] || CHARACTER_PROFILES.suspect_mustard;
    rawPlayers.push({
      id: 'p2',
      characterId: p2CharId,
      roleType: 'p2',
      type: 'human',
      avatar: p2Profile.avatar,
      color: p2Profile.color,
      currentRoomId: p2Profile.defaultRoomId,
      hand: [],
      isEliminated: false,
      score: 0,
    });

    const remainingSuspects = shuffle(
      SUSPECTS.filter(s => s.id !== p1CharId && s.id !== p2CharId),
      rng
    );

    const defaultAiCount = 2;
    const aiCount = typeof options?.aiPlayerCount === 'number'
      ? Math.max(0, Math.min(4, options.aiPlayerCount))
      : defaultAiCount;
    const aiSuspects = orderAiSuspects(remainingSuspects, aiCount);

    for (let i = 0; i < aiCount; i++) {
      const aiChar = aiSuspects[i];
      if (!aiChar) break;
      const aiProfile = CHARACTER_PROFILES[aiChar.id] || CHARACTER_PROFILES.suspect_green;
      const aiNum = i + 1;
      rawPlayers.push({
        id: `ai_${aiNum}`,
        characterId: aiChar.id,
        roleType: `ai${aiNum}` as PlayerRoleType,
        type: i % 2 === 0 ? 'ai_logic' : 'ai_instinct',
        avatar: aiProfile.avatar,
        color: aiProfile.color,
        currentRoomId: aiProfile.defaultRoomId,
        hand: [],
        isEliminated: false,
        score: 0,
      });
    }
  } else {
    // 1인 싱글 플레이: P1(사람), 그리고 1~5명의 AI 탐정 (기본 1명: 1 player vs 1 AI)
    const remainingSuspects = shuffle(
      SUSPECTS.filter(s => s.id !== p1CharId),
      rng
    );

    const defaultAiCount = 1;
    const aiCount = typeof options?.aiPlayerCount === 'number'
      ? Math.max(1, Math.min(5, options.aiPlayerCount))
      : defaultAiCount;
    const aiSuspects = orderAiSuspects(remainingSuspects, aiCount);

    for (let i = 0; i < aiCount; i++) {
      const aiChar = aiSuspects[i];
      if (!aiChar) break;
      const aiProfile = CHARACTER_PROFILES[aiChar.id] || CHARACTER_PROFILES.suspect_green;
      const aiNum = i + 1;
      rawPlayers.push({
        id: `ai_${aiNum}`,
        characterId: aiChar.id,
        roleType: `ai${aiNum}` as PlayerRoleType,
        type: i % 2 === 0 ? 'ai_logic' : 'ai_instinct',
        avatar: aiProfile.avatar,
        color: aiProfile.color,
        currentRoomId: aiProfile.defaultRoomId,
        hand: [],
        isEliminated: false,
        score: 0,
      });
    }
  }

  const initialPlayers: Player[] = rawPlayers.map(p => ({
    ...p,
    name: getPlayerDisplayName(p as Player, locale),
  }));

  // 17장의 카드를 n명에게 골고루 분배
  shuffledDeck.forEach((card, index) => {
    const playerIndex = index % initialPlayers.length;
    initialPlayers[playerIndex].hand.push(card);
  });

  const initialLog: LogEntry = {
    id: 'log_0',
    turn: 1,
    message: t.logMessages?.start || 'The murder investigation at Grand Velvet Hotel has begun.',
    type: 'event',
    timestamp: Date.now(),
  };

  return {
    phase: options?.initialPhase || 'PLAYING_ROLL',
    turnCount: 1,
    maxTurns,
    currentPlayerIndex: 0,
    players: initialPlayers,
    rooms: LOCATIONS,
    allCards: ALL_CARDS,
    solution,
    logs: [initialLog],
    seed: options?.seed,
    rngCounter: 0,
  };
}

/** 각 주사위의 최대 눈금 (1~3 눈금, 주사위 2개 합산 2~6으로 맨션 도달 거리 밸런스 최적화) */
export const DIE_MAX_VALUE = 3;

/**
 * 주사위 굴리기 (주사위 2개, 2~6 눈금 합산)
 * 13x13 복도 그리드 BFS 경로 탐색으로 도달 가능한 방 목록 및 비밀 통로 계산
 */
export function rollDice(state: GameState, maxVal: number = DIE_MAX_VALUE): GameState {
  if (state.phase !== 'PLAYING_ROLL') {
    throw new Error('Cannot roll dice during this phase.');
  }
  const currentPlayer = state.players[state.currentPlayerIndex];
  const nextCounter = (state.rngCounter || 0) + 1;
  // seed가 지정된 게임은 결정적 주사위 (검증/재생 가능), 아니면 Math.random
  const rng: RNG | typeof Math.random = state.seed !== undefined ? mulberry32(state.seed + nextCounter) : Math.random;
  const d1 = Math.floor(rng() * maxVal) + 1;
  const d2 = Math.floor(rng() * maxVal) + 1;
  const diceValue = d1 + d2;

  const { reachableRoomIds } = calculateReachablePaths(currentPlayer.currentRoomId, diceValue);

  const newLog: LogEntry = {
    id: `log_${Date.now()}_${nextLogSequence()}_dice`,
    turn: state.turnCount,
    message: `🎲 ${currentPlayer.name} rolled [${d1}, ${d2}] = ${diceValue}! (${reachableRoomIds.length} destinations reachable)`,
    type: 'event',
    timestamp: Date.now(),
    metadata: {
      actorId: currentPlayer.id,
      kind: 'roll',
      dice: [d1, d2],
      diceValue,
      reachableCount: reachableRoomIds.length,
    },
  };

  return {
    ...state,
    phase: 'PLAYING_MOVE',
    currentDiceRoll: diceValue,
    diceRolls: [d1, d2],
    accessibleRoomIds: reachableRoomIds,
    logs: [...state.logs, newLog],
    seed: state.seed,
    rngCounter: nextCounter,
  };
}

/**
 * 플레이어 이동 처리 (주사위 눈금으로 도달 가능한 방인지 검증)
 */
export function movePlayer(state: GameState, targetRoomId: string): GameState {
  if (state.phase !== 'PLAYING_MOVE') {
    throw new Error('Cannot move during this phase.');
  }
  const currentPlayer = state.players[state.currentPlayerIndex];
  const accessible = state.accessibleRoomIds ?? [];

  if (!accessible.includes(targetRoomId)) {
    throw new Error('Not enough dice steps to reach this room!');
  }

  const targetRoom = state.rooms.find(r => r.id === targetRoomId);
  const updatedPlayers = state.players.map((p, idx) => 
    idx === state.currentPlayerIndex 
      ? { ...p, currentRoomId: targetRoomId }
      : p
  );

  const newLog: LogEntry = {
    id: `log_${Date.now()}_${nextLogSequence()}_move`,
    turn: state.turnCount,
    message: `${currentPlayer.name} moved to [${targetRoom?.name}].`,
    type: 'move',
    timestamp: Date.now(),
    metadata: { actorId: currentPlayer.id, roomId: targetRoomId },
  };

  return {
    ...state,
    players: updatedPlayers,
    phase: 'PLAYING_SUGGEST',
    logs: [...state.logs, newLog],
  };
}

/**
 * 질문(Suggestion) 생성
 */
export function makeSuggestion(
  state: GameState, 
  suggestion: Omit<Suggestion, 'askerId'>
): GameState {
  if (state.phase !== 'PLAYING_SUGGEST') {
    throw new Error('Cannot make a suggestion during this phase.');
  }

  const asker = state.players[state.currentPlayerIndex];
  if (suggestion.locationId !== asker.currentRoomId) {
    throw new Error('Suggestions must use the current room.');
  }

  const suspectCard = state.allCards.find(c => c.id === suggestion.suspectId && c.category === 'suspect');
  const locationCard = state.allCards.find(c => c.id === suggestion.locationId && c.category === 'location');
  const weaponCard = state.allCards.find(c => c.id === suggestion.weaponId && c.category === 'weapon');
  if (!suspectCard || !locationCard || !weaponCard) {
    throw new Error('Suggestion contains an invalid card.');
  }

  const fullSuggestion: Suggestion = {
    ...suggestion,
    askerId: asker.id,
  };

  const suspect = suspectCard.name;
  const location = locationCard.name;
  const weapon = weaponCard.name;

  const newLog: LogEntry = {
    id: `log_${Date.now()}_${nextLogSequence()}_sugg`,
    turn: state.turnCount,
    message: `${asker.name} suggests: "${suspect} in the ${location} with the ${weapon}."`,
    type: 'suggestion',
    timestamp: Date.now(),
    metadata: {
      askerId: asker.id,
      suspectId: suggestion.suspectId,
      locationId: suggestion.locationId,
      weaponId: suggestion.weaponId,
    },
  };

  const logs = [...state.logs, newLog];

  // Classic Clue Rule: If a player is playing the suggested suspect, summon them to this room!
  const updatedPlayers = state.players.map(p => {
    if (p.characterId === suggestion.suspectId && p.currentRoomId !== suggestion.locationId) {
      logs.push({
        id: `log_${Date.now()}_${nextLogSequence()}_summon_${p.id}`,
        turn: state.turnCount,
        message: `🚨 [Summoned] ${p.name} was summoned to the ${location} for questioning!`,
        type: 'event',
        timestamp: Date.now() + 1,
        metadata: { summonedId: p.id, locationId: suggestion.locationId, kind: 'summon' },
      });
      return { ...p, currentRoomId: suggestion.locationId };
    }
    return p;
  });

  return {
    ...state,
    players: updatedPlayers,
    currentSuggestion: fullSuggestion,
    phase: 'WAITING_DISPROVE',
    logs,
  };
}

/**
 * 특정 플레이어가 질문에 대해 반증(Disprove)할 수 있는 카드 목록 추출
 */
export function getDisprovableCards(player: Player, suggestion: Suggestion): Card[] {
  const queriedIds = [
    suggestion.suspectId,
    suggestion.locationId,
    suggestion.weaponId,
  ];

  return player.hand.filter(card => queriedIds.includes(card.id));
}

/**
 * 시계방향으로 다음 반증 가능한 플레이어 찾기
 * 정통 클루 룰: 오답으로 탈락한 플레이어라도 손패의 카드는 여전히 유효하므로 반증 의무를 수행함!
 */
export function findNextDisprovingPlayer(
  players: Player[], 
  askerIndex: number, 
  suggestion: Suggestion
): { playerIndex: number; availableCards: Card[] } | null {
  const total = players.length;

  for (let i = 1; i < total; i++) {
    const targetIdx = (askerIndex + i) % total;
    const targetPlayer = players[targetIdx];

    const disprovable = getDisprovableCards(targetPlayer, suggestion);
    if (disprovable.length > 0) {
      return { playerIndex: targetIdx, availableCards: disprovable };
    }
  }

  return null;
}

/**
 * 주사위 굴림 후 방에 진입하지 않고 복도에서 대기(턴 넘기기)
 */
export function waitInHallway(state: GameState): GameState {
  if (state.phase !== 'PLAYING_MOVE') {
    throw new Error('Cannot wait in the hallway during this phase.');
  }
  const player = state.players[state.currentPlayerIndex];
  const waitLog: LogEntry = {
    id: `log_${Date.now()}_${nextLogSequence()}_wait`,
    turn: state.turnCount,
    message: `🚶 ${player.name} waited in the hallway.`,
    type: 'event',
    timestamp: Date.now(),
    metadata: { actorId: player.id, kind: 'wait' },
  };

  return {
    ...state,
    phase: 'PLAYING_ACTION_DONE',
    currentDiceRoll: undefined,
    diceRolls: undefined,
    accessibleRoomIds: undefined,
    logs: [...state.logs, waitLog],
  };
}

/**
 * 반증 수행 및 행동 완료(PLAYING_ACTION_DONE) 전환
 */
export function resolveDisprove(
  state: GameState, 
  responderId: string, 
  shownCardId?: string
): GameState {
  if (state.phase !== 'WAITING_DISPROVE' || !state.currentSuggestion) {
    throw new Error('No suggestion is awaiting disproof.');
  }

  const asker = state.players[state.currentPlayerIndex];
  const suggestion = state.currentSuggestion;
  if (suggestion.askerId !== asker.id) {
    throw new Error('Suggestion asker does not match the current player.');
  }

  const firstDisprover = findNextDisprovingPlayer(state.players, state.currentPlayerIndex, suggestion);
  const responder = firstDisprover ? state.players[firstDisprover.playerIndex] : undefined;
  if (responder) {
    if (responder.id !== responderId || !shownCardId || !firstDisprover!.availableCards.some(c => c.id === shownCardId)) {
      throw new Error('Invalid disproof responder or shown card.');
    }
  } else if (responderId !== 'none' || shownCardId !== undefined) {
    throw new Error('No player can disprove this suggestion.');
  }
  
  let newLog: LogEntry;

  if (responder && shownCardId) {
    newLog = {
      id: `log_${Date.now()}_${nextLogSequence()}_disprove`,
      turn: state.turnCount,
      message: `${responder.name} secretly showed 1 clue to ${asker.name} to disprove the claim.`,
      type: 'disprove',
      timestamp: Date.now(),
      metadata: {
        askerId: asker.id,
        responderId: responder.id,
        shownCardId,
        suspectId: suggestion.suspectId,
        locationId: suggestion.locationId,
        weaponId: suggestion.weaponId,
      },
    };
  } else {
    newLog = {
      id: `log_${Date.now()}_${nextLogSequence()}_disprove_none`,
      turn: state.turnCount,
      message: 'Nobody could disprove this hypothesis! (Very close to truth)',
      type: 'disprove',
      timestamp: Date.now(),
      metadata: {
        askerId: asker.id,
        responderId: 'none',
        suspectId: suggestion.suspectId,
        locationId: suggestion.locationId,
        weaponId: suggestion.weaponId,
      },
    };
  }

  return {
    ...state,
    phase: 'PLAYING_ACTION_DONE',
    currentSuggestion: undefined,
    currentDiceRoll: undefined,
    diceRolls: undefined,
    accessibleRoomIds: undefined,
    logs: [...state.logs, newLog],
  };
}

/**
 * 최종 고발(Accusation) 판정
 */
export function makeAccusation(
  state: GameState,
  accusation: Solution
): { state: GameState; isCorrect: boolean } {
  const player = state.players[state.currentPlayerIndex];
  if (!isTurnPhase(state) || !player || player.isEliminated) {
    throw new Error('Cannot make an accusation now.');
  }
  const sol = state.solution;

  const isCorrect = 
    accusation.suspectId === sol.suspectId &&
    accusation.locationId === sol.locationId &&
    accusation.weaponId === sol.weaponId;

  if (isCorrect) {
    const winLog: LogEntry = {
      id: `log_${Date.now()}_${nextLogSequence()}_win`,
      turn: state.turnCount,
      message: `🎉 [Case Solved!] ${player.name} revealed the truth and won!`,
      type: 'accusation',
      timestamp: Date.now(),
      metadata: { actorId: player.id, result: 'win' },
    };

    return {
      isCorrect: true,
      state: {
        ...state,
        phase: 'GAME_OVER',
        winnerId: player.id,
        logs: [...state.logs, winLog],
      },
    };
  } else {
    const updatedPlayers = state.players.map((p, idx) => 
      idx === state.currentPlayerIndex ? { ...p, isEliminated: true } : p
    );

    const failLog: LogEntry = {
      id: `log_${Date.now()}_${nextLogSequence()}_fail`,
      turn: state.turnCount,
      message: `❌ ${player.name} accusation was incorrect! Eliminated from investigation.`,
      type: 'accusation',
      timestamp: Date.now(),
      metadata: { actorId: player.id, result: 'fail' },
    };

    const nextState = nextTurn({
      ...state,
      players: updatedPlayers,
      logs: [...state.logs, failLog],
    });

    return {
      isCorrect: false,
      state: nextState,
    };
  }
}

/** 현재 플레이어가 고발하거나 턴을 넘길 수 있는 단계 (반증 대기·로비·종료 제외) */
function isTurnPhase(state: GameState): boolean {
  return state.phase.startsWith('PLAYING_');
}

/**
 * 다음 턴으로 전환
 */
export function nextTurn(state: GameState): GameState {
  if (!isTurnPhase(state)) {
    throw new Error('Cannot end the turn during this phase.');
  }
  const activePlayers = state.players.filter(p => !p.isEliminated);
  if (activePlayers.length === 0) {
    return {
      ...state,
      phase: 'GAME_OVER',
      logs: [
        ...state.logs,
        {
          id: `log_${Date.now()}_${nextLogSequence()}_over`,
          turn: state.turnCount,
          message: 'All detectives failed their deductions. The culprit escaped.',
          type: 'event',
          timestamp: Date.now(),
          metadata: { reason: 'all_eliminated' },
        },
      ],
    };
  }

  let nextIndex = (state.currentPlayerIndex + 1) % state.players.length;
  while (state.players[nextIndex].isEliminated) {
    nextIndex = (nextIndex + 1) % state.players.length;
  }

  const nextTurnCount = nextIndex <= state.currentPlayerIndex ? state.turnCount + 1 : state.turnCount;

  if (nextTurnCount > state.maxTurns) {
    return {
      ...state,
      phase: 'GAME_OVER',
      logs: [
        ...state.logs,
        {
          id: `log_${Date.now()}_${nextLogSequence()}_timeout`,
          turn: state.turnCount,
          message: 'Time out: The storm cleared and the murderer slipped away.',
          type: 'event',
          timestamp: Date.now(),
          metadata: { reason: 'timeout' },
        },
      ],
    };
  }

  return {
    ...state,
    turnCount: nextTurnCount,
    currentPlayerIndex: nextIndex,
    phase: 'PLAYING_ROLL', // 다음 차례는 주사위 굴리기부터 시작
    currentDiceRoll: undefined,
    diceRolls: undefined,
    accessibleRoomIds: undefined,
  };
}
