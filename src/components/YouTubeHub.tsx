import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  DownloadCloud,
  Loader2,
  Play,
  Search,
  X,
} from 'lucide-react';
import { MusicTrack } from '../types/music';
import {
  YouTubeAlbumItem,
  YouTubeGenreItem,
  YouTubePlaylistItem,
  YouTubeResolvedResult,
  YouTubeTrackItem,
} from '../types/youtube';
import { formatDuration } from '../utils/audioMetadata';
import {
  fetchYouTubeCollectionTracks,
  fetchYouTubeExplore,
  resolveYouTubeInput,
} from '../utils/youtubeApi';
import { CoverArtwork } from './CoverArtwork';

interface YouTubeHubProps {
  localTracks: MusicTrack[];
  activeTrack: MusicTrack | null;
  isPlaying: boolean;
  externalResolveInput?: { input: string; nonce: number } | null;
  onPlayYoutubeTrack: (track: YouTubeTrackItem) => void;
  onPlayYoutubeCollection: (
    type: 'playlist' | 'album',
    id: string,
    title: string,
    startIndex?: number
  ) => void;
  onPullYoutubeTracks: (tracks: YouTubeTrackItem[]) => Promise<void>;
  onNotify: (text: string, tone?: 'ok' | 'error') => void;
}

const DEFAULT_GENRES: YouTubeGenreItem[] = [
  { id: 'all', name: 'Melhores' },
  { id: 'br', name: 'Brasil' },
  { id: 'pop', name: 'Pop & Hits' },
  { id: 'sertanejo', name: 'Sertanejo & MPB' },
  { id: 'hiphop', name: 'Hip-Hop & Trap' },
  { id: 'rock', name: 'Rock' },
  { id: 'eletronica', name: 'Eletrônica' },
];

function isYoutubeUrlOrId(value: string): boolean {
  const clean = value.trim();
  if (!clean) return false;
  if (/youtube\.com|youtu\.be|music\.youtube\.com/i.test(clean)) return true;
  if (/^(PL|OLAK5uy_|RD|UU|FL)[a-zA-Z0-9_-]{8,}$/.test(clean)) return true;
  if (/^[a-zA-Z0-9_-]{11}$/.test(clean)) return true;
  return false;
}

