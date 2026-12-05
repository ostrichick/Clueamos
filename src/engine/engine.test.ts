import { describe, it, expect } from 'vitest';
import { 
  initGame, 
  rollDice,
  movePlayer, 
  makeSuggestion, 
  findNextDisprovingPlayer, 
  resolveDisprove,
  makeAccusation,
  waitInHallway,
  nextTurn,
} from './engine';
import { ALL_CARDS, SUSPECTS, LOCATION_CARDS, WEAPONS } from './data';

describe('Clueamos Core Game Engine', () => {
  it('전체 카드 구성 검증 (용의자 6 + 장소 6 + 흉기 8 = 총 20장)', () => {
    expect(SUSPECTS).toHaveLength(6);
    expect(LOCATION_CARDS).toHaveLength(6);
    expect(WEAPONS).toHaveLength(8);
    expect(ALL_CARDS).toHaveLength(20);
  });

  it('게임 초기화 시 정답 봉투(3요소)와 4인 플레이어에게 카드가 정상 분배되어야 한다 (총 17장 분배)', () => {
    const state = initGame({ 
      player1CharacterId: 'suspect_scarlett', 
      player2CharacterId: 'suspect_mustard',
      locale: 'ko',
    });

    // 1. 4인 플레이어 존재 검증
    expect(state.players).toHaveLength(4);
    expect(state.players[0].name).toContain('미스 스칼렛');
    expect(state.players[0].name).toContain('플레이어 1');
    expect(state.players[1].name).toContain('커널 머스타드');
    expect(state.players[1].name).toContain('플레이어 2');
    expect(state.players[2].type).toBe('ai_logic');
    expect(state.players[3].type).toBe('ai_instinct');
    expect(state.players[2].name).toContain('AI 1');
    expect(state.players[3].name).toContain('AI 2');

    // 2. 정답 봉투 검증 (각 카테고리 1장씩 총 3장)
    expect(state.solution.suspectId).toBeDefined();
    expect(state.solution.locationId).toBeDefined();
    expect(state.solution.weaponId).toBeDefined();

    // 3. 전체 카드 분배 검증 (20장 - 3장 = 17장이 4명에게 분배됨: 5, 4, 4, 4)
    const totalDistributedCards = state.players.reduce((sum, p) => sum + p.hand.length, 0);
    expect(totalDistributedCards).toBe(17);
    expect(state.players[0].hand.length).toBe(5);
    expect(state.players[1].hand.length).toBe(4);
    expect(state.players[2].hand.length).toBe(4);
    expect(state.players[3].hand.length).toBe(4);

    // 4. 정답 카드는 어떤 플레이어의 손패에도 없어야 함
    const allHandCardIds = state.players.flatMap(p => p.hand.map(c => c.id));
    expect(allHandCardIds).not.toContain(state.solution.suspectId);
    expect(allHandCardIds).not.toContain(state.solution.locationId);
    expect(allHandCardIds).not.toContain(state.solution.weaponId);
  });

  it('AI 0명 설정 시 1:1 진검승부(2인 플레이)로 카드가 9장/8장 분배되어야 한다', () => {
    const state = initGame({
      player1CharacterId: 'suspect_scarlett',
      player2CharacterId: 'suspect_mustard',
      aiPlayerCount: 0,
      locale: 'ko',
    });

    expect(state.players).toHaveLength(2);
    expect(state.players[0].roleType).toBe('p1');
    expect(state.players[1].roleType).toBe('p2');
    expect(state.players[0].type).toBe('human');
    expect(state.players[1].type).toBe('human');

    const totalDistributed = state.players.reduce((sum, p) => sum + p.hand.length, 0);
    expect(totalDistributed).toBe(17);
    expect(state.players[0].hand.length).toBe(9);
    expect(state.players[1].hand.length).toBe(8);
  });

  it('AI 4명 설정 시 6인 풀파티로 모든 용의자가 참여해야 한다 (17장 분배: 3, 3, 3, 3, 3, 2)', () => {
    const state = initGame({
      player1CharacterId: 'suspect_scarlett',
      player2CharacterId: 'suspect_mustard',
      aiPlayerCount: 4,
      locale: 'ko',
    });

    expect(state.players).toHaveLength(6);
    expect(state.players[0].roleType).toBe('p1');
    expect(state.players[1].roleType).toBe('p2');
    expect(state.players[2].roleType).toBe('ai1');
    expect(state.players[3].roleType).toBe('ai2');
    expect(state.players[4].roleType).toBe('ai3');
    expect(state.players[5].roleType).toBe('ai4');

    const totalDistributed = state.players.reduce((sum, p) => sum + p.hand.length, 0);
    expect(totalDistributed).toBe(17);
  });

  it('싱글 플레이 기본 옵션은 1 Player vs 1 AI (총 2인, 9장/8장 분배)이어야 한다', () => {
    const state = initGame({
      isSinglePlayer: true,
      player1CharacterId: 'suspect_scarlett',
      locale: 'ko',
    });

    expect(state.players).toHaveLength(2);
    expect(state.players[0].roleType).toBe('p1');
    expect(state.players[0].type).toBe('human');
    expect(state.players[1].roleType).toBe('ai1');
    expect(state.players[1].type.startsWith('ai_')).toBe(true);

    const totalDistributed = state.players.reduce((sum, p) => sum + p.hand.length, 0);
    expect(totalDistributed).toBe(17);
    expect(state.players[0].hand.length).toBe(9);
    expect(state.players[1].hand.length).toBe(8);
  });

  it('싱글 플레이에서 AI 5명 설정 시 1 Player vs 5 AIs (총 6인 풀파티)로 생성되어야 한다', () => {
    const state = initGame({
      isSinglePlayer: true,
      player1CharacterId: 'suspect_scarlett',
      aiPlayerCount: 5,
      locale: 'ko',
    });

    expect(state.players).toHaveLength(6);
    expect(state.players[0].roleType).toBe('p1');
    expect(state.players[0].type).toBe('human');
    for (let i = 1; i <= 5; i++) {
      expect(state.players[i].roleType).toBe(`ai${i}`);
      expect(state.players[i].type.startsWith('ai_')).toBe(true);
    }

    const totalDistributed = state.players.reduce((sum, p) => sum + p.hand.length, 0);
    expect(totalDistributed).toBe(17);
  });

  it('주사위를 굴리고 도달 가능한 방으로 이동할 수 있어야 한다', () => {
    const state = initGame();
    expect(state.phase).toBe('PLAYING_ROLL');

    // 주사위 굴리기 (주사위 2개, 1~3 눈금, 합계 2~6)
    const rolledState = rollDice(state);
    expect(rolledState.phase).toBe('PLAYING_MOVE');
    expect(rolledState.currentDiceRoll).toBeGreaterThanOrEqual(2);
    expect(rolledState.currentDiceRoll).toBeLessThanOrEqual(6);
    expect(rolledState.diceRolls).toHaveLength(2);
    expect(rolledState.diceRolls![0]).toBeGreaterThanOrEqual(1);
    expect(rolledState.diceRolls![0]).toBeLessThanOrEqual(3);
    expect(rolledState.diceRolls![1]).toBeGreaterThanOrEqual(1);
    expect(rolledState.diceRolls![1]).toBeLessThanOrEqual(3);
    expect(rolledState.currentDiceRoll).toBe(rolledState.diceRolls![0] + rolledState.diceRolls![1]);
    expect(rolledState.accessibleRoomIds?.length).toBeGreaterThan(0);

    // 도달 가능한 첫 번째 방으로 이동
    const targetRoomId = rolledState.accessibleRoomIds![0];
    const movedState = movePlayer(rolledState, targetRoomId);
    expect(movedState.players[0].currentRoomId).toBe(targetRoomId);
    expect(movedState.phase).toBe('PLAYING_SUGGEST');
  });

  it('현재 방에 머물며 가설 단계로 전환할 수 있다', () => {
    const rolled = rollDice(initGame());
    const currentRoomId = rolled.players[0].currentRoomId;
    expect(rolled.accessibleRoomIds).toContain(currentRoomId);
    const stayed = movePlayer(rolled, currentRoomId);
    expect(stayed.phase).toBe('PLAYING_SUGGEST');
    expect(stayed.players[0].currentRoomId).toBe(currentRoomId);
  });

  it('로비에서 전달한 AI 캐릭터 순서를 실제 게임에 그대로 배정한다', () => {
    const multiplayer = initGame({
      player1CharacterId: 'suspect_scarlett',
      player2CharacterId: 'suspect_mustard',
      aiPlayerCount: 2,
      aiCharacterIds: ['suspect_white', 'suspect_green'],
      seed: 7,
    });
    expect(multiplayer.players.filter(p => p.type.startsWith('ai_')).map(p => p.characterId))
      .toEqual(['suspect_white', 'suspect_green']);

    const solo = initGame({
      isSinglePlayer: true,
      player1CharacterId: 'suspect_scarlett',
      aiPlayerCount: 2,
      aiCharacterIds: ['suspect_plum', 'suspect_peacock'],
      seed: 7,
    });
    expect(solo.players.filter(p => p.type.startsWith('ai_')).map(p => p.characterId))
      .toEqual(['suspect_plum', 'suspect_peacock']);
  });

  it('질문(Suggestion) 생성 시 반증 플레이어가 감지되어야 한다', () => {
    const rolled = rollDice(initGame());
    const state = movePlayer(rolled, rolled.accessibleRoomIds![0]);

    // 질문 가설 생성
    const suggestState = makeSuggestion(state, {
      suspectId: state.allCards.find(c => c.category === 'suspect')!.id,
      locationId: state.players[0].currentRoomId,
      weaponId: state.allCards.find(c => c.category === 'weapon')!.id,
    });

    expect(suggestState.currentSuggestion).toBeDefined();
    expect(suggestState.phase).toBe('WAITING_DISPROVE');

    // 반증 검사
    const disprover = findNextDisprovingPlayer(
      suggestState.players, 
      0, 
      suggestState.currentSuggestion!
    );
    // 17장의 카드가 분배되어 있으므로 누군가 소지하거나 아무도 없을 수 있음
    if (disprover) {
      expect(disprover.playerIndex).toBeGreaterThan(0);
      expect(disprover.availableCards.length).toBeGreaterThan(0);
    }
  });

  it('질문은 이동 후 현재 방에서 올바른 세 카테고리의 카드로만 가능하다', () => {
    const initial = initGame();
    const rolled = rollDice(initial);
    const moved = movePlayer(rolled, rolled.accessibleRoomIds![0]);
    const validSuggestion = {
      suspectId: SUSPECTS[0].id,
      locationId: moved.players[0].currentRoomId,
      weaponId: WEAPONS[0].id,
    };

    expect(() => makeSuggestion(initial, validSuggestion)).toThrow(/phase/i);
    expect(() => makeSuggestion(rolled, validSuggestion)).toThrow(/phase/i);
    expect(() => makeSuggestion(moved, {
      ...validSuggestion,
      locationId: LOCATION_CARDS.find(c => c.id !== validSuggestion.locationId)!.id,
    })).toThrow(/current room/i);
    expect(() => makeSuggestion(moved, { ...validSuggestion, suspectId: WEAPONS[1].id })).toThrow(/invalid card/i);
    expect(() => makeSuggestion(moved, { ...validSuggestion, weaponId: SUSPECTS[1].id })).toThrow(/invalid card/i);
    expect(() => makeSuggestion(moved, { ...validSuggestion, suspectId: 'suspect_unknown' })).toThrow(/invalid card/i);
    const invalidRoomState = {
      ...moved,
      players: moved.players.map((p, i) => i === 0 ? { ...p, currentRoomId: WEAPONS[1].id } : p),
    };
    expect(() => makeSuggestion(invalidRoomState, {
      ...validSuggestion,
      locationId: WEAPONS[1].id,
    })).toThrow(/invalid card/i);

    const suggested = makeSuggestion(moved, validSuggestion);
    expect(suggested.currentSuggestion).toMatchObject(validSuggestion);
    expect(() => makeSuggestion(suggested, validSuggestion)).toThrow(/phase/i);
  });

  it('반증은 시계방향 최초 해당 카드 소유자만 질문에 포함된 자신의 카드로 할 수 있다', () => {
    const initial = initGame();
    const ready = {
      ...initial,
      phase: 'PLAYING_SUGGEST' as const,
      players: initial.players.map((p, i) => ({
        ...p,
        hand: i === 1 ? [WEAPONS[0], WEAPONS[1]] : i === 2 ? [SUSPECTS[0]] : [],
      })),
    };
    const suggested = makeSuggestion(ready, {
      suspectId: SUSPECTS[0].id,
      locationId: ready.players[0].currentRoomId,
      weaponId: WEAPONS[0].id,
    });

    const valid = resolveDisprove(suggested, ready.players[1].id, WEAPONS[0].id);
    expect(valid.phase).toBe('PLAYING_ACTION_DONE');
    expect(valid.currentSuggestion).toBeUndefined();
    expect(valid.logs.at(-1)?.metadata?.shownCardId).toBe(WEAPONS[0].id);

    expect(() => resolveDisprove(suggested, ready.players[2].id, SUSPECTS[0].id)).toThrow(/responder/i);
    expect(() => resolveDisprove(suggested, ready.players[1].id, SUSPECTS[0].id)).toThrow(/shown card/i);
    expect(() => resolveDisprove(suggested, ready.players[1].id, WEAPONS[1].id)).toThrow(/shown card/i);
    expect(() => resolveDisprove(suggested, ready.players[1].id)).toThrow(/shown card/i);
    expect(() => resolveDisprove(suggested, 'none')).toThrow(/responder/i);
    expect(() => resolveDisprove(ready, ready.players[1].id, WEAPONS[0].id)).toThrow(/awaiting disproof/i);
    expect(() => resolveDisprove(valid, ready.players[1].id, WEAPONS[0].id)).toThrow(/awaiting disproof/i);

    const eliminatedOwner = {
      ...suggested,
      players: suggested.players.map((p, i) => i === 1 ? { ...p, isEliminated: true } : p),
    };
    expect(resolveDisprove(eliminatedOwner, ready.players[1].id, WEAPONS[0].id).phase).toBe('PLAYING_ACTION_DONE');
  });

  it('아무도 반증할 수 없을 때에만 none 응답을 정상적으로 처리한다', () => {
    const initial = initGame({ seed: 42 });
    const ready = {
      ...initial,
      phase: 'PLAYING_SUGGEST' as const,
      players: initial.players.map((p, index) => index === 0
        ? { ...p, currentRoomId: initial.solution.locationId }
        : p),
    };
    const suggested = makeSuggestion(ready, {
      suspectId: initial.solution.suspectId,
      locationId: initial.solution.locationId,
      weaponId: initial.solution.weaponId,
    });

    expect(findNextDisprovingPlayer(suggested.players, 0, suggested.currentSuggestion!)).toBeNull();
    const resolved = resolveDisprove(suggested, 'none');
    expect(resolved.phase).toBe('PLAYING_ACTION_DONE');
    expect(resolved.currentSuggestion).toBeUndefined();
    expect(resolved.logs.at(-1)?.metadata?.responderId).toBe('none');

    expect(() => resolveDisprove(suggested, ready.players[1].id)).toThrow(/no player/i);
    expect(() => resolveDisprove(suggested, 'none', WEAPONS[0].id)).toThrow(/no player/i);
  });

  it('정답을 정확히 맞힌 최종 고발(Accusation)은 승리로 끝나야 한다', () => {
    const state = initGame();
    const result = makeAccusation(state, state.solution);

    expect(result.isCorrect).toBe(true);
    expect(result.state.phase).toBe('GAME_OVER');
    expect(result.state.winnerId).toBe(state.players[0].id);
  });

  it('오답인 최종 고발은 플레이어가 탈락 처리되고 다음 턴으로 넘어가야 한다', () => {
    const state = initGame();
    const fakeAccusation = {
      suspectId: 'wrong_suspect',
      locationId: 'wrong_location',
      weaponId: 'wrong_weapon',
    };

    const result = makeAccusation(state, fakeAccusation);
    expect(result.isCorrect).toBe(false);
    expect(result.state.players[0].isEliminated).toBe(true);
    // 다음 플레이어 턴으로 전환
    expect(result.state.currentPlayerIndex).toBe(1);
  });
});

