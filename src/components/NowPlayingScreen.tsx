import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Loader2,
  Maximize2,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
} from 'lucide-react';
import { MusicTrack, PlayerSettings, RepeatMode } from '../types/music';
import { formatDuration } from '../utils/audioMetadata';
import {
  extractCoverAccentColor,
  getInitialCoverAccent,
  hexToRgba,
} from '../utils/coverAccent';
import { getActiveLyricState, parseLyrics } from '../utils/lyricsParser';
import { CoverArtwork } from './CoverArtwork';

interface NowPlayingScreenProps {
  isOpen: boolean;
  track: MusicTrack | null;
  queueTracks?: MusicTrack[];
  isPlaying: boolean;
  isBuffering?: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  currentTime: number;
  duration: number;
  queueCount: number;
  queueIndex: number;
  analyser: AnalyserNode | null;
  settings: PlayerSettings;
  onClose: () => void;
  onSelectTrack?: (track: MusicTrack) => void;
  onTogglePlay: () => void;
  onPrevTrack: () => void;
  onNextTrack: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onSeek: (time: number) => void;
  onToggleSave: (trackId: string) => void;
  onOpenLyrics: () => void;
  onOpenEq: () => void;
  onOpenQueue: () => void;
  onOpenOptions: (track: MusicTrack) => void;
  onPullExternalTrack?: (track: MusicTrack) => void;
}

/**
 * Compact live audio waveform tied to the real Web Audio Analyser node.
 * Falls back to calm minimal bars when paused or analyser is unavailable.
 */
