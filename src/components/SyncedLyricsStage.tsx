import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { MusicTrack, PlayerSettings } from '../types/music';
import {
  extractCoverAccentColor,
  getInitialCoverAccent,
  hexToRgba,
  parseHexRgb,
} from '../utils/coverAccent';
import {
  buildTimedWords,
  getActiveLyricState,
  parseLyrics,
} from '../utils/lyricsParser';

interface SyncedLyricsStageProps {
  isOpen: boolean;
  track: MusicTrack | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  settings: PlayerSettings;
  analyser?: AnalyserNode | null;
  audioRef?: React.RefObject<HTMLAudioElement | null>;
  onClose: () => void;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onSaveLyrics: (trackId: string, lyricsLrc: string) => Promise<void>;
}

interface BassWaveRing {
  radius: number;
  alpha: number;
  speed: number;
  lineWidth: number;
}

export const SyncedLyricsStage: React.FC<SyncedLyricsStageProps> = ({
  isOpen,
  track,
  isPlaying,
  currentTime,
  duration,
  settings,
  analyser = null,
  audioRef,
  onClose,
  onSeek,
}) => {
  const [accentHex, setAccentHex] = useState<string>(() =>
    getInitialCoverAccent(track?.coverUrl, track?.accentColor)
  );

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const wordRefs = useRef<Array<HTMLSpanElement | null>>([]);

  // Bass-reactive DOM & Canvas refs (updated at 60fps with zero React re-renders)
  const bassCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const orbARef = useRef<HTMLDivElement | null>(null);
  const orbBRef = useRef<HTMLDivElement | null>(null);

  const currentTimeRef = useRef(currentTime);
  const isPlayingRef = useRef(isPlaying);
  const accentHexRef = useRef(accentHex);

  currentTimeRef.current = currentTime;
  isPlayingRef.current = isPlaying;
  accentHexRef.current = accentHex;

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

  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isOpen]);

  const parsedLines = useMemo(
    () => parseLyrics(track?.lyricsLrc),
    [track?.lyricsLrc]
  );

  const effectiveDuration = track
    ? duration > 0
      ? duration
      : track.duration || 0
    : 0;

  const { activeIndex, hasSyncedTimestamps } = useMemo(
    () => getActiveLyricState(parsedLines, currentTime, effectiveDuration),
    [parsedLines, currentTime, effectiveDuration]
  );

  // Precompute word-by-word schedule ONLY for the currently active spoken line
  const activeWords = useMemo(() => {
    if (activeIndex < 0 || !hasSyncedTimestamps) return [];
    const activeLine = parsedLines[activeIndex];
    if (!activeLine || activeLine.time === null) return [];
    let nextTime: number | null = null;
    for (let j = activeIndex + 1; j < parsedLines.length; j++) {
      if (parsedLines[j].time !== null) {
        nextTime = parsedLines[j].time;
        break;
      }
    }
    return buildTimedWords(activeLine, nextTime, effectiveDuration);
  }, [activeIndex, hasSyncedTimestamps, parsedLines, effectiveDuration]);

  const activeWordsRef = useRef(activeWords);
  activeWordsRef.current = activeWords;
  wordRefs.current.length = activeWords.length;

  // Keep the active line centered smoothly
  useEffect(() => {
    if (!isOpen || activeIndex < 0) return;
    const target = parsedLines[activeIndex];
    if (!target) return;
    const el = lineRefs.current[target.id];
    if (el) {
      el.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [isOpen, activeIndex, parsedLines]);

  useEffect(() => {
    if (!isOpen || !scrollRef.current) return;
    if (activeIndex < 0) {
      scrollRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [isOpen, track?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Single 60fps loop driving:
  // 1) Real-time Web Audio bass-reactive background & kick shockwaves
  // 2) Smooth word-by-word vocal animation ONLY on the active line
  useEffect(() => {
    if (!isOpen) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const freqData = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    const sampleRate = analyser?.context?.sampleRate || 48000;
    const binHz = analyser ? sampleRate / analyser.fftSize : 93.75;
    // Focus strictly on sub-bass & kick punch (~20 Hz – 145 Hz)
    const bassEndBin = analyser
      ? Math.min(analyser.frequencyBinCount - 1, Math.max(2, Math.round(145 / binHz)))
      : 3;

    let bassSmooth = 0;
    let rollingAvg = 0.14;
    let lastRingAt = 0;
    const rings: BassWaveRing[] = [];
    let rafId = 0;
    let stopped = false;

    const tick = (now: number) => {
      if (stopped) return;

      const playing = isPlayingRef.current;
      const rgb = parseHexRgb(accentHexRef.current);

      // --- 1. Live Bass Energy Extraction ---
      let rawBass = 0;
      if (playing && analyser && freqData) {
        analyser.getByteFrequencyData(freqData);
        let weightedSum = 0;
        let weightTotal = 0;
        for (let b = 0; b <= bassEndBin; b++) {
          const w = b <= 1 ? 1.45 : b === 2 ? 1.25 : 0.85;
          weightedSum += (freqData[b] / 255) * w;
          weightTotal += w;
        }
        rawBass = weightTotal > 0 ? weightedSum / weightTotal : 0;
        // Emphasize kick dynamics with a gentle power curve
        rawBass = Math.pow(Math.min(1, rawBass * 1.18), 1.45);
      }

      // Fast attack on kick hits, silky release between beats
      const smoothing = rawBass > bassSmooth ? 0.38 : 0.085;
      bassSmooth += (rawBass - bassSmooth) * smoothing;

      if (playing) {
        rollingAvg = rollingAvg * 0.96 + bassSmooth * 0.04;
      } else {
        rollingAvg = 0.14;
      }

      const punchThreshold = Math.max(0.18, rollingAvg * 1.24);
      const kickPunch =
        playing && rawBass > punchThreshold
          ? Math.min(1, (rawBass - rollingAvg * 0.92) / Math.max(0.14, rollingAvg * 0.72))
          : 0;

      // Apply GPU-composited bass pulse to pre-softened ambient radial gradients
      const scaleBoost = prefersReduced ? 0 : bassSmooth * 0.2 + kickPunch * 0.08;
      if (orbARef.current) {
        orbARef.current.style.transform = `translate3d(-6%, -4%, 0) scale(${(
          1 + scaleBoost
        ).toFixed(3)})`;
        orbARef.current.style.opacity = (0.24 + bassSmooth * 0.42).toFixed(3);
      }
      if (orbBRef.current) {
        orbBRef.current.style.transform = `translate3d(6%, 8%, 0) scale(${(
          1 + scaleBoost * 0.85
        ).toFixed(3)})`;
        orbBRef.current.style.opacity = (0.16 + bassSmooth * 0.36).toFixed(3);
      }

      // Draw lightweight acoustic bass shockwave rings (dpr capped at 1, skip redraw when fully idle)
      const canvas = bassCanvasRef.current;
      if (canvas && (playing || rings.length > 0 || bassSmooth > 0.015)) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = Math.max(1, Math.floor(canvas.clientWidth));
          const h = Math.max(1, Math.floor(canvas.clientHeight));
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
          ctx.clearRect(0, 0, w, h);

          if (!prefersReduced && kickPunch > 0.38 && now - lastRingAt > 280) {
            lastRingAt = now;
            rings.push({
              radius: Math.min(w, h) * 0.09,
              alpha: 0.22 + kickPunch * 0.22,
              speed: Math.max(w, h) * 0.008 * (0.85 + kickPunch * 0.45),
              lineWidth: 1.5 + kickPunch * 2.4,
            });
            if (rings.length > 4) rings.shift();
          }

          const cx = w * 0.5;
          const cy = h * 0.5;
          const maxR = Math.hypot(w, h) * 0.58;
          for (let i = rings.length - 1; i >= 0; i--) {
            const ring = rings[i];
            ring.radius += ring.speed;
            ring.alpha *= 0.955;
            if (ring.alpha < 0.014 || ring.radius > maxR) {
              rings.splice(i, 1);
              continue;
            }
            ctx.beginPath();
            ctx.arc(cx, cy, ring.radius, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${ring.alpha.toFixed(3)})`;
            ctx.lineWidth = ring.lineWidth;
            ctx.stroke();
          }
        }
      }

      // --- 2. High-FPS Word-by-Word Vocal Animation (active line ONLY) ---
      const words = activeWordsRef.current;
      if (words.length > 0) {
        const audioEl = audioRef?.current;
        const exactTime =
          audioEl && !audioEl.paused && Number.isFinite(audioEl.currentTime)
            ? audioEl.currentTime
            : currentTimeRef.current;

        const glowStrong = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.58)`;
        const glowSoft = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.26)`;

        for (let i = 0; i < words.length; i++) {
          const el = wordRefs.current[i];
          if (!el) continue;
          const word = words[i];
          const dur = Math.max(0.06, word.endTime - word.startTime);
          const rawP = (exactTime - word.startTime) / dur;

          if (rawP <= 0) {
            el.style.opacity = '0.32';
            el.style.transform = 'translate3d(0, 0, 0) scale(1)';
            el.style.color = '#ffffff';
            el.style.textShadow = 'none';
          } else if (rawP >= 1) {
            el.style.opacity = '1';
            el.style.transform = 'translate3d(0, 0, 0) scale(1)';
            el.style.color = '#ffffff';
            el.style.textShadow = prefersReduced ? 'none' : `0 0 12px ${glowSoft}`;
          } else {
            const p = Math.min(1, Math.max(0, rawP));
            const liftWave = Math.sin(p * Math.PI);
            const liftY = prefersReduced ? 0 : -3 * liftWave;
            const scale = prefersReduced ? 1 : 1 + 0.055 * liftWave;

            el.style.opacity = '1';
            el.style.transform = `translate3d(0, ${liftY.toFixed(2)}px, 0) scale(${scale.toFixed(3)})`;
            el.style.color = '#ffffff';
            el.style.textShadow = prefersReduced ? 'none' : `0 0 18px ${glowStrong}`;
          }
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      stopped = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [isOpen, analyser, audioRef]);

  if (!isOpen || !track) return null;

  const isSyncing = Boolean(track.isSyncingLyrics || track.isResearchingLyrics);
  const sizeClass =
    settings.lyricsSize === 'compact'
      ? 'text-[clamp(1.35rem,3vw,2.1rem)]'
      : settings.lyricsSize === 'stage'
        ? 'text-[clamp(1.85rem,4.6vw,3.5rem)]'
        : 'text-[clamp(1.6rem,3.8vw,2.85rem)]';

  const ambientPrimary = hexToRgba(accentHex, 0.56);
  const ambientSecondary = hexToRgba(accentHex, 0.36);

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Letra sincronizada"
      className="fixed inset-0 z-[60] bg-[#060608] text-white overflow-hidden animate-view-enter select-none"
    >
      {/* Lightweight bass-reactive ambient backdrop (zero CSS blur filters) */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
        <div
          ref={orbARef}
          className="absolute -top-[18%] -left-[14%] w-[72vw] h-[72vw] max-w-[820px] max-h-[820px] rounded-full opacity-25 will-change-transform"
          style={{
            background: `radial-gradient(circle, ${ambientPrimary} 0%, ${hexToRgba(accentHex, 0.16)} 38%, transparent 68%)`,
          }}
        />
        <div
          ref={orbBRef}
          className="absolute -bottom-[22%] -right-[14%] w-[76vw] h-[76vw] max-w-[880px] max-h-[880px] rounded-full opacity-20 will-change-transform"
          style={{
            background: `radial-gradient(circle, ${ambientSecondary} 0%, ${hexToRgba(accentHex, 0.1)} 42%, transparent 70%)`,
          }}
        />

        {/* Lightweight bass shockwave rings canvas */}
        <canvas ref={bassCanvasRef} className="absolute inset-0 w-full h-full" />

        {/* Soft vignette preserving crisp contrast on vocals */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, rgba(6,6,8,0.12) 0%, rgba(6,6,8,0.62) 72%, rgba(6,6,8,0.92) 100%)',
          }}
        />
      </div>

      {/* Single Exit Button */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Sair da tela de letra"
        className="fixed z-20 top-[max(1.25rem,env(safe-area-inset-top))] right-[max(1.25rem,env(safe-area-inset-right))] w-11 h-11 rounded-full bg-white/[0.12] hover:bg-white/[0.2] border border-white/[0.14] text-white/85 hover:text-white flex items-center justify-center transition-[transform,background-color,color] duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
      >
        <X className="w-5 h-5" />
      </button>

      {/* Pure Synced Lyrics Viewport */}
      <div
        ref={scrollRef}
        className="relative z-10 h-full w-full overflow-y-auto no-scrollbar lyric-mask-fade"
      >
        {parsedLines.length === 0 ? (
          <div className="min-h-full w-full flex flex-col items-center justify-center px-6 text-center">
            {isSyncing ? (
              <div className="flex flex-col items-center gap-5">
                <div className="flex items-center gap-2" aria-hidden="true">
                  <span
                    className="w-2.5 h-2.5 rounded-full lyric-pulse-dot"
                    style={{ backgroundColor: accentHex, animationDelay: '0ms' }}
                  />
                  <span
                    className="w-2.5 h-2.5 rounded-full lyric-pulse-dot"
                    style={{ backgroundColor: accentHex, animationDelay: '220ms' }}
                  />
                  <span
                    className="w-2.5 h-2.5 rounded-full lyric-pulse-dot"
                    style={{ backgroundColor: accentHex, animationDelay: '440ms' }}
                  />
                </div>
                <p className="font-display text-lg sm:text-xl font-medium text-white/75 tracking-tight">
                  Sincronizando letra...
                </p>
              </div>
            ) : (
              <p className="font-display text-lg sm:text-2xl font-medium text-white/45 tracking-tight">
                Sem letra disponível
              </p>
            )}
          </div>
        ) : (
          <div className="max-w-4xl mx-auto px-6 sm:px-12 py-[42vh] flex flex-col items-center gap-7 sm:gap-9">
            {parsedLines.map((line, index) => {
              const hasActive = activeIndex >= 0;
              const isActive = index === activeIndex;
              const distance = hasActive ? Math.abs(index - activeIndex) : index;

              // Only the active spoken line animates word-by-word;
              // all other lines stay calm and un-animated.
              const calmClass = isActive
                ? 'opacity-100'
                : distance === 1
                  ? 'opacity-40 hover:opacity-75'
                  : distance === 2
                    ? 'opacity-22 hover:opacity-65'
                    : 'opacity-12 hover:opacity-55';

              const interactive = line.time !== null;

              return (
                <button
                  key={line.id}
                  ref={(el) => {
                    lineRefs.current[line.id] = el;
                  }}
                  type="button"
                  disabled={!interactive}
                  onClick={() => {
                    if (line.time !== null) onSeek(line.time);
                  }}
                  className={`w-full text-center font-display font-bold leading-[1.28] tracking-tight text-balance transition-opacity duration-300 ${sizeClass} ${calmClass} ${
                    interactive ? 'cursor-pointer' : 'cursor-default'
                  } focus-visible:outline-none focus-visible:opacity-100`}
                >
                  {isActive && hasSyncedTimestamps && activeWords.length > 0 ? (
                    <span className="inline-flex flex-wrap justify-center gap-x-[0.26em] gap-y-[0.06em]">
                      {activeWords.map((word, wIdx) => (
                        <span
                          key={`${line.id}_w_${wIdx}`}
                          ref={(el) => {
                            wordRefs.current[wIdx] = el;
                          }}
                          className="inline-block will-change-transform"
                          style={{ opacity: 0.32 }}
                        >
                          {word.text}
                        </span>
                      ))}
                    </span>
                  ) : (
                    <span className="text-white">{line.text}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