describe('결정적 시드 RNG', () => {
  describe('initGame', () => {
    it('동일한 seed는 항상 동일한 정답 봉투와 동일한 손패 분배를 만든다', () => {
      const a = initGame({ seed: 1234, player1CharacterId: 'suspect_scarlett', player2CharacterId: 'suspect_mustard', locale: 'ko' });
      const b = initGame({ seed: 1234, player1CharacterId: 'suspect_scarlett', player2CharacterId: 'suspect_mustard', locale: 'ko' });

      expect(a.solution).toEqual(b.solution);
      expect(a.seed).toBe(b.seed);
      expect(a.rngCounter).toBe(b.rngCounter);
      for (let i = 0; i < a.players.length; i++) {
        expect(a.players[i].hand.map(c => c.id)).toEqual(b.players[i].hand.map(c => c.id));
      }
    });

    it('seed가 없는 게임은 seed 미지정(rngCounter 0) 상태로 실행된다', () => {
      const state = initGame();
      expect(state.seed).toBeUndefined();
      expect(state.rngCounter).toBe(0);
    });
  });

  describe('rollDice', () => {
    it('같은 seed + 같은 카운터에서 주사위 결과와 도달 가능 방이 재현 가능하다', () => {
      const a = initGame({ seed: 2024 });
      const b = initGame({ seed: 2024 });

      const rolledA = rollDice(a);
      const rolledB = rollDice(b);

      expect(rolledA.diceRolls).toEqual(rolledB.diceRolls);
      expect(rolledA.currentDiceRoll).toBe(rolledB.currentDiceRoll);
      expect(rolledA.accessibleRoomIds).toEqual(rolledB.accessibleRoomIds);
      expect(rolledA.rngCounter).toBe(rolledB.rngCounter);
    });

    it('rngCounter는 롤마다 증가해 다음 롤 결과가 달라질 수 있다', () => {
      const a = initGame({ seed: 777 });
      const rolled1 = rollDice(a);
      const rolled2 = rollDice({ ...rolled1, phase: 'PLAYING_ROLL' });
      expect(rolled1.rngCounter).toBe(1);
      expect(rolled2.rngCounter).toBe(2);

      // 같은 카운터를 재사용하면 같은 결과
      const replay = rollDice({ ...rolled1, phase: 'PLAYING_ROLL' });
      expect(replay.diceRolls).toEqual(rolled2.diceRolls);
    });
  });
});