const LivePillWaveform: React.FC<{
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  accentHex: string;
}> = ({ analyser, isPlaying, accentHex }) => {
  const barsRef = useRef<Array<HTMLSpanElement | null>>([]);
  const barHeights = [0.34, 0.62, 0.92, 0.56, 1, 0.68, 0.4];

  useEffect(() => {
    let rafId = 0;
    const buffer = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;

    const resetBars = () => {
      barsRef.current.forEach((el, idx) => {
        if (!el) return;
        el.style.transform = `scaleY(${barHeights[idx] * (isPlaying ? 0.65 : 0.42)})`;
        el.style.opacity = isPlaying ? '0.92' : '0.45';
      });
    };

    if (!isPlaying || !analyser || !buffer) {
      resetBars();
      return;
    }

    let lastTick = 0;
    const tick = (now: number) => {
      if (now - lastTick >= 50) {
        lastTick = now;
        analyser.getByteFrequencyData(buffer);
        const binStep = Math.max(1, Math.floor(buffer.length / 24));
        barsRef.current.forEach((el, idx) => {
          if (!el) return;
          const bin = buffer[Math.min(buffer.length - 1, 1 + idx * binStep)] || 0;
          const norm = bin / 255;
          const scale = Math.max(0.24, Math.min(1, 0.24 + norm * 0.85));
          el.style.transform = `scaleY(${scale.toFixed(3)})`;
          el.style.opacity = (0.58 + norm * 0.42).toFixed(2);
        });
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [analyser, isPlaying]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <span
      className="inline-flex items-center gap-[3px] h-5 shrink-0"
      aria-hidden="true"
    >
      {barHeights.map((baseH, idx) => (
        <span
          key={idx}
          ref={(node) => {
            barsRef.current[idx] = node;
          }}
          className="w-[2px] h-full rounded-full origin-center transition-opacity duration-150"
          style={{
            backgroundColor: idx === 3 || idx === 4 ? '#ffffff' : hexToRgba(accentHex, 0.85),
            transform: `scaleY(${baseH * 0.42})`,
          }}
        />
      ))}
    </span>
  );
};

interface CarouselSlot {
  track: MusicTrack;
  offset: number; // -2, -1, 0, +1, +2
}

export const NowPlayingScreen: React.FC<NowPlayingScreenProps> = ({
  isOpen,
  track,
  queueTracks = [],
  isPlaying,
  isBuffering = false,
  shuffle,
  repeatMode,
  currentTime,
  duration,
  queueCount,
  queueIndex,
  analyser,
  settings,
  onClose,
  onSelectTrack,
  onTogglePlay,
  onPrevTrack,
  onNextTrack,
  onToggleShuffle,
  onCycleRepeat,
  onSeek,
  onToggleSave,
  onOpenLyrics,
  onOpenEq,
  onOpenQueue,
  onOpenOptions,
  onPullExternalTrack,
}) => {
  const trackBarRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const swipeStartXRef = useRef<number | null>(null);
  const swipeDeltaRef = useRef<number>(0);
  const didSwipeRef = useRef<boolean>(false);

  const [draggingSeek, setDraggingSeek] = useState(false);
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const [swipeOffsetPx, setSwipeOffsetPx] = useState(0);
  const [accentHex, setAccentHex] = useState<string>(() =>
    getInitialCoverAccent(track?.coverUrl, track?.accentColor)
  );

  useEffect(() => {
    if (!track) return;
    let active = true;
    setAccentHex(getInitialCoverAccent(track.coverUrl, track.accentColor));
    extractCoverAccentColor(track.coverUrl, track.accentColor).then((color) => {
      if (active) setAccentHex(color);
    });
    return () => {
      active = false;
    };
  }, [track?.id, track?.coverUrl, track?.accentColor]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (dialogs.length > 0 && dialogs[dialogs.length - 1] !== dialogRef.current) {
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const effectiveDuration = track
    ? duration > 0
      ? duration
      : track.duration || 0
    : 0;

  const liveRatio =
    effectiveDuration > 0
      ? Math.min(1, Math.max(0, currentTime / effectiveDuration))
      : 0;

  const displayRatio = draggingSeek && dragRatio !== null ? dragRatio : liveRatio;
  const displayTime =
    draggingSeek && dragRatio !== null ? dragRatio * effectiveDuration : currentTime;

  const getRatioFromClientX = useCallback((clientX: number) => {
    const el = trackBarRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return null;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  }, []);

  const seekAtClientX = useCallback(
    (clientX: number) => {
      const pct = getRatioFromClientX(clientX);
      if (pct === null || effectiveDuration <= 0) return;
      setDragRatio(pct);
      onSeek(pct * effectiveDuration);
    },
    [effectiveDuration, getRatioFromClientX, onSeek]
  );

  useEffect(() => {
    if (!draggingSeek) return;
    const onMove = (e: PointerEvent) => {
      const pct = getRatioFromClientX(e.clientX);
      if (pct === null) return;
      setDragRatio(pct);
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

  const parsedLines = useMemo(() => parseLyrics(track?.lyricsLrc), [track?.lyricsLrc]);
  const lyricState = useMemo(
    () => getActiveLyricState(parsedLines, currentTime, effectiveDuration),
    [parsedLines, currentTime, effectiveDuration]
  );
  const activeLine =
    lyricState.activeIndex >= 0 ? parsedLines[lyricState.activeIndex] : null;

  // Build up to 5 visible 3D cover-flow slots centered around the active track
  const carouselSlots = useMemo<CarouselSlot[]>(() => {
    if (!track) return [];
    const list = queueTracks.length > 0 ? queueTracks : [track];
    const centerIdx = Math.max(
      0,
      list.findIndex((item) => item.id === track.id)
    );
    const total = list.length;

    if (total === 1) {
      return [{ track: list[0], offset: 0 }];
    }

    const slots: CarouselSlot[] = [];
    const offsets = total >= 5 ? [-2, -1, 0, 1, 2] : total >= 3 ? [-1, 0, 1] : [0, 1];
    const seen = new Set<string>();

    for (const offset of offsets) {
      const wrapped = (centerIdx + offset + total * 4) % total;
      const item = list[wrapped];
      if (!item) continue;
      const slotKey = `${item.id}_${offset}`;
      if (seen.has(slotKey)) continue;
      seen.add(slotKey);
      slots.push({ track: item, offset });
    }
    return slots;
  }, [track, queueTracks]);

  if (!isOpen || !track) return null;

  const isStreamingExternal = track.id.startsWith('youtube_');

  const handlePrimaryCollectionAction = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isStreamingExternal && onPullExternalTrack) {
      onPullExternalTrack(track);
      return;
    }
    onToggleSave(track.id);
  };

  const handleCarouselPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button[data-card-action="true"]')) {
      return;
    }
    swipeStartXRef.current = e.clientX;
    swipeDeltaRef.current = 0;
    didSwipeRef.current = false;
  };

  const handleCarouselPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (swipeStartXRef.current === null) return;
    const dx = e.clientX - swipeStartXRef.current;
    swipeDeltaRef.current = dx;
    if (Math.abs(dx) > 12) didSwipeRef.current = true;
    setSwipeOffsetPx(Math.max(-90, Math.min(90, dx * 0.45)));
  };

  const handleCarouselPointerEnd = () => {
    if (swipeStartXRef.current === null) return;
    const dx = swipeDeltaRef.current;
    swipeStartXRef.current = null;
    swipeDeltaRef.current = 0;
    setSwipeOffsetPx(0);
    if (dx <= -52) {
      onNextTrack();
    } else if (dx >= 52) {
      onPrevTrack();
    }
  };

  const getSlotTransformStyle = (offset: number): React.CSSProperties => {
    const dragShift = offset === 0 ? swipeOffsetPx : swipeOffsetPx * 0.4;
    if (offset === 0) {
      return {
        transform: `translate3d(${dragShift}px, 0, 28px) rotateY(0deg) scale(1)`,
        opacity: 1,
        zIndex: 30,
      };
    }
    if (offset === -1) {
      return {
        transform: `translate3d(calc(-62% + ${dragShift}px), 4px, -24px) rotateY(22deg) scale(0.84)`,
        opacity: 0.72,
        zIndex: 20,
      };
    }
    if (offset === 1) {
      return {
        transform: `translate3d(calc(62% + ${dragShift}px), 4px, -24px) rotateY(-22deg) scale(0.84)`,
        opacity: 0.72,
        zIndex: 20,
      };
    }
    if (offset === -2) {
      return {
        transform: `translate3d(calc(-108% + ${dragShift}px), 10px, -64px) rotateY(30deg) scale(0.72)`,
        opacity: 0.42,
        zIndex: 10,
      };
    }
    return {
      transform: `translate3d(calc(108% + ${dragShift}px), 10px, -64px) rotateY(-30deg) scale(0.72)`,
      opacity: 0.42,
      zIndex: 10,
    };
  };

  const subtitleLabel =
    track.album && track.album !== track.artist && track.album !== track.title
      ? track.album
      : '';

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Reproduzindo ${track.title}`}
      className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#06080D] text-white select-none animate-view-enter"
    >
      {/* Dynamic Cover-Tinted Atmospheric Deep Background (No third-party logos) */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none transition-[background] duration-700"
        style={{
          background: [
            `radial-gradient(62% 48% at 50% 34%, ${hexToRgba(accentHex, 0.34)} 0%, ${hexToRgba(accentHex, 0.12)} 42%, transparent 76%)`,
            `radial-gradient(85% 42% at 50% 96%, ${hexToRgba(accentHex, 0.16)} 0%, transparent 72%)`,
            'linear-gradient(180deg, #070A10 0%, #05070B 56%, #040508 100%)',
          ].join(', '),
        }}
      />

      {/* Top Minimal Floating Header */}
      <header className="relative z-20 shrink-0 flex items-center justify-between px-4 sm:px-7 pt-[max(1rem,env(safe-area-inset-top))] sm:pt-6 pb-2">
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar player"
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-white flex items-center justify-center active:scale-95 transition-[transform,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
        >
          <ChevronDown className="w-5 h-5" />
        </button>

        {queueCount > 1 && queueIndex >= 0 ? (
          <button
            type="button"
            onClick={onOpenQueue}
            aria-label="Abrir fila de reprodução"
            title="Ver fila"
            className="h-9 px-3.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.12] font-mono text-[11px] font-medium text-zinc-200 tabular-nums tracking-wide transition-colors"
          >
            {String(queueIndex + 1).padStart(2, '0')} / {String(queueCount).padStart(2, '0')}
          </button>
        ) : (
          <span className="h-9 px-3 inline-flex items-center font-display text-xs font-semibold tracking-[0.18em] uppercase text-white/55">
            Tocando agora
          </span>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenEq}
            aria-label="Equalizador ao vivo"
            title="Equalizador ao vivo"
            className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-white flex items-center justify-center active:scale-95 transition-[transform,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onOpenOptions(track)}
            aria-label="Mais opções"
            title="Mais opções"
            className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-white flex items-center justify-center active:scale-95 transition-[transform,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Center 3D Perspective Cover-Flow Carousel */}
      <main
        className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center px-2 sm:px-6 overflow-hidden"
        onPointerDown={handleCarouselPointerDown}
        onPointerMove={handleCarouselPointerMove}
        onPointerUp={handleCarouselPointerEnd}
        onPointerCancel={handleCarouselPointerEnd}
        onPointerLeave={handleCarouselPointerEnd}
      >
        <div
          className="relative w-full max-w-[980px] h-[clamp(300px,46dvh,450px)] flex items-center justify-center touch-pan-y"
          style={{ perspective: '1180px' }}
        >
          {carouselSlots.map(({ track: slotTrack, offset }) => {
            const isCenter = offset === 0;
            return (
              <div
                key={`${slotTrack.id}_${offset}`}
                role={isCenter ? undefined : 'button'}
                tabIndex={isCenter ? undefined : 0}
                aria-label={isCenter ? undefined : `Tocar ${slotTrack.title}`}
                onClick={() => {
                  if (isCenter || didSwipeRef.current) return;
                  if (onSelectTrack) {
                    onSelectTrack(slotTrack);
                  } else if (offset < 0) {
                    onPrevTrack();
                  } else {
                    onNextTrack();
                  }
                }}
                onKeyDown={(e) => {
                  if (isCenter) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (onSelectTrack) onSelectTrack(slotTrack);
                    else if (offset < 0) onPrevTrack();
                    else onNextTrack();
                  }
                }}
                style={{
                  ...getSlotTransformStyle(offset),
                  transition:
                    swipeOffsetPx !== 0
                      ? 'opacity 180ms ease'
                      : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease',
                  boxShadow: isCenter
                    ? `0 18px 44px rgba(0,0,0,0.68), 0 0 24px ${hexToRgba(accentHex, 0.16)}`
                    : '0 12px 28px rgba(0,0,0,0.55)',
                }}
                className={`absolute w-[clamp(224px,62vw,298px)] rounded-[24px] p-3.5 sm:p-4 bg-[#0D111A] border flex flex-col gap-3.5 ${
                  isCenter
                    ? 'border-white/[0.18] cursor-default'
                    : 'border-white/[0.1] cursor-pointer hover:border-white/[0.22]'
                }`}
              >
                {/* Album Artwork */}
                <div className="relative w-full aspect-square rounded-[18px] overflow-hidden bg-zinc-900 border border-white/[0.08] shrink-0">
                  <CoverArtwork
                    src={slotTrack.coverUrl}
                    alt={slotTrack.title}
                    accentColor={isCenter ? accentHex : slotTrack.accentColor}
                    className={`w-full h-full object-cover transition-transform duration-700 ${
                      isCenter && isPlaying ? 'scale-[1.03]' : 'scale-100'
                    }`}
                  />
                  {!isCenter && (
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-black/28"
                    />
                  )}
                </div>

                {/* Card Track Info (No Spotify logo — clean save/like key on active card) */}
                <div className="min-w-0 px-0.5 space-y-1">
                  <p className="font-display text-[17px] sm:text-[18px] font-bold text-white tracking-tight truncate leading-snug">
                    {slotTrack.title}
                  </p>
                  <p className="text-xs sm:text-[13px] text-zinc-400 truncate">
                    {slotTrack.artist}
                  </p>
                </div>

                {isCenter && (
                  <div className="flex items-center justify-between gap-2 px-0.5 pt-0.5 border-t border-white/[0.06]">
                    <span className="text-[11px] text-zinc-500 truncate">
                      {subtitleLabel || slotTrack.format || 'Áudio local'}
                    </span>

                    <button
                      type="button"
                      data-card-action="true"
                      onClick={handlePrimaryCollectionAction}
                      aria-label={
                        isStreamingExternal
                          ? 'Baixar música para a coleção'
                          : track.isSaved
                            ? 'Remover das curtidas'
                            : 'Salvar nas curtidas'
                      }
                      title={
                        isStreamingExternal
                          ? 'Baixar para a coleção'
                          : track.isSaved
                            ? 'Salva nas curtidas'
                            : 'Salvar nas curtidas'
                      }
                      className="h-7 px-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] inline-flex items-center gap-1.5 text-[11px] font-semibold transition-colors shrink-0"
                      style={{
                        color: track.isSaved ? accentHex : '#e4e4e7',
                        borderColor: track.isSaved
                          ? hexToRgba(accentHex, 0.45)
                          : 'rgba(255,255,255,0.1)',
                      }}
                    >
                      {track.isSaved ? (
                        <>
                          <Check className="w-3 h-3 stroke-[2.5]" />
                          <span>Salva</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-3 h-3 stroke-[2.5]" />
                          <span>{isStreamingExternal ? 'Baixar' : 'Salvar'}</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Live Synced Lyrics Strip (preserved & opens pure full-screen lyrics stage) */}
        <button
          type="button"
          onClick={onOpenLyrics}
          aria-label="Abrir letras sincronizadas em tela cheia"
          className="mt-4 sm:mt-5 w-full max-w-[420px] px-4 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.09] flex items-center justify-between gap-3 text-left transition-colors active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
        >
          <span className="min-w-0 flex-1 flex items-center gap-2">
            {track.isSyncingLyrics || track.isResearchingLyrics ? (
              <>
                <Loader2
                  className="w-3.5 h-3.5 animate-spin shrink-0"
                  style={{ color: accentHex }}
                />
                <span className="text-xs text-zinc-300 truncate">
                  Sincronizando letra...
                </span>
              </>
            ) : settings.showHeroLyrics && activeLine ? (
              <span className="text-xs sm:text-[13px] font-medium text-zinc-100 truncate">
                {activeLine.text}
              </span>
            ) : (
              <span className="text-xs text-zinc-400 truncate">
                Abrir letras sincronizadas
              </span>
            )}
          </span>
          <Maximize2 className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
        </button>
      </main>

      {/* Bottom Floating Pill Player Bar + Tactile Circular Transport */}
      <footer className="relative z-20 shrink-0 w-full max-w-[540px] mx-auto px-4 sm:px-6 pt-2 pb-[max(1.4rem,env(safe-area-inset-bottom))] space-y-5 sm:space-y-6">
        {/* Capsule Bar with Integrated Scrubbable Top Progress Line */}
        <div className="relative">
          {/* Interactive Progress Hit Area Along Top Edge of Pill */}
          <div
            ref={trackBarRef}
            role="slider"
            tabIndex={0}
            aria-label="Progresso da música"
            aria-valuemin={0}
            aria-valuemax={Math.round(effectiveDuration)}
            aria-valuenow={Math.round(displayTime)}
            onPointerDown={(e) => {
              setDraggingSeek(true);
              seekAtClientX(e.clientX);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') {
                onSeek(Math.min(effectiveDuration, currentTime + 5));
              } else if (e.key === 'ArrowLeft') {
                onSeek(Math.max(0, currentTime - 5));
              }
            }}
            className="absolute -top-3 inset-x-4 h-6 z-20 flex items-center cursor-pointer touch-none group focus-visible:outline-none"
          >
            <div className="relative w-full h-[3px] rounded-full bg-white/[0.14]">
              <div
                className="absolute inset-y-0 left-0 rounded-full"
                style={{
                  width: `${displayRatio * 100}%`,
                  background: `linear-gradient(90deg, ${hexToRgba(accentHex, 0.72)} 0%, #F4F4F5 100%)`,
                  boxShadow: `0 0 12px ${hexToRgba(accentHex, 0.65)}`,
                }}
              />
              <span
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full bg-white transition-transform duration-150 ${
                  draggingSeek ? 'w-3 h-3 scale-125' : 'w-2.5 h-2.5 opacity-0 group-hover:opacity-100'
                }`}
                style={{
                  left: `${displayRatio * 100}%`,
                  boxShadow: `0 0 0 3px ${hexToRgba(accentHex, 0.35)}`,
                }}
              />
            </div>
          </div>

          <div
            className="rounded-full bg-[#0E131D]/96 border border-white/[0.12] pl-2.5 pr-4 py-2.5 flex items-center gap-3 shadow-[0_12px_28px_rgba(0,0,0,0.58)]"
          >
            <CoverArtwork
              src={track.coverUrl}
              alt={track.title}
              accentColor={accentHex}
              className="w-10 h-10 rounded-xl object-cover shrink-0 border border-white/[0.08]"
            />

            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-white truncate leading-tight">
                {track.title}
              </p>
              <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                {track.artist}
              </p>
            </div>

            <LivePillWaveform
              analyser={analyser}
              isPlaying={isPlaying}
              accentHex={accentHex}
            />

            <span className="font-mono text-[11px] text-zinc-300 tabular-nums whitespace-nowrap shrink-0 pl-1">
              {formatDuration(displayTime)} /{' '}
              <span className="text-zinc-500">
                {effectiveDuration > 0 ? formatDuration(effectiveDuration) : '--:--'}
              </span>
            </span>
          </div>
        </div>

        {/* Transport Controls Row */}
        <div className="flex items-center justify-center gap-6 sm:gap-9">
          <button
            type="button"
            onClick={onToggleShuffle}
            aria-label="Ordem aleatória"
            aria-pressed={shuffle}
            className="relative w-10 h-10 rounded-full flex items-center justify-center hover:bg-white/[0.07] active:scale-95 transition-[transform,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
            style={{ color: shuffle ? accentHex : '#e4e4e7' }}
          >
            <Shuffle className="w-5 h-5" />
            {shuffle && (
              <span
                className="absolute bottom-1 w-1 h-1 rounded-full"
                style={{ backgroundColor: accentHex }}
                aria-hidden="true"
              />
            )}
          </button>

          <button
            type="button"
            onClick={onPrevTrack}
            aria-label="Faixa anterior"
            className="w-11 h-11 rounded-full flex items-center justify-center text-white hover:bg-white/[0.08] active:scale-90 transition-[transform,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
          >
            <SkipBack className="w-6 h-6 fill-current" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pausar' : 'Tocar'}
            className="w-[70px] h-[70px] rounded-full bg-[#151D2B] hover:bg-[#1E293B] border border-white/[0.16] text-white flex items-center justify-center active:scale-95 transition-[transform,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
            style={{
              boxShadow: isPlaying
                ? `0 0 0 1px ${hexToRgba(accentHex, 0.25)}, 0 14px 36px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.18)`
                : '0 12px 32px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.14)',
            }}
          >
            {isBuffering ? (
              <Loader2 className="w-6 h-6 animate-spin" />
            ) : isPlaying ? (
              <Pause className="w-7 h-7 fill-current" />
            ) : (
              <Play className="w-7 h-7 fill-current ml-1" />
            )}
          </button>

          <button
            type="button"
            onClick={onNextTrack}
            aria-label="Próxima faixa"
            className="w-11 h-11 rounded-full flex items-center justify-center text-white hover:bg-white/[0.08] active:scale-90 transition-[transform,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
          >
            <SkipForward className="w-6 h-6 fill-current" />
          </button>

          <button
            type="button"
            onClick={onCycleRepeat}
            aria-label="Repetição"
            aria-pressed={repeatMode !== 'off'}
            className="relative w-10 h-10 rounded-full flex items-center justify-center hover:bg-white/[0.07] active:scale-95 transition-[transform,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
            style={{ color: repeatMode !== 'off' ? accentHex : '#e4e4e7' }}
          >
            {repeatMode === 'one' ? (
              <Repeat1 className="w-5 h-5" />
            ) : (
              <Repeat className="w-5 h-5" />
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
      </footer>
    </div>
  );
};
