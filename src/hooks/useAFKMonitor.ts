import { useCallback, useEffect, useRef, useState } from 'react';
import { useGameStore } from '@/store/useGameStore';
import type { GamePhase } from '@/engine/types';

/** 2 minutes of inactivity shows the warning; after 3 minutes the AI takes over. */
export const AFK_WARNING_SECONDS = 120;
export const AFK_TAKEOVER_SECONDS = 180;
/** Countdown window shown in the warning modal (takeover - warning). */
export const AFK_WARNING_WINDOW_SECONDS = AFK_TAKEOVER_SECONDS - AFK_WARNING_SECONDS;

interface UseAFKMonitorOptions {
  gameStarted: boolean;
  isMyTurn: boolean;
}

/** Pure blocking predicate, exported so the AFK policy can be unit-tested. */
export interface AFKBlockState {
  gamePhase: GamePhase;
  hasDisprovePrompt: boolean;
  hasTurnReview: boolean;
  hasActiveVisual: boolean;
  visualPhase?: 'asking' | 'disproved' | 'undisproven';
  hasPrivateClue: boolean;
  isRollingDice: boolean;
}

export function isAFKBlocked(state: AFKBlockState): boolean {
  // The disprover must be watched even while the public "asking" visual is open.
  const askingWhileDisproving =
    state.hasDisprovePrompt && state.hasActiveVisual && state.visualPhase === 'asking';
  return (
    (!state.hasDisprovePrompt && state.gamePhase === 'WAITING_DISPROVE') ||
    state.hasTurnReview ||
    (state.hasActiveVisual && !askingWhileDisproving) ||
    state.hasPrivateClue ||
    state.isRollingDice
  );
}

/**
 * AFK(자리 비움) 감지 훅.
 *  - 120초 경과: AFK 경고 카운트다운 노출 (afkSecondsRemaining)
 *  - 180초 경과: AI 자동 대리 플레이 시작 (auto-play)
 *
 * 대기성 상태(반증 대기, 비공개 단서, 턴 리뷰, 주사위 연출)에서는 타이머를 멈춘다.
 * 반증 담당자는 자신의 턴이 아니어도 pendingDisprovePrompt가 있으면 감시한다.
 */