describe('로그 ID', () => {
  it('같은 순간에 생성된 로그도 ID가 겹치지 않는다', () => {
    const rolled = rollDice(initGame());
    const moved = movePlayer(rolled, rolled.accessibleRoomIds![0]);
    const ids = moved.logs.map(l => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    const again = rollDice(initGame());
    expect(again.logs.at(-1)!.id).not.toBe(rolled.logs.at(-1)!.id);
  });
});

describe('단계(phase) 검증', () => {
  it('주사위를 굴리기 전에는 이동하거나 복도에서 대기할 수 없다', () => {
    const state = initGame();
    expect(() => movePlayer(state, state.players[0].currentRoomId)).toThrow(/phase/i);
    expect(() => waitInHallway(state)).toThrow(/phase/i);
  });

  it('이동 단계에서는 주사위를 다시 굴릴 수 없다', () => {
    const rolled = rollDice(initGame());
    expect(() => rollDice(rolled)).toThrow(/phase/i);
  });

  it('반증 대기·게임 종료 중에는 고발하거나 턴을 넘길 수 없다', () => {
    const state = initGame();
    const accusation = state.solution;
    for (const phase of ['WAITING_DISPROVE', 'GAME_OVER', 'LOBBY'] as const) {
      expect(() => makeAccusation({ ...state, phase }, accusation)).toThrow();
      expect(() => nextTurn({ ...state, phase })).toThrow();
    }
  });

  it('탈락한 플레이어는 고발할 수 없다', () => {
    const state = initGame();
    const eliminated = { ...state, players: state.players.map((p, i) => i === 0 ? { ...p, isEliminated: true } : p) };
    expect(() => makeAccusation(eliminated, state.solution)).toThrow();
  });
});
