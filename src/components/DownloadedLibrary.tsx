import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  AudioLines,
  ChevronRight,
  DownloadCloud,
  FolderDown,
  Globe,
  Heart,
  LayoutGrid,
  List,
  Loader2,
  Mic2,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { SavedPlaylistRecord } from '../types/aiPlaylist';
import { LibraryFilter, MusicTrack } from '../types/music';
import {
  YouTubeAlbumItem,
  YouTubePlaylistItem,
  YouTubeTrackItem,
} from '../types/youtube';
import { collectPullableItems } from '../utils/aiPlaylistApi';
import { formatDuration } from '../utils/audioMetadata';
import { RecentPlayEntry } from '../utils/recentPlays';
import { fetchYouTubeCollectionTracks } from '../utils/youtubeApi';
import { AlbumCdCover } from './AlbumCdCover';
import { CoverArtwork } from './CoverArtwork';
import { ScrollReveal } from './ScrollReveal';

export type NavTab = 'home' | 'discover' | 'ai' | 'collection' | 'settings';

export type CollectionSectionView =
  | 'overview'
  | 'recent'
  | 'mostPlayed'
  | 'best'
  | 'playlists'
  | 'albums'
  | 'artists'
  | 'saved'
  | 'imported'
  | 'allTracks';

interface DownloadedLibraryProps {
  tracks: MusicTrack[];
  savedPlaylists: SavedPlaylistRecord[];
  recentPlays: RecentPlayEntry[];
  youtubeFeaturedTracks: YouTubeTrackItem[];
  youtubeFeaturedPlaylists: YouTubePlaylistItem[];
  youtubeFeaturedAlbums: YouTubeAlbumItem[];
  activeTrackId: string;
  isPlaying: boolean;
  activeTab: NavTab;
  filter: LibraryFilter;
  searchQuery: string;
  requestedSection?: { view: CollectionSectionView; nonce: number } | null;
  onRequestedSectionConsumed?: () => void;
  onSectionChange?: (view: CollectionSectionView) => void;
  onFilterChange: (filter: LibraryFilter) => void;
  onSearchChange: (q: string) => void;
  onSelectTrack: (track: MusicTrack, autoPlay?: boolean, openPlayer?: boolean) => void;
  onToggleSave: (trackId: string) => void;
  onOpenLyrics: (track: MusicTrack) => void;
  onOpenTrackOptions: (track: MusicTrack) => void;
  onFilesDropped: (files: FileList | File[]) => void;
  onOpenDownloadModal: () => void;
  onPlaySavedPlaylist: (playlist: SavedPlaylistRecord, startIndex?: number) => void;
  onPullSavedPlaylist: (playlist: SavedPlaylistRecord) => Promise<void>;
  onDeleteSavedPlaylist: (id: string) => Promise<void>;
  onPlayYoutubeTrack: (track: YouTubeTrackItem) => void;
  onPlayYoutubeCollection: (
    type: 'playlist' | 'album',
    id: string,
    title: string,
    startIndex?: number
  ) => void;
  onPullYoutubeTracks?: (tracks: YouTubeTrackItem[]) => Promise<void>;
  onOpenAiTab: () => void;
  onOpenCollectionTab: (section?: CollectionSectionView) => void;
  onOpenDiscoverTab?: () => void;
}

const PlayingBars: React.FC = () => (
  <span
    className="inline-flex items-end gap-[2px] h-3.5 w-3.5 justify-center"
    aria-hidden="true"
  >
    <span className="w-[2.5px] h-full bg-[#EFF266] rounded-full eq-bar-1" />
    <span className="w-[2.5px] h-full bg-[#EFF266] rounded-full eq-bar-2" />
    <span className="w-[2.5px] h-full bg-[#EFF266] rounded-full eq-bar-3" />
  </span>
);

