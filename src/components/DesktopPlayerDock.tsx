import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Check,
  ListMusic,
  Loader2,
  Maximize2,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MusicTrack, RepeatMode } from '../types/music';
import { formatDuration } from '../utils/audioMetadata';
import {
  extractCoverAccentColor,
  getInitialCoverAccent,
  hexToRgba,
} from '../utils/coverAccent';
import { CoverArtwork } from './CoverArtwork';

interface DesktopPlayerDockProps {
  activeTrack: MusicTrack | null;
  isPlaying: boolean;
  isBuffering?: boolean;
  showVisualizer: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  currentTime: number;
  duration: number;
  isMuted: boolean;
  onTogglePlay: () => void;
  onToggleVisualizer: () => void;
  onToggleSave: (trackId: string) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onPrevTrack: () => void;
  onNextTrack: () => void;
  onSeek: (time: number) => void;
  onToggleMute: () => void;
  onOpenLyrics: () => void;
  onOpenQueue: () => void;
  onOpenSettings: () => void;
  onOpenExpandedPlayer: () => void;
}

export const DesktopPlayerDock: React.FC<DesktopPlayerDockProps> = ({
  activeTrack,
  isPlaying,
  isBuffering = false,
  showVisualizer,
  shuffle,
  repeatMode,
  currentTime,
  duration,
  isMuted,
  onTogglePlay,
  onToggleVisualizer,
  onToggleSave,
  onToggleShuffle,
  onCycleRepeat,
  onPrevTrack,
  onNextTrack,
  onSeek,
  onToggleMute,
  onOpenLyrics,
  onOpenQueue,
  onOpenSettings,
  onOpenExpandedPlayer,
}) => {
  const trackBarRef = useRef<HTMLDivElement | null>(null);
  const [draggingSeek, setDraggingSeek] = useState(false);
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const [accentHex, setAccentHex] = useState<string>(() =>
    getInitialCoverAccent(activeTrack?.coverUrl, activeTrack?.accentColor)
  );

  useEffect(() => {
    if (!activeTrack) return;
    let active = true;
    setAccentHex(
      getInitialCoverAccent(activeTrack.coverUrl, activeTrack.accentColor)
    );
    extractCoverAccentColor(activeTrack.coverUrl, activeTrack.accentColor).then(
      (color) => {
        if (active) setAccentHex(color);
      }
    );
    return () => {
      active = false;
    };
  }, [activeTrack?.id, activeTrack?.coverUrl, activeTrack?.accentColor]);

  const effectiveDuration = activeTrack
    ? duration > 0
      ? duration
      : activeTrack.duration || 0
    : 0;

  const getRatioFromClientX = useCallback((clientX: number) => {
    const el = trackBarRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return null;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  }, []);

  useEffect(() => {
    if (!draggingSeek) return;
    const onMove = (e: PointerEvent) => {
      const pct = getRatioFromClientX(e.clientX);
      if (pct !== null) setDragRatio(pct);
    };
    const onUp = (e: PointerEvent) => {
      const pct = getRatioFromClientX(e.clientX);
      if (pct !== null && effectiveDuration > 0) {
        onSeek(pct * effectiveDuration);
      }
      setDraggingSeek(false);
      setDragRatio(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [draggingSeek, effectiveDuration, getRatioFromClientX, onSeek]);

  if (!activeTrack) return null;

  const liveRatio =
    effectiveDuration > 0
      ? Math.min(1, Math.max(0, currentTime / effectiveDuration))
      : 0;
  const displayRatio = draggingSeek && dragRatio !== null ? dragRatio : liveRatio;
  const displayTime =
    draggingSeek && dragRatio !== null ? dragRatio * effectiveDuration : currentTime;
  const progressPct = displayRatio * 100;

  const albumLabel =
    activeTrack.album &&
    activeTrack.album !== activeTrack.artist &&
    activeTrack.album !== activeTrack.title
      ? activeTrack.album
      : '';

  const deckGlow = hexToRgba(accentHex, 0.14);
  const accentSoft = hexToRgba(accentHex, 0.34);
  const accentMid = hexToRgba(accentHex, 0.48);

  return (
    <footer
      aria-label="Barra de reprodução principal"
      className="hidden lg:block fixed bottom-0 left-0 right-0 z-40 px-4 pb-3 pointer-events-none"
    >
      <div className="pointer-events-auto max-w-[1600px] mx-auto grid grid-cols-[minmax(240px,1fr)_minmax(420px,580px)_auto] items-stretch gap-1.5 rounded-[26px] bg-[#0B0B0F]/97 border border-white/[0.08] p-1.5 shadow-[0_14px_34px_rgba(0,0,0,0.72)]">
        {/* Left Module: Artwork + Track Meta + Save Key */}
        <div
          className="relative overflow-hidden rounded-[20px] bg-[#121216] border border-white/[0.06] px-3.5 py-2 flex items-center gap-3 min-w-0"
          style={{
            backgroundImage: `radial-gradient(110% 140% at 0% 50%, ${deckGlow} 0%, transparent 65%)`,
          }}
        >
          <button
            type="button"
            onClick={onOpenExpandedPlayer}
            className="relative w-12 h-12 rounded-[14px] overflow-hidden bg-zinc-900 border border-white/[0.08] shrink-0 group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
            title="Expandir player"
            aria-label={`Expandir player de ${activeTrack.title}`}
          >
            <CoverArtwork
              src={activeTrack.coverUrl}
              alt={activeTrack.title}
              accentColor={accentHex}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
            {isPlaying && (
              <span
                className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/75 inline-flex items-end gap-[2px] h-3.5 group-hover:opacity-0 transition-opacity"
                aria-hidden="true"
              >
                <span
                  className="w-[2px] h-full rounded-full eq-bar-1"
                  style={{ backgroundColor: accentHex }}
                />
                <span
                  className="w-[2px] h-full rounded-full eq-bar-2"
                  style={{ backgroundColor: accentHex }}
                />
                <span
                  className="w-[2px] h-full rounded-full eq-bar-3"
                  style={{ backgroundColor: accentHex }}
                />
              </span>
            )}
            <span className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
              <Maximize2 className="w-4 h-4 text-white" />
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenExpandedPlayer}
            className="min-w-0 flex-1 text-left group focus-visible:outline-none"
          >
            <p className="font-display text-[14px] font-bold text-white tracking-tight truncate group-hover:text-zinc-200 transition-colors">
              {activeTrack.title}
            </p>
            <p className="text-xs text-zinc-400 truncate mt-0.5">
              {albumLabel ? `${activeTrack.artist} · ${albumLabel}` : activeTrack.artist}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onToggleSave(activeTrack.id)}
            aria-label={
              activeTrack.isSaved ? 'Remover das curtidas' : 'Salvar na coleção'
            }
            aria-pressed={activeTrack.isSaved}
            title={activeTrack.isSaved ? 'Salva na coleção' : 'Salvar na coleção'}
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/[0.08] transition-[transform,background-color] duration-150 active:scale-90 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
          >
            <span
              className="relative w-6 h-6 rounded-full border-[1.5px] flex items-center justify-center transition-colors"
              style={{
                borderColor: activeTrack.isSaved
                  ? accentHex
                  : 'rgba(255,255,255,0.68)',
                color: activeTrack.isSaved ? accentHex : '#ffffff',
                backgroundColor: activeTrack.isSaved
                  ? hexToRgba(accentHex, 0.14)
                  : 'transparent',
              }}
            >
              {activeTrack.isSaved ? (
                <Check className="w-3 h-3 stroke-[2.6]" />
              ) : (
                <>
                  <Play className="w-2 h-2 fill-current ml-0.5" />
                  <span className="absolute -bottom-1 -right-1 w-3 h-3 rounded-full bg-[#121216] flex items-center justify-center">
                    <Plus className="w-2 h-2 text-white stroke-[2.8]" />
                  </span>
                </>
              )}
            </span>
          </button>
        </div>

        {/* Center Module: Tactile Hi-Fi Transport + Pointer-Drag Scrubber */}
        <div
          className="rounded-[20px] bg-[#121216] border border-white/[0.06] px-5 py-2 flex flex-col justify-center gap-1.5"
          style={{
            backgroundImage: `radial-gradient(90% 130% at 50% 0%, ${hexToRgba(accentHex, 0.09)} 0%, transparent 72%)`,
          }}
        >
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onToggleShuffle}
              aria-label="Ordem aleatória"
              aria-pressed={shuffle}
              title="Ordem aleatória"
              className="relative w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/[0.07] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
              style={{ color: shuffle ? accentHex : '#a1a1aa' }}
            >
              <Shuffle className="w-3.5 h-3.5" />
              {shuffle && (
                <span
                  className="absolute bottom-1 w-1 h-1 rounded-full"
                  style={{ backgroundColor: accentHex }}
                  aria-hidden="true"
                />
              )}
            </button>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onPrevTrack}
                aria-label="Faixa anterior"
                className="w-9 h-9 rounded-full bg-[#1B1B21] hover:bg-[#25252D] border border-white/[0.06] text-zinc-100 flex items-center justify-center active:scale-95 transition-[transform,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
              >
                <SkipBack className="w-3.5 h-3.5 fill-current" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pausar' : 'Tocar'}
                className="w-16 h-9 rounded-full bg-[#F4F4F5] hover:bg-white text-[#0B0B0E] flex items-center justify-center active:scale-95 transition-[transform,background-color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
                style={{
                  boxShadow: isPlaying
                    ? `0 0 0 3px ${hexToRgba(accentHex, 0.24)}, 0 6px 18px rgba(0,0,0,0.45)`
                    : '0 4px 14px rgba(0,0,0,0.38)',
                }}
              >
                {isBuffering ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={onNextTrack}
                aria-label="Próxima faixa"
                className="w-9 h-9 rounded-full bg-[#1B1B21] hover:bg-[#25252D] border border-white/[0.06] text-zinc-100 flex items-center justify-center active:scale-95 transition-[transform,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
              >
                <SkipForward className="w-3.5 h-3.5 fill-current" />
              </button>
            </div>

            <button
              type="button"
              onClick={onCycleRepeat}
              aria-label="Repetição"
              aria-pressed={repeatMode !== 'off'}
              title={
                repeatMode === 'one'
                  ? 'Repetir faixa atual'
                  : repeatMode === 'all'
                    ? 'Repetir fila'
                    : 'Ativar repetição'
              }
              className="relative w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/[0.07] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
              style={{ color: repeatMode !== 'off' ? accentHex : '#a1a1aa' }}
            >
              {repeatMode === 'one' ? (
                <Repeat1 className="w-3.5 h-3.5" />
              ) : (
                <Repeat className="w-3.5 h-3.5" />
              )}
              {repeatMode !== 'off' && (
                <span
                  className="absolute bottom-1 w-1 h-1 rounded-full"
                  style={{ backgroundColor: accentHex }}
                  aria-hidden="true"
                />
              )}
            </button>
          </div>

          <div className="w-full flex items-center gap-3">
            <span className="font-mono text-[11px] text-zinc-300 tabular-nums w-9 text-right shrink-0">
              {formatDuration(displayTime)}
            </span>

            <div
              ref={trackBarRef}
              role="slider"
              tabIndex={0}
              aria-label="Progresso da música"
              aria-valuemin={0}
              aria-valuemax={Math.round(effectiveDuration)}
              aria-valuenow={Math.round(displayTime)}
              onPointerDown={(e) => {
                if (effectiveDuration <= 0) return;
                const pct = getRatioFromClientX(e.clientX);
                if (pct === null) return;
                setDraggingSeek(true);
                setDragRatio(pct);
                onSeek(pct * effectiveDuration);
              }}
              onKeyDown={(e) => {
                if (effectiveDuration <= 0) return;
                if (e.key === 'ArrowRight') {
                  onSeek(Math.min(effectiveDuration, currentTime + 5));
                } else if (e.key === 'ArrowLeft') {
                  onSeek(Math.max(0, currentTime - 5));
                }
              }}
              className="relative flex-1 h-5 flex items-center cursor-pointer select-none touch-none group focus-visible:outline-none"
            >
              <div className="relative w-full h-[4px] rounded-full bg-white/[0.12] overflow-visible">
                <div
                  className="absolute inset-y-0 left-0 rounded-full"
                  style={{
                    width: `${progressPct}%`,
                    background: `linear-gradient(90deg, ${accentSoft} 0%, ${accentHex} 100%)`,
                  }}
                />
                <span
                  className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full transition-transform duration-150 ${
                    draggingSeek ? 'scale-125' : 'group-hover:scale-115'
                  }`}
                  style={{
                    left: `${progressPct}%`,
                    backgroundColor: '#F4F4F5',
                    boxShadow: `0 0 0 2.5px ${accentMid}, 0 2px 8px rgba(0,0,0,0.65)`,
                  }}
                />
              </div>
            </div>

            <span className="font-mono text-[11px] text-zinc-400 tabular-nums w-9 shrink-0">
              {effectiveDuration > 0 ? formatDuration(effectiveDuration) : '--:--'}
            </span>
          </div>
        </div>

        {/* Right Module: Lyrics + Spectrum + EQ + Volume */}
        <div className="rounded-[20px] bg-[#121216] border border-white/[0.06] px-3 py-2 flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenLyrics}
            className="h-9 pl-3.5 pr-1.5 rounded-full bg-[#1B1B21] hover:bg-[#25252D] border border-white/[0.07] text-white text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
          >
            <span>Letras</span>
            <span
              className="w-6.5 h-6.5 rounded-full flex items-center justify-center transition-colors"
              style={{
                backgroundColor: activeTrack.isSyncingLyrics
                  ? hexToRgba(accentHex, 0.2)
                  : '#2A2A32',
                color: activeTrack.isSyncingLyrics ? accentHex : '#ffffff',
              }}
            >
              {activeTrack.isSyncingLyrics ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Maximize2 className="w-3 h-3" />
              )}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleVisualizer}
            aria-label="Alternar visualizador de áudio"
            aria-pressed={showVisualizer}
            title="Espectro de áudio"
            className="relative w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/[0.07] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
            style={{ color: showVisualizer ? accentHex : '#a1a1aa' }}
          >
            <Activity className="w-4 h-4" />
            {showVisualizer && (
              <span
                className="absolute bottom-1 w-1 h-1 rounded-full"
                style={{ backgroundColor: accentHex }}
                aria-hidden="true"
              />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenQueue}
            aria-label="Abrir fila de reprodução"
            title="Fila de reprodução"
            className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.07] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
          >
            <ListMusic className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Equalizador ao vivo"
            title="Equalizador ao vivo"
            className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.07] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Ativar som' : 'Silenciar'}
            aria-pressed={isMuted}
            title={isMuted ? 'Ativar som' : 'Silenciar'}
            className={`w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/[0.07] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266] ${
              isMuted ? 'text-rose-400' : 'text-zinc-400 hover:text-white'
            }`}
          >
            {isMuted ? (
              <VolumeX className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>
    </footer>
  );
};
