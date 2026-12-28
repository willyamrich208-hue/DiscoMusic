import React, { useEffect, useRef } from 'react';
import { ListMusic, Pause, Play, X } from 'lucide-react';
import { MusicTrack } from '../types/music';
import { formatDuration } from '../utils/audioMetadata';
import { CoverArtwork } from './CoverArtwork';

interface QueueDrawerProps {
  isOpen: boolean;
  tracks: MusicTrack[];
  activeTrackId: string;
  isPlaying: boolean;
  queueTitle?: string;
  onSelectTrack: (track: MusicTrack) => void;
  onClearQueue?: () => void;
  onClose: () => void;
}

export const QueueDrawer: React.FC<QueueDrawerProps> = ({
  isOpen,
  tracks,
  activeTrackId,
  isPlaying,
  queueTitle,
  onSelectTrack,
  onClearQueue,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const activeRowRef = useRef<HTMLButtonElement | null>(null);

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
    window.setTimeout(() => {
      activeRowRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 80);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Fila de reprodução"
      onClick={onClose}
      className="fixed inset-0 z-[72] flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4 animate-view-enter"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[82dvh] flex flex-col rounded-t-[28px] sm:rounded-[28px] bg-[#121216] border border-white/[0.1] shadow-[0_28px_80px_rgba(0,0,0,0.9)] overflow-hidden animate-modal-pop pb-[env(safe-area-inset-bottom)] sm:pb-0"
      >
        <div className="sm:hidden w-10 h-1 bg-zinc-700 rounded-full mx-auto mt-3 shrink-0" />

        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.07] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-[#EFF266] shrink-0">
              <ListMusic className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-white leading-tight truncate">
                {queueTitle ? `Fila: ${queueTitle}` : 'Fila de Reprodução'}
              </h2>
              <p className="text-[11px] font-mono text-zinc-400 tabular-nums">
                {tracks.length} {tracks.length === 1 ? 'faixa' : 'faixas'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {queueTitle && onClearQueue && (
              <button
                type="button"
                onClick={onClearQueue}
                className="h-8 px-2.5 rounded-lg text-[11px] font-medium text-zinc-400 hover:text-white hover:bg-white/[0.07] transition-colors"
              >
                Voltar à biblioteca
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar fila"
              className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>

        <div className="p-2.5 overflow-y-auto studio-scroll flex-1 space-y-1">
          {tracks.length === 0 ? (
            <p className="py-10 text-center text-xs text-zinc-500">
              Nenhuma música na fila no momento.
            </p>
          ) : (
            tracks.map((track, idx) => {
              const active = track.id === activeTrackId;
              return (
                <button
                  key={`${track.id}-${idx}`}
                  ref={active ? activeRowRef : undefined}
                  type="button"
                  onClick={() => onSelectTrack(track)}
                  className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-2xl text-left transition-colors ${
                    active
                      ? 'bg-white/[0.08] border border-white/[0.08]'
                      : 'hover:bg-white/[0.04] border border-transparent'
                  }`}
                >
                  <span className="w-5 text-center font-mono text-[11px] text-zinc-500 tabular-nums shrink-0">
                    {active ? (
                      isPlaying ? (
                        <Pause className="w-3.5 h-3.5 text-[#EFF266] mx-auto fill-current" />
                      ) : (
                        <Play className="w-3.5 h-3.5 text-[#EFF266] mx-auto fill-current" />
                      )
                    ) : (
                      String(idx + 1).padStart(2, '0')
                    )}
                  </span>

                  <CoverArtwork
                    src={track.coverUrl}
                    alt={track.title}
                    accentColor={track.accentColor}
                    className="w-10 h-10 rounded-xl object-cover shrink-0"
                  />

                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-xs font-semibold truncate ${
                        active ? 'text-[#EFF266]' : 'text-white'
                      }`}
                    >
                      {track.title}
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                      {track.artist}
                    </p>
                  </div>

                  <span className="font-mono text-[11px] text-zinc-500 tabular-nums shrink-0 pr-1">
                    {track.duration > 0 ? formatDuration(track.duration) : '--:--'}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
