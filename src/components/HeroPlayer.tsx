import React, { useEffect, useMemo, useState } from 'react';
import {
  AudioLines,
  Check,
  ListMusic,
  Loader2,
  Maximize2,
  MoreHorizontal,
  Music,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { SavedPlaylistRecord } from '../types/aiPlaylist';
import { MusicTrack, PlayerSettings, RepeatMode } from '../types/music';
import { YouTubePlaylistItem, YouTubeTrackItem } from '../types/youtube';
import { formatDuration } from '../utils/audioMetadata';
import {
  extractCoverAccentColor,
  getInitialCoverAccent,
} from '../utils/coverAccent';
import { getActiveLyricState, parseLyrics } from '../utils/lyricsParser';
import { AlbumCdCover } from './AlbumCdCover';
import { CoverArtwork } from './CoverArtwork';

export interface HomeFeaturedCardItem {
  id: string;
  title: string;
  subtitle: string;
  coverUrl: string;
  kind: 'saved-playlist' | 'youtube-playlist' | 'album' | 'track';
  savedPlaylist?: SavedPlaylistRecord;
  youtubePlaylist?: YouTubePlaylistItem;
  track?: MusicTrack;
  albumTracks?: MusicTrack[];
}

interface HeroPlayerProps {
  activeTrack: MusicTrack | null;
  tracks: MusicTrack[];
  savedPlaylists: SavedPlaylistRecord[];
  youtubeFeaturedPlaylists: YouTubePlaylistItem[];
  youtubeFeaturedTracks: YouTubeTrackItem[];
  isPlaying: boolean;
  showVisualizer: boolean;
  currentTime: number;
  duration: number;
  analyser: AnalyserNode | null;
  settings: PlayerSettings;
  shuffle?: boolean;
  repeatMode?: RepeatMode;
  onTogglePlay: () => void;
  onToggleSave: (trackId: string) => void;
  onPrevTrack?: () => void;
  onNextTrack?: () => void;
  onToggleShuffle?: () => void;
  onCycleRepeat?: () => void;
  onSeek?: (time: number) => void;
  onSelectTrack: (track: MusicTrack, autoPlay?: boolean) => void;
  onPlaySavedPlaylist: (playlist: SavedPlaylistRecord, startIndex?: number) => void;
  onPlayYoutubePlaylist: (playlist: YouTubePlaylistItem) => void;
  onPlayYoutubeTrack: (track: YouTubeTrackItem) => void;
  onOpenExpandedPlayer: () => void;
  onOpenDownloadModal: () => void;
  onOpenLyrics: () => void;
  onOpenQuickAi: () => void;
  onOpenTrackOptions: (track: MusicTrack) => void;
}

export const HeroPlayer: React.FC<HeroPlayerProps> = ({
  activeTrack,
  tracks,
  savedPlaylists,
  youtubeFeaturedTracks,
  isPlaying,
  currentTime,
  duration,
  settings,
  shuffle = false,
  repeatMode = 'off',
  onTogglePlay,
  onToggleSave,
  onPrevTrack,
  onNextTrack,
  onToggleShuffle,
  onCycleRepeat,
  onSeek,
  onSelectTrack,
  onPlaySavedPlaylist,
  onPlayYoutubePlaylist,
  onPlayYoutubeTrack,
  onOpenExpandedPlayer,
  onOpenDownloadModal,
  onOpenLyrics,
  onOpenQuickAi,
  onOpenTrackOptions,
}) => {
  const [accentHex, setAccentHex] = useState<string>(() =>
    getInitialCoverAccent(activeTrack?.coverUrl, activeTrack?.accentColor)
  );

  useEffect(() => {
    if (!activeTrack) return;
    let active = true;
    setAccentHex(getInitialCoverAccent(activeTrack.coverUrl, activeTrack.accentColor));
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
  const progressPct =
    effectiveDuration > 0
      ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100))
      : 0;

  const parsedLines = useMemo(
    () => parseLyrics(activeTrack?.lyricsLrc),
    [activeTrack?.lyricsLrc]
  );

  const lyricState = useMemo(
    () => getActiveLyricState(parsedLines, currentTime, effectiveDuration),
    [parsedLines, currentTime, effectiveDuration]
  );
  const activeLine =
    lyricState.activeIndex >= 0 ? parsedLines[lyricState.activeIndex] : null;

  // Build Home carousel cards strictly from user's own playlists, albums, and pulled/uploaded tracks
  const featuredCards = useMemo<HomeFeaturedCardItem[]>(() => {
    const cards: HomeFeaturedCardItem[] = [];

    for (const pl of savedPlaylists) {
      cards.push({
        id: `sp_${pl.id}`,
        title: pl.title,
        subtitle: `${pl.tracks.length} ${pl.tracks.length === 1 ? 'faixa' : 'faixas'}`,
        coverUrl: pl.coverUrl || pl.tracks[0]?.coverUrl || '',
        kind: 'saved-playlist',
        savedPlaylist: pl,
      });
    }

    // Group user's real local albums
    const albumMap = new Map<string, MusicTrack[]>();
    for (const t of tracks) {
      const key = (t.album || '').trim();
      if (!key || key === 'Biblioteca Offline' || key === t.title) continue;
      const arr = albumMap.get(key) || [];
      arr.push(t);
      albumMap.set(key, arr);
    }
    for (const [albumName, albumTracks] of albumMap.entries()) {
      if (cards.length >= 10) break;
      cards.push({
        id: `al_${albumName}`,
        title: albumName,
        subtitle: `${albumTracks[0].artist} · ${albumTracks.length} ${albumTracks.length === 1 ? 'faixa' : 'faixas'}`,
        coverUrl: albumTracks[0].coverUrl,
        kind: 'album',
        albumTracks,
      });
    }

    // Add user's most recent tracks so individual pulled songs appear right in the top Home stack
    for (const t of tracks.slice(0, 8)) {
      if (cards.length >= 12) break;
      cards.push({
        id: `tr_${t.id}`,
        title: t.title,
        subtitle: t.artist,
        coverUrl: t.coverUrl,
        kind: 'track',
        track: t,
      });
    }

    return cards;
  }, [savedPlaylists, tracks]);

  const handleTriggerFeatured = (item: HomeFeaturedCardItem) => {
    if (item.kind === 'saved-playlist' && item.savedPlaylist) {
      onPlaySavedPlaylist(item.savedPlaylist, 0);
      return;
    }
    if (item.kind === 'youtube-playlist' && item.youtubePlaylist) {
      onPlayYoutubePlaylist(item.youtubePlaylist);
      return;
    }
    if (item.kind === 'album' && item.albumTracks && item.albumTracks[0]) {
      onSelectTrack(item.albumTracks[0], true);
      return;
    }
    if (item.track) {
      if (item.track.id.startsWith('youtube_')) {
        const ytMatch = youtubeFeaturedTracks.find(
          (y) => `youtube_${y.id}` === item.track!.id
        );
        if (ytMatch) {
          onPlayYoutubeTrack(ytMatch);
          return;
        }
      }
      onSelectTrack(item.track, true);
    }
  };

  return (
    <section aria-label="Início e sua coleção" className="w-full space-y-5">
      <div className="w-full h-[132px] sm:h-[164px] lg:h-[190px] rounded-[28px] overflow-hidden bg-white border border-white/10 shadow-[0_18px_42px_rgba(0,0,0,0.42)] flex items-center justify-center">
        <img
          src="/assets/aistudio/9e2986e88fb2abfcdfe89b0a4ea8db9e_2e345350.jpg"
          alt="Não sou talentoso, mas eu trabalho duro."
          loading="eager"
          decoding="async"
          draggable={false}
          className="w-full h-full object-contain scale-[1.28] select-none pointer-events-none"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)] gap-5 lg:items-stretch">
        {/* ============================================================
            LEFT / TOP MOBILE: ACID-YELLOW HOME CARD (USER TRACKS + CD STACK)
            ============================================================ */}
        <div className="relative min-w-0 rounded-[30px] overflow-hidden bg-[linear-gradient(to_bottom,#EFF266_0%,#EFF266_56%,transparent_56%)] flex flex-col">
          {/* Header Row in Normal Flow (never overlapped by cards) */}
          <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-4 shrink-0">
            <h1 className="font-display text-[28px] sm:text-[34px] font-bold tracking-tight leading-none text-[#0B0B0E] truncate">
              Suas músicas
            </h1>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onOpenQuickAi}
                aria-label="Pedir à IA"
                title="IA Musical"
                className="w-10 h-10 rounded-full bg-[#151519]/12 hover:bg-[#151519]/22 text-[#0B0B0E] flex items-center justify-center active:scale-95 transition-all"
              >
                <AudioLines className="w-4.5 h-4.5" />
              </button>

              <button
                type="button"
                onClick={onOpenDownloadModal}
                aria-label="Adicionar música"
                title="Adicionar música"
                className="w-10 h-10 rounded-full bg-[#151519] hover:bg-black text-white flex items-center justify-center active:scale-95 transition-all"
              >
                <Plus className="w-4.5 h-4.5" />
              </button>

              {activeTrack && (
                <button
                  type="button"
                  onClick={() => onOpenTrackOptions(activeTrack)}
                  aria-label="Mais opções"
                  className="w-10 h-10 rounded-full bg-[#151519] hover:bg-black text-white flex items-center justify-center active:scale-95 transition-all"
                >
                  <MoreHorizontal className="w-4.5 h-4.5" />
                </button>
              )}
            </div>
          </div>

          {/* Vertical Label + Featured Cards Row strictly below Header */}
          <div className="flex items-stretch gap-3 pl-3 sm:pl-4 pb-1 flex-1 min-h-0">
            <div className="flex flex-col items-center justify-center shrink-0 h-[108px] self-start w-6">
              <div
                className="flex items-center gap-1.5 text-[11px] font-semibold tracking-tight text-[#0B0B0E] select-none whitespace-nowrap"
                style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
              >
                <ListMusic className="w-3.5 h-3.5 rotate-90 shrink-0" />
                <span>Sua pilha</span>
              </div>
            </div>

            <div className="flex-1 min-w-0 flex items-stretch gap-3.5 overflow-x-auto no-scrollbar pr-4 pb-2 pt-2">
              {featuredCards.length > 0 ? (
                featuredCards.map((item) => {
                  const isItemActive =
                    item.kind === 'track'
                      ? item.track?.id === activeTrack?.id
                      : item.kind === 'album'
                        ? Boolean(item.albumTracks?.some((t) => t.id === activeTrack?.id))
                        : item.kind === 'saved-playlist'
                          ? Boolean(
                              item.savedPlaylist?.tracks.some(
                                (tr) =>
                                  (tracks.find(
                                    (lt) =>
                                      lt.id === tr.sourceId ||
                                      (tr.sourcePlatform === 'youtube' &&
                                        lt.youtubeId === tr.sourceId)
                                  )?.id || tr.id) === activeTrack?.id
                              )
                            )
                          : false;
                  const isItemPlaying = isItemActive && isPlaying;

                  return (
                    <div
                      key={item.id}
                      className="group relative rounded-[24px] bg-[#141418] hover:bg-[#1A1A20] border border-white/[0.08] shrink-0 shadow-[0_16px_34px_rgba(0,0,0,0.52)] w-[240px] sm:w-[272px] p-3.5 flex flex-col justify-between transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => handleTriggerFeatured(item)}
                        className="w-full text-left flex flex-col h-full justify-between gap-3"
                      >
                        <AlbumCdCover
                          src={item.coverUrl}
                          alt={item.title}
                          variant="hero"
                          stacked={item.kind === 'album' || item.kind === 'saved-playlist'}
                          isActive={isItemActive}
                          isPlaying={isItemPlaying}
                        />

                        <div className="flex items-end justify-between gap-2.5 min-w-0 pt-1">
                          <div className="min-w-0 flex-1">
                            <p
                              className={`font-display text-base sm:text-[17px] font-bold leading-tight truncate ${
                                isItemActive ? 'text-[#EFF266]' : 'text-white'
                              }`}
                            >
                              {item.title}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                              {item.subtitle}
                            </p>
                          </div>

                          <span
                            className={`w-10 h-10 rounded-full flex items-center justify-center shadow-lg transition-all shrink-0 group-hover:scale-105 ${
                              isItemActive
                                ? 'bg-[#EFF266] text-[#0B0B0E]'
                                : 'bg-white group-hover:bg-[#EFF266] text-[#0B0B0E]'
                            }`}
                          >
                            {isItemPlaying ? (
                              <Pause className="w-4 h-4 fill-current" />
                            ) : (
                              <Play className="w-4 h-4 fill-current ml-0.5" />
                            )}
                          </span>
                        </div>
                      </button>
                    </div>
                  );
                })
              ) : (
                <button
                  type="button"
                  onClick={onOpenDownloadModal}
                  className="w-full h-[220px] rounded-[26px] bg-[#141418] border border-white/[0.1] p-6 flex flex-col items-center justify-center text-center hover:bg-[#19191F] transition-colors"
                >
                  <span className="w-11 h-11 rounded-full bg-[#EFF266] text-[#0B0B0E] flex items-center justify-center mb-3">
                    <Plus className="w-5 h-5" />
                  </span>
                  <p className="font-display text-base font-bold text-white">
                    Adicionar primeira música
                  </p>
                  <p className="text-xs text-zinc-400 mt-1">
                    Puxe do catálogo ou envie do aparelho para montar suas pilhas
                  </p>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ============================================================
            RIGHT DESKTOP PANEL: 3-CARD STACKED PLAYER STRUCTURE
            ============================================================ */}
        <div className="hidden lg:flex flex-col gap-1.5 rounded-[32px] bg-[#070709] border border-white/[0.07] p-2 lg:h-[420px] overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.68)]">
          {activeTrack ? (
            <>
              {/* 1. Artwork Card (absolute image prevents flex bloat) */}
              <div className="relative flex-1 min-h-0 rounded-[26px] overflow-hidden bg-[#121216] border border-white/[0.06] group">
                <button
                  type="button"
                  onClick={onOpenExpandedPlayer}
                  aria-label="Expandir player de música"
                  className="w-full h-full block relative focus-visible:outline-none"
                >
                  <CoverArtwork
                    src={activeTrack.coverUrl}
                    alt={activeTrack.title}
                    accentColor={accentHex}
                    className="absolute inset-0 w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                  />
                  <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/50 via-black/12 to-transparent pointer-events-none" />
                  <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/30 to-transparent pointer-events-none" />
                </button>

                <button
                  type="button"
                  onClick={onOpenExpandedPlayer}
                  aria-label="Expandir tela da música"
                  title="Expandir player"
                  className="absolute top-3 left-3 w-9 h-9 rounded-full bg-black/55 hover:bg-black/75 border border-white/[0.15] text-white flex items-center justify-center active:scale-95 transition-[transform,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => onOpenTrackOptions(activeTrack)}
                  aria-label="Mais opções e equalizador"
                  title="Opções e equalizador"
                  className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/55 hover:bg-black/75 border border-white/[0.15] text-white flex items-center justify-center active:scale-95 transition-[transform,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
              </div>

              {/* 2. Control Card */}
              <div
                className="shrink-0 rounded-[26px] bg-[#121216] border border-white/[0.06] px-4 py-3.5 space-y-3"
                style={{
                  backgroundImage: `radial-gradient(120% 100% at 50% 0%, ${accentHex}24 0%, transparent 72%)`,
                }}
              >
                <div className="flex items-center gap-2">
                  <div className="w-8 shrink-0" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={onOpenExpandedPlayer}
                    className="flex-1 min-w-0 text-center group focus-visible:outline-none"
                  >
                    <h2 className="font-display text-[17px] font-bold text-white tracking-tight truncate group-hover:text-zinc-200 transition-colors">
                      {activeTrack.title}
                    </h2>
                    <p className="text-xs text-zinc-400 truncate mt-0.5">
                      {activeTrack.album &&
                      activeTrack.album !== activeTrack.artist &&
                      activeTrack.album !== activeTrack.title
                        ? `${activeTrack.album} · ${activeTrack.artist}`
                        : activeTrack.artist}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleSave(activeTrack.id)}
                    aria-label={
                      activeTrack.isSaved
                        ? 'Remover das curtidas'
                        : 'Salvar na coleção'
                    }
                    aria-pressed={activeTrack.isSaved}
                    className="w-8 h-8 shrink-0 rounded-full flex items-center justify-center hover:bg-white/[0.08] active:scale-95 transition-[transform,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
                  >
                    <span
                      className="relative w-6 h-6 rounded-full border-[1.5px] flex items-center justify-center transition-colors"
                      style={{
                        borderColor: activeTrack.isSaved
                          ? accentHex
                          : 'rgba(255,255,255,0.68)',
                        color: activeTrack.isSaved ? accentHex : '#ffffff',
                        backgroundColor: activeTrack.isSaved
                          ? `${accentHex}24`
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

                {/* Timestamps + Dynamic Cover-Accent Scrubber */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-300">
                    <span>{formatDuration(currentTime)}</span>
                    <span className="text-zinc-400">
                      {effectiveDuration > 0
                        ? formatDuration(effectiveDuration)
                        : '--:--'}
                    </span>
                  </div>
                  <div
                    role="slider"
                    tabIndex={0}
                    aria-label="Progresso da música"
                    aria-valuemin={0}
                    aria-valuemax={Math.round(effectiveDuration)}
                    aria-valuenow={Math.round(currentTime)}
                    onClick={(e) => {
                      if (!onSeek || effectiveDuration <= 0) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      if (rect.width <= 0) return;
                      const pct = Math.min(
                        1,
                        Math.max(0, (e.clientX - rect.left) / rect.width)
                      );
                      onSeek(pct * effectiveDuration);
                    }}
                    onKeyDown={(e) => {
                      if (!onSeek || effectiveDuration <= 0) return;
                      if (e.key === 'ArrowRight') {
                        onSeek(Math.min(effectiveDuration, currentTime + 5));
                      } else if (e.key === 'ArrowLeft') {
                        onSeek(Math.max(0, currentTime - 5));
                      }
                    }}
                    className="relative h-4 flex items-center cursor-pointer group focus-visible:outline-none"
                  >
                    <div className="relative w-full h-[4px] rounded-full bg-white/[0.12]">
                      <div
                        className="absolute inset-y-0 left-0 rounded-full"
                        style={{
                          width: `${progressPct}%`,
                          background: `linear-gradient(90deg, ${accentHex}55 0%, ${accentHex} 100%)`,
                        }}
                      />
                      <span
                        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full transition-transform group-hover:scale-115"
                        style={{
                          left: `${progressPct}%`,
                          backgroundColor: '#F4F4F5',
                          boxShadow: `0 0 0 2.5px ${accentHex}80, 0 2px 8px rgba(0,0,0,0.65)`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Transport Pills Row */}
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={onToggleShuffle}
                    aria-label="Ordem aleatória"
                    aria-pressed={shuffle}
                    className="relative w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/[0.06] active:scale-95 transition-[transform,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
                    style={{ color: shuffle ? accentHex : '#a1a1aa' }}
                  >
                    <Shuffle className="w-4 h-4" />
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
                      className="w-10 h-10 rounded-full bg-[#1B1B21] hover:bg-[#25252D] border border-white/[0.06] text-zinc-100 flex items-center justify-center active:scale-95 transition-[transform,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
                    >
                      <SkipBack className="w-4 h-4 fill-current" />
                    </button>

                    <button
                      type="button"
                      onClick={onTogglePlay}
                      aria-label={isPlaying ? 'Pausar' : 'Tocar'}
                      className="w-16 h-10 rounded-full bg-[#F4F4F5] hover:bg-white text-[#0B0B0E] flex items-center justify-center active:scale-95 transition-[transform,background-color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
                      style={{
                        boxShadow: isPlaying
                          ? `0 0 0 3px ${accentHex}38, 0 6px 18px rgba(0,0,0,0.45)`
                          : '0 4px 14px rgba(0,0,0,0.38)',
                      }}
                    >
                      {isPlaying ? (
                        <Pause className="w-4.5 h-4.5 fill-current" />
                      ) : (
                        <Play className="w-4.5 h-4.5 fill-current ml-0.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={onNextTrack}
                      aria-label="Próxima faixa"
                      className="w-10 h-10 rounded-full bg-[#1B1B21] hover:bg-[#25252D] border border-white/[0.06] text-zinc-100 flex items-center justify-center active:scale-95 transition-[transform,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
                    >
                      <SkipForward className="w-4 h-4 fill-current" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={onCycleRepeat}
                    aria-label="Repetição"
                    aria-pressed={repeatMode !== 'off'}
                    className="relative w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/[0.06] active:scale-95 transition-[transform,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
                    style={{ color: repeatMode !== 'off' ? accentHex : '#a1a1aa' }}
                  >
                    {repeatMode === 'one' ? (
                      <Repeat1 className="w-4 h-4" />
                    ) : (
                      <Repeat className="w-4 h-4" />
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
              </div>

              {/* 3. Lyrics Bar Card */}
              <button
                type="button"
                onClick={onOpenLyrics}
                className="shrink-0 w-full rounded-[22px] bg-[#121216] hover:bg-[#191920] border border-white/[0.06] px-4 py-2.5 flex items-center justify-between gap-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EFF266]"
              >
                <div className="min-w-0 flex items-center gap-2.5 flex-1">
                  <span className="font-display text-sm font-semibold text-white shrink-0">
                    Letras
                  </span>
                  {activeTrack.isSyncingLyrics ? (
                    <Loader2 className="w-3.5 h-3.5 text-zinc-400 animate-spin shrink-0" />
                  ) : (
                    settings.showHeroLyrics &&
                    activeLine && (
                      <span className="text-[11px] text-zinc-400 truncate">
                        {activeLine.text}
                      </span>
                    )
                  )}
                </div>
                <span className="w-7.5 h-7.5 rounded-full bg-[#1E1E25] border border-white/[0.07] text-white flex items-center justify-center shrink-0">
                  <Maximize2 className="w-3.5 h-3.5" />
                </span>
              </button>
            </>
          ) : featuredCards[0] ? (
            <div className="flex-1 flex flex-col justify-between gap-4 rounded-[26px] bg-[#121214] p-6">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-zinc-400">
                  Em destaque
                </span>
                <button
                  type="button"
                  onClick={onOpenQuickAi}
                  className="text-xs font-medium text-[#EFF266] hover:underline"
                >
                  Criar com IA
                </button>
              </div>
              <div className="flex items-center gap-4">
                <div className="w-24 h-24 rounded-2xl overflow-hidden bg-zinc-900 border border-white/[0.08] shrink-0">
                  <CoverArtwork
                    src={featuredCards[0].coverUrl}
                    alt={featuredCards[0].title}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-xl font-bold text-white truncate">
                    {featuredCards[0].title}
                  </h2>
                  <p className="text-xs text-zinc-400 truncate mt-0.5">
                    {featuredCards[0].subtitle}
                  </p>
                  <button
                    type="button"
                    onClick={() => handleTriggerFeatured(featuredCards[0])}
                    className="mt-3 h-9 px-5 rounded-full bg-[#27272B] hover:bg-[#323237] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Tocar agora</span>
                  </button>
                </div>
              </div>
              <div className="h-[3px] w-full rounded-full bg-white/[0.1]" />
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center rounded-[26px] bg-[#121214] p-6 space-y-3">
              <Music className="w-6 h-6 text-[#EFF266]" />
              <h2 className="font-display text-lg font-bold text-white">
                Sua coleção começa aqui
              </h2>
              <button
                type="button"
                onClick={onOpenDownloadModal}
                className="h-9 px-4 rounded-full bg-[#EFF266] text-[#0B0B0E] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Adicionar</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
