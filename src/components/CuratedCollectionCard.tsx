import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronUp,
  DownloadCloud,
  Loader2,
  Pause,
  Play,
} from 'lucide-react';
import { CuratedCollectionPayload } from '../types/aiPlaylist';
import { MusicTrack } from '../types/music';
import { collectPullableItems } from '../utils/aiPlaylistApi';
import { formatDuration } from '../utils/audioMetadata';
import { CoverArtwork } from './CoverArtwork';

interface CuratedCollectionCardProps {
  collection: CuratedCollectionPayload;
  localTracks: MusicTrack[];
  activeTrackId: string;
  isPlaying: boolean;
  isSaved: boolean;
  compact?: boolean;
  onPlayCollection: (collection: CuratedCollectionPayload, startIndex?: number) => void;
  onTogglePlay: () => void;
  onSaveCollection: (collection: CuratedCollectionPayload) => Promise<void>;
  onPullCollectionTracks: (collection: CuratedCollectionPayload) => Promise<void>;
}

const MiniEqualizer: React.FC = () => (
  <span
    className="inline-flex items-end gap-[2px] h-3.5 w-3.5 justify-center"
    aria-hidden="true"
  >
    <span className="w-[2.5px] h-full bg-[#EFF266] rounded-full eq-bar-1" />
    <span className="w-[2.5px] h-full bg-[#EFF266] rounded-full eq-bar-2" />
    <span className="w-[2.5px] h-full bg-[#EFF266] rounded-full eq-bar-3" />
  </span>
);