export function useAFKMonitor({ gameStarted, isMyTurn }: UseAFKMonitorOptions) {
  const gamePhase = useGameStore(s => s.gameState.phase);
  const isAutoPlaying = useGameStore(s => s.isAutoPlaying);
  const turnReviewState = useGameStore(s => s.turnReviewState);
  const pendingDisprovePrompt = useGameStore(s => s.pendingDisprovePrompt);
  const activeHypothesisVisual = useGameStore(s => s.activeHypothesisVisual);
  const lastSecretClue = useGameStore(s => s.lastSecretClue);
  const isRollingDice = useGameStore(s => s.isRollingDice);
  const executeAutoPlayTurn = useGameStore(s => s.executeAutoPlayTurn);
  const setIsAutoPlaying = useGameStore(s => s.setIsAutoPlaying);

  const [afkSecondsRemaining, setAfkSecondsRemaining] = useState<number | null>(null);
  const lastActivityRef = useRef<number>(0);
  const [activityTick, setActivityTick] = useState(0);

  const markActivity = useCallback(() => {
    lastActivityRef.current = Date.now();
    setActivityTick(t => t + 1);
  }, []);

  // 전역 사용자 상호작용 감지 (클릭, 터치, 키보드)
  useEffect(() => {
    lastActivityRef.current = Date.now();
    const onActivity = () => markActivity();
    window.addEventListener('pointerdown', onActivity);
    window.addEventListener('keydown', onActivity);
    window.addEventListener('touchstart', onActivity);
    return () => {
      window.removeEventListener('pointerdown', onActivity);
      window.removeEventListener('keydown', onActivity);
      window.removeEventListener('touchstart', onActivity);
    };
  }, [markActivity]);

  const hasDisprovePrompt = Boolean(pendingDisprovePrompt) && gamePhase === 'WAITING_DISPROVE';
  // The disprover may be waiting while another player is the current turn owner.
  const isActingTurn = isMyTurn || hasDisprovePrompt;

  // Blocking overlays must not be auto-dismissed by the AFK controller.
  const isBlocked = isAFKBlocked({
    gamePhase,
    hasDisprovePrompt,
    hasTurnReview: Boolean(turnReviewState?.active),
    hasActiveVisual: Boolean(activeHypothesisVisual),
    visualPhase: activeHypothesisVisual?.phase,
    hasPrivateClue: Boolean(lastSecretClue),
    isRollingDice,
  });

  // Pause/resume: restart the inactivity clock when a blocking overlay closes,
  // so a 200s wait does not immediately trigger a takeover on resume.
  const blockedRef = useRef(false);
  useEffect(() => {
    if (isBlocked) {
      blockedRef.current = true;
      return;
    }
    if (blockedRef.current) {
      blockedRef.current = false;
      lastActivityRef.current = Date.now();
    }
  }, [isBlocked]);

  // 턴/반증 담당 시작 시 활동 기준 시각 갱신
  useEffect(() => {
    lastActivityRef.current = Date.now();
  }, [isActingTurn]);

  // 메인 AFK 타이머: setTimeout 경계 기반 (아무 활동이 없는 동안만 동작)
  useEffect(() => {
    if (!gameStarted || gamePhase === 'GAME_OVER' || isAutoPlaying || !isActingTurn || isBlocked) return;

    let timeoutId: number | null = null;
    let countdownId: number | null = null;

    const clearTimers = () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      if (countdownId !== null) window.clearInterval(countdownId);
      timeoutId = null;
      countdownId = null;
    };

    const startCountdown = (elapsed: number) => {
      setAfkSecondsRemaining(Math.max(0, Math.ceil(AFK_TAKEOVER_SECONDS - elapsed)));
      countdownId = window.setInterval(() => {
        const e = (Date.now() - lastActivityRef.current) / 1000;
        if (e >= AFK_TAKEOVER_SECONDS) {
          if (countdownId !== null) window.clearInterval(countdownId);
          countdownId = null;
          setAfkSecondsRemaining(null);
          setIsAutoPlaying(true);
          void executeAutoPlayTurn();
          return;
        }
        setAfkSecondsRemaining(Math.max(0, Math.ceil(AFK_TAKEOVER_SECONDS - e)));
      }, 1000);
    };

    const checkNow = () => {
      const elapsed = (Date.now() - lastActivityRef.current) / 1000;
      if (elapsed >= AFK_TAKEOVER_SECONDS) {
        setAfkSecondsRemaining(null);
        setIsAutoPlaying(true);
        void executeAutoPlayTurn();
        return;
      }
      if (elapsed >= AFK_WARNING_SECONDS) {
        startCountdown(elapsed);
        return;
      }
      // 다음 경고 경계까지 재예약 (정상 플레이 중에는 폴링 없음)
      setAfkSecondsRemaining(null);
      timeoutId = window.setTimeout(checkNow, Math.max(250, (AFK_WARNING_SECONDS - elapsed) * 1000));
    };

    timeoutId = window.setTimeout(checkNow, 300);
    return clearTimers;
  }, [
    gameStarted,
    gamePhase,
    isActingTurn,
    isBlocked,
    isAutoPlaying,
    activityTick,
    executeAutoPlayTurn,
    setIsAutoPlaying,
  ]);

  const dismissAfkWarning = useCallback(() => {
    markActivity();
    setAfkSecondsRemaining(null);
  }, [markActivity]);

  // Hide the warning immediately while a blocking overlay/turn review is open.
  return { afkSecondsRemaining: isBlocked ? null : afkSecondsRemaining, markActivity, dismissAfkWarning };
}