function formatRelativePlayedAt(ts?: number): string {
  if (!ts || !Number.isFinite(ts) || ts <= 0) return '';
  const diffMs = Math.max(0, Date.now() - ts);
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Agora';
  if (diffMin < 60) return `Há ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `Há ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Ontem';
  if (diffDays < 7) return `Há ${diffDays} dias`;
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export const DownloadedLibrary: React.FC<DownloadedLibraryProps> = React.memo(
  ({
    tracks,
    savedPlaylists,
    recentPlays,
    youtubeFeaturedTracks,
    youtubeFeaturedPlaylists,
    youtubeFeaturedAlbums,
    activeTrackId,
    isPlaying,
    activeTab,
    filter,
    searchQuery,
    requestedSection,
    onRequestedSectionConsumed,
    onSectionChange,
    onFilterChange,
    onSearchChange,
    onSelectTrack,
    onToggleSave,
    onOpenLyrics,
    onOpenTrackOptions,
    onFilesDropped,
    onOpenDownloadModal,
    onPlaySavedPlaylist,
    onPullSavedPlaylist,
    onDeleteSavedPlaylist,
    onPlayYoutubeTrack,
    onPlayYoutubeCollection,
    onPullYoutubeTracks,
    onOpenAiTab,
    onOpenCollectionTab,
    onOpenDiscoverTab,
  }) => {
    const [isDragging, setIsDragging] = useState(false);
    const [sectionView, setSectionView] = useState<CollectionSectionView>('overview');
    const [openPlaylistId, setOpenPlaylistId] = useState<string | null>(null);
    const [openAlbumName, setOpenAlbumName] = useState<string | null>(null);
    const [openArtistName, setOpenArtistName] = useState<string | null>(null);
    const [allTracksMode, setAllTracksMode] = useState<'list' | 'grid'>('list');
    const [pullingPlaylistId, setPullingPlaylistId] = useState<string | null>(null);
    const [pullingTrackIds, setPullingTrackIds] = useState<Set<string>>(() => new Set());
    const [openedExternalCollection, setOpenedExternalCollection] = useState<{
      type: 'album' | 'playlist';
      id: string;
      title: string;
      subtitle: string;
      coverUrl: string;
      tracks: YouTubeTrackItem[];
    } | null>(null);
    const [loadingExternalKey, setLoadingExternalKey] = useState<string | null>(null);
    const [pullingExternalKeys, setPullingExternalKeys] = useState<Set<string>>(() => new Set());
    const [pullingBestBatch, setPullingBestBatch] = useState(false);
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const playlistDetailRef = useRef<HTMLDivElement | null>(null);
    const albumDetailRef = useRef<HTMLDivElement | null>(null);
    const artistDetailRef = useRef<HTMLDivElement | null>(null);
    const externalCollectionRef = useRef<HTMLDivElement | null>(null);

    const normalizedQuery = searchQuery.trim().toLowerCase();

    const updateSectionView = (next: CollectionSectionView) => {
      setSectionView(next);
      onSectionChange?.(next);
    };

    useEffect(() => {
      if (!requestedSection) return;
      setSectionView(requestedSection.view);
      setOpenAlbumName(null);
      setOpenArtistName(null);
      setOpenPlaylistId(null);
      onSectionChange?.(requestedSection.view);
      onRequestedSectionConsumed?.();
    }, [requestedSection, onSectionChange, onRequestedSectionConsumed]);

    useEffect(() => {
      if (normalizedQuery && sectionView !== 'overview' && sectionView !== 'allTracks') {
        setSectionView('overview');
        onSectionChange?.('overview');
      }
    }, [searchQuery]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
      if (openPlaylistId) {
        playlistDetailRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
        });
      }
    }, [openPlaylistId]);

    useEffect(() => {
      if (openAlbumName) {
        albumDetailRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
        });
      }
    }, [openAlbumName]);

    useEffect(() => {
      if (openArtistName) {
        artistDetailRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
        });
      }
    }, [openArtistName]);

    useEffect(() => {
      if (openedExternalCollection) {
        externalCollectionRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
        });
      }
    }, [openedExternalCollection]);

    const handleOpenExternalCollection = async (
      type: 'album' | 'playlist',
      id: string,
      title: string,
      subtitle: string,
      coverUrl: string
    ) => {
      if (
        openedExternalCollection &&
        openedExternalCollection.type === type &&
        openedExternalCollection.id === id
      ) {
        setOpenedExternalCollection(null);
        return;
      }
      const key = `${type}_${id}`;
      setLoadingExternalKey(key);
      setOpenAlbumName(null);
      setOpenPlaylistId(null);
      try {
        const fetched = await fetchYouTubeCollectionTracks(id);
        setOpenedExternalCollection({
          type,
          id,
          title,
          subtitle,
          coverUrl,
          tracks: fetched,
        });
      } catch {
        onPlayYoutubeCollection(type, id, title);
      } finally {
        setLoadingExternalKey(null);
      }
    };

    const openPlaylist = useMemo(
      () => savedPlaylists.find((p) => p.id === openPlaylistId) || null,
      [savedPlaylists, openPlaylistId]
    );

    // Organized Albums derived from real library tracks
    const organizedAlbums = useMemo(() => {
      const map = new Map<
        string,
        { name: string; artist: string; coverUrl: string; tracks: MusicTrack[] }
      >();
      for (const t of tracks) {
        const albumName = (t.album || t.title || 'Singles').trim();
        const existing = map.get(albumName);
        if (existing) {
          existing.tracks.push(t);
        } else {
          map.set(albumName, {
            name: albumName,
            artist: t.artist,
            coverUrl: t.coverUrl,
            tracks: [t],
          });
        }
      }
      return Array.from(map.values()).filter((al) =>
        normalizedQuery
          ? al.name.toLowerCase().includes(normalizedQuery) ||
            al.artist.toLowerCase().includes(normalizedQuery)
          : true
      );
    }, [tracks, normalizedQuery]);

    // Organized Artists derived from real library tracks
    const organizedArtists = useMemo(() => {
      const map = new Map<
        string,
        { name: string; coverUrl: string; tracks: MusicTrack[] }
      >();
      for (const t of tracks) {
        const artistName = (t.artist || 'Artista').trim();
        const existing = map.get(artistName);
        if (existing) {
          existing.tracks.push(t);
        } else {
          map.set(artistName, {
            name: artistName,
            coverUrl: t.coverUrl,
            tracks: [t],
          });
        }
      }
      return Array.from(map.values())
        .sort((a, b) => b.tracks.length - a.tracks.length)
        .filter((ar) =>
          normalizedQuery ? ar.name.toLowerCase().includes(normalizedQuery) : true
        );
    }, [tracks, normalizedQuery]);

    // Real Recently Played merged from backend lastPlayedAt + recentPlays history
    const recentlyPlayedTracks = useMemo(() => {
      const byId = new Map<string, { track: MusicTrack; playedAt: number }>();

      for (const entry of recentPlays) {
        const isExternalStream = entry.track.id.startsWith('youtube_');
        const liveMatch = tracks.find((t) => t.id === entry.track.id);
        if (!liveMatch && !isExternalStream) continue;
        const mergedTrack = liveMatch
          ? {
              ...liveMatch,
              playCount: Math.max(liveMatch.playCount || 0, entry.localPlays),
              lastPlayedAt: Math.max(liveMatch.lastPlayedAt || 0, entry.playedAt),
            }
          : entry.track;
        byId.set(mergedTrack.id, {
          track: mergedTrack,
          playedAt: mergedTrack.lastPlayedAt || entry.playedAt,
        });
      }

      for (const t of tracks) {
        if (t.lastPlayedAt && !byId.has(t.id)) {
          byId.set(t.id, { track: t, playedAt: t.lastPlayedAt });
        }
      }

      return Array.from(byId.values())
        .sort((a, b) => b.playedAt - a.playedAt)
        .map((x) => x.track)
        .filter((t) =>
          normalizedQuery
            ? t.title.toLowerCase().includes(normalizedQuery) ||
              t.artist.toLowerCase().includes(normalizedQuery)
            : true
        );
    }, [recentPlays, tracks, normalizedQuery]);

    // Real Most Played tracks sorted descending by playCount
    const mostPlayedTracks = useMemo(() => {
      const playCountById = new Map<string, number>();
      const trackById = new Map<string, MusicTrack>();

      for (const t of tracks) {
        trackById.set(t.id, t);
        if (t.playCount > 0) playCountById.set(t.id, t.playCount);
      }

      for (const entry of recentPlays) {
        const isExternalStream = entry.track.id.startsWith('youtube_');
        if (!trackById.has(entry.track.id) && !isExternalStream) continue;
        const prev = playCountById.get(entry.track.id) || 0;
        const next = Math.max(prev, entry.localPlays);
        if (next > 0) {
          playCountById.set(entry.track.id, next);
          if (!trackById.has(entry.track.id)) {
            trackById.set(entry.track.id, { ...entry.track, playCount: next });
          }
        }
      }

      return Array.from(playCountById.entries())
        .map(([id, count]) => ({
          ...trackById.get(id)!,
          playCount: count,
        }))
        .sort((a, b) => b.playCount - a.playCount)
        .filter((t) =>
          normalizedQuery
            ? t.title.toLowerCase().includes(normalizedQuery) ||
              t.artist.toLowerCase().includes(normalizedQuery)
            : true
        );
    }, [tracks, recentPlays, normalizedQuery]);

    const savedTracks = useMemo(
      () =>
        tracks.filter(
          (t) =>
            t.isSaved &&
            (!normalizedQuery ||
              t.title.toLowerCase().includes(normalizedQuery) ||
              t.artist.toLowerCase().includes(normalizedQuery))
        ),
      [tracks, normalizedQuery]
    );

    const importedTracks = useMemo(
      () =>
        tracks.filter(
          (t) =>
            Boolean(t.sourceUrl) &&
            (!normalizedQuery ||
              t.title.toLowerCase().includes(normalizedQuery) ||
              t.artist.toLowerCase().includes(normalizedQuery))
        ),
      [tracks, normalizedQuery]
    );

    const filteredTracks = useMemo(() => {
      return tracks.filter((t) => {
        if (activeTab === 'collection') {
          if (filter === 'saved' && !t.isSaved) return false;
          if (filter === 'imported' && !t.sourceUrl) return false;
        }
        if (!normalizedQuery) return true;
        return (
          t.title.toLowerCase().includes(normalizedQuery) ||
          t.artist.toLowerCase().includes(normalizedQuery) ||
          t.album.toLowerCase().includes(normalizedQuery)
        );
      });
    }, [tracks, activeTab, filter, normalizedQuery]);

    const homeRecentlyAddedTracks = useMemo(
      () =>
        [...filteredTracks].sort(
          (a, b) => (b.downloadedAt || 0) - (a.downloadedAt || 0)
        ),
      [filteredTracks]
    );

    const filteredSavedPlaylists = useMemo(
      () =>
        savedPlaylists.filter((pl) =>
          normalizedQuery
            ? pl.title.toLowerCase().includes(normalizedQuery) ||
              (pl.artistFocus || '').toLowerCase().includes(normalizedQuery)
            : true
        ),
      [savedPlaylists, normalizedQuery]
    );

    const localByYoutubeId = useMemo(() => {
      const map = new Map<string, MusicTrack>();
      for (const t of tracks) {
        if (t.youtubeId) map.set(t.youtubeId, t);
      }
      return map;
    }, [tracks]);

    const filteredYoutubeTracks = useMemo(
      () =>
        youtubeFeaturedTracks.filter((yt) =>
          normalizedQuery
            ? yt.title.toLowerCase().includes(normalizedQuery) ||
              yt.artist.toLowerCase().includes(normalizedQuery) ||
              (yt.album || '').toLowerCase().includes(normalizedQuery)
            : true
        ),
      [youtubeFeaturedTracks, normalizedQuery]
    );

    const rankedYoutubeTracks = useMemo(
      () =>
        [...filteredYoutubeTracks].sort((a, b) => (b.rank || 0) - (a.rank || 0)),
      [filteredYoutubeTracks]
    );

    const filteredYoutubeAlbums = useMemo(
      () =>
        youtubeFeaturedAlbums.filter((al) =>
          normalizedQuery
            ? al.title.toLowerCase().includes(normalizedQuery) ||
              al.artist.toLowerCase().includes(normalizedQuery)
            : true
        ),
      [youtubeFeaturedAlbums, normalizedQuery]
    );

    const filteredYoutubePlaylists = useMemo(
      () =>
        youtubeFeaturedPlaylists.filter((pl) =>
          normalizedQuery
            ? pl.title.toLowerCase().includes(normalizedQuery) ||
              (pl.creatorName || '').toLowerCase().includes(normalizedQuery)
            : true
        ),
      [youtubeFeaturedPlaylists, normalizedQuery]
    );

    const maxMostPlayedCount = useMemo(
      () => Math.max(1, ...mostPlayedTracks.map((t) => t.playCount || 0)),
      [mostPlayedTracks]
    );

    const totalLibraryPlays = useMemo(() => {
      const seen = new Set<string>();
      let total = 0;
      for (const t of mostPlayedTracks) {
        if (!seen.has(t.id)) {
          seen.add(t.id);
          total += t.playCount || 0;
        }
      }
      return total;
    }, [mostPlayedTracks]);

    const unpulledBestTracks = useMemo(
      () => rankedYoutubeTracks.filter((yt) => !localByYoutubeId.has(yt.id)),
      [rankedYoutubeTracks, localByYoutubeId]
    );

    // Wide Spotlight Banner on Screen 3 (real most-played track, latest track, or live YouTube chart)
    const spotlightBanner = useMemo(() => {
      const topLocal = mostPlayedTracks[0] || recentlyPlayedTracks[0] || tracks[0];
      if (topLocal) {
        const totalPlays = tracks.reduce((s, t) => s + (t.playCount || 0), 0);
        return {
          title: topLocal.title,
          subtitle: `${topLocal.artist}${topLocal.album ? ` · ${topLocal.album}` : ''}`,
          coverUrl: topLocal.coverUrl,
          statCount: Math.max(topLocal.playCount || 0, totalPlays, tracks.length),
          statLabel:
            topLocal.playCount > 0 || totalPlays > 0 ? 'reproduções' : 'faixas',
          onClick: () => onSelectTrack(topLocal, true, true),
        };
      }
      const ytTop = youtubeFeaturedTracks[0];
      if (ytTop) {
        return {
          title: ytTop.title,
          subtitle: ytTop.artist,
          coverUrl: ytTop.coverUrl,
          statCount: youtubeFeaturedTracks.length,
          statLabel: 'em alta',
          onClick: () => onPlayYoutubeTrack(ytTop),
        };
      }
      return null;
    }, [
      mostPlayedTracks,
      recentlyPlayedTracks,
      tracks,
      youtubeFeaturedTracks,
      onSelectTrack,
      onPlayYoutubeTrack,
    ]);

    const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragging(false);
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        onFilesDropped(e.dataTransfer.files);
      }
    };

    const handlePullSingleExternalTrack = async (yt: YouTubeTrackItem) => {
      if (!onPullYoutubeTracks) return;
      setPullingTrackIds((prev) => {
        const next = new Set(prev);
        next.add(yt.id);
        return next;
      });
      try {
        await onPullYoutubeTracks([yt]);
      } finally {
        setPullingTrackIds((prev) => {
          const next = new Set(prev);
          next.delete(yt.id);
          return next;
        });
      }
    };

    const renderStackedTrackRow = (track: MusicTrack, idx: number, badgeText?: string) => {
      const isCurrent = track.id === activeTrackId;
      const caption = [
        track.artist,
        track.album && track.album !== track.title ? track.album : '',
        badgeText || '',
      ]
        .filter(Boolean)
        .join(' · ');

      return (
        <li
          key={`stack_${track.id}_${idx}`}
          className={`group flex items-center gap-3 px-2.5 sm:px-3 py-2 rounded-[18px] transition-colors border ${
            isCurrent
              ? 'bg-[#1C1C22] border-white/[0.08]'
              : 'bg-[#111115] hover:bg-[#191920] border-white/[0.04]'
          }`}
        >
          <button
            type="button"
            onClick={() => onSelectTrack(track, true, true)}
            className="flex items-center gap-3 min-w-0 flex-1 text-left min-h-[48px]"
          >
            <AlbumCdCover
              src={track.coverUrl}
              alt={track.title}
              variant="row"
              isActive={isCurrent}
              isPlaying={isCurrent && isPlaying}
            >
              {isCurrent && (
                <span className="absolute inset-0 bg-black/48 flex items-center justify-center">
                  {isPlaying ? (
                    <PlayingBars />
                  ) : (
                    <Play className="w-4 h-4 fill-current text-[#EFF266] ml-0.5" />
                  )}
                </span>
              )}
            </AlbumCdCover>

            <div className="min-w-0 flex-1">
              <p
                className={`text-[14px] sm:text-[15px] font-semibold truncate leading-tight ${
                  isCurrent ? 'text-[#EFF266]' : 'text-white'
                }`}
              >
                {track.title}
              </p>
              <p className="text-xs text-zinc-400 truncate mt-0.5">{caption}</p>
            </div>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <span className="font-mono text-xs text-zinc-400 tabular-nums">
              {track.duration > 0 ? formatDuration(track.duration) : '—'}
            </span>
            <button
              type="button"
              onClick={() => onOpenTrackOptions(track)}
              aria-label={`Opções de ${track.title}`}
              className="w-8 h-8 flex items-center justify-center rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.07] transition-colors"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
          </div>
        </li>
      );
    };

    const renderTrackRow = (
      track: MusicTrack,
      idx: number,
      badgeText?: string,
      useCdCover = false
    ) => {
      const isCurrent = track.id === activeTrackId;
      const caption = [
        track.artist,
        track.album && track.album !== track.title ? track.album : '',
        badgeText || '',
        track.lyricsLrc ? 'Com letra' : '',
      ]
        .filter(Boolean)
        .join(' · ');

      return (
        <li
          key={`${track.id}_${idx}`}
          className={`group flex items-center gap-3 px-2.5 sm:px-3 py-2 rounded-2xl transition-colors ${
            isCurrent ? 'bg-white/[0.08]' : 'hover:bg-white/[0.04]'
          }`}
        >
          <button
            type="button"
            onClick={() => onSelectTrack(track, true, true)}
            className="flex items-center gap-3.5 min-w-0 flex-1 text-left min-h-[48px]"
          >
            {useCdCover ? (
              <AlbumCdCover
                src={track.coverUrl}
                alt={track.title}
                variant="row"
                isActive={isCurrent}
                isPlaying={isCurrent && isPlaying}
              >
                {isCurrent && (
                  <span className="absolute inset-0 bg-black/48 flex items-center justify-center">
                    {isPlaying ? (
                      <PlayingBars />
                    ) : (
                      <Play className="w-4 h-4 fill-current text-[#EFF266] ml-0.5" />
                    )}
                  </span>
                )}
              </AlbumCdCover>
            ) : (
              <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 bg-zinc-900">
                <CoverArtwork
                  src={track.coverUrl}
                  alt={track.title}
                  className="w-full h-full object-cover"
                />
                {isCurrent && (
                  <span className="absolute inset-0 bg-black/50 flex items-center justify-center">
                    {isPlaying ? (
                      <PlayingBars />
                    ) : (
                      <Play className="w-4 h-4 fill-current text-[#EFF266] ml-0.5" />
                    )}
                  </span>
                )}
              </div>
            )}

            <div className="min-w-0 flex-1">
              <p
                className={`text-[14px] font-semibold truncate leading-tight ${
                  isCurrent ? 'text-[#EFF266]' : 'text-white'
                }`}
              >
                {track.title}
              </p>
              <p className="text-xs text-zinc-400 truncate mt-1">{caption}</p>
            </div>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {track.lyricsLrc && (
              <button
                type="button"
                onClick={() => onOpenLyrics(track)}
                aria-label={`Ver letra de ${track.title}`}
                className="flex w-9 h-9 items-center justify-center rounded-full text-[#EFF266] hover:bg-white/[0.07] transition-colors"
              >
                <Mic2 className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onToggleSave(track.id)}
              aria-label={track.isSaved ? 'Descurtir' : 'Curtir'}
              className={`hidden sm:flex w-8 h-8 items-center justify-center rounded-full transition-colors ${
                track.isSaved
                  ? 'text-[#EFF266]'
                  : 'text-zinc-500 opacity-0 group-hover:opacity-100 hover:text-white'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${track.isSaved ? 'fill-[#EFF266]' : ''}`} />
            </button>

            {track.duration > 0 && (
              <span className="font-mono text-xs text-zinc-400 tabular-nums shrink-0">
                {formatDuration(track.duration)}
              </span>
            )}

            <button
              type="button"
              onClick={() => onOpenTrackOptions(track)}
              aria-label={`Opções de ${track.title}`}
              className="w-9 h-9 flex items-center justify-center rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
          </div>
        </li>
      );
    };

    const renderExternalTrackRow = (
      yt: YouTubeTrackItem,
      idx: number,
      options?: { showIndex?: boolean; onPlayOverride?: () => void }
    ) => {
      const localMatch = localByYoutubeId.get(yt.id);
      const isCurrent = localMatch
        ? localMatch.id === activeTrackId
        : `youtube_${yt.id}` === activeTrackId;
      const busyPull = pullingTrackIds.has(yt.id);
      const caption = [
        yt.artist,
        yt.album && yt.album !== yt.title ? yt.album : '',
        localMatch?.lyricsLrc ? 'Com letra' : '',
      ]
        .filter(Boolean)
        .join(' · ');

      return (
        <li
          key={`ytrow_${yt.id}_${idx}`}
          className={`group flex items-center gap-3 px-2.5 sm:px-3 py-2 rounded-2xl transition-colors ${
            isCurrent ? 'bg-white/[0.08]' : 'hover:bg-white/[0.04]'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              if (options?.onPlayOverride) {
                options.onPlayOverride();
              } else if (localMatch) {
                onSelectTrack(localMatch, true, true);
              } else {
                onPlayYoutubeTrack(yt);
              }
            }}
            className="flex items-center gap-3 min-w-0 flex-1 text-left min-h-[48px]"
          >
            {options?.showIndex && (
              <span className="w-6 text-center font-mono text-xs tabular-nums text-zinc-500 shrink-0">
                {String(idx + 1).padStart(2, '0')}
              </span>
            )}
            <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 bg-zinc-900">
              <CoverArtwork
                src={localMatch?.coverUrl || yt.coverUrl}
                alt={yt.title}
                className="w-full h-full object-cover"
              />
              {isCurrent && (
                <span className="absolute inset-0 bg-black/50 flex items-center justify-center">
                  {isPlaying ? (
                    <PlayingBars />
                  ) : (
                    <Play className="w-4 h-4 fill-current text-[#EFF266] ml-0.5" />
                  )}
                </span>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <p
                className={`text-[14px] font-semibold truncate leading-tight ${
                  isCurrent ? 'text-[#EFF266]' : 'text-white'
                }`}
              >
                {yt.title}
              </p>
              <p className="text-xs text-zinc-400 truncate mt-1">{caption}</p>
            </div>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {localMatch?.lyricsLrc && (
              <button
                type="button"
                onClick={() => onOpenLyrics(localMatch)}
                aria-label={`Ver letra de ${yt.title}`}
                className="flex w-9 h-9 items-center justify-center rounded-full text-[#EFF266] hover:bg-white/[0.07] transition-colors"
              >
                <Mic2 className="w-3.5 h-3.5" />
              </button>
            )}

            {yt.duration > 0 && (
              <span className="font-mono text-xs text-zinc-400 tabular-nums shrink-0">
                {formatDuration(yt.duration)}
              </span>
            )}

            {localMatch ? (
              <button
                type="button"
                onClick={() => onOpenTrackOptions(localMatch)}
                aria-label={`Opções de ${localMatch.title}`}
                className="w-9 h-9 flex items-center justify-center rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>
            ) : onPullYoutubeTracks ? (
              <button
                type="button"
                disabled={busyPull}
                onClick={() => void handlePullSingleExternalTrack(yt)}
                aria-label={`Puxar ${yt.title}`}
                className="h-9 px-3 rounded-full bg-white/[0.07] hover:bg-[#EFF266] hover:text-[#0B0B0E] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
              >
                {busyPull ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <DownloadCloud className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">Puxar</span>
              </button>
            ) : null}
          </div>
        </li>
      );
    };

    const renderExternalTrackCard = (yt: YouTubeTrackItem, keyPrefix = 'ytcard') => {
      const localMatch = localByYoutubeId.get(yt.id);
      const isCurrent = localMatch
        ? localMatch.id === activeTrackId
        : `youtube_${yt.id}` === activeTrackId;
      const busyPull = pullingTrackIds.has(yt.id);
      const caption = [
        yt.artist,
        yt.album && yt.album !== yt.title ? yt.album : '',
      ]
        .filter(Boolean)
        .join(' · ');

      return (
        <div
          key={`${keyPrefix}_${yt.id}`}
          className="group rounded-2xl bg-[#141418] hover:bg-[#1A1A20] border border-white/[0.07] p-2.5 transition-colors min-w-0 flex flex-col justify-between"
        >
          <button
            type="button"
            onClick={() => {
              if (localMatch) {
                onSelectTrack(localMatch, true, true);
              } else {
                onPlayYoutubeTrack(yt);
              }
            }}
            className="w-full text-left"
          >
            <div className="relative aspect-square rounded-xl overflow-hidden bg-zinc-900 mb-2.5">
              <CoverArtwork
                src={localMatch?.coverUrl || yt.coverUrl}
                alt={yt.title}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
              <span
                className={`absolute bottom-2 right-2 w-8 h-8 rounded-full flex items-center justify-center shadow-lg transition-all duration-200 ${
                  isCurrent
                    ? 'bg-[#EFF266] text-[#0B0B0E] opacity-100'
                    : 'bg-white text-[#0B0B0E] opacity-90 sm:opacity-0 sm:group-hover:opacity-100'
                }`}
              >
                {isCurrent && isPlaying ? (
                  <PlayingBars />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                )}
              </span>
            </div>

            <p
              className={`text-[13px] font-semibold truncate leading-snug ${
                isCurrent ? 'text-[#EFF266]' : 'text-white'
              }`}
            >
              {yt.title}
            </p>
            <p className="text-[11px] text-zinc-400 truncate mt-0.5">{caption}</p>
          </button>

          <div className="flex items-center justify-between gap-2 mt-2 pt-2 border-t border-white/[0.05]">
            <span className="font-mono text-[11px] text-zinc-500 tabular-nums truncate">
              {yt.duration > 0 ? formatDuration(yt.duration) : '—'}
              {localMatch?.lyricsLrc ? ' · Letra' : ''}
            </span>

            <div className="flex items-center gap-1 shrink-0">
              {localMatch ? (
                <>
                  {localMatch.lyricsLrc && (
                    <button
                      type="button"
                      onClick={() => onOpenLyrics(localMatch)}
                      aria-label={`Ver letra de ${yt.title}`}
                      className="w-7 h-7 flex items-center justify-center rounded-full text-[#EFF266] hover:bg-white/[0.08] transition-colors"
                    >
                      <Mic2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenTrackOptions(localMatch)}
                    aria-label={`Opções de ${localMatch.title}`}
                    className="w-7 h-7 flex items-center justify-center rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors"
                  >
                    <MoreHorizontal className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : onPullYoutubeTracks ? (
                <button
                  type="button"
                  disabled={busyPull}
                  onClick={() => void handlePullSingleExternalTrack(yt)}
                  aria-label={`Puxar ${yt.title}`}
                  className="w-7 h-7 flex items-center justify-center rounded-full text-zinc-300 hover:text-[#0B0B0E] hover:bg-[#EFF266] transition-colors disabled:opacity-60"
                >
                  {busyPull ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <DownloadCloud className="w-3.5 h-3.5" />
                  )}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      );
    };

    const renderExternalCollectionDrawer = () => {
      if (!openedExternalCollection) return null;
      const key = `${openedExternalCollection.type}_${openedExternalCollection.id}`;
      const missingTracks = openedExternalCollection.tracks.filter(
        (tr) => !localByYoutubeId.has(tr.id)
      );
      const busyPull = pullingExternalKeys.has(key);

      return (
        <div
          ref={externalCollectionRef}
          className="rounded-3xl bg-[#141418] border border-white/[0.1] p-4 sm:p-5 space-y-4 animate-view-enter"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl overflow-hidden bg-zinc-900 shrink-0">
                <CoverArtwork
                  src={openedExternalCollection.coverUrl}
                  alt={openedExternalCollection.title}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-base sm:text-lg font-bold text-white truncate">
                  {openedExternalCollection.title}
                </h3>
                <p className="text-xs text-zinc-400 truncate mt-0.5 tabular-nums">
                  {openedExternalCollection.subtitle} ·{' '}
                  {openedExternalCollection.tracks.length}{' '}
                  {openedExternalCollection.tracks.length === 1 ? 'faixa' : 'faixas'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onPlayYoutubeCollection(
                    openedExternalCollection.type,
                    openedExternalCollection.id,
                    openedExternalCollection.title,
                    0
                  )
                }
                className="h-9 px-4 rounded-full bg-[#EFF266] hover:bg-[#F5F782] text-[#0B0B0E] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Tocar tudo</span>
              </button>

              {onPullYoutubeTracks && missingTracks.length > 0 && (
                <button
                  type="button"
                  disabled={busyPull}
                  onClick={async () => {
                    setPullingExternalKeys((prev) => {
                      const next = new Set(prev);
                      next.add(key);
                      return next;
                    });
                    try {
                      await onPullYoutubeTracks(missingTracks);
                    } finally {
                      setPullingExternalKeys((prev) => {
                        const next = new Set(prev);
                        next.delete(key);
                        return next;
                      });
                    }
                  }}
                  className="h-9 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {busyPull ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <DownloadCloud className="w-3.5 h-3.5 text-[#EFF266]" />
                  )}
                  <span>Baixar faltantes ({missingTracks.length})</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setOpenedExternalCollection(null)}
                aria-label="Fechar detalhes"
                className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <ul className="divide-y divide-white/[0.04]">
            {openedExternalCollection.tracks.map((tr, i) =>
              renderExternalTrackRow(tr, i, {
                showIndex: true,
                onPlayOverride: () =>
                  onPlayYoutubeCollection(
                    openedExternalCollection.type,
                    openedExternalCollection.id,
                    openedExternalCollection.title,
                    i
                  ),
              })
            )}
          </ul>
        </div>
      );
    };

    const selectedAlbumObj = useMemo(
      () => organizedAlbums.find((a) => a.name === openAlbumName) || null,
      [organizedAlbums, openAlbumName]
    );
    const selectedArtistObj = useMemo(
      () => organizedArtists.find((a) => a.name === openArtistName) || null,
      [organizedArtists, openArtistName]
    );

    return (
      <section
        id="downloaded-library"
        aria-label="Biblioteca e coleção organizada"
        className="w-full"
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac,.webm,.opus"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onFilesDropped(e.target.files);
              e.target.value = '';
            }
          }}
          className="hidden"
        />

        <div key={activeTab} className="space-y-6 animate-view-enter">
          {/* =========================================================
              SCREEN 3 (COLEÇÃO COMPLETA E ORGANIZADA - REFERENCE RIGHT PHONE)
              ========================================================= */}
          {activeTab === 'collection' && (
            <>
              <header className="space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h1 className="font-display text-[28px] sm:text-[34px] font-bold text-white tracking-tight leading-[1.1]">
                      Catálogo
                    </h1>
                    <p className="text-xs sm:text-[13px] text-zinc-400 mt-1.5 tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>
                        {tracks.length} {tracks.length === 1 ? 'faixa salva' : 'faixas salvas'}
                      </span>
                      <span aria-hidden="true" className="text-zinc-600">·</span>
                      <span>
                        {rankedYoutubeTracks.length}{' '}
                        {rankedYoutubeTracks.length === 1 ? 'destaque' : 'destaques'}
                      </span>
                      {totalLibraryPlays > 0 && (
                        <>
                          <span aria-hidden="true" className="text-zinc-600">·</span>
                          <span>
                            {totalLibraryPlays.toLocaleString('pt-BR')}{' '}
                            {totalLibraryPlays === 1 ? 'reprodução' : 'reproduções'}
                          </span>
                        </>
                      )}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={onOpenDownloadModal}
                    className="h-10 px-4 rounded-full bg-[#EFF266] hover:bg-[#F5F782] text-[#0B0B0E] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Adicionar</span>
                  </button>
                </div>

                {/* Search Bar */}
                <div className="relative">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder="Buscar no catálogo por música, artista, álbum ou playlist..."
                    className="w-full h-11 pl-11 pr-4 rounded-full bg-[#16161B] border border-white/[0.08] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#EFF266] transition-colors"
                  />
                </div>

                {/* Clean Typographic Section Tabs */}
                <div className="flex items-center gap-5 overflow-x-auto no-scrollbar border-b border-white/[0.08] min-w-0 max-w-full">
                  {(
                    [
                      { id: 'overview', label: 'Visão geral' },
                      { id: 'recent', label: 'Ouvidas recentemente' },
                      { id: 'mostPlayed', label: 'Mais escutadas' },
                      { id: 'best', label: 'Melhores músicas' },
                      { id: 'playlists', label: 'Playlists' },
                      { id: 'albums', label: 'Álbuns' },
                      { id: 'artists', label: 'Artistas' },
                      { id: 'saved', label: 'Curtidas' },
                      { id: 'imported', label: 'Puxadas' },
                      { id: 'allTracks', label: 'Todas' },
                    ] as Array<{ id: CollectionSectionView; label: string }>
                  ).map((item) => {
                    const active = sectionView === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          updateSectionView(item.id);
                          setOpenAlbumName(null);
                          setOpenArtistName(null);
                          setOpenPlaylistId(null);
                          if (item.id === 'saved') onFilterChange('saved');
                          else if (item.id === 'imported') onFilterChange('imported');
                          else onFilterChange('all');
                        }}
                        className={`shrink-0 py-2.5 min-h-[42px] text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${
                          active
                            ? 'border-[#EFF266] text-white'
                            : 'border-transparent text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </header>

              {/* Featured Wide Spotlight (clean scrim typography, zero pill badge) */}
              {sectionView === 'overview' && !normalizedQuery && spotlightBanner && (
                <ScrollReveal>
                  <button
                    type="button"
                    onClick={spotlightBanner.onClick}
                    className="group relative w-full h-44 sm:h-52 rounded-[26px] overflow-hidden bg-[#141418] border border-white/[0.08] text-left shadow-[0_18px_45px_rgba(0,0,0,0.45)]"
                  >
                    <CoverArtwork
                      src={spotlightBanner.coverUrl}
                      alt={spotlightBanner.title}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent pointer-events-none" />

                    <div className="absolute inset-x-0 bottom-0 p-4 sm:p-6 flex items-end justify-between gap-4">
                      <div className="min-w-0">
                        <p className="font-mono text-[11px] text-[#EFF266] tabular-nums mb-1">
                          {spotlightBanner.statCount.toLocaleString('pt-BR')}{' '}
                          {spotlightBanner.statLabel}
                        </p>
                        <p className="font-display text-lg sm:text-2xl font-bold text-white truncate tracking-tight">
                          {spotlightBanner.title}
                        </p>
                        <p className="text-xs text-zinc-300 truncate mt-0.5">
                          {spotlightBanner.subtitle}
                        </p>
                      </div>
                      <span className="w-11 h-11 rounded-full bg-[#EFF266] text-[#0B0B0E] flex items-center justify-center shrink-0 transition-transform group-hover:scale-105">
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </span>
                    </div>
                  </button>
                </ScrollReveal>
              )}

              {/* =====================================================
                  01. OUVIDAS RECENTEMENTE (HISTÓRICO CRONOLÓGICO)
                  ===================================================== */}
              {(sectionView === 'overview' || sectionView === 'recent') && (
                <ScrollReveal>
                  <section
                    aria-labelledby="catalog-recent-heading"
                    className={`space-y-4 ${
                      sectionView === 'overview' ? 'pt-6 border-t border-white/[0.08]' : 'pt-1'
                    }`}
                  >
                    <div className="flex items-end justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-2.5">
                          <span className="font-mono text-xs text-[#EFF266] tabular-nums">
                            01
                          </span>
                          <h2
                            id="catalog-recent-heading"
                            className="font-display text-xl font-bold text-white tracking-tight"
                          >
                            Ouvidas recentemente
                          </h2>
                        </div>
                        <p className="text-xs text-zinc-400 mt-1">
                          Últimas faixas reproduzidas em ordem cronológica
                        </p>
                      </div>
                      {sectionView === 'overview' && recentlyPlayedTracks.length > 5 && (
                        <button
                          type="button"
                          onClick={() => updateSectionView('recent')}
                          className="text-xs font-medium text-zinc-400 hover:text-[#EFF266] transition-colors whitespace-nowrap shrink-0 min-h-[36px] flex items-center"
                        >
                          Ver tudo
                        </button>
                      )}
                    </div>

                    {recentlyPlayedTracks.length === 0 ? (
                      <div className="py-5 border-y border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
                        <p className="text-xs text-zinc-400">
                          As músicas que você reproduzir aparecerão aqui com o horário exato.
                        </p>
                        {onOpenDiscoverTab && (
                          <button
                            type="button"
                            onClick={onOpenDiscoverTab}
                            className="text-xs font-semibold text-[#EFF266] hover:underline whitespace-nowrap"
                          >
                            Explorar músicas
                          </button>
                        )}
                      </div>
                    ) : (
                      <ol className="space-y-1">
                        {(sectionView === 'recent'
                          ? recentlyPlayedTracks
                          : recentlyPlayedTracks.slice(0, 5)
                        ).map((tr, i) => {
                          const isCurrent = tr.id === activeTrackId;
                          const localMatch = tracks.find((t) => t.id === tr.id);
                          const playedLabel = formatRelativePlayedAt(tr.lastPlayedAt);
                          return (
                            <li
                              key={`cat_recent_${tr.id}_${i}`}
                              className={`group flex items-center gap-3 px-2.5 sm:px-3 py-2 rounded-2xl transition-colors ${
                                isCurrent
                                  ? 'bg-[#1C1C22]'
                                  : 'hover:bg-white/[0.04]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => onSelectTrack(tr, true, true)}
                                className="flex items-center gap-3 min-w-0 flex-1 text-left min-h-[46px]"
                              >
                                <div className="relative w-11 h-11 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
                                  <CoverArtwork
                                    src={tr.coverUrl}
                                    alt={tr.title}
                                    className="w-full h-full object-cover"
                                  />
                                  {isCurrent && (
                                    <span className="absolute inset-0 bg-black/55 flex items-center justify-center">
                                      {isPlaying ? (
                                        <PlayingBars />
                                      ) : (
                                        <Play className="w-4 h-4 fill-current text-[#EFF266] ml-0.5" />
                                      )}
                                    </span>
                                  )}
                                </div>

                                <div className="min-w-0 flex-1">
                                  <p
                                    className={`text-[14px] font-semibold truncate leading-tight ${
                                      isCurrent ? 'text-[#EFF266]' : 'text-white'
                                    }`}
                                  >
                                    {tr.title}
                                  </p>
                                  <p className="text-xs text-zinc-400 truncate mt-0.5">
                                    {[
                                      tr.artist,
                                      tr.album && tr.album !== tr.title ? tr.album : '',
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </p>
                                </div>
                              </button>

                              <div className="flex items-center gap-3 shrink-0">
                                {playedLabel && (
                                  <span className="hidden sm:inline text-xs text-zinc-500 tabular-nums whitespace-nowrap">
                                    {playedLabel}
                                  </span>
                                )}
                                <span className="font-mono text-xs text-zinc-400 tabular-nums w-10 text-right">
                                  {tr.duration > 0 ? formatDuration(tr.duration) : '—'}
                                </span>
                                {localMatch ? (
                                  <button
                                    type="button"
                                    onClick={() => onOpenTrackOptions(localMatch)}
                                    aria-label={`Opções de ${localMatch.title}`}
                                    className="w-9 h-9 flex items-center justify-center rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors"
                                  >
                                    <MoreHorizontal className="w-4 h-4" />
                                  </button>
                                ) : (
                                  <span className="w-9 h-9 shrink-0" aria-hidden="true" />
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </section>
                </ScrollReveal>
              )}

              {/* =====================================================
                  02. MAIS ESCUTADAS (RANKING PESSOAL COM PROPORÇÃO)
                  ===================================================== */}
              {(sectionView === 'overview' || sectionView === 'mostPlayed') && (
                <ScrollReveal>
                  <section
                    aria-labelledby="catalog-most-played-heading"
                    className={`space-y-4 ${
                      sectionView === 'overview' ? 'pt-8 border-t border-white/[0.08]' : 'pt-1'
                    }`}
                  >
                    <div className="flex items-end justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-2.5">
                          <span className="font-mono text-xs text-[#EFF266] tabular-nums">
                            02
                          </span>
                          <h2
                            id="catalog-most-played-heading"
                            className="font-display text-xl font-bold text-white tracking-tight"
                          >
                            Mais escutadas
                          </h2>
                        </div>
                        <p className="text-xs text-zinc-400 mt-1">
                          Suas faixas com mais reproduções registradas
                        </p>
                      </div>
                      {sectionView === 'overview' && mostPlayedTracks.length > 5 && (
                        <button
                          type="button"
                          onClick={() => updateSectionView('mostPlayed')}
                          className="text-xs font-medium text-zinc-400 hover:text-[#EFF266] transition-colors whitespace-nowrap shrink-0 min-h-[36px] flex items-center"
                        >
                          Ver tudo
                        </button>
                      )}
                    </div>

                    {mostPlayedTracks.length === 0 ? (
                      <div className="py-5 border-y border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
                        <p className="text-xs text-zinc-400">
                          O ranking pessoal é preenchido conforme você escuta suas músicas.
                        </p>
                        <button
                          type="button"
                          onClick={() => updateSectionView('best')}
                          className="text-xs font-semibold text-[#EFF266] hover:underline whitespace-nowrap"
                        >
                          Ver melhores músicas
                        </button>
                      </div>
                    ) : (
                      <ol className="divide-y divide-white/[0.06] border-y border-white/[0.06]">
                        {(sectionView === 'mostPlayed'
                          ? mostPlayedTracks
                          : mostPlayedTracks.slice(0, 5)
                        ).map((tr, i) => {
                          const isCurrent = tr.id === activeTrackId;
                          const localMatch = tracks.find((t) => t.id === tr.id);
                          const ratio = Math.max(
                            6,
                            Math.round(((tr.playCount || 0) / maxMostPlayedCount) * 100)
                          );
                          return (
                            <li
                              key={`cat_most_${tr.id}_${i}`}
                              className={`group px-2 sm:px-3 py-3 transition-colors ${
                                isCurrent ? 'bg-[#17171D]' : 'hover:bg-white/[0.03]'
                              }`}
                            >
                              <div className="flex items-center gap-3 sm:gap-4">
                                <span
                                  className={`font-mono text-sm font-bold tabular-nums w-7 shrink-0 text-center ${
                                    i === 0 || isCurrent ? 'text-[#EFF266]' : 'text-zinc-500'
                                  }`}
                                >
                                  {String(i + 1).padStart(2, '0')}
                                </span>

                                <button
                                  type="button"
                                  onClick={() => onSelectTrack(tr, true, true)}
                                  className="flex items-center gap-3 min-w-0 flex-1 text-left min-h-[44px]"
                                >
                                  <div className="relative w-11 h-11 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
                                    <CoverArtwork
                                      src={tr.coverUrl}
                                      alt={tr.title}
                                      className="w-full h-full object-cover"
                                    />
                                    {isCurrent && (
                                      <span className="absolute inset-0 bg-black/55 flex items-center justify-center">
                                        {isPlaying ? (
                                          <PlayingBars />
                                        ) : (
                                          <Play className="w-4 h-4 fill-current text-[#EFF266] ml-0.5" />
                                        )}
                                      </span>
                                    )}
                                  </div>

                                  <div className="min-w-0 flex-1">
                                    <p
                                      className={`text-[14px] font-semibold truncate leading-tight ${
                                        isCurrent ? 'text-[#EFF266]' : 'text-white'
                                      }`}
                                    >
                                      {tr.title}
                                    </p>
                                    <p className="text-xs text-zinc-400 truncate mt-0.5">
                                      {tr.artist}
                                    </p>
                                  </div>
                                </button>

                                <div className="flex items-center gap-3 shrink-0">
                                  <span className="font-mono text-xs text-zinc-300 tabular-nums whitespace-nowrap">
                                    {tr.playCount} {tr.playCount === 1 ? 'play' : 'plays'}
                                  </span>
                                  <span className="hidden sm:inline font-mono text-xs text-zinc-500 tabular-nums w-10 text-right">
                                    {tr.duration > 0 ? formatDuration(tr.duration) : '—'}
                                  </span>
                                  {localMatch ? (
                                    <button
                                      type="button"
                                      onClick={() => onOpenTrackOptions(localMatch)}
                                      aria-label={`Opções de ${localMatch.title}`}
                                      className="w-9 h-9 flex items-center justify-center rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors"
                                    >
                                      <MoreHorizontal className="w-4 h-4" />
                                    </button>
                                  ) : (
                                    <span className="w-9 h-9 shrink-0" aria-hidden="true" />
                                  )}
                                </div>
                              </div>

                              <div
                                className="mt-2 ml-10 sm:ml-11 mr-1 h-[2px] rounded-full bg-white/[0.06] overflow-hidden"
                                aria-hidden="true"
                              >
                                <div
                                  className={`h-full rounded-full transition-transform duration-300 origin-left ${
                                    i === 0 || isCurrent ? 'bg-[#EFF266]' : 'bg-zinc-500/80'
                                  }`}
                                  style={{ width: `${ratio}%` }}
                                />
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </section>
                </ScrollReveal>
              )}

              {/* =====================================================
                  03. MELHORES MÚSICAS (QUADRO EDITORIAL EM 2 COLUNAS)
                  ===================================================== */}
              {(sectionView === 'overview' || sectionView === 'best') && (
                <ScrollReveal>
                  <section
                    aria-labelledby="catalog-best-heading"
                    className={`space-y-4 ${
                      sectionView === 'overview' ? 'pt-8 border-t border-white/[0.08]' : 'pt-1'
                    }`}
                  >
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-2.5">
                          <span className="font-mono text-xs text-[#EFF266] tabular-nums">
                            03
                          </span>
                          <h2
                            id="catalog-best-heading"
                            className="font-display text-xl font-bold text-white tracking-tight"
                          >
                            Melhores músicas
                          </h2>
                        </div>
                        <p className="text-xs text-zinc-400 mt-1">
                          Seleção em alta do YouTube Music pronta para tocar ou puxar
                        </p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {onPullYoutubeTracks && unpulledBestTracks.length > 0 && (
                          <button
                            type="button"
                            disabled={pullingBestBatch}
                            onClick={async () => {
                              setPullingBestBatch(true);
                              try {
                                await onPullYoutubeTracks(
                                  unpulledBestTracks.slice(0, 10)
                                );
                              } finally {
                                setPullingBestBatch(false);
                              }
                            }}
                            className="h-9 px-3.5 rounded-full bg-white/[0.06] hover:bg-[#EFF266] hover:text-[#0B0B0E] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 whitespace-nowrap"
                          >
                            {pullingBestBatch ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <DownloadCloud className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {pullingBestBatch ? 'Puxando...' : 'Puxar destaques'}
                            </span>
                          </button>
                        )}
                        {sectionView === 'overview' && rankedYoutubeTracks.length > 8 ? (
                          <button
                            type="button"
                            onClick={() => updateSectionView('best')}
                            className="text-xs font-medium text-zinc-400 hover:text-[#EFF266] transition-colors whitespace-nowrap min-h-[36px] flex items-center"
                          >
                            Ver tudo
                          </button>
                        ) : onOpenDiscoverTab ? (
                          <button
                            type="button"
                            onClick={onOpenDiscoverTab}
                            className="text-xs font-medium text-zinc-400 hover:text-[#EFF266] transition-colors whitespace-nowrap min-h-[36px] flex items-center"
                          >
                            Abrir Explorar
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {rankedYoutubeTracks.length === 0 ? (
                      <div className="py-5 border-y border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
                        <p className="text-xs text-zinc-400">
                          {normalizedQuery
                            ? 'Nenhum destaque corresponde à busca atual.'
                            : 'Carregando seleção de destaques do YouTube Music.'}
                        </p>
                        {onOpenDiscoverTab && (
                          <button
                            type="button"
                            onClick={onOpenDiscoverTab}
                            className="text-xs font-semibold text-[#EFF266] hover:underline whitespace-nowrap"
                          >
                            Ir para Explorar
                          </button>
                        )}
                      </div>
                    ) : (
                      <ol className="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-10 border-t border-white/[0.06]">
                        {(sectionView === 'best'
                          ? rankedYoutubeTracks
                          : rankedYoutubeTracks.slice(0, 8)
                        ).map((yt, idx) => {
                          const localMatch = localByYoutubeId.get(yt.id);
                          const isCurrent = localMatch
                            ? localMatch.id === activeTrackId
                            : `youtube_${yt.id}` === activeTrackId;
                          const busyPull = pullingTrackIds.has(yt.id);
                          const metaText = [
                            yt.artist,
                            yt.album && yt.album !== yt.title ? yt.album : '',
                            localMatch ? 'Na biblioteca' : '',
                          ]
                            .filter(Boolean)
                            .join(' · ');

                          return (
                            <li
                              key={`cat_best_${yt.id}_${idx}`}
                              className={`group flex items-center gap-3 py-2.5 border-b border-white/[0.06] transition-colors px-1.5 sm:px-2 -mx-1.5 sm:-mx-2 rounded-lg ${
                                isCurrent ? 'bg-[#17171D]' : 'hover:bg-white/[0.03]'
                              }`}
                            >
                              <span
                                className={`font-mono text-xs sm:text-[13px] font-bold tabular-nums w-6 text-right shrink-0 ${
                                  idx < 3 || isCurrent ? 'text-[#EFF266]' : 'text-zinc-500'
                                }`}
                              >
                                {String(idx + 1).padStart(2, '0')}
                              </span>

                              <button
                                type="button"
                                onClick={() =>
                                  localMatch
                                    ? onSelectTrack(localMatch, true, true)
                                    : onPlayYoutubeTrack(yt)
                                }
                                className="flex items-center gap-3 min-w-0 flex-1 text-left min-h-[48px]"
                              >
                                <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 bg-zinc-900">
                                  <CoverArtwork
                                    src={localMatch?.coverUrl || yt.coverUrl}
                                    alt={yt.title}
                                    className="w-full h-full object-cover"
                                  />
                                  {isCurrent && (
                                    <span className="absolute inset-0 bg-black/55 flex items-center justify-center">
                                      {isPlaying ? (
                                        <PlayingBars />
                                      ) : (
                                        <Play className="w-4 h-4 fill-current text-[#EFF266] ml-0.5" />
                                      )}
                                    </span>
                                  )}
                                </div>

                                <div className="min-w-0 flex-1">
                                  <p
                                    className={`text-[14px] font-semibold truncate leading-tight ${
                                      isCurrent ? 'text-[#EFF266]' : 'text-white'
                                    }`}
                                  >
                                    {yt.title}
                                  </p>
                                  <p className="text-xs text-zinc-400 truncate mt-0.5">
                                    {metaText}
                                  </p>
                                </div>
                              </button>

                              <div className="flex items-center gap-2 shrink-0">
                                {yt.duration > 0 && (
                                  <span className="hidden sm:inline font-mono text-xs text-zinc-500 tabular-nums">
                                    {formatDuration(yt.duration)}
                                  </span>
                                )}
                                {localMatch ? (
                                  <button
                                    type="button"
                                    onClick={() => onOpenTrackOptions(localMatch)}
                                    aria-label={`Opções de ${localMatch.title}`}
                                    className="w-9 h-9 flex items-center justify-center rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors"
                                  >
                                    <MoreHorizontal className="w-4 h-4" />
                                  </button>
                                ) : onPullYoutubeTracks ? (
                                  <button
                                    type="button"
                                    disabled={busyPull}
                                    onClick={() => void handlePullSingleExternalTrack(yt)}
                                    aria-label={`Puxar ${yt.title}`}
                                    className="w-9 h-9 flex items-center justify-center rounded-full text-zinc-300 hover:text-[#0B0B0E] hover:bg-[#EFF266] transition-colors disabled:opacity-60"
                                  >
                                    {busyPull ? (
                                      <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : (
                                      <DownloadCloud className="w-4 h-4" />
                                    )}
                                  </button>
                                ) : null}
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </section>
                </ScrollReveal>
              )}

              {/* =====================================================
                  SECTION: PLAYLISTS SALVAS E DO CATÁLOGO
                  ===================================================== */}
              {(sectionView === 'overview' || sectionView === 'playlists') && (
                <ScrollReveal>
                  <div
                    className={`space-y-3 ${
                      sectionView === 'overview' ? 'pt-8 border-t border-white/[0.08]' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="font-display text-lg font-bold text-white tracking-tight">
                        Playlists
                      </h2>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={onOpenAiTab}
                          className="text-xs font-semibold text-[#EFF266] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <AudioLines className="w-3.5 h-3.5" />
                          <span>Criar com IA</span>
                        </button>
                        {sectionView === 'overview' && (
                          <button
                            type="button"
                            onClick={() => updateSectionView('playlists')}
                            className="text-xs text-zinc-400 hover:text-white transition-colors whitespace-nowrap"
                          >
                            Ver tudo
                          </button>
                        )}
                      </div>
                    </div>

                    {filteredSavedPlaylists.length === 0 &&
                    youtubeFeaturedPlaylists.length === 0 ? (
                      <div className="py-3 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.06]">
                        <p className="text-xs text-zinc-400">
                          Nenhuma playlist salva ainda.
                        </p>
                        <button
                          type="button"
                          onClick={onOpenAiTab}
                          className="text-xs font-semibold text-[#EFF266] hover:underline"
                        >
                          Montar com IA
                        </button>
                      </div>
                    ) : (
                      <div
                        className={
                          sectionView === 'playlists'
                            ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5'
                            : 'flex items-stretch gap-3.5 overflow-x-auto no-scrollbar pb-1'
                        }
                      >
                        {filteredSavedPlaylists.map((pl) => {
                          const isOpen = pl.id === openPlaylistId;
                          return (
                            <div
                              key={pl.id}
                              className={`group rounded-2xl bg-[#141418] border p-2.5 transition-colors min-w-0 ${
                                isOpen
                                  ? 'border-[#EFF266]/60'
                                  : 'border-white/[0.07] hover:bg-[#1A1A20]'
                              } ${sectionView === 'overview' ? 'w-[154px] sm:w-[172px] shrink-0' : ''}`}
                            >
                              <div className="relative aspect-square rounded-xl overflow-hidden bg-zinc-900 mb-2.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOpenPlaylistId(isOpen ? null : pl.id)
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
                                  onClick={() => onPlaySavedPlaylist(pl, 0)}
                                  aria-label={`Tocar ${pl.title}`}
                                  className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-[#EFF266] text-[#0B0B0E] flex items-center justify-center shadow-lg opacity-95 group-hover:scale-105 transition-transform"
                                >
                                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => setOpenPlaylistId(isOpen ? null : pl.id)}
                                className="w-full text-left"
                              >
                                <p className="text-xs sm:text-[13px] font-semibold text-white truncate">
                                  {pl.title}
                                </p>
                                <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                                  {pl.artistFocus || pl.subtitle} · {pl.tracks.length}
                                </p>
                              </button>
                            </div>
                          );
                        })}

                        {filteredYoutubePlaylists.slice(0, 10).map((ytPl) => {
                          const isOpen =
                            openedExternalCollection?.type === 'playlist' &&
                            openedExternalCollection.id === ytPl.id;
                          const loading = loadingExternalKey === `playlist_${ytPl.id}`;
                          return (
                            <div
                              key={`ytpl_${ytPl.id}`}
                              className={`group rounded-2xl bg-[#141418] border p-2.5 transition-colors min-w-0 ${
                                isOpen
                                  ? 'border-[#EFF266]/60'
                                  : 'border-white/[0.07] hover:bg-[#1A1A20]'
                              } ${sectionView === 'overview' ? 'w-[154px] sm:w-[172px] shrink-0' : ''}`}
                            >
                              <div className="relative aspect-square rounded-xl overflow-hidden bg-zinc-900 mb-2.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleOpenExternalCollection(
                                      'playlist',
                                      ytPl.id,
                                      ytPl.title,
                                      ytPl.creatorName || 'Seleção musical',
                                      ytPl.coverUrl
                                    )
                                  }
                                  className="w-full h-full block"
                                >
                                  <CoverArtwork
                                    src={ytPl.coverUrl}
                                    alt={ytPl.title}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                  />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onPlayYoutubeCollection('playlist', ytPl.id, ytPl.title)
                                  }
                                  aria-label={`Tocar ${ytPl.title}`}
                                  className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-white hover:bg-[#EFF266] text-[#0B0B0E] flex items-center justify-center shadow-lg opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                                >
                                  {loading ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                                  )}
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleOpenExternalCollection(
                                    'playlist',
                                    ytPl.id,
                                    ytPl.title,
                                    ytPl.creatorName || 'Seleção musical',
                                    ytPl.coverUrl
                                  )
                                }
                                className="w-full text-left"
                              >
                                <p className="text-xs sm:text-[13px] font-semibold text-white truncate">
                                  {ytPl.title}
                                </p>
                                <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                                  {ytPl.creatorName || 'Seleção'}
                                  {ytPl.trackCount ? ` · ${ytPl.trackCount} faixas` : ''}
                                </p>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {openedExternalCollection?.type === 'playlist' &&
                      renderExternalCollectionDrawer()}

                    {/* Expanded Saved Playlist Detail Drawer */}
                    {openPlaylist && (
                      <div
                        ref={playlistDetailRef}
                        className="rounded-3xl bg-[#141418] border border-[#EFF266]/35 p-4 sm:p-5 space-y-3 animate-view-enter"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="font-display text-base font-bold text-white truncate">
                              {openPlaylist.title}
                            </h3>
                            <p className="text-xs text-zinc-400">
                              {openPlaylist.artistFocus} · {openPlaylist.tracks.length} faixas
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onPlaySavedPlaylist(openPlaylist, 0)}
                              className="h-9 px-4 rounded-full bg-[#EFF266] hover:bg-[#F5F782] text-[#0B0B0E] text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>Tocar tudo</span>
                            </button>

                            {(() => {
                              const pullable = collectPullableItems(
                                openPlaylist.tracks,
                                tracks
                              );
                              const count = pullable.youtubeItems.length;
                              if (count === 0) return null;
                              const busyPull = pullingPlaylistId === openPlaylist.id;
                              return (
                                <button
                                  type="button"
                                  disabled={busyPull}
                                  onClick={async () => {
                                    setPullingPlaylistId(openPlaylist.id);
                                    try {
                                      await onPullSavedPlaylist(openPlaylist);
                                    } finally {
                                      setPullingPlaylistId(null);
                                    }
                                  }}
                                  className="h-9 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-white text-xs font-medium inline-flex items-center gap-1.5"
                                >
                                  {busyPull ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <DownloadCloud className="w-3.5 h-3.5 text-[#EFF266]" />
                                  )}
                                  <span>Baixar faltantes ({count})</span>
                                </button>
                              );
                            })()}

                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteSavedPlaylist(openPlaylist.id);
                                setOpenPlaylistId(null);
                              }}
                              className="h-9 px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 text-xs inline-flex items-center gap-1.5"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Excluir</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setOpenPlaylistId(null)}
                              aria-label="Fechar"
                              className="w-9 h-9 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 flex items-center justify-center"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <ul className="divide-y divide-white/[0.05]">
                          {openPlaylist.tracks.map((tr, i) => {
                            const hosted = tracks.find(
                              (lt) =>
                                lt.id === tr.sourceId ||
                                (tr.sourcePlatform === 'youtube' &&
                                  lt.youtubeId === tr.sourceId)
                            );
                            const isCurrent = (hosted?.id || tr.id) === activeTrackId;
                            return (
                              <li key={`${tr.id}_${i}`}>
                                <button
                                  type="button"
                                  onClick={() => onPlaySavedPlaylist(openPlaylist, i)}
                                  className={`w-full px-3 py-2 flex items-center gap-3 text-left rounded-xl transition-colors ${
                                    isCurrent ? 'bg-white/[0.08]' : 'hover:bg-white/[0.04]'
                                  }`}
                                >
                                  <span className="w-6 text-center font-mono text-xs tabular-nums text-zinc-500">
                                    {String(i + 1).padStart(2, '0')}
                                  </span>
                                  <div className="w-9 h-9 rounded-lg overflow-hidden bg-zinc-900 shrink-0">
                                    <CoverArtwork
                                      src={tr.coverUrl}
                                      alt={tr.title}
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <p
                                      className={`text-sm font-medium truncate ${
                                        isCurrent ? 'text-[#EFF266]' : 'text-white'
                                      }`}
                                    >
                                      {tr.title}
                                    </p>
                                    <p className="text-xs text-zinc-400 truncate">
                                      {tr.artist}
                                    </p>
                                  </div>
                                  {tr.duration > 0 && (
                                    <span className="font-mono text-xs text-zinc-400 tabular-nums">
                                      {formatDuration(tr.duration)}
                                    </span>
                                  )}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                  </div>
                </ScrollReveal>
              )}

              {/* =====================================================
                  SECTION: ÁLBUNS ORGANIZADOS
                  ===================================================== */}
              {(sectionView === 'overview' || sectionView === 'albums') && (
                <ScrollReveal>
                  <div
                    className={`space-y-3 ${
                      sectionView === 'overview' ? 'pt-8 border-t border-white/[0.08]' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="font-display text-lg font-bold text-white tracking-tight">
                        Álbuns
                      </h2>
                      {sectionView === 'overview' && (
                        <button
                          type="button"
                          onClick={() => updateSectionView('albums')}
                          className="text-xs text-zinc-400 hover:text-white transition-colors"
                        >
                          Ver tudo
                        </button>
                      )}
                    </div>

                    {selectedAlbumObj ? (
                      <div
                        ref={albumDetailRef}
                        className="rounded-3xl bg-[#141418] border border-white/[0.08] p-4 sm:p-5 space-y-4"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <button
                              type="button"
                              onClick={() => setOpenAlbumName(null)}
                              className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-white shrink-0"
                              aria-label="Voltar para álbuns"
                            >
                              <ArrowLeft className="w-4 h-4" />
                            </button>
                            <div className="min-w-0">
                              <h3 className="font-display text-base font-bold text-white truncate">
                                {selectedAlbumObj.name}
                              </h3>
                              <p className="text-xs text-zinc-400 truncate">
                                {selectedAlbumObj.artist} · {selectedAlbumObj.tracks.length} faixas
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              selectedAlbumObj.tracks[0] &&
                              onSelectTrack(selectedAlbumObj.tracks[0], true, true)
                            }
                            className="h-9 px-4 rounded-full bg-[#EFF266] text-[#0B0B0E] text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>Tocar álbum</span>
                          </button>
                        </div>

                        <ul className="divide-y divide-white/[0.04]">
                          {selectedAlbumObj.tracks.map((tr, i) => renderTrackRow(tr, i))}
                        </ul>
                      </div>
                    ) : organizedAlbums.length === 0 && youtubeFeaturedAlbums.length === 0 ? (
                      <p className="text-xs text-zinc-400 py-2">
                        Nenhum álbum encontrado ainda.
                      </p>
                    ) : (
                      <div
                        className={
                          sectionView === 'albums'
                            ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5'
                            : 'flex items-stretch gap-3.5 overflow-x-auto no-scrollbar pb-1'
                        }
                      >
                        {organizedAlbums.map((al) => (
                          <button
                            key={al.name}
                            type="button"
                            onClick={() => {
                              if (al.tracks.length === 1) {
                                onSelectTrack(al.tracks[0], true, true);
                              } else {
                                updateSectionView('albums');
                                setOpenAlbumName(al.name);
                              }
                            }}
                            className={`group rounded-2xl bg-[#141418] hover:bg-[#1A1A20] border border-white/[0.07] p-2.5 text-left transition-colors min-w-0 ${
                              sectionView === 'overview' ? 'w-[154px] sm:w-[172px] shrink-0' : ''
                            }`}
                          >
                            <div className="relative aspect-square rounded-xl overflow-hidden bg-zinc-900 mb-2.5">
                              <CoverArtwork
                                src={al.coverUrl}
                                alt={al.name}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                              <span className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-white group-hover:bg-[#EFF266] text-[#0B0B0E] flex items-center justify-center shadow-lg opacity-0 group-hover:opacity-100 transition-opacity">
                                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                              </span>
                            </div>
                            <p className="text-xs sm:text-[13px] font-semibold text-white truncate">
                              {al.name}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                              {al.artist} · {al.tracks.length}
                            </p>
                          </button>
                        ))}

                        {filteredYoutubeAlbums.slice(0, 12).map((ytAl) => {
                          const isOpen =
                            openedExternalCollection?.type === 'album' &&
                            openedExternalCollection.id === ytAl.id;
                          const loading = loadingExternalKey === `album_${ytAl.id}`;
                          return (
                            <div
                              key={`ytal_${ytAl.id}`}
                              className={`group rounded-2xl bg-[#141418] border p-2.5 transition-colors min-w-0 ${
                                isOpen
                                  ? 'border-[#EFF266]/60'
                                  : 'border-white/[0.07] hover:bg-[#1A1A20]'
                              } ${sectionView === 'overview' ? 'w-[154px] sm:w-[172px] shrink-0' : ''}`}
                            >
                              <div className="relative aspect-square rounded-xl overflow-hidden bg-zinc-900 mb-2.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleOpenExternalCollection(
                                      'album',
                                      ytAl.id,
                                      ytAl.title,
                                      ytAl.artist,
                                      ytAl.coverUrl
                                    )
                                  }
                                  className="w-full h-full block"
                                >
                                  <CoverArtwork
                                    src={ytAl.coverUrl}
                                    alt={ytAl.title}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                  />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onPlayYoutubeCollection('album', ytAl.id, ytAl.title)
                                  }
                                  aria-label={`Tocar álbum ${ytAl.title}`}
                                  className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-white hover:bg-[#EFF266] text-[#0B0B0E] flex items-center justify-center shadow-lg opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                                >
                                  {loading ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                                  )}
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleOpenExternalCollection(
                                    'album',
                                    ytAl.id,
                                    ytAl.title,
                                    ytAl.artist,
                                    ytAl.coverUrl
                                  )
                                }
                                className="w-full text-left"
                              >
                                <p className="text-xs sm:text-[13px] font-semibold text-white truncate">
                                  {ytAl.title}
                                </p>
                                <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                                  {ytAl.artist} · Álbum
                                </p>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {openedExternalCollection?.type === 'album' &&
                      renderExternalCollectionDrawer()}
                  </div>
                </ScrollReveal>
              )}

              {/* =====================================================
                  SECTION: POR ARTISTA (ORGANIZADO)
                  ===================================================== */}
              {(sectionView === 'overview' || sectionView === 'artists') &&
                organizedArtists.length > 0 && (
                  <ScrollReveal>
                    <div
                      className={`space-y-3 ${
                        sectionView === 'overview' ? 'pt-8 border-t border-white/[0.08]' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <h2 className="font-display text-lg font-bold text-white tracking-tight">
                          Artistas
                        </h2>
                        {sectionView === 'overview' && (
                          <button
                            type="button"
                            onClick={() => updateSectionView('artists')}
                            className="text-xs text-zinc-400 hover:text-white transition-colors"
                          >
                            Ver tudo
                          </button>
                        )}
                      </div>

                      {selectedArtistObj ? (
                        <div ref={artistDetailRef} className="space-y-3 pt-1">
                          <div className="flex items-center gap-3 min-w-0">
                            <button
                              type="button"
                              onClick={() => setOpenArtistName(null)}
                              className="w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/[0.14] flex items-center justify-center text-white shrink-0"
                              aria-label="Voltar para artistas"
                            >
                              <ArrowLeft className="w-4 h-4" />
                            </button>
                            <div className="min-w-0">
                              <h3 className="font-display text-base font-bold text-white truncate">
                                {selectedArtistObj.name}
                              </h3>
                              <p className="text-xs text-zinc-400 tabular-nums">
                                {selectedArtistObj.tracks.length} faixas
                              </p>
                            </div>
                          </div>
                          <ul className="divide-y divide-white/[0.04]">
                            {selectedArtistObj.tracks.map((tr, i) =>
                              renderTrackRow(tr, i)
                            )}
                          </ul>
                        </div>
                      ) : (
                        <div className="flex items-stretch gap-3 overflow-x-auto no-scrollbar pb-1">
                          {organizedArtists.map((ar) => (
                            <button
                              key={ar.name}
                              type="button"
                              onClick={() => {
                                updateSectionView('artists');
                                setOpenArtistName(ar.name);
                              }}
                              className="group w-[112px] shrink-0 text-center transition-opacity hover:opacity-95"
                            >
                              <div className="w-22 h-22 rounded-full overflow-hidden bg-zinc-900 mx-auto mb-2 border border-white/10">
                                <CoverArtwork
                                  src={ar.coverUrl}
                                  alt={ar.name}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                />
                              </div>
                              <p className="text-xs font-semibold text-white truncate">
                                {ar.name}
                              </p>
                              <p className="text-[11px] text-zinc-400 truncate mt-0.5 tabular-nums">
                                {ar.tracks.length}{' '}
                                {ar.tracks.length === 1 ? 'faixa' : 'faixas'}
                              </p>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </ScrollReveal>
                )}

              {/* =====================================================
                  SECTION: CURTIDAS & IMPORTADAS DEDICADAS
                  ===================================================== */}
              {sectionView === 'saved' && (
                <div className="space-y-3">
                  <h2 className="font-display text-lg font-bold text-white">
                    Músicas curtidas
                  </h2>
                  {savedTracks.length === 0 ? (
                    <p className="text-xs text-zinc-400 py-2">
                      Toque no coração de qualquer faixa para salvá-la aqui.
                    </p>
                  ) : (
                    <ul className="divide-y divide-white/[0.04]">
                      {savedTracks.map((tr, i) => renderTrackRow(tr, i))}
                    </ul>
                  )}
                </div>
              )}

              {sectionView === 'imported' && (
                <div className="space-y-3">
                  <h2 className="font-display text-lg font-bold text-white">
                    Puxadas de outras plataformas
                  </h2>
                  {importedTracks.length === 0 ? (
                    <p className="text-xs text-zinc-400 py-2">
                      Nenhuma música puxada externamente ainda.
                    </p>
                  ) : (
                    <ul className="divide-y divide-white/[0.04]">
                      {importedTracks.map((tr, i) => renderTrackRow(tr, i))}
                    </ul>
                  )}
                </div>
              )}
            </>
          )}

          {/* =========================================================
              INÍCIO: SOMENTE MÚSICAS PUXADAS/ADICIONADAS PELO USUÁRIO
              EM PILHAS VERTICAIS (UMA DEBAIXO DA OUTRA) + CD GIRANDO
              ========================================================= */}
          {activeTab === 'home' && tracks.length > 0 && (
            <>
              {/* PILHA 1: ADICIONADAS RECENTEMENTE */}
              {homeRecentlyAddedTracks.length > 0 && (
                <ScrollReveal>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
                        Adicionadas recentemente
                      </h2>
                      <button
                        type="button"
                        onClick={() => {
                          onFilterChange('all');
                          onOpenCollectionTab('allTracks');
                        }}
                        className="text-xs font-medium text-zinc-400 hover:text-[#EFF266] transition-colors shrink-0"
                      >
                        Ver tudo
                      </button>
                    </div>

                    <ul className="space-y-1.5">
                      {homeRecentlyAddedTracks
                        .slice(0, 6)
                        .map((track, idx) => renderStackedTrackRow(track, idx))}
                    </ul>
                  </div>
                </ScrollReveal>
              )}

              {/* PILHA 4: SEUS ÁLBUNS (UMA LINHA DEBAIXO DA OUTRA) */}
              {organizedAlbums.length > 0 && (
                <ScrollReveal delayMs={30}>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
                        Seus álbuns
                      </h2>
                      <button
                        type="button"
                        onClick={() => onOpenCollectionTab('albums')}
                        className="text-xs font-medium text-zinc-400 hover:text-[#EFF266] transition-colors shrink-0"
                      >
                        Ver tudo
                      </button>
                    </div>

                    <ul className="space-y-1.5">
                      {organizedAlbums.slice(0, 6).map((al) => {
                        const isOpen = openAlbumName === al.name;
                        const isAlbumActive = al.tracks.some(
                          (t) => t.id === activeTrackId
                        );
                        const isAlbumPlaying = isAlbumActive && isPlaying;
                        return (
                          <li
                            key={`home_al_${al.name}`}
                            className={`group flex items-center gap-3 px-2.5 sm:px-3 py-2 rounded-[18px] transition-colors border ${
                              isOpen || isAlbumActive
                                ? 'bg-[#1C1C22] border-white/[0.08]'
                                : 'bg-[#111115] hover:bg-[#191920] border-white/[0.04]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setOpenedExternalCollection(null);
                                setOpenAlbumName(isOpen ? null : al.name);
                              }}
                              className="flex items-center gap-3 min-w-0 flex-1 text-left min-h-[48px]"
                            >
                              <AlbumCdCover
                                src={al.coverUrl}
                                alt={al.name}
                                variant="row"
                                isActive={isAlbumActive}
                                isPlaying={isAlbumPlaying}
                              >
                                {isAlbumActive && (
                                  <span className="absolute inset-0 bg-black/48 flex items-center justify-center">
                                    {isAlbumPlaying ? (
                                      <PlayingBars />
                                    ) : (
                                      <Play className="w-4 h-4 fill-current text-[#EFF266] ml-0.5" />
                                    )}
                                  </span>
                                )}
                              </AlbumCdCover>
                              <div className="min-w-0 flex-1">
                                <p
                                  className={`text-[14px] sm:text-[15px] font-semibold truncate leading-tight ${
                                    isAlbumActive ? 'text-[#EFF266]' : 'text-white'
                                  }`}
                                >
                                  {al.name}
                                </p>
                                <p className="text-xs text-zinc-400 truncate mt-0.5 tabular-nums">
                                  {al.artist} · {al.tracks.length}{' '}
                                  {al.tracks.length === 1 ? 'faixa' : 'faixas'}
                                </p>
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                al.tracks[0] &&
                                onSelectTrack(al.tracks[0], true, true)
                              }
                              aria-label={`Tocar álbum ${al.name}`}
                              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                                isAlbumActive
                                  ? 'bg-[#EFF266] text-[#0B0B0E]'
                                  : 'bg-white/[0.07] hover:bg-[#EFF266] hover:text-[#0B0B0E] text-white'
                              }`}
                            >
                              {isAlbumPlaying ? (
                                <Pause className="w-3.5 h-3.5 fill-current" />
                              ) : (
                                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>

                    {selectedAlbumObj && (
                      <div
                        ref={albumDetailRef}
                        className="rounded-3xl bg-[#141418] border border-white/[0.1] p-4 sm:p-5 space-y-4 animate-view-enter"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <AlbumCdCover
                              src={selectedAlbumObj.coverUrl}
                              alt={selectedAlbumObj.name}
                              variant="row"
                              isActive={selectedAlbumObj.tracks.some(
                                (t) => t.id === activeTrackId
                              )}
                              isPlaying={
                                isPlaying &&
                                selectedAlbumObj.tracks.some(
                                  (t) => t.id === activeTrackId
                                )
                              }
                            />
                            <div className="min-w-0">
                              <h3 className="font-display text-base font-bold text-white truncate">
                                {selectedAlbumObj.name}
                              </h3>
                              <p className="text-xs text-zinc-400 truncate tabular-nums">
                                {selectedAlbumObj.artist} ·{' '}
                                {selectedAlbumObj.tracks.length}{' '}
                                {selectedAlbumObj.tracks.length === 1
                                  ? 'faixa'
                                  : 'faixas'}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                selectedAlbumObj.tracks[0] &&
                                onSelectTrack(
                                  selectedAlbumObj.tracks[0],
                                  true,
                                  true
                                )
                              }
                              className="h-9 px-4 rounded-full bg-[#EFF266] text-[#0B0B0E] text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>Tocar álbum</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setOpenAlbumName(null)}
                              aria-label="Fechar álbum"
                              className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-zinc-300"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <ul className="space-y-1.5">
                          {selectedAlbumObj.tracks.map((tr, i) =>
                            renderStackedTrackRow(tr, i)
                          )}
                        </ul>
                      </div>
                    )}
                  </div>
                </ScrollReveal>
              )}

              {/* PILHA 5: SUAS PLAYLISTS SALVAS (UMA LINHA DEBAIXO DA OUTRA) */}
              {filteredSavedPlaylists.length > 0 && (
                <ScrollReveal delayMs={35}>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
                        Suas playlists
                      </h2>
                      <button
                        type="button"
                        onClick={() => onOpenCollectionTab('playlists')}
                        className="text-xs font-medium text-zinc-400 hover:text-[#EFF266] transition-colors shrink-0"
                      >
                        Ver tudo
                      </button>
                    </div>

                    <ul className="space-y-1.5">
                      {filteredSavedPlaylists.slice(0, 6).map((pl) => {
                        const isOpen = openPlaylistId === pl.id;
                        const isPlaylistActive = pl.tracks.some(
                          (tr) =>
                            (tracks.find(
                              (lt) =>
                                lt.id === tr.sourceId ||
                                (tr.sourcePlatform === 'youtube' &&
                                  lt.youtubeId === tr.sourceId)
                            )?.id || tr.id) === activeTrackId
                        );
                        const isPlaylistPlaying = isPlaylistActive && isPlaying;
                        return (
                          <li
                            key={`home_pl_${pl.id}`}
                            className={`group flex items-center gap-3 px-2.5 sm:px-3 py-2 rounded-[18px] transition-colors border ${
                              isOpen || isPlaylistActive
                                ? 'bg-[#1C1C22] border-white/[0.08]'
                                : 'bg-[#111115] hover:bg-[#191920] border-white/[0.04]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setOpenedExternalCollection(null);
                                setOpenPlaylistId(isOpen ? null : pl.id);
                              }}
                              className="flex items-center gap-3 min-w-0 flex-1 text-left min-h-[48px]"
                            >
                              <AlbumCdCover
                                src={pl.coverUrl || pl.tracks[0]?.coverUrl || ''}
                                alt={pl.title}
                                variant="row"
                                isActive={isPlaylistActive}
                                isPlaying={isPlaylistPlaying}
                              >
                                {isPlaylistActive && (
                                  <span className="absolute inset-0 bg-black/48 flex items-center justify-center">
                                    {isPlaylistPlaying ? (
                                      <PlayingBars />
                                    ) : (
                                      <Play className="w-4 h-4 fill-current text-[#EFF266] ml-0.5" />
                                    )}
                                  </span>
                                )}
                              </AlbumCdCover>
                              <div className="min-w-0 flex-1">
                                <p
                                  className={`text-[14px] sm:text-[15px] font-semibold truncate leading-tight ${
                                    isPlaylistActive
                                      ? 'text-[#EFF266]'
                                      : 'text-white'
                                  }`}
                                >
                                  {pl.title}
                                </p>
                                <p className="text-xs text-zinc-400 truncate mt-0.5 tabular-nums">
                                  {pl.artistFocus || pl.subtitle} ·{' '}
                                  {pl.tracks.length}{' '}
                                  {pl.tracks.length === 1 ? 'faixa' : 'faixas'}
                                </p>
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => onPlaySavedPlaylist(pl, 0)}
                              aria-label={`Tocar ${pl.title}`}
                              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                                isPlaylistActive
                                  ? 'bg-[#EFF266] text-[#0B0B0E]'
                                  : 'bg-white/[0.07] hover:bg-[#EFF266] hover:text-[#0B0B0E] text-white'
                              }`}
                            >
                              {isPlaylistPlaying ? (
                                <Pause className="w-3.5 h-3.5 fill-current" />
                              ) : (
                                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>

                    {openPlaylist && (
                      <div
                        ref={playlistDetailRef}
                        className="rounded-3xl bg-[#141418] border border-white/[0.1] p-4 sm:p-5 space-y-3 animate-view-enter"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="font-display text-base font-bold text-white truncate">
                              {openPlaylist.title}
                            </h3>
                            <p className="text-xs text-zinc-400 tabular-nums">
                              {openPlaylist.artistFocus || openPlaylist.subtitle} ·{' '}
                              {openPlaylist.tracks.length} faixas
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onPlaySavedPlaylist(openPlaylist, 0)}
                              className="h-9 px-4 rounded-full bg-[#EFF266] hover:bg-[#F5F782] text-[#0B0B0E] text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>Tocar tudo</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setOpenPlaylistId(null)}
                              aria-label="Fechar"
                              className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 flex items-center justify-center"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <ul className="space-y-1.5">
                          {openPlaylist.tracks.map((tr, i) => {
                            const hosted = tracks.find(
                              (lt) =>
                                lt.id === tr.sourceId ||
                                (tr.sourcePlatform === 'youtube' &&
                                  lt.youtubeId === tr.sourceId)
                            );
                            const isCurrent =
                              (hosted?.id || tr.id) === activeTrackId;
                            return (
                              <li
                                key={`home_pltr_${tr.id}_${i}`}
                                className={`flex items-center gap-3 px-2.5 sm:px-3 py-2 rounded-[18px] transition-colors border ${
                                  isCurrent
                                    ? 'bg-[#1C1C22] border-white/[0.08]'
                                    : 'bg-[#111115] hover:bg-[#191920] border-white/[0.04]'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    onPlaySavedPlaylist(openPlaylist, i)
                                  }
                                  className="flex items-center gap-3 min-w-0 flex-1 text-left min-h-[48px]"
                                >
                                  <AlbumCdCover
                                    src={tr.coverUrl}
                                    alt={tr.title}
                                    variant="row"
                                    isActive={isCurrent}
                                    isPlaying={isCurrent && isPlaying}
                                  >
                                    {isCurrent && (
                                      <span className="absolute inset-0 bg-black/48 flex items-center justify-center">
                                        {isPlaying ? (
                                          <PlayingBars />
                                        ) : (
                                          <Play className="w-4 h-4 fill-current text-[#EFF266] ml-0.5" />
                                        )}
                                      </span>
                                    )}
                                  </AlbumCdCover>
                                  <div className="min-w-0 flex-1">
                                    <p
                                      className={`text-[14px] sm:text-[15px] font-semibold truncate leading-tight ${
                                        isCurrent
                                          ? 'text-[#EFF266]'
                                          : 'text-white'
                                      }`}
                                    >
                                      {tr.title}
                                    </p>
                                    <p className="text-xs text-zinc-400 truncate mt-0.5">
                                      {tr.artist}
                                      {tr.album ? ` · ${tr.album}` : ''}
                                    </p>
                                  </div>
                                  {tr.duration > 0 && (
                                    <span className="font-mono text-xs text-zinc-400 tabular-nums shrink-0">
                                      {formatDuration(tr.duration)}
                                    </span>
                                  )}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                  </div>
                </ScrollReveal>
              )}
            </>
          )}

          {/* =========================================================
              TODAS AS MÚSICAS (NO INÍCIO -> CATÁLOGO COMPLETO + SUAS FAIXAS;
              NA COLEÇÃO -> CATÁLOGO COMPLETO COM GRID/LISTA E FILTROS)
              ========================================================= */}
          {(activeTab === 'home' ||
            (activeTab === 'collection' &&
              (sectionView === 'overview' || sectionView === 'allTracks'))) && (
            <ScrollReveal delayMs={40}>
              <div
                id="all-tracks-section"
                className={`space-y-4 scroll-mt-24 ${
                  activeTab === 'collection' && sectionView === 'overview'
                    ? 'pt-8 border-t border-white/[0.08]'
                    : ''
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-baseline gap-2.5">
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-white tracking-tight">
                      Todas as suas músicas
                    </h2>
                    <span className="font-mono text-xs text-zinc-500 tabular-nums">
                      {activeTab === 'home'
                        ? filteredTracks.length
                        : tracks.length > 0
                          ? filteredTracks.length
                          : filteredYoutubeTracks.length}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {activeTab === 'collection' && (
                      <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[#141418] border border-white/[0.07]">
                        {(
                          [
                            { id: 'all', label: 'Todas' },
                            { id: 'saved', label: 'Curtidas' },
                            { id: 'imported', label: 'Puxadas' },
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => onFilterChange(tab.id)}
                            className={`h-7 px-3 rounded-full text-[11px] font-semibold transition-colors ${
                              filter === tab.id
                                ? 'bg-[#EFF266] text-[#0B0B0E]'
                                : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[#141418] border border-white/[0.07]">
                      <button
                        type="button"
                        onClick={() => setAllTracksMode('list')}
                        aria-label="Visualizar em lista"
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
                          allTracksMode === 'list'
                            ? 'bg-[#EFF266] text-[#0B0B0E]'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        <List className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setAllTracksMode('grid')}
                        aria-label="Visualizar em grade"
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
                          allTracksMode === 'grid'
                            ? 'bg-[#EFF266] text-[#0B0B0E]'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {tracks.length === 0 ? (
                  <div className="space-y-4">
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDragging(true);
                      }}
                      onDragLeave={() => setIsDragging(false)}
                      onDrop={handleDrop}
                      className={`rounded-2xl border border-dashed px-5 py-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                        isDragging
                          ? 'border-[#EFF266] bg-[#EFF266]/10'
                          : 'border-white/[0.12] bg-[#141418]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-display text-base font-bold text-white">
                          Nenhuma música puxada ainda
                        </p>
                        <p className="text-xs text-zinc-400 mt-1">
                          A tela inicial mostra somente as músicas que você puxar ou enviar. Arraste arquivos de áudio ou escolha uma opção ao lado.
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5 flex-wrap shrink-0">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="h-9 px-4 rounded-full bg-[#EFF266] text-[#0B0B0E] hover:bg-[#F5F782] text-xs font-bold inline-flex items-center gap-2 transition-colors"
                        >
                          <FolderDown className="w-3.5 h-3.5" />
                          <span>Escolher do aparelho</span>
                        </button>
                        <button
                          type="button"
                          onClick={onOpenDownloadModal}
                          className="h-9 px-4 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] text-white text-xs font-medium inline-flex items-center gap-2 transition-colors"
                        >
                          <Globe className="w-3.5 h-3.5" />
                          <span>Baixar por link</span>
                        </button>
                        {onOpenDiscoverTab && (
                          <button
                            type="button"
                            onClick={onOpenDiscoverTab}
                            className="h-9 px-4 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] text-white text-xs font-medium inline-flex items-center gap-2 transition-colors"
                          >
                            <Search className="w-3.5 h-3.5" />
                            <span>Explorar catálogo</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {activeTab !== 'home' &&
                      (filteredYoutubeTracks.length > 0 ? (
                        allTracksMode === 'grid' ? (
                          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3.5">
                            {filteredYoutubeTracks.map((yt) =>
                              renderExternalTrackCard(yt, 'all_yt')
                            )}
                          </div>
                        ) : (
                          <ul className="divide-y divide-white/[0.04]">
                            {filteredYoutubeTracks.map((yt, idx) =>
                              renderExternalTrackRow(yt, idx, { showIndex: true })
                            )}
                          </ul>
                        )
                      ) : (
                        <div className="py-6 text-center">
                          <p className="text-sm text-zinc-400">
                            Nenhuma música encontrada para esta busca.
                          </p>
                        </div>
                      ))}
                  </div>
                ) : filteredTracks.length === 0 ? (
                  <div className="py-8 text-center">
                    <p className="text-sm text-zinc-400">
                      Nenhuma música encontrada para este filtro.
                    </p>
                  </div>
                ) : allTracksMode === 'grid' ? (
                  <div className="space-y-5">
                    <div
                      className={
                        activeTab === 'home'
                          ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4'
                          : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3.5'
                      }
                    >
                      {filteredTracks.map((track) => {
                        const isCurrent = track.id === activeTrackId;
                        const isTrackPlaying = isCurrent && isPlaying;
                        const caption = [
                          track.artist,
                          track.album && track.album !== track.title
                            ? track.album
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' · ');
                        return (
                          <div
                            key={track.id}
                            className={`group rounded-2xl bg-[#141418] hover:bg-[#1A1A20] border p-3 transition-colors flex flex-col justify-between ${
                              isCurrent && activeTab === 'home'
                                ? 'border-[#EFF266]/45'
                                : 'border-white/[0.07]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => onSelectTrack(track, true, true)}
                              className="w-full text-left"
                            >
                              {activeTab === 'home' ? (
                                <div className="mb-3">
                                  <AlbumCdCover
                                    src={track.coverUrl}
                                    alt={track.title}
                                    isActive={isCurrent}
                                    isPlaying={isTrackPlaying}
                                  >
                                    <span
                                      className={`absolute bottom-2 right-2 w-8 h-8 rounded-full flex items-center justify-center shadow-lg transition-all duration-200 ${
                                        isTrackPlaying
                                          ? 'bg-[#EFF266] text-[#0B0B0E] opacity-100'
                                          : 'bg-white text-[#0B0B0E] opacity-90 sm:opacity-0 sm:group-hover:opacity-100'
                                      }`}
                                    >
                                      {isTrackPlaying ? (
                                        <Pause className="w-3.5 h-3.5 fill-current" />
                                      ) : (
                                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                                      )}
                                    </span>
                                  </AlbumCdCover>
                                </div>
                              ) : (
                                <div className="relative aspect-square rounded-xl overflow-hidden bg-zinc-900 mb-2.5">
                                  <CoverArtwork
                                    src={track.coverUrl}
                                    alt={track.title}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                  />
                                  <span
                                    className={`absolute bottom-2 right-2 w-8 h-8 rounded-full flex items-center justify-center shadow-lg transition-all duration-200 ${
                                      isTrackPlaying
                                        ? 'bg-[#EFF266] text-[#0B0B0E] opacity-100'
                                        : 'bg-white text-[#0B0B0E] opacity-90 sm:opacity-0 sm:group-hover:opacity-100'
                                    }`}
                                  >
                                    {isTrackPlaying ? (
                                      <Pause className="w-3.5 h-3.5 fill-current" />
                                    ) : (
                                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                                    )}
                                  </span>
                                </div>
                              )}
                              <p
                                className={`text-[13px] font-semibold truncate ${
                                  isCurrent ? 'text-[#EFF266]' : 'text-white'
                                }`}
                              >
                                {track.title}
                              </p>
                              <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                                {caption}
                              </p>
                            </button>
                            <div className="flex items-center justify-between mt-2 pt-2 border-t border-white/[0.05]">
                              <span className="font-mono text-[11px] text-zinc-500 tabular-nums truncate">
                                {track.duration > 0 ? formatDuration(track.duration) : '—'}
                                {track.lyricsLrc ? ' · Letra' : ''}
                              </span>
                              <div className="flex items-center gap-1">
                                {track.lyricsLrc && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenLyrics(track)}
                                    aria-label="Ver letra"
                                    className="p-1.5 text-[#EFF266] hover:text-white transition-colors"
                                  >
                                    <Mic2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onToggleSave(track.id)}
                                  aria-label="Curtir"
                                  className="p-1.5 text-zinc-400 hover:text-white transition-colors"
                                >
                                  <Heart
                                    className={`w-3.5 h-3.5 ${
                                      track.isSaved ? 'fill-[#EFF266] text-[#EFF266]' : ''
                                    }`}
                                  />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onOpenTrackOptions(track)}
                                  aria-label="Opções"
                                  className="p-1.5 text-zinc-400 hover:text-white transition-colors"
                                >
                                  <MoreHorizontal className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {activeTab === 'home' ? (
                      <ul className="space-y-1.5">
                        {filteredTracks.map((track, idx) =>
                          renderStackedTrackRow(track, idx)
                        )}
                      </ul>
                    ) : (
                      <ul className="divide-y divide-white/[0.04]">
                        {filteredTracks.map((track, idx) =>
                          renderTrackRow(track, idx)
                        )}
                      </ul>
                    )}
                  </div>
                )}

                {activeTab === 'home' && (
                  <div className="mt-4 pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-zinc-400">
                      Playlists, álbuns, recentes e ranking completo
                    </span>
                    <div className="flex items-center gap-4">
                      {onOpenDiscoverTab && (
                        <button
                          type="button"
                          onClick={onOpenDiscoverTab}
                          className="inline-flex items-center gap-1 text-xs font-medium text-zinc-300 hover:text-white transition-colors"
                        >
                          <span>Explorar catálogo</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onFilterChange('all');
                          onOpenCollectionTab('overview');
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#EFF266] hover:underline"
                      >
                        <span>Ver tudo na Coleção</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </ScrollReveal>
          )}
        </div>
      </section>
    );
  }
);

DownloadedLibrary.displayName = 'DownloadedLibrary';