export const CuratedCollectionCard: React.FC<CuratedCollectionCardProps> = ({
  collection,
  localTracks,
  activeTrackId,
  isPlaying,
  isSaved,
  compact = false,
  onPlayCollection,
  onTogglePlay,
  onSaveCollection,
  onPullCollectionTracks,
}) => {
  const [saving, setSaving] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [expanded, setExpanded] = useState(!compact);

  const totalSeconds = useMemo(
    () => collection.tracks.reduce((sum, t) => sum + (t.duration || 0), 0),
    [collection.tracks]
  );

  const pullSummary = useMemo(
    () => collectPullableItems(collection.tracks, localTracks),
    [collection.tracks, localTracks]
  );

  const totalPullable = pullSummary.youtubeItems.length;

  const isCollectionActive = collection.tracks.some((t) => {
    if (t.id === activeTrackId) return true;
    const hosted = localTracks.find(
      (lt) => t.sourcePlatform === 'youtube' && lt.youtubeId === t.sourceId
    );
    return hosted?.id === activeTrackId;
  });

  const handleSaveClick = async () => {
    if (saving || isSaved) return;
    setSaving(true);
    try {
      await onSaveCollection(collection);
    } finally {
      setSaving(false);
    }
  };

  const handlePullClick = async () => {
    if (pulling || totalPullable === 0) return;
    setPulling(true);
    try {
      await onPullCollectionTracks(collection);
    } finally {
      setPulling(false);
    }
  };

  const visibleTracks = expanded
    ? collection.tracks
    : collection.tracks.slice(0, 6);

  return (
    <div className="rounded-2xl bg-[#111319] border border-white/[0.09] overflow-hidden shadow-[0_18px_45px_rgba(0,0,0,0.45)]">
      <div className="p-4 sm:p-5 flex flex-col sm:flex-row gap-4 sm:items-center border-b border-white/[0.07]">
        <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden bg-zinc-900 border border-white/10 shrink-0 shadow-lg">
          <CoverArtwork
            src={collection.coverUrl}
            alt={collection.title}
            accentColor={collection.accentColor}
            className="w-full h-full object-cover"
          />
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-xs text-zinc-400">
            <span>{collection.kind === 'album' ? 'Álbum completo' : 'Playlist organizada'}</span>
            {collection.artistFocus && (
              <>
                <span aria-hidden="true"> · </span>
                <span>{collection.artistFocus}</span>
              </>
            )}
            <span aria-hidden="true"> · </span>
            <span className="font-mono tabular-nums">
              {collection.tracks.length}{' '}
              {collection.tracks.length === 1 ? 'faixa' : 'faixas'}
            </span>
            {totalSeconds > 0 && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="font-mono tabular-nums">
                  {formatDuration(totalSeconds)}
                </span>
              </>
            )}
          </p>

          <h3 className="font-display text-lg sm:text-xl font-bold text-white leading-tight truncate">
            {collection.title}
          </h3>

          {collection.description && (
            <p className="text-xs text-zinc-300 leading-relaxed line-clamp-2">
              {collection.description}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1.5">
            <button
              type="button"
              onClick={() => {
                if (isCollectionActive) {
                  onTogglePlay();
                } else {
                  onPlayCollection(collection, 0);
                }
              }}
              className="h-9 px-4 rounded-full bg-[#EFF266] hover:bg-[#F5F782] text-black text-xs font-semibold inline-flex items-center gap-1.5 transition-all active:scale-95 whitespace-nowrap shrink-0"
            >
              {isCollectionActive && isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  <span>Tocando lista</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{isCollectionActive ? 'Continuar lista' : 'Tocar tudo'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSaveClick}
              disabled={saving || isSaved}
              className={`h-9 px-3.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 ${
                isSaved
                  ? 'bg-white/[0.08] border-[#EFF266]/40 text-[#EFF266]'
                  : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/[0.1] text-zinc-100'
              }`}
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : isSaved ? (
                <BookmarkCheck className="w-3.5 h-3.5" />
              ) : (
                <Bookmark className="w-3.5 h-3.5" />
              )}
              <span>{isSaved ? 'Salva na Coleção' : 'Salvar na Coleção'}</span>
            </button>

            {totalPullable > 0 ? (
              <button
                type="button"
                onClick={handlePullClick}
                disabled={pulling}
                className="h-9 px-3.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-zinc-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                {pulling ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <DownloadCloud className="w-3.5 h-3.5 text-[#EFF266]" />
                )}
                <span>Puxar ({totalPullable})</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-zinc-400 px-1.5">
                <Check className="w-3.5 h-3.5 text-[#EFF266]" />
                <span>Todas já na plataforma</span>
              </span>
            )}
          </div>
        </div>
      </div>

      <ul className="divide-y divide-white/[0.05]">
        {visibleTracks.map((track, idx) => {
          const hostedMatch = localTracks.find(
            (lt) =>
              lt.id === track.sourceId ||
              (track.sourcePlatform === 'youtube' && lt.youtubeId === track.sourceId)
          );
          const effectiveId = hostedMatch?.id || track.id;
          const isCurrent = effectiveId === activeTrackId;

          return (
            <li key={`${track.id}_${idx}`}>
              <button
                type="button"
                onClick={() => onPlayCollection(collection, idx)}
                className={`w-full px-3.5 sm:px-4 py-2.5 flex items-center gap-3 text-left transition-colors group ${
                  isCurrent ? 'bg-white/[0.08]' : 'hover:bg-white/[0.04]'
                }`}
              >
                <span className="w-6 text-center font-mono text-xs tabular-nums text-zinc-500 shrink-0 flex items-center justify-center">
                  {isCurrent && isPlaying ? (
                    <MiniEqualizer />
                  ) : (
                    <>
                      <span
                        className={`group-hover:hidden ${
                          isCurrent ? 'text-[#EFF266] font-semibold' : ''
                        }`}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <Play className="w-3.5 h-3.5 fill-current text-white hidden group-hover:block" />
                    </>
                  )}
                </span>

                <div className="w-9 h-9 rounded-lg overflow-hidden bg-zinc-900 border border-white/[0.08] shrink-0">
                  <CoverArtwork
                    src={track.coverUrl}
                    alt={track.title}
                    accentColor={collection.accentColor}
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <p
                    className={`text-sm font-medium truncate ${
                      isCurrent ? 'text-[#EFF266]' : 'text-white'
                    }`}
                  >
                    {track.title}
                  </p>
                  <p className="text-xs text-zinc-400 truncate">
                    {track.artist}
                  </p>
                </div>

                {track.duration > 0 && (
                  <span className="font-mono tabular-nums text-xs text-zinc-400 w-10 text-right shrink-0">
                    {formatDuration(track.duration)}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      {collection.tracks.length > 6 && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="w-full h-10 border-t border-white/[0.06] text-xs font-medium text-zinc-300 hover:text-white hover:bg-white/[0.03] flex items-center justify-center gap-1.5 transition-colors"
        >
          {expanded ? (
            <>
              <ChevronUp className="w-4 h-4" />
              <span>Mostrar menos</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-4 h-4" />
              <span>
                Ver todas as {collection.tracks.length} faixas
              </span>
            </>
          )}
        </button>
      )}
    </div>
  );
};
