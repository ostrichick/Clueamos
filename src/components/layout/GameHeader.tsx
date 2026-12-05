'use client';

import React, { useState } from 'react';
import {
  Volume2,
  VolumeX,
  Music,
  ScrollText,
  Flame,
  RotateCcw,
  LogOut,
  MoreHorizontal,
  X,
} from 'lucide-react';
import { type Player } from '@/engine/types';
import { type SupportedLocale, type TranslationStrings } from '@/i18n/translations';
import { type PlayMode } from '@/store/useGameStore';
import { getPlayerDisplayName } from '@/engine/engine';

interface GameHeaderProps {
  t: TranslationStrings;
  locale: SupportedLocale;
  setLocale: (loc: SupportedLocale) => void;
  turnCount: number;
  maxTurns: number;
  playMode: PlayMode;
  roomCode: string | null;
  peerOnline: boolean;
  currentPlayer: Player;
  soundEnabled: boolean;
  toggleSound: () => void;
  bgmActive: boolean;
  toggleBgm: () => void;
  activeTab: 'board' | 'notes';
  setActiveTab: (tab: 'board' | 'notes') => void;
  onScrollToNotes?: () => void;
  isHumanTurn: boolean;
  isMyTurn: boolean;
  onOpenAccuse: () => void;
  onNewGame?: () => void;
  onExitToLobby?: () => void;
}