function formatViews(count: number): string {
  if (!count || count <= 0) return '';
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(1).replace('.0', '')}M`;
  }
  if (count >= 1_000) {
    return `${Math.round(count / 1_000)}K`;
  }
  return String(count);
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

export const YouTubeHub: React.FC<YouTubeHubProps> = ({
  localTracks,
  activeTrack,
  isPlaying,
  externalResolveInput,
  onPlayYoutubeTrack,
  onPlayYoutubeCollection,
  onPullYoutubeTracks,
  onNotify,
}) => {
  const [queryInput, setQueryInput] = useState('');
  const [activeGenreId, setActiveGenreId] = useState('all');
  const [genres, setGenres] = useState<YouTubeGenreItem[]>(DEFAULT_GENRES);
  const [tracks, setTracks] = useState<YouTubeTrackItem[]>([]);
  const [playlists, setPlaylists] = useState<YouTubePlaylistItem[]>([]);
  const [albums, setAlbums] = useState<YouTubeAlbumItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [resolving, setResolving] = useState(false);
  const [resolved, setResolved] = useState<YouTubeResolvedResult | null>(null);
  const [openedCollection, setOpenedCollection] = useState<{
    type: 'album' | 'playlist';
    id: string;
    title: string;
    subtitle: string;
    coverUrl: string;
    tracks: YouTubeTrackItem[];
  } | null>(null);
  const [loadingCollectionKey, setLoadingCollectionKey] = useState<string | null>(
    null
  );
  const [pullingIds, setPullingIds] = useState<Set<string>>(() => new Set());
  const [pullingBatch, setPullingBatch] = useState(false);
  const collectionDrawerRef = useRef<HTMLDivElement | null>(null);

  const localByYoutubeId = useMemo(() => {
    const map = new Map<string, MusicTrack>();
    for (const t of localTracks) {
      if (t.youtubeId) map.set(t.youtubeId, t);
    }
    return map;
  }, [localTracks]);

  const loadExplore = useCallback(
    async (opts?: { q?: string; genreId?: string }) => {
      setLoading(true);
      try {
        const res = await fetchYouTubeExplore({
          query: opts?.q,
          genreId: opts?.genreId || activeGenreId,
          limit: 24,
        });
        setTracks(res.tracks || []);
        setPlaylists(res.playlists || []);
        setAlbums(res.albums || []);
        if (res.genres && res.genres.length > 0) {
          setGenres(res.genres);
        }
      } catch (err) {
        onNotify(
          err instanceof Error
            ? err.message
            : 'Não foi possível carregar as melhores músicas do YouTube.',
          'error'
        );
      } finally {
        setLoading(false);
      }
    },
    [activeGenreId, onNotify]
  );

  useEffect(() => {
    void loadExplore({ genreId: activeGenreId });
  }, [activeGenreId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleResolveOrSearch = useCallback(
    async (raw: string) => {
      const clean = raw.trim();
      if (!clean) {
        setResolved(null);
        await loadExplore({ genreId: activeGenreId });
        return;
      }

      if (isYoutubeUrlOrId(clean)) {
        setResolving(true);
        try {
          const data = await resolveYouTubeInput(clean);
          setResolved(data);
        } catch (err) {
          onNotify(
            err instanceof Error
              ? err.message
              : 'Não foi possível abrir esse link do YouTube.',
            'error'
          );
        } finally {
          setResolving(false);
        }
      } else {
        setResolved(null);
        await loadExplore({ q: clean, genreId: activeGenreId });
      }
    },
    [activeGenreId, loadExplore, onNotify]
  );

  useEffect(() => {
    if (!externalResolveInput?.input) return;
    setQueryInput(externalResolveInput.input);
    void handleResolveOrSearch(externalResolveInput.input);
  }, [externalResolveInput]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (openedCollection) {
      collectionDrawerRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    }
  }, [openedCollection]);

  const handleOpenCollection = async (
    type: 'album' | 'playlist',
    id: string,
    title: string,
    subtitle: string,
    coverUrl: string
  ) => {
    const key = `${type}_${id}`;
    if (openedCollection && `${openedCollection.type}_${openedCollection.id}` === key) {
      setOpenedCollection(null);
      return;
    }
    setLoadingCollectionKey(key);
    try {
      const items = await fetchYouTubeCollectionTracks(id);
      if (items.length === 0) {
        onNotify('Nenhuma música disponível nesta seleção.', 'error');
        return;
      }
      setOpenedCollection({
        type,
        id,
        title,
        subtitle,
        coverUrl,
        tracks: items,
      });
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Erro ao abrir seleção.',
        'error'
      );
    } finally {
      setLoadingCollectionKey(null);
    }
  };

  const handlePullSingle = async (item: YouTubeTrackItem) => {
    setPullingIds((prev) => {
      const next = new Set(prev);
      next.add(item.id);
      return next;
    });
    try {
      await onPullYoutubeTracks([item]);
    } finally {
      setPullingIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }
  };

  const handlePullMany = async (items: YouTubeTrackItem[]) => {
    const missing = items.filter((it) => !localByYoutubeId.has(it.id));
    if (missing.length === 0) return;
    setPullingBatch(true);
    setPullingIds((prev) => {
      const next = new Set(prev);
      for (const it of missing) next.add(it.id);
      return next;
    });
    try {
      await onPullYoutubeTracks(missing);
    } finally {
      setPullingBatch(false);
      setPullingIds((prev) => {
        const next = new Set(prev);
        for (const it of missing) next.delete(it.id);
        return next;
      });
    }
  };

  const renderTrackRow = (item: YouTubeTrackItem, index: number) => {
    const localMatch = localByYoutubeId.get(item.id);
    const activeId = activeTrack?.id || '';
    const isCurrent = localMatch
      ? localMatch.id === activeId
      : `youtube_${item.id}` === activeId;
    const isBusy = pullingIds.has(item.id);
    const viewsText = formatViews(item.viewCount);
    const caption = [
      item.artist,
      item.album && item.album !== item.title ? item.album : '',
      viewsText ? `${viewsText} visualizações` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    return (
      <li
        key={`${item.id}_${index}`}
        className={`group flex items-center gap-3 px-3 py-2.5 rounded-2xl transition-colors ${
          isCurrent ? 'bg-white/[0.08]' : 'hover:bg-white/[0.04]'
        }`}
      >
        <button
          type="button"
          onClick={() => onPlayYoutubeTrack(item)}
          className="flex items-center gap-3 min-w-0 flex-1 text-left min-h-[48px]"
        >
          <span className="w-6 text-center font-mono text-xs tabular-nums text-zinc-500 shrink-0">
            {String(index + 1).padStart(2, '0')}
          </span>

          <div className="relative w-12 h-12 rounded-xl overflow-hidden bg-zinc-900 shrink-0">
            <CoverArtwork
              src={localMatch?.coverUrl || item.coverUrl}
              alt={item.title}
              className="w-full h-full object-cover"
            />
            {isCurrent && (
              <span className="absolute inset-0 bg-black/55 flex items-center justify-center">
                {isPlaying ? (
                  <MiniEqualizer />
                ) : (
                  <Play className="w-4 h-4 fill-current text-[#EFF266] ml-0.5" />
                )}
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p
              className={`text-sm font-semibold truncate ${
                isCurrent ? 'text-[#EFF266]' : 'text-white'
              }`}
            >
              {item.title}
            </p>
            <p className="text-xs text-zinc-400 truncate mt-0.5">{caption}</p>
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          {item.duration > 0 && (
            <span className="font-mono text-xs text-zinc-400 tabular-nums hidden sm:inline">
              {formatDuration(item.duration)}
            </span>
          )}

          {localMatch ? (
            <span
              title="Já salva na sua coleção"
              className="h-9 px-3 rounded-full bg-white/[0.06] border border-white/[0.08] text-[#EFF266] text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Na coleção</span>
            </span>
          ) : (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handlePullSingle(item)}
              aria-label={`Puxar ${item.title}`}
              className="h-9 px-3.5 rounded-full bg-white/[0.07] hover:bg-[#EFF266] hover:text-[#0B0B0E] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
            >
              {isBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <DownloadCloud className="w-3.5 h-3.5" />
              )}
              <span>Puxar</span>
            </button>
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="space-y-6">
      {/* Search & YouTube URL Resolver */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleResolveOrSearch(queryInput);
        }}
        className="flex flex-col sm:flex-row gap-2.5"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder="Buscar melhores músicas, artistas ou colar link do YouTube..."
            className="w-full h-11 pl-11 pr-4 rounded-full bg-[#141418] border border-white/[0.08] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#EFF266] transition-colors"
          />
        </div>

        <button
          type="submit"
          disabled={loading || resolving}
          className="h-11 px-5 rounded-full bg-[#EFF266] hover:bg-[#F5F782] text-[#0B0B0E] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 shrink-0"
        >
          {(loading || resolving) && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          <span>Buscar</span>
        </button>
      </form>

      {/* Genre Selector */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {genres.map((genre) => {
          const active = activeGenreId === genre.id && !resolved;
          return (
            <button
              key={genre.id}
              type="button"
              onClick={() => {
                setResolved(null);
                setQueryInput('');
                setActiveGenreId(genre.id);
              }}
              className={`h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-[#EFF266] text-[#0B0B0E]'
                  : 'bg-[#141418] hover:bg-[#1B1B22] border border-white/[0.07] text-zinc-300'
              }`}
            >
              {genre.name}
            </button>
          );
        })}
      </div>

      {/* Direct Link / ID Resolution Panel */}
      {resolved && (
        <div className="rounded-3xl bg-[#141418] border border-[#EFF266]/35 p-4 sm:p-5 space-y-4 animate-view-enter">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              {resolved.coverUrl && (
                <div className="w-14 h-14 rounded-2xl overflow-hidden bg-zinc-900 shrink-0">
                  <CoverArtwork
                    src={resolved.coverUrl}
                    alt={resolved.title}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold text-white truncate">
                  {resolved.title}
                </h2>
                <p className="text-xs text-zinc-400 truncate mt-0.5 tabular-nums">
                  {resolved.subtitle} · {resolved.tracks.length}{' '}
                  {resolved.tracks.length === 1 ? 'música' : 'músicas'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {resolved.tracks[0] && (
                <button
                  type="button"
                  onClick={() => onPlayYoutubeTrack(resolved.tracks[0])}
                  className="h-9 px-4 rounded-full bg-[#EFF266] hover:bg-[#F5F782] text-[#0B0B0E] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Tocar</span>
                </button>
              )}

              {resolved.tracks.some((t) => !localByYoutubeId.has(t.id)) && (
                <button
                  type="button"
                  disabled={pullingBatch}
                  onClick={() => void handlePullMany(resolved.tracks)}
                  className="h-9 px-3.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.08] text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {pullingBatch ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <DownloadCloud className="w-3.5 h-3.5 text-[#EFF266]" />
                  )}
                  <span>Puxar tudo</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setResolved(null)}
                aria-label="Fechar resultado"
                className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <ul className="divide-y divide-white/[0.04]">
            {resolved.tracks.map((tr, i) => renderTrackRow(tr, i))}
          </ul>
        </div>
      )}

      {/* Albums & Playlists Cards */}
      {(albums.length > 0 || playlists.length > 0) && (
        <div className="space-y-3">
          <h2 className="font-display text-lg font-bold text-white tracking-tight">
            Álbuns e Seleções YouTube Music
          </h2>

          <div className="flex items-stretch gap-3.5 overflow-x-auto no-scrollbar pb-1">
            {albums.map((al) => {
              const key = `album_${al.id}`;
              const isOpen =
                openedCollection?.type === 'album' && openedCollection.id === al.id;
              const isBusy = loadingCollectionKey === key;
              return (
                <div
                  key={key}
                  className={`group rounded-2xl bg-[#141418] border p-2.5 transition-colors w-[158px] sm:w-[178px] shrink-0 ${
                    isOpen
                      ? 'border-[#EFF266]/60'
                      : 'border-white/[0.07] hover:bg-[#1A1A20]'
                  }`}
                >
                  <div className="relative aspect-square rounded-xl overflow-hidden bg-zinc-900 mb-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        void handleOpenCollection(
                          'album',
                          al.id,
                          al.title,
                          al.artist,
                          al.coverUrl
                        )
                      }
                      className="w-full h-full block"
                    >
                      <CoverArtwork
                        src={al.coverUrl}
                        alt={al.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onPlayYoutubeCollection('album', al.id, al.title)
                      }
                      aria-label={`Tocar ${al.title}`}
                      className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-white hover:bg-[#EFF266] text-[#0B0B0E] flex items-center justify-center shadow-lg opacity-95 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      )}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void handleOpenCollection(
                        'album',
                        al.id,
                        al.title,
                        al.artist,
                        al.coverUrl
                      )
                    }
                    className="w-full text-left"
                  >
                    <p className="text-xs sm:text-[13px] font-semibold text-white truncate">
                      {al.title}
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                      {al.artist} · {al.trackCount || 'Álbum'}
                    </p>
                  </button>
                </div>
              );
            })}

            {playlists.map((pl) => {
              const key = `playlist_${pl.id}`;
              const isOpen =
                openedCollection?.type === 'playlist' &&
                openedCollection.id === pl.id;
              const isBusy = loadingCollectionKey === key;
              return (
                <div
                  key={key}
                  className={`group rounded-2xl bg-[#141418] border p-2.5 transition-colors w-[158px] sm:w-[178px] shrink-0 ${
                    isOpen
                      ? 'border-[#EFF266]/60'
                      : 'border-white/[0.07] hover:bg-[#1A1A20]'
                  }`}
                >
                  <div className="relative aspect-square rounded-xl overflow-hidden bg-zinc-900 mb-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        void handleOpenCollection(
                          'playlist',
                          pl.id,
                          pl.title,
                          pl.creatorName,
                          pl.coverUrl
                        )
                      }
                      className="w-full h-full block"
                    >
                      <CoverArtwork
                        src={pl.coverUrl}
                        alt={pl.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onPlayYoutubeCollection('playlist', pl.id, pl.title)
                      }
                      aria-label={`Tocar ${pl.title}`}
                      className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-white hover:bg-[#EFF266] text-[#0B0B0E] flex items-center justify-center shadow-lg opacity-95 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      )}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void handleOpenCollection(
                        'playlist',
                        pl.id,
                        pl.title,
                        pl.creatorName,
                        pl.coverUrl
                      )
                    }
                    className="w-full text-left"
                  >
                    <p className="text-xs sm:text-[13px] font-semibold text-white truncate">
                      {pl.title}
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                      {pl.creatorName || 'Playlist'}
                      {pl.trackCount ? ` · ${pl.trackCount} faixas` : ''}
                    </p>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Inline Opened Collection Drawer */}
      {openedCollection && (
        <div
          ref={collectionDrawerRef}
          className="rounded-3xl bg-[#141418] border border-white/[0.1] p-4 sm:p-5 space-y-4 animate-view-enter"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-14 h-14 rounded-2xl overflow-hidden bg-zinc-900 shrink-0">
                <CoverArtwork
                  src={openedCollection.coverUrl}
                  alt={openedCollection.title}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-base sm:text-lg font-bold text-white truncate">
                  {openedCollection.title}
                </h3>
                <p className="text-xs text-zinc-400 truncate mt-0.5 tabular-nums">
                  {openedCollection.subtitle} · {openedCollection.tracks.length}{' '}
                  faixas
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onPlayYoutubeCollection(
                    openedCollection.type,
                    openedCollection.id,
                    openedCollection.title,
                    0
                  )
                }
                className="h-9 px-4 rounded-full bg-[#EFF266] hover:bg-[#F5F782] text-[#0B0B0E] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Tocar tudo</span>
              </button>

              {openedCollection.tracks.some(
                (tr) => !localByYoutubeId.has(tr.id)
              ) && (
                <button
                  type="button"
                  disabled={pullingBatch}
                  onClick={() => void handlePullMany(openedCollection.tracks)}
                  className="h-9 px-3.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.08] text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {pullingBatch ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <DownloadCloud className="w-3.5 h-3.5 text-[#EFF266]" />
                  )}
                  <span>Baixar faltantes</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setOpenedCollection(null)}
                aria-label="Fechar seleção"
                className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <ul className="divide-y divide-white/[0.04]">
            {openedCollection.tracks.map((tr, i) => renderTrackRow(tr, i))}
          </ul>
        </div>
      )}

      {/* Ranked Best Music Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-white tracking-tight">
            Melhores Músicas
          </h2>
          {tracks.some((t) => !localByYoutubeId.has(t.id)) && (
            <button
              type="button"
              disabled={pullingBatch}
              onClick={() => void handlePullMany(tracks)}
              className="text-xs font-semibold text-[#EFF266] hover:underline inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {pullingBatch && <Loader2 className="w-3 h-3 animate-spin" />}
              <span>
                Puxar todas ({tracks.filter((t) => !localByYoutubeId.has(t.id)).length})
              </span>
            </button>
          )}
        </div>

        {loading && tracks.length === 0 ? (
          <div className="py-12 flex items-center justify-center gap-2.5 text-sm text-zinc-400">
            <Loader2 className="w-4 h-4 animate-spin text-[#EFF266]" />
            <span>Selecionando as melhores músicas do YouTube...</span>
          </div>
        ) : tracks.length === 0 ? (
          <div className="rounded-2xl bg-[#141418] border border-white/[0.07] p-6 text-center space-y-2">
            <p className="text-sm font-medium text-white">
              Nenhuma música encontrada para essa busca.
            </p>
            <p className="text-xs text-zinc-400">
              Tente outro termo, nome de artista ou cole o link de um vídeo ou playlist do YouTube.
            </p>
          </div>
        ) : (
          <ul className="rounded-3xl bg-[#141418] border border-white/[0.07] divide-y divide-white/[0.04] p-1.5 sm:p-2">
            {tracks.map((item, idx) => renderTrackRow(item, idx))}
          </ul>
        )}
      </div>
    </div>
  );
};