export const GameHeader: React.FC<GameHeaderProps> = ({
  t,
  locale,
  setLocale,
  turnCount,
  maxTurns,
  playMode,
  roomCode,
  peerOnline,
  currentPlayer,
  soundEnabled,
  toggleSound,
  bgmActive,
  toggleBgm,
  activeTab,
  setActiveTab,
  onScrollToNotes,
  isHumanTurn,
  isMyTurn,
  onOpenAccuse,
  onNewGame,
  onExitToLobby,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const canAccuse = isHumanTurn && isMyTurn && !currentPlayer.isEliminated;
  const viewNotes = onScrollToNotes || (() => setActiveTab(activeTab === 'board' ? 'notes' : 'board'));
  const closeMenu = () => setMobileMenuOpen(false);

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-slate-900/95 px-3 py-2 sm:px-6 sm:py-3 backdrop-blur-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
      {/* 왼쪽: 브랜드/라운드/방 + 모바일 더보기 */}
      <div className="flex min-w-0 w-full sm:w-auto items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
          <span className="font-extrabold text-amber-400 tracking-tight text-base sm:text-lg">Clueamos</span>
          <div className="text-[10px] sm:text-xs px-2 py-1 rounded-full bg-slate-800 border border-slate-700 text-slate-300 whitespace-nowrap">
            {t.round} {turnCount} / {maxTurns}
          </div>

          {(playMode === 'host' || playMode === 'guest') && (
            <div className="flex min-w-0 items-center gap-1.5 px-2 py-1 rounded-full bg-slate-800/90 border border-slate-700 text-[10px] sm:text-xs font-mono">
              {roomCode && <span className="text-slate-200 font-bold">{roomCode}</span>}
              {peerOnline ? (
                <span className="flex items-center gap-1 text-[10px] text-emerald-400 font-semibold font-sans">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="hidden sm:inline">{t.online}</span>
                </span>
              ) : (
                <span className="flex items-center gap-1 text-[10px] text-amber-400 font-semibold font-sans">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
                  <span className="hidden sm:inline">{t.offline}</span>
                </span>
              )}
              <span className="text-[9px] text-amber-400 font-bold hidden sm:inline font-sans">({playMode.toUpperCase()})</span>
            </div>
          )}
        </div>

        {/* 모바일 더보기: 언어/사운드/BGM/새 게임/나가기 */}
        <button
          type="button"
          aria-label={t.moreOptions}
          aria-expanded={mobileMenuOpen}
          onClick={() => setMobileMenuOpen(open => !open)}
          className="sm:hidden p-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 active:scale-95"
        >
          {mobileMenuOpen ? <X className="w-4 h-4" /> : <MoreHorizontal className="w-4 h-4" />}
        </button>
      </div>

      {/* 가운데: 현재 차례 + 모바일 수첩/고발 */}
      <div className="flex min-w-0 w-full sm:w-auto items-center justify-between sm:justify-center gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <div
            className="w-3 h-3 rounded-full animate-pulse shrink-0"
            style={{ backgroundColor: currentPlayer.color }}
          />
          <span className="text-xs sm:text-sm font-bold text-slate-200 truncate max-w-[150px] sm:max-w-[220px] lg:max-w-none">
            {getPlayerDisplayName(currentPlayer, locale)}{t.turn}
          </span>
          <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700 hidden md:inline-block">
            {currentPlayer.type === 'human' ? t.player : t.detective}
          </span>
        </div>

        <div className="flex sm:hidden items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={viewNotes}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-400 active:scale-95"
            title={t.viewNotes}
          >
            <ScrollText className="w-4 h-4" />
          </button>
          {canAccuse && (
            <button
              type="button"
              onClick={onOpenAccuse}
              className="p-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white active:scale-95 shadow-md shadow-rose-900/30"
              title={t.finalAccusationBtn}
            >
              <Flame className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* 데스크톱: 전체 유틸리티 */}
      <div className="hidden sm:flex items-center gap-2 flex-wrap justify-end">
        <div className="flex items-center bg-slate-800 border border-slate-700 rounded-lg p-0.5 text-xs font-semibold">
          <button
            onClick={() => setLocale('en')}
            className={`px-2 py-1 rounded ${locale === 'en' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-slate-200'}`}
          >
            EN
          </button>
          <button
            onClick={() => setLocale('es')}
            className={`px-2 py-1 rounded ${locale === 'es' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-slate-200'}`}
          >
            ES
          </button>
          <button
            onClick={() => setLocale('ko')}
            className={`px-2 py-1 rounded ${locale === 'ko' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-slate-200'}`}
          >
            KO
          </button>
        </div>

        <button
          onClick={toggleSound}
          title={soundEnabled ? t.soundOff : t.soundOn}
          className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 transition-colors"
        >
          {soundEnabled ? <Volume2 className="w-4 h-4 text-amber-400" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
        </button>

        <button
          onClick={toggleBgm}
          title={t.bgmMusic}
          className={`p-2 rounded-lg border transition-all ${
            bgmActive
              ? 'bg-amber-500/20 border-amber-500 text-amber-400 shadow-sm shadow-amber-500/30 ring-1 ring-amber-500/40'
              : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-400'
          }`}
        >
          <Music className={`w-4 h-4 ${bgmActive ? 'animate-pulse text-amber-400' : ''}`} />
        </button>

        <button
          onClick={viewNotes}
          className="text-xs font-bold px-3 py-2 rounded-lg border bg-slate-800 hover:bg-slate-700 border-slate-700 text-amber-400 hover:text-amber-300 transition-all flex items-center gap-1.5 cursor-pointer shadow-sm active:scale-95"
          title={t.viewNotes}
        >
          <ScrollText className="w-4 h-4 text-amber-400" />
          <span className="hidden md:inline">{t.viewNotes}</span>
        </button>

        {canAccuse && (
          <button
            onClick={onOpenAccuse}
            className="text-xs font-bold px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white transition-colors flex items-center gap-1.5 shadow-md shadow-rose-900/30"
          >
            <Flame className="w-4 h-4" />
            <span className="hidden md:inline">{t.finalAccusationBtn}</span>
          </button>
        )}

        {onNewGame && (
          <button
            onClick={onNewGame}
            title={t.newGame}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-400 hover:text-slate-200 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        )}

        {onExitToLobby && (
          <button
            onClick={onExitToLobby}
            title={t.exitToLobby}
            className="p-2 rounded-lg bg-slate-800 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/60 text-slate-400 hover:text-rose-300 transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
          >
            <LogOut className="w-4 h-4 text-rose-400" />
          </button>
        )}
      </div>

      {/* 모바일 더보기 메뉴 */}
      {mobileMenuOpen && (
        <div className="sm:hidden absolute right-2 top-full mt-1 w-56 rounded-2xl border border-slate-700 bg-slate-900/98 p-2 shadow-2xl z-50">
          <div className="flex items-center justify-between px-1 pb-2">
            <span className="text-[10px] font-bold text-slate-400">{t.languageLabel}</span>
            <div className="flex items-center bg-slate-800 border border-slate-700 rounded-lg p-0.5 text-[10px] font-semibold">
              {(['en', 'es', 'ko'] as const).map(l => (
                <button
                  key={l}
                  onClick={() => { setLocale(l); closeMenu(); }}
                  className={`px-2 py-1 rounded ${locale === l ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400'}`}
                >
                  {l.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={() => { toggleSound(); closeMenu(); }}
              className="flex items-center gap-1.5 px-2 py-2 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-200"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4 text-amber-400" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
              <span>{soundEnabled ? t.soundOff : t.soundOn}</span>
            </button>
            <button
              onClick={() => { toggleBgm(); closeMenu(); }}
              className="flex items-center gap-1.5 px-2 py-2 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-200"
            >
              <Music className={`w-4 h-4 ${bgmActive ? 'text-amber-400' : 'text-slate-500'}`} />
              <span>BGM</span>
            </button>
            {onNewGame && (
              <button
                onClick={() => { onNewGame(); closeMenu(); }}
                className="flex items-center gap-1.5 px-2 py-2 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-200"
              >
                <RotateCcw className="w-4 h-4 text-slate-400" />
                <span>{t.newGame}</span>
              </button>
            )}
            {onExitToLobby && (
              <button
                onClick={() => { onExitToLobby(); closeMenu(); }}
                className="flex items-center gap-1.5 px-2 py-2 rounded-lg bg-rose-950/60 border border-rose-700/60 text-xs text-rose-200"
              >
                <LogOut className="w-4 h-4 text-rose-400" />
                <span>{t.exitToLobby}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
