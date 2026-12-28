import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  Plus,
  Search,
  UploadCloud,
  X,
} from 'lucide-react';
import { AiCuratorPanel } from './components/AiCuratorPanel';
import { BottomNavBar } from './components/BottomNavBar';
import { DesktopPlayerDock } from './components/DesktopPlayerDock';
import { DesktopSidebar } from './components/DesktopSidebar';
import {
  DiscoverHub,
  ExternalResolveRequest,
} from './components/DiscoverHub';
import {
  CollectionSectionView,
  DownloadedLibrary,
  NavTab,
} from './components/DownloadedLibrary';
import { DownloadModal } from './components/DownloadModal';
import { EditTrackModal } from './components/EditTrackModal';
import { HeroPlayer } from './components/HeroPlayer';
import { HostingProgressOverlay } from './components/HostingProgressOverlay';
import { NowPlayingScreen } from './components/NowPlayingScreen';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OptionsSheet } from './components/OptionsSheet';
import { QueueDrawer } from './components/QueueDrawer';
import { QuickEqDrawer } from './components/QuickEqDrawer';
import { SettingsSectionTab, SettingsView } from './components/SettingsView';
import { SyncedLyricsStage } from './components/SyncedLyricsStage';
import { useScrollProgress } from './hooks/useScrollMotion';
import {
  ActivePlaybackQueue,
  AiChatMessage,
  CuratedCollectionPayload,
  PlaylistTrackItem,
  SavedPlaylistRecord,
} from './types/aiPlaylist';
import {
  HostingTaskItem,
  LibraryFilter,
  MusicTrack,
  PlayerSettings,
  RepeatMode,
} from './types/music';
import {
  YouTubeAlbumItem,
  YouTubePlaylistItem,
  YouTubeTrackItem,
} from './types/youtube';
import {
  fetchYouTubeCollectionTracks,
  fetchYouTubeExplore,
  importYouTubeTrackToBackend,
  youtubeTrackToPreviewTrack,
} from './utils/youtubeApi';
import {
  askMusicAiAssistant,
  collectPullableItems,
  deleteSavedPlaylistBackend,
  fetchSavedPlaylists,
  playlistTrackToMusicTrack,
  savePlaylistToBackend,
} from './utils/aiPlaylistApi';
import {
  cancelLyricsResearch,
  deleteTrackInBackend,
  fetchAllTracks,
  importTrackFromUrlBackend,
  recordTrackPlayInBackend,
  researchTrackLyrics,
  updateTrackInBackend,
  uploadTrackToBackend,
} from './utils/musicDb';
import {
  loadRecentPlays,
  RecentPlayEntry,
  recordRecentPlayLocal,
  removeRecentPlayLocal,
} from './utils/recentPlays';
import {
  loadPlaybackState,
  savePlaybackState,
} from './utils/playbackStateStorage';
import { loadPlayerSettings, savePlayerSettings } from './utils/settingsStorage';

const AUDIO_EXT_RE = /\.(mp3|wav|m4a|aac|ogg|flac|webm|opus|mp4)$/i;
const MAX_CONCURRENT_UPLOADS = 3;
const MAX_CONCURRENT_REMOTE = 3;

type QueuedJobPayload =
  | { kind: 'upload'; file: File }
  | { kind: 'url'; url: string; title?: string; artist?: string }
  | { kind: 'youtube'; item: YouTubeTrackItem };

export default function App() {
  const initialPlaybackRef = useRef(loadPlaybackState());
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [activeTrackId, setActiveTrackId] = useState<string>(
    () => initialPlaybackRef.current.activeTrackId || ''
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [isAudioBuffering, setIsAudioBuffering] = useState(false);
  const [showVisualizer, setShowVisualizer] = useState(false);
  const [shuffle, setShuffle] = useState<boolean>(
    () => initialPlaybackRef.current.shuffle
  );
  const [repeatMode, setRepeatMode] = useState<RepeatMode>(
    () => initialPlaybackRef.current.repeatMode
  );
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState<boolean>(
    () => initialPlaybackRef.current.isMuted
  );
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [settings, setSettings] = useState<PlayerSettings>(() => loadPlayerSettings());
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [expandedPlayerOpen, setExpandedPlayerOpen] = useState(false);
  const [eqDrawerOpen, setEqDrawerOpen] = useState(false);
  const [queueDrawerOpen, setQueueDrawerOpen] = useState(false);
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  const [externalResolveRequest, setExternalResolveRequest] =
    useState<ExternalResolveRequest | null>(null);
  const [optionsTrack, setOptionsTrack] = useState<MusicTrack | null>(null);
  const [editingTrack, setEditingTrack] = useState<MusicTrack | null>(null);
  const [hostingTasks, setHostingTasks] = useState<HostingTaskItem[]>([]);
  const [hostingMinimized, setHostingMinimized] = useState(true);
  const [streamingTrack, setStreamingTrack] = useState<MusicTrack | null>(null);
  const [streamingYoutubeSource, setStreamingYoutubeSource] = useState<YouTubeTrackItem | null>(null);
  const [savedPlaylists, setSavedPlaylists] = useState<SavedPlaylistRecord[]>([]);
  const [recentPlays, setRecentPlays] = useState<RecentPlayEntry[]>(() => loadRecentPlays());
  const [youtubeFeaturedTracks, setYoutubeFeaturedTracks] = useState<YouTubeTrackItem[]>([]);
  const [youtubeFeaturedPlaylists, setYoutubeFeaturedPlaylists] = useState<YouTubePlaylistItem[]>([]);
  const [youtubeFeaturedAlbums, setYoutubeFeaturedAlbums] = useState<YouTubeAlbumItem[]>([]);
  const [activeQueue, setActiveQueue] = useState<ActivePlaybackQueue | null>(null);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiMessages, setAiMessages] = useState<AiChatMessage[]>([]);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiInteractionId, setAiInteractionId] = useState<string | undefined>(undefined);
  const [toast, setToast] = useState<{
    text: string;
    tone: 'ok' | 'error';
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);
  const [globalDragging, setGlobalDragging] = useState(false);

  const [collectionSection, setCollectionSection] =
    useState<CollectionSectionView>('overview');
  const [requestedCollectionSection, setRequestedCollectionSection] = useState<{
    view: CollectionSectionView;
    nonce: number;
  } | null>(null);
  const [requestedSettingsSection, setRequestedSettingsSection] = useState<{
    tab: SettingsSectionTab;
    nonce: number;
  } | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const aiDrawerDialogRef = useRef<HTMLDivElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceConnectedRef = useRef<boolean>(false);
  const bassFilterRef = useRef<BiquadFilterNode | null>(null);
  const midFilterRef = useRef<BiquadFilterNode | null>(null);
  const trebleFilterRef = useRef<BiquadFilterNode | null>(null);
  const lastRecordedPlayKeyRef = useRef<string>('');
  const jobPayloadsRef = useRef<Map<string, QueuedJobPayload>>(new Map());
  const jobResolversRef = useRef<Map<string, (track: MusicTrack | null) => void>>(new Map());
  const pendingUploadIdsRef = useRef<string[]>([]);
  const pendingRemoteIdsRef = useRef<string[]>([]);
  const activeUploadCountRef = useRef(0);
  const activeRemoteCountRef = useRef(0);
  const activeYoutubeIdsRef = useRef<Set<string>>(new Set());
  const tracksRef = useRef<MusicTrack[]>([]);
  const activeTrackIdRef = useRef<string>('');
  const deletedTrackIdsRef = useRef<Set<string>>(new Set());
  const navigateToTracksListRef = useRef<() => void>(() => {});
  const autoClearTimerRef = useRef<number | null>(null);
  const researchAbortRef = useRef<AbortController | null>(null);
  const lastResearchedTrackIdRef = useRef<string>('');
  const attemptedResearchIdsRef = useRef<Set<string>>(new Set());
  const isPollingTracksRef = useRef(false);
  const pendingRestoreSeekRef = useRef<{ trackId: string; position: number } | null>(
    initialPlaybackRef.current.activeTrackId &&
      initialPlaybackRef.current.positionSeconds > 1
      ? {
          trackId: initialPlaybackRef.current.activeTrackId,
          position: initialPlaybackRef.current.positionSeconds,
        }
      : null
  );
  const lastPositionSaveAtRef = useRef(0);
  const lastMediaPositionAtRef = useRef(0);

  useEffect(() => {
    tracksRef.current = tracks;
  }, [tracks]);

  useEffect(() => {
    activeTrackIdRef.current = activeTrackId;
  }, [activeTrackId]);

  useEffect(() => {
    if (autoClearTimerRef.current) {
      window.clearTimeout(autoClearTimerRef.current);
      autoClearTimerRef.current = null;
    }
    if (hostingTasks.length === 0) return;
    const allDoneWithoutError = hostingTasks.every((t) => t.status === 'done');
    if (allDoneWithoutError) {
      autoClearTimerRef.current = window.setTimeout(() => {
        setHostingTasks((prev) => prev.filter((t) => t.status !== 'done'));
        autoClearTimerRef.current = null;
      }, 4200);
    }
    return () => {
      if (autoClearTimerRef.current) {
        window.clearTimeout(autoClearTimerRef.current);
        autoClearTimerRef.current = null;
      }
    };
  }, [hostingTasks]);
  const isPlayingRef = useRef<boolean>(isPlaying);
  isPlayingRef.current = isPlaying;
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);

  const { isScrolled } = useScrollProgress(56);

  const showToast = useCallback(
    (
      text: string,
      tone: 'ok' | 'error' = 'ok',
      action?: { label: string; onClick: () => void }
    ) => {
      setToast({
        text,
        tone,
        actionLabel: action?.label,
        onAction: action?.onClick,
      });
    },
    []
  );

  const mergeServerTracks = useCallback(
    (prev: MusicTrack[], incoming: MusicTrack[]): MusicTrack[] => {
      const deleted = deletedTrackIdsRef.current;
      const byId = new Map<string, MusicTrack>();
      for (const t of incoming) {
        if (!deleted.has(t.id)) byId.set(t.id, t);
      }
      for (const t of prev) {
        if (deleted.has(t.id)) continue;
        if (!byId.has(t.id)) {
          byId.set(t.id, t);
        }
      }
      return Array.from(byId.values()).sort(
        (a, b) => (b.downloadedAt || 0) - (a.downloadedAt || 0)
      );
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), toast.actionLabel ? 6500 : 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Load tracks and saved playlists from backend storage
  useEffect(() => {
    let active = true;
    fetchAllTracks()
      .then((loaded) => {
        if (!active) return;
        setTracks((prev) => mergeServerTracks(prev, loaded));
        if (loaded.length > 0) {
          const savedId = initialPlaybackRef.current.activeTrackId;
          const hasSaved = savedId && loaded.some((t) => t.id === savedId);
          if (hasSaved) {
            activeTrackIdRef.current = savedId;
            setActiveTrackId(savedId);
          } else if (!activeTrackIdRef.current || !loaded.some((t) => t.id === activeTrackIdRef.current)) {
            activeTrackIdRef.current = loaded[0].id;
            setActiveTrackId(loaded[0].id);
            pendingRestoreSeekRef.current = null;
          }
        }
      })
      .catch(() => {
        if (active) setTracks((prev) => prev);
      });
    fetchSavedPlaylists()
      .then((loaded) => {
        if (active) setSavedPlaylists(loaded);
      })
      .catch(() => {
        if (active) setSavedPlaylists([]);
      });
    fetchYouTubeExplore({ limit: 24 })
      .then((data) => {
        if (!active) return;
        setYoutubeFeaturedTracks(data.tracks || []);
        setYoutubeFeaturedPlaylists(data.playlists || []);
        setYoutubeFeaturedAlbums(data.albums || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [mergeServerTracks]);

  // Poll only while any hosted track is finishing automatic server-side lyric research or AI sync
  const hasAnySyncingTrack = useMemo(
    () => tracks.some((t) => Boolean(t.isSyncingLyrics || t.isResearchingLyrics)),
    [tracks]
  );

  useEffect(() => {
    if (!hasAnySyncingTrack) return;
    let cancelled = false;
    const timer = window.setInterval(() => {
      if (isPollingTracksRef.current) return;
      isPollingTracksRef.current = true;
      fetchAllTracks()
        .then((loaded) => {
          if (!cancelled) {
            setTracks((prev) => mergeServerTracks(prev, loaded));
          }
        })
        .catch(() => {})
        .finally(() => {
          isPollingTracksRef.current = false;
        });
    }, 2500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [hasAnySyncingTrack, mergeServerTracks]);

  const hydratedActiveQueue = useMemo<ActivePlaybackQueue | null>(() => {
    if (!activeQueue || activeQueue.items.length === 0) return null;
    return {
      ...activeQueue,
      tracks: activeQueue.items.map((it) => playlistTrackToMusicTrack(it, tracks)),
    };
  }, [activeQueue, tracks]);

  const playbackList = useMemo(
    () => (hydratedActiveQueue ? hydratedActiveQueue.tracks : tracks),
    [hydratedActiveQueue, tracks]
  );

  const activeTrack = useMemo(() => {
    if (hydratedActiveQueue) {
      const qMatch = hydratedActiveQueue.tracks.find(
        (t) => t.id === activeTrackId
      );
      if (qMatch) return qMatch;
    }
    if (streamingTrack && activeTrackId === streamingTrack.id) {
      return streamingTrack;
    }
    if (tracks.length === 0) return null;
    return tracks.find((t) => t.id === activeTrackId) || tracks[0];
  }, [tracks, activeTrackId, streamingTrack, hydratedActiveQueue]);

  const handleUpdateSettings = useCallback((next: PlayerSettings) => {
    setSettings(next);
    savePlayerSettings(next);
  }, []);

  // Live Web Audio API 3-Band EQ + Analyser initialization
  const ensureAudioChain = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || sourceConnectedRef.current) return;
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new Ctx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }

      const ctx = audioCtxRef.current;
      const source = ctx.createMediaElementSource(audio);

      const bass = ctx.createBiquadFilter();
      bass.type = 'lowshelf';
      bass.frequency.value = 80;
      bass.gain.value = settings.bassGain;

      const mid = ctx.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = 1000;
      mid.Q.value = 1.0;
      mid.gain.value = settings.midGain;

      const treble = ctx.createBiquadFilter();
      treble.type = 'highshelf';
      treble.frequency.value = 8000;
      treble.gain.value = settings.trebleGain;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.72;

      source.connect(bass);
      bass.connect(mid);
      mid.connect(treble);
      treble.connect(analyser);
      analyser.connect(ctx.destination);

      bassFilterRef.current = bass;
      midFilterRef.current = mid;
      trebleFilterRef.current = treble;
      sourceConnectedRef.current = true;
      setAnalyserNode(analyser);
    } catch {
      // Native audio plays seamlessly even without Web Audio EQ
    }
  }, [settings.bassGain, settings.midGain, settings.trebleGain]);

  // Apply live EQ & playback speed changes immediately
  useEffect(() => {
    if (bassFilterRef.current) bassFilterRef.current.gain.value = settings.bassGain;
    if (midFilterRef.current) midFilterRef.current.gain.value = settings.midGain;
    if (trebleFilterRef.current) trebleFilterRef.current.gain.value = settings.trebleGain;
    if (audioRef.current) {
      audioRef.current.playbackRate = settings.playbackRate || 1;
    }
  }, [settings.bassGain, settings.midGain, settings.trebleGain, settings.playbackRate]);

  // Sync <audio> src with active track
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!activeTrack || !activeTrack.audioUrl) {
      audio.pause();
      audio.removeAttribute('src');
      setCurrentTime(0);
      setDuration(0);
      setIsPlaying(false);
      return;
    }

    audio.src = activeTrack.audioUrl;
    audio.muted = isMuted;
    audio.playbackRate = settings.playbackRate || 1;
    const pendingRestore =
      pendingRestoreSeekRef.current &&
      pendingRestoreSeekRef.current.trackId === activeTrack.id
        ? pendingRestoreSeekRef.current.position
        : 0;
    setCurrentTime(pendingRestore);
    setDuration(activeTrack.duration || 0);
    setIsAudioBuffering(false);

    if (isPlayingRef.current) {
      ensureAudioChain();
      audio.play().catch(() => setIsPlaying(false));
    }

    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: activeTrack.title,
          artist: activeTrack.artist,
          album: activeTrack.album || 'Melodify',
          artwork: activeTrack.coverUrl
            ? [
                { src: activeTrack.coverUrl, sizes: '192x192', type: 'image/jpeg' },
                { src: activeTrack.coverUrl, sizes: '512x512', type: 'image/jpeg' },
              ]
            : [],
        });
      } catch {
        // Ignore on unsupported browsers
      }
    }
  }, [activeTrack?.id, activeTrack?.audioUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  // Background smart lyrics researcher: runs non-blockingly when selecting a track
  // and cancels any stale in-flight investigation immediately when switching tracks.
  useEffect(() => {
    const prevId = lastResearchedTrackIdRef.current;
    const nextId = activeTrack?.id || '';

    if (prevId && prevId !== nextId) {
      if (researchAbortRef.current) {
        researchAbortRef.current.abort();
        researchAbortRef.current = null;
      }
      cancelLyricsResearch(prevId);
      setTracks((prev) =>
        prev.some((t) => t.id === prevId && t.isResearchingLyrics)
          ? prev.map((t) =>
              t.id === prevId ? { ...t, isResearchingLyrics: false } : t
            )
          : prev
      );
    }

    lastResearchedTrackIdRef.current = nextId;
    if (!activeTrack || !nextId || !activeTrack.title) return;

    const alreadySynced =
      typeof activeTrack.lyricsLrc === 'string' &&
      /\[\d{1,2}:\d{2}/.test(activeTrack.lyricsLrc);
    if (alreadySynced) return;
    if (activeTrack.lyricsResearch || attemptedResearchIdsRef.current.has(nextId)) {
      return;
    }

    attemptedResearchIdsRef.current.add(nextId);
    const controller = new AbortController();
    researchAbortRef.current = controller;

    const isHosted = tracksRef.current.some((t) => t.id === nextId);
    if (isHosted) {
      setTracks((prev) =>
        prev.map((t) =>
          t.id === nextId ? { ...t, isResearchingLyrics: true } : t
        )
      );
    } else {
      setStreamingTrack((prev) =>
        prev && prev.id === nextId ? { ...prev, isResearchingLyrics: true } : prev
      );
    }

    researchTrackLyrics(
      nextId,
      {
        cancelPreviousTrackId: prevId && prevId !== nextId ? prevId : undefined,
        title: activeTrack.title,
        artist: activeTrack.artist,
        album: activeTrack.album,
        duration: activeTrack.duration,
      },
      controller.signal
    )
      .then((res) => {
        if (controller.signal.aborted || activeTrackIdRef.current !== nextId) return;
        if (res.track) {
          setTracks((prev) =>
            prev.some((t) => t.id === res.track!.id)
              ? prev.map((t) =>
                  t.id === res.track!.id
                    ? { ...res.track!, isResearchingLyrics: false }
                    : t
                )
              : prev
          );
          return;
        }
        if (isHosted) {
          setTracks((prev) =>
            prev.map((t) =>
              t.id === nextId
                ? {
                    ...t,
                    lyricsLrc: res.lyricsLrc ?? t.lyricsLrc,
                    lyricsSource: res.lyricsSource ?? t.lyricsSource,
                    lyricsResearch: res.research ?? t.lyricsResearch,
                    isResearchingLyrics: false,
                  }
                : t
            )
          );
        } else {
          setStreamingTrack((prev) =>
            prev && prev.id === nextId
              ? {
                  ...prev,
                  lyricsLrc: res.lyricsLrc ?? prev.lyricsLrc,
                  lyricsSource: res.lyricsSource ?? prev.lyricsSource,
                  lyricsResearch: res.research ?? prev.lyricsResearch,
                  isResearchingLyrics: false,
                }
              : prev
          );
        }
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        if (isHosted) {
          setTracks((prev) =>
            prev.map((t) =>
              t.id === nextId ? { ...t, isResearchingLyrics: false } : t
            )
          );
        } else {
          setStreamingTrack((prev) =>
            prev && prev.id === nextId ? { ...prev, isResearchingLyrics: false } : prev
          );
        }
      })
      .finally(() => {
        if (researchAbortRef.current === controller) {
          researchAbortRef.current = null;
        }
      });

    return () => {
      controller.abort();
    };
  }, [activeTrack?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSelectTrack = useCallback(
    (track: MusicTrack, autoPlay = true, openPlayer = false) => {
      const audio = audioRef.current;
      setActiveQueue(null);
      if (openPlayer) {
        setExpandedPlayerOpen(true);
      }
      if (track.id === activeTrack?.id && audio) {
        if (openPlayer) {
          if (!isPlaying) {
            ensureAudioChain();
            audio
              .play()
              .then(() => setIsPlaying(true))
              .catch(() => {});
          }
          return;
        }
        if (isPlaying) {
          audio.pause();
          setIsPlaying(false);
        } else {
          ensureAudioChain();
          audio
            .play()
            .then(() => setIsPlaying(true))
            .catch(() => {});
        }
        return;
      }
      setActiveTrackId(track.id);
      if (autoPlay) {
        ensureAudioChain();
        setIsPlaying(true);
      }
    },
    [activeTrack?.id, isPlaying, ensureAudioChain]
  );

  const handleNextTrack = useCallback(() => {
    if (playbackList.length === 0) return;
    if (shuffle && playbackList.length > 1) {
      const pool = playbackList.filter((t) => t.id !== activeTrack?.id);
      const picked = pool[Math.floor(Math.random() * pool.length)];
      if (picked) {
        setActiveTrackId(picked.id);
        setIsPlaying(true);
        return;
      }
    }
    const idx = playbackList.findIndex((t) => t.id === activeTrack?.id);
    const nextIdx = (idx + 1) % playbackList.length;
    setActiveTrackId(playbackList[nextIdx].id);
    setIsPlaying(true);
  }, [playbackList, activeTrack?.id, shuffle]);

  const handlePrevTrack = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    if (playbackList.length === 0) return;
    const idx = playbackList.findIndex((t) => t.id === activeTrack?.id);
    const prevIdx = (idx - 1 + playbackList.length) % playbackList.length;
    setActiveTrackId(playbackList[prevIdx].id);
    setIsPlaying(true);
  }, [playbackList, activeTrack?.id]);

  const handleTogglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !activeTrack) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      ensureAudioChain();
      if (audioCtxRef.current?.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  }, [isPlaying, activeTrack, ensureAudioChain]);

  const handleSeek = useCallback((time: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = time;
    setCurrentTime(time);
  }, []);

  const handleToggleMute = useCallback(() => {
    const audio = audioRef.current;
    setIsMuted((prev) => {
      const next = !prev;
      if (audio) audio.muted = next;
      return next;
    });
  }, []);

  // Persist active track, shuffle, repeat, mute and last playback position
  useEffect(() => {
    const persistNow = () => {
      const pos = audioRef.current?.currentTime ?? 0;
      savePlaybackState({
        activeTrackId: activeTrackIdRef.current || '',
        positionSeconds: Number.isFinite(pos) ? pos : 0,
        shuffle,
        repeatMode,
        isMuted,
        updatedAt: Date.now(),
      });
    };
    persistNow();

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        persistNow();
      } else if (
        document.visibilityState === 'visible' &&
        isPlayingRef.current &&
        audioCtxRef.current?.state === 'suspended'
      ) {
        audioCtxRef.current.resume().catch(() => {});
      }
    };
    window.addEventListener('pagehide', persistNow);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', persistNow);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [activeTrack?.id, shuffle, repeatMode, isMuted]);

  // Complete Android / Lock Screen / Bluetooth Headset Media Session Controls
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    const ms = navigator.mediaSession;
    try {
      ms.playbackState = isPlaying ? 'playing' : activeTrack ? 'paused' : 'none';
    } catch {
      // ignore unsupported browsers
    }

    const safeSetHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // unsupported action on this platform
      }
    };

    safeSetHandler('play', () => {
      const audio = audioRef.current;
      if (!audio || !activeTrack) return;
      ensureAudioChain();
      if (audioCtxRef.current?.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      audio.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    });
    safeSetHandler('pause', () => {
      audioRef.current?.pause();
      setIsPlaying(false);
    });
    safeSetHandler('stop', () => {
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.currentTime = 0;
      }
      setCurrentTime(0);
      setIsPlaying(false);
    });
    safeSetHandler('previoustrack', () => handlePrevTrack());
    safeSetHandler('nexttrack', () => handleNextTrack());
    safeSetHandler('seekbackward', (details) => {
      const audio = audioRef.current;
      if (!audio) return;
      const offset = details.seekOffset || 10;
      const nextTime = Math.max(0, audio.currentTime - offset);
      audio.currentTime = nextTime;
      setCurrentTime(nextTime);
    });
    safeSetHandler('seekforward', (details) => {
      const audio = audioRef.current;
      if (!audio) return;
      const offset = details.seekOffset || 10;
      const maxDur = Number.isFinite(audio.duration) ? audio.duration : duration;
      const nextTime = maxDur > 0 ? Math.min(maxDur, audio.currentTime + offset) : audio.currentTime + offset;
      audio.currentTime = nextTime;
      setCurrentTime(nextTime);
    });
    safeSetHandler('seekto', (details) => {
      const audio = audioRef.current;
      if (!audio || typeof details.seekTime !== 'number') return;
      audio.currentTime = details.seekTime;
      setCurrentTime(details.seekTime);
    });

    return () => {
      safeSetHandler('play', null);
      safeSetHandler('pause', null);
      safeSetHandler('stop', null);
      safeSetHandler('previoustrack', null);
      safeSetHandler('nexttrack', null);
      safeSetHandler('seekbackward', null);
      safeSetHandler('seekforward', null);
      safeSetHandler('seekto', null);
    };
  }, [activeTrack, isPlaying, duration, handlePrevTrack, handleNextTrack, ensureAudioChain]);

  const updateHostingTask = useCallback(
    (taskId: string, patch: Partial<HostingTaskItem>) => {
      setHostingTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, ...patch } : t))
      );
    },
    []
  );

  const runHostingJobRef = useRef<((taskId: string) => Promise<void>) | null>(null);

  const pumpHostingQueues = useCallback(() => {
    while (
      activeUploadCountRef.current < MAX_CONCURRENT_UPLOADS &&
      pendingUploadIdsRef.current.length > 0
    ) {
      const nextId = pendingUploadIdsRef.current.shift()!;
      activeUploadCountRef.current += 1;
      void runHostingJobRef.current?.(nextId);
    }

    while (
      activeRemoteCountRef.current < MAX_CONCURRENT_REMOTE &&
      pendingRemoteIdsRef.current.length > 0
    ) {
      const nextId = pendingRemoteIdsRef.current.shift()!;
      activeRemoteCountRef.current += 1;
      void runHostingJobRef.current?.(nextId);
    }
  }, []);

  const runHostingJob = useCallback(
    async (taskId: string) => {
      const payload = jobPayloadsRef.current.get(taskId);
      const isUpload = payload?.kind === 'upload';
      if (!payload) {
        if (isUpload) activeUploadCountRef.current = Math.max(0, activeUploadCountRef.current - 1);
        else activeRemoteCountRef.current = Math.max(0, activeRemoteCountRef.current - 1);
        jobResolversRef.current.get(taskId)?.(null);
        jobResolversRef.current.delete(taskId);
        pumpHostingQueues();
        return;
      }

      updateHostingTask(taskId, {
        status: 'active',
        phase: 'reading',
        error: undefined,
        transferPercent: undefined,
      });

      let finishedTrack: MusicTrack | null = null;
      try {
        if (payload.kind === 'upload') {
          finishedTrack = await uploadTrackToBackend(payload.file, (update) => {
            updateHostingTask(taskId, {
              phase: update.phase,
              transferPercent:
                update.phase === 'transferring'
                  ? update.transferPercent
                  : undefined,
              ...(update.trackTitle ? { trackTitle: update.trackTitle } : {}),
              ...(update.trackArtist !== undefined
                ? { trackArtist: update.trackArtist }
                : {}),
            });
          });
        } else if (payload.kind === 'url') {
          finishedTrack = await importTrackFromUrlBackend(
            payload.url,
            payload.title,
            payload.artist,
            (update) => {
              updateHostingTask(taskId, {
                phase: update.phase,
                transferPercent:
                  update.phase === 'transferring'
                    ? update.transferPercent
                    : undefined,
                ...(update.trackTitle ? { trackTitle: update.trackTitle } : {}),
                ...(update.trackArtist !== undefined
                  ? { trackArtist: update.trackArtist }
                  : {}),
              });
            }
          );
        } else {
          finishedTrack = await importYouTubeTrackToBackend(
            payload.item,
            (update) => {
              updateHostingTask(taskId, {
                phase: update.phase,
                transferPercent:
                  update.phase === 'transferring'
                    ? update.transferPercent
                    : undefined,
                ...(update.trackTitle ? { trackTitle: update.trackTitle } : {}),
                ...(update.trackArtist !== undefined
                  ? { trackArtist: update.trackArtist }
                  : {}),
              });
            }
          );
        }

        if (finishedTrack) {
          const added = finishedTrack;
          deletedTrackIdsRef.current.delete(added.id);
          setTracks((prev) => {
            const exists = prev.some(
              (t) =>
                t.id === added.id ||
                (added.youtubeId && t.youtubeId === added.youtubeId)
            );
            const next = exists
              ? prev.map((t) =>
                  t.id === added.id ||
                  (added.youtubeId && t.youtubeId === added.youtubeId)
                    ? added
                    : t
                )
              : [added, ...prev];
            return next.sort(
              (a, b) => (b.downloadedAt || 0) - (a.downloadedAt || 0)
            );
          });
          if (!activeTrackIdRef.current) {
            activeTrackIdRef.current = added.id;
            setActiveTrackId(added.id);
          }
          if (payload.kind === 'upload') {
            setFilter((prev) => (prev === 'imported' ? 'all' : prev));
          }
          updateHostingTask(taskId, {
            status: 'done',
            phase: 'finalizing',
            transferPercent: 100,
            trackTitle: added.title,
            trackArtist: added.artist,
            error: undefined,
          });
        }
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : payload.kind === 'upload'
              ? 'Erro ao enviar arquivo.'
              : 'Erro ao puxar música para a plataforma.';
        updateHostingTask(taskId, {
          status: 'error',
          error: message,
        });
      } finally {
        if (payload.kind === 'youtube') {
          activeYoutubeIdsRef.current.delete(payload.item.id);
        }
        jobResolversRef.current.get(taskId)?.(finishedTrack);
        jobResolversRef.current.delete(taskId);
        if (isUpload) {
          activeUploadCountRef.current = Math.max(0, activeUploadCountRef.current - 1);
        } else {
          activeRemoteCountRef.current = Math.max(0, activeRemoteCountRef.current - 1);
        }
        pumpHostingQueues();
      }
    },
    [updateHostingTask, pumpHostingQueues]
  );

  useEffect(() => {
    runHostingJobRef.current = runHostingJob;
  }, [runHostingJob]);

  const enqueueHostingJob = useCallback(
    (payload: QueuedJobPayload): Promise<MusicTrack | null> => {
      const taskId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const newTask: HostingTaskItem =
        payload.kind === 'upload'
          ? {
              id: taskId,
              source: 'upload',
              trackTitle: payload.file.name.replace(/\.[^.]+$/, ''),
              phase: 'reading',
              status: 'queued',
              createdAt: Date.now(),
            }
          : payload.kind === 'url'
            ? {
                id: taskId,
                source: 'url',
                trackTitle: payload.title || 'Baixando por link',
                trackArtist: payload.artist,
                phase: 'reading',
                status: 'queued',
                createdAt: Date.now(),
              }
            : {
                id: taskId,
                source: 'youtube',
                trackTitle: payload.item.title,
                trackArtist: payload.item.artist,
                youtubeId: payload.item.id,
                phase: 'reading',
                status: 'queued',
                createdAt: Date.now(),
              };

      if (payload.kind === 'youtube') {
        activeYoutubeIdsRef.current.add(payload.item.id);
      }
      jobPayloadsRef.current.set(taskId, payload);
      setHostingTasks((prev) => [newTask, ...prev]);

      const promise = new Promise<MusicTrack | null>((resolve) => {
        jobResolversRef.current.set(taskId, resolve);
      });

      if (payload.kind === 'upload') {
        pendingUploadIdsRef.current.push(taskId);
      } else {
        pendingRemoteIdsRef.current.push(taskId);
      }
      pumpHostingQueues();
      return promise;
    },
    [pumpHostingQueues]
  );

  const handleDismissHostingTask = useCallback((taskId: string) => {
    jobPayloadsRef.current.delete(taskId);
    setHostingTasks((prev) => prev.filter((t) => t.id !== taskId));
  }, []);

  const handleClearFinishedHostingTasks = useCallback(() => {
    setHostingTasks((prev) => {
      for (const t of prev) {
        if (t.status === 'done' || t.status === 'error') {
          jobPayloadsRef.current.delete(t.id);
        }
      }
      return prev.filter((t) => t.status === 'queued' || t.status === 'active');
    });
  }, []);

  const handleRetryHostingTask = useCallback(
    (taskId: string) => {
      const payload = jobPayloadsRef.current.get(taskId);
      if (!payload) return;
      if (payload.kind === 'youtube') {
        activeYoutubeIdsRef.current.add(payload.item.id);
      }
      updateHostingTask(taskId, {
        status: 'queued',
        phase: 'reading',
        error: undefined,
        transferPercent: undefined,
      });
      if (payload.kind === 'upload') {
        pendingUploadIdsRef.current.push(taskId);
      } else {
        pendingRemoteIdsRef.current.push(taskId);
      }
      pumpHostingQueues();
    },
    [updateHostingTask, pumpHostingQueues]
  );

  const handlePullYoutubeTracks = useCallback(
    async (items: YouTubeTrackItem[]) => {
      if (items.length === 0) return;
      const existingYoutubeIds = new Set(
        tracksRef.current.map((t) => t.youtubeId).filter(Boolean) as string[]
      );
      const uniqueBatch: YouTubeTrackItem[] = [];
      const batchSeen = new Set<string>();
      for (const item of items) {
        if (!item?.id) continue;
        if (
          existingYoutubeIds.has(item.id) ||
          activeYoutubeIdsRef.current.has(item.id) ||
          batchSeen.has(item.id)
        ) {
          continue;
        }
        batchSeen.add(item.id);
        uniqueBatch.push(item);
      }

      if (uniqueBatch.length === 0) {
        showToast('Essas músicas já estão na coleção ou em transferência.');
        return;
      }

      showToast(
        uniqueBatch.length === 1
          ? `Puxando "${uniqueBatch[0].title}" em segundo plano...`
          : `${uniqueBatch.length} músicas adicionadas à fila em paralelo!`
      );

      const results = await Promise.all(
        uniqueBatch.map((item) => enqueueHostingJob({ kind: 'youtube', item }))
      );
      const succeeded = results.filter((t): t is MusicTrack => Boolean(t));
      const failedCount = results.length - succeeded.length;

      if (succeeded.length > 0) {
        showToast(
          failedCount > 0
            ? `${succeeded.length} adicionada${succeeded.length === 1 ? '' : 's'} (${failedCount} com erro na fila).`
            : succeeded.length === 1
              ? `"${succeeded[0].title}" adicionada à coleção!`
              : `${succeeded.length} músicas puxadas para a coleção!`,
          'ok',
          { label: 'Ver lista', onClick: () => navigateToTracksListRef.current() }
        );
      } else if (failedCount > 0) {
        showToast(
          failedCount === 1
            ? 'Não foi possível puxar esta música.'
            : `${failedCount} músicas falharam. Abra a fila para tentar novamente.`,
          'error'
        );
      }
    },
    [enqueueHostingJob, showToast]
  );

  const handlePlayYoutubeTrack = useCallback(
    (item: YouTubeTrackItem) => {
      const storedMatch = tracks.find((t) => t.youtubeId === item.id);
      if (storedMatch) {
        handleSelectTrack(storedMatch, true);
        return;
      }
      const preview = youtubeTrackToPreviewTrack(item);
      if (activeTrack?.id === preview.id && audioRef.current) {
        handleTogglePlay();
        return;
      }
      setStreamingYoutubeSource(item);
      setStreamingTrack(preview);
      setActiveTrackId(preview.id);
      ensureAudioChain();
      setIsPlaying(true);
    },
    [tracks, activeTrack?.id, handleSelectTrack, handleTogglePlay, ensureAudioChain]
  );

  const handlePlayCollectionItems = useCallback(
    (
      meta: { title: string; kind: 'playlist' | 'album'; playlistId?: string },
      items: PlaylistTrackItem[],
      startIndex = 0
    ) => {
      if (items.length === 0) return;
      const converted = items.map((it) => playlistTrackToMusicTrack(it, tracks));
      const safeIdx = Math.max(0, Math.min(converted.length - 1, startIndex));
      const target = converted[safeIdx];

      if (target.id === activeTrack?.id && audioRef.current) {
        handleTogglePlay();
        return;
      }

      setStreamingTrack(null);
      setStreamingYoutubeSource(null);
      setActiveQueue({
        title: meta.title,
        kind: meta.kind,
        playlistId: meta.playlistId,
        items,
        tracks: converted,
      });
      setActiveTrackId(target.id);
      ensureAudioChain();
      setIsPlaying(true);
    },
    [tracks, activeTrack?.id, handleTogglePlay, ensureAudioChain]
  );

  const handlePlayCuratedCollection = useCallback(
    (collection: CuratedCollectionPayload, startIndex = 0) => {
      handlePlayCollectionItems(
        { title: collection.title, kind: collection.kind },
        collection.tracks,
        startIndex
      );
    },
    [handlePlayCollectionItems]
  );

  const handlePlaySavedPlaylist = useCallback(
    (playlist: SavedPlaylistRecord, startIndex = 0) => {
      handlePlayCollectionItems(
        { title: playlist.title, kind: playlist.kind, playlistId: playlist.id },
        playlist.tracks,
        startIndex
      );
      setExpandedPlayerOpen(true);
    },
    [handlePlayCollectionItems]
  );

  const handlePlayYoutubeCollection = useCallback(
    async (
      type: 'playlist' | 'album',
      id: string,
      title: string,
      startIndex = 0
    ) => {
      try {
        const ytTracks = await fetchYouTubeCollectionTracks(id);
        if (!ytTracks || ytTracks.length === 0) {
          showToast('Nenhuma faixa disponível nesta seleção.', 'error');
          return;
        }
        const items: PlaylistTrackItem[] = ytTracks.map((y) => ({
          id: `youtube_${y.id}`,
          sourcePlatform: 'youtube',
          sourceId: y.id,
          title: y.title,
          artist: y.artist,
          album: y.album,
          duration: y.duration,
          coverUrl: y.coverUrl,
          audioUrl: y.streamUrl,
          permalink: y.link,
        }));
        handlePlayCollectionItems({ title, kind: type }, items, startIndex);
        setExpandedPlayerOpen(true);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Erro ao abrir seleção do YouTube.',
          'error'
        );
      }
    },
    [handlePlayCollectionItems, showToast]
  );

  const handleSaveAiCollection = useCallback(
    async (messageId: string, collection: CuratedCollectionPayload) => {
      try {
        const saved = await savePlaylistToBackend(collection);
        setSavedPlaylists((prev) => [
          saved,
          ...prev.filter((p) => p.id !== saved.id),
        ]);
        setAiMessages((prev) =>
          prev.map((m) =>
            m.id === messageId ? { ...m, savedPlaylistId: saved.id } : m
          )
        );
        showToast(
          collection.kind === 'album'
            ? `Álbum "${saved.title}" salvo na sua Coleção!`
            : `Playlist "${saved.title}" salva na sua Coleção!`
        );
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : 'Erro ao salvar playlist na Coleção.',
          'error'
        );
      }
    },
    [showToast]
  );

  const handleDeleteSavedPlaylist = useCallback(
    async (id: string) => {
      try {
        await deleteSavedPlaylistBackend(id);
        setSavedPlaylists((prev) => prev.filter((p) => p.id !== id));
        showToast('Playlist removida da sua Coleção.');
      } catch {
        showToast('Não foi possível excluir a playlist.', 'error');
      }
    },
    [showToast]
  );

  const handlePullCollectionItems = useCallback(
    async (items: PlaylistTrackItem[]) => {
      const { youtubeItems } = collectPullableItems(items, tracks);
      if (youtubeItems.length === 0) {
        showToast('Todas as faixas desta lista já estão hospedadas na plataforma.');
        return;
      }
      await handlePullYoutubeTracks(youtubeItems);
    },
    [tracks, handlePullYoutubeTracks, showToast]
  );

  const handleSendAiPrompt = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean || aiBusy) return;

      const userMsg: AiChatMessage = {
        id: `u_${Date.now()}`,
        role: 'user',
        text: clean,
        createdAt: Date.now(),
      };
      setAiMessages((prev) => [...prev, userMsg]);
      setAiBusy(true);

      try {
        const res = await askMusicAiAssistant({
          message: clean,
          previousInteractionId: aiInteractionId,
          activeTrack,
          activeQueueItems: hydratedActiveQueue?.items,
        });

        if (res.interactionId) {
          setAiInteractionId(res.interactionId);
        }

        const assistantMsg: AiChatMessage = {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          createdAt: Date.now(),
          curatedCollection: res.curatedCollection,
          sources: res.sources,
        };
        setAiMessages((prev) => [...prev, assistantMsg]);

        if (
          res.curatedCollection &&
          res.curatedCollection.tracks.length > 0 &&
          res.curatedCollection.autoplay !== false
        ) {
          handlePlayCuratedCollection(res.curatedCollection, 0);
        }

        for (const act of res.playerActions || []) {
          switch (act.action) {
            case 'play':
              if (audioRef.current && activeTrack) {
                ensureAudioChain();
                audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
              }
              break;
            case 'pause':
              audioRef.current?.pause();
              setIsPlaying(false);
              break;
            case 'next':
              handleNextTrack();
              break;
            case 'previous':
              handlePrevTrack();
              break;
            case 'shuffle_on':
              setShuffle(true);
              break;
            case 'shuffle_off':
              setShuffle(false);
              break;
            case 'repeat_all':
              setRepeatMode('all');
              break;
            case 'repeat_one':
              setRepeatMode('one');
              break;
            case 'repeat_off':
              setRepeatMode('off');
              break;
            case 'reorder_queue':
              if (act.orderedQueueTracks && act.orderedQueueTracks.length > 0) {
                const converted = act.orderedQueueTracks.map((it) =>
                  playlistTrackToMusicTrack(it, tracks)
                );
                setActiveQueue((prev) => ({
                  title: prev?.title || 'Fila organizada pela IA',
                  kind: prev?.kind || 'playlist',
                  playlistId: prev?.playlistId,
                  items: act.orderedQueueTracks!,
                  tracks: converted,
                }));
                showToast('Ordem da fila atualizada pela IA.');
              }
              break;
          }
        }
      } catch (err) {
        setAiMessages((prev) => [
          ...prev,
          {
            id: `e_${Date.now()}`,
            role: 'assistant',
            text:
              err instanceof Error
                ? err.message
                : 'Não foi possível concluir seu pedido agora.',
            createdAt: Date.now(),
            isError: true,
          },
        ]);
      } finally {
        setAiBusy(false);
      }
    },
    [
      aiBusy,
      aiInteractionId,
      activeTrack,
      hydratedActiveQueue?.items,
      handlePlayCuratedCollection,
      ensureAudioChain,
      handleNextTrack,
      handlePrevTrack,
      tracks,
      showToast,
    ]
  );

  const handleResetAiChat = useCallback(() => {
    setAiMessages([]);
    setAiInteractionId(undefined);
  }, []);

  const handleToggleSave = useCallback(
    async (trackId: string) => {
      if (
        trackId.startsWith('youtube_') &&
        streamingYoutubeSource &&
        `youtube_${streamingYoutubeSource.id}` === trackId
      ) {
        await handlePullYoutubeTracks([streamingYoutubeSource]);
        return;
      }
      if (hydratedActiveQueue) {
        const qItem = hydratedActiveQueue.items.find((it) => it.id === trackId);
        if (qItem && qItem.sourcePlatform === 'youtube') {
          await handlePullCollectionItems([qItem]);
          return;
        }
      }
      const target = tracks.find((t) => t.id === trackId);
      if (!target) return;
      const prevSaved = target.isSaved;
      const nextSaved = !prevSaved;
      setTracks((prev) =>
        prev.map((t) => (t.id === trackId ? { ...t, isSaved: nextSaved } : t))
      );
      try {
        const updated = await updateTrackInBackend(trackId, { isSaved: nextSaved });
        setTracks((prev) => prev.map((t) => (t.id === trackId ? updated : t)));
        showToast(
          updated.isSaved
            ? `"${updated.title}" salva nas curtidas`
            : 'Removida das curtidas'
        );
      } catch {
        setTracks((prev) =>
          prev.map((t) => (t.id === trackId ? { ...t, isSaved: prevSaved } : t))
        );
        showToast('Erro ao atualizar curtida.', 'error');
      }
    },
    [
      tracks,
      showToast,
      streamingYoutubeSource,
      hydratedActiveQueue,
      handlePullYoutubeTracks,
      handlePullCollectionItems,
    ]
  );

  const handleImportFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      const validFiles = files.filter(
        (f) => f.type.startsWith('audio/') || AUDIO_EXT_RE.test(f.name)
      );

      if (validFiles.length === 0) {
        const msg =
          'Formato não suportado. Envie arquivos MP3, WAV, M4A, OGG, FLAC ou AAC.';
        showToast(msg, 'error');
        throw new Error(msg);
      }

      // Ensure uploaded files are never hidden behind a stale filter or search
      setFilter('all');
      setSearchQuery('');
      if (
        activeTab === 'collection' &&
        collectionSection !== 'overview' &&
        collectionSection !== 'allTracks'
      ) {
        setCollectionSection('allTracks');
        setRequestedCollectionSection({ view: 'allTracks', nonce: Date.now() });
      }

      showToast(
        validFiles.length === 1
          ? `Enviando "${validFiles[0].name.replace(/\.[^.]+$/, '')}" em segundo plano...`
          : `${validFiles.length} arquivos adicionados à fila de envio!`
      );

      const results = await Promise.all(
        validFiles.map((file) => enqueueHostingJob({ kind: 'upload', file }))
      );
      const uploaded = results.filter((t): t is MusicTrack => Boolean(t));
      const failedCount = results.length - uploaded.length;

      if (uploaded.length > 0) {
        showToast(
          failedCount > 0
            ? `${uploaded.length} enviada${uploaded.length === 1 ? '' : 's'} (${failedCount} com erro na fila).`
            : uploaded.length === 1
              ? `"${uploaded[0].title}" adicionada à lista de músicas!`
              : `${uploaded.length} músicas adicionadas à lista!`,
          'ok',
          { label: 'Ver lista', onClick: () => navigateToTracksListRef.current() }
        );
      } else if (failedCount > 0) {
        showToast(
          'Não foi possível enviar os arquivos. Abra a fila para ver detalhes.',
          'error'
        );
      }
    },
    [activeTab, collectionSection, enqueueHostingJob, showToast]
  );

  const handleDownloadFromUrl = useCallback(
    async (rawUrl: string, title?: string, artist?: string) => {
      showToast('Link adicionado à fila de download em segundo plano!');
      const track = await enqueueHostingJob({
        kind: 'url',
        url: rawUrl,
        title,
        artist,
      });
      if (track) {
        showToast(
          track.lyricsLrc
            ? `"${track.title}" baixada com letra sincronizada!`
            : `"${track.title}" baixada e adicionada à lista!`,
          'ok',
          { label: 'Ver lista', onClick: () => navigateToTracksListRef.current() }
        );
      } else {
        showToast(
          'Falha ao baixar áudio deste link. Abra a fila para tentar novamente.',
          'error'
        );
      }
    },
    [enqueueHostingJob, showToast]
  );

  const handleEditSave = useCallback(
    async (
      id: string,
      updates: { title: string; artist: string; album: string; coverDataUrl?: string }
    ) => {
      const updated = await updateTrackInBackend(id, updates);
      setTracks((prev) => prev.map((t) => (t.id === id ? updated : t)));
      showToast('Informações atualizadas!');
    },
    [showToast]
  );

  const handleSaveLyrics = useCallback(
    async (trackId: string, lyricsLrc: string) => {
      const updated = await updateTrackInBackend(trackId, { lyricsLrc });
      setTracks((prev) => prev.map((t) => (t.id === trackId ? updated : t)));
      showToast('Legenda sincronizada salva!');
    },
    [showToast]
  );

  const handleDeleteTrack = useCallback(
    async (trackId: string) => {
      try {
        await deleteTrackInBackend(trackId);
        deletedTrackIdsRef.current.add(trackId);
        let fallbackNextId = '';
        setTracks((prev) => {
          const next = prev.filter((t) => t.id !== trackId);
          fallbackNextId = next[0]?.id || '';
          return next;
        });
        setRecentPlays(removeRecentPlayLocal(trackId));
        if (streamingTrack?.id === trackId) {
          setStreamingTrack(null);
        }
        if (activeTrackId === trackId) {
          activeTrackIdRef.current = fallbackNextId;
          setActiveTrackId(fallbackNextId);
          setIsPlaying(false);
        }
        showToast('Música removida do armazenamento.');
      } catch {
        showToast('Não foi possível excluir esta faixa.', 'error');
      }
    },
    [activeTrackId, streamingTrack?.id, showToast]
  );

  const handleExportTrack = useCallback(
    (track: MusicTrack) => {
      if (!track.audioUrl) return;
      const a = document.createElement('a');
      const ext = track.format.toLowerCase() || 'mp3';
      a.href = track.audioUrl;
      a.download = `${track.artist} - ${track.title}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast(`Baixando "${track.title}" para o aparelho...`);
    },
    [showToast]
  );

  const handleExportCatalog = useCallback(() => {
    const payload = JSON.stringify(
      { exportedAt: new Date().toISOString(), tracks },
      null,
      2
    );
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'veloce-music-catalogo.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Catálogo exportado com sucesso!');
  }, [tracks, showToast]);

  // Global drag-and-drop overlay
  useEffect(() => {
    let dragCounter = 0;
    const onDragEnter = (e: DragEvent) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        dragCounter++;
        setGlobalDragging(true);
      }
    };
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault();
      }
    };
    const onDragLeave = () => {
      dragCounter = Math.max(0, dragCounter - 1);
      if (dragCounter === 0) setGlobalDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      dragCounter = 0;
      setGlobalDragging(false);
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        e.preventDefault();
        handleImportFiles(e.dataTransfer.files).catch((err) =>
          showToast(
            err instanceof Error ? err.message : 'Erro ao enviar músicas.',
            'error'
          )
        );
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [handleImportFiles, showToast]);

  // Spacebar play/pause (disabled inside inputs, interactive buttons/controls, or blocking modals)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'BUTTON' ||
          target.tagName === 'A' ||
          target.isContentEditable ||
          target.getAttribute('role') === 'slider' ||
          target.getAttribute('role') === 'tab')
      ) {
        return;
      }
      const hasBlockingModal =
        lyricsOpen ||
        downloadModalOpen ||
        Boolean(editingTrack) ||
        Boolean(optionsTrack) ||
        (hostingTasks.length > 0 && !hostingMinimized);
      if (e.code === 'Space' && activeTrack && !hasBlockingModal) {
        e.preventDefault();
        handleTogglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleTogglePlay,
    activeTrack,
    lyricsOpen,
    downloadModalOpen,
    editingTrack,
    optionsTrack,
    hostingTasks.length,
    hostingMinimized,
  ]);

  // Escape handler for AI slide-over drawer (only when topmost dialog)
  useEffect(() => {
    if (!aiDrawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (dialogs.length > 0 && dialogs[dialogs.length - 1] !== aiDrawerDialogRef.current) {
        return;
      }
      setAiDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [aiDrawerOpen]);

  const closeBlockingOverlays = useCallback(() => {
    setExpandedPlayerOpen(false);
    setLyricsOpen(false);
    setEqDrawerOpen(false);
    setQueueDrawerOpen(false);
    setAiDrawerOpen(false);
    setOptionsTrack(null);
    setEditingTrack(null);
    setDownloadModalOpen(false);
  }, []);

  const handleConsumedCollectionSection = useCallback(() => {
    setRequestedCollectionSection(null);
  }, []);

  const navigateToTracksList = useCallback(() => {
    closeBlockingOverlays();
    setFilter('all');
    setSearchQuery('');
    setActiveTab('collection');
    setCollectionSection('allTracks');
    setRequestedCollectionSection({ view: 'allTracks', nonce: Date.now() });
    window.setTimeout(() => {
      const el = document.getElementById('all-tracks-section');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }, 80);
  }, [closeBlockingOverlays]);

  useEffect(() => {
    navigateToTracksListRef.current = navigateToTracksList;
  }, [navigateToTracksList]);

  const handleTabChange = useCallback(
    (tab: NavTab) => {
      closeBlockingOverlays();
      if (tab === 'collection') {
        setFilter('all');
        setCollectionSection('overview');
        setRequestedCollectionSection({ view: 'overview', nonce: Date.now() });
      }
      setActiveTab(tab);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [closeBlockingOverlays]
  );

  const handleOpenCollectionSection = useCallback(
    (section: CollectionSectionView = 'overview') => {
      closeBlockingOverlays();
      if (section === 'saved') setFilter('saved');
      else if (section === 'imported') setFilter('imported');
      else setFilter('all');
      setCollectionSection(section);
      setRequestedCollectionSection({ view: section, nonce: Date.now() });
      setActiveTab('collection');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [closeBlockingOverlays]
  );

  const handleDesktopNav = useCallback(
    (
      tab: NavTab,
      nextFilter?: LibraryFilter,
      targetSection?: 'overview' | 'playlists' | 'saved' | 'imported'
    ) => {
      closeBlockingOverlays();
      setActiveTab(tab);
      if (nextFilter) setFilter(nextFilter);
      else if (tab === 'collection') setFilter('all');
      if (targetSection) {
        setCollectionSection(targetSection);
        setRequestedCollectionSection({ view: targetSection, nonce: Date.now() });
      } else if (tab === 'collection') {
        setCollectionSection('overview');
        setRequestedCollectionSection({ view: 'overview', nonce: Date.now() });
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [closeBlockingOverlays]
  );

  const handleOpenDownloadModal = useCallback(() => {
    setOptionsTrack(null);
    setEditingTrack(null);
    setAiDrawerOpen(false);
    setDownloadModalOpen(true);
  }, []);

  const handleOpenSettings = useCallback(
    (targetSection: SettingsSectionTab = 'sound') => {
      closeBlockingOverlays();
      setRequestedSettingsSection({ tab: targetSection, nonce: Date.now() });
      setActiveTab('settings');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [closeBlockingOverlays]
  );

  const handleOpenExternalImport = useCallback(
    (input: string) => {
      closeBlockingOverlays();
      setExternalResolveRequest({ input, nonce: Date.now() });
      setActiveTab('discover');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [closeBlockingOverlays]
  );

  const handleOpenAiDrawer = useCallback(() => {
    setOptionsTrack(null);
    setEditingTrack(null);
    setDownloadModalOpen(false);
    setLyricsOpen(false);
    setExpandedPlayerOpen(false);
    setAiDrawerOpen(true);
  }, []);

  const handleToggleVisualizer = useCallback(() => setShowVisualizer((v) => !v), []);
  const handleToggleShuffle = useCallback(() => setShuffle((v) => !v), []);
  const handleCycleRepeat = useCallback(
    () =>
      setRepeatMode((m) =>
        m === 'all' ? 'one' : m === 'one' ? 'off' : 'all'
      ),
    []
  );
  const handleOpenExpandedPlayer = useCallback(() => {
    if (!activeTrack) return;
    setAiDrawerOpen(false);
    setLyricsOpen(false);
    setExpandedPlayerOpen(true);
  }, [activeTrack]);

  const handlePullExternalTrack = useCallback(
    (track: MusicTrack) => {
      if (
        track.id.startsWith('youtube_') &&
        streamingYoutubeSource &&
        streamingYoutubeSource.id === track.youtubeId
      ) {
        void handlePullYoutubeTracks([streamingYoutubeSource]);
        return;
      }
      if (hydratedActiveQueue) {
        const qItem = hydratedActiveQueue.items.find((it) => it.id === track.id);
        if (qItem) {
          void handlePullCollectionItems([qItem]);
          return;
        }
      }
      if (track.youtubeId) {
        void handlePullYoutubeTracks([
          {
            id: track.youtubeId,
            title: track.title,
            artist: track.artist,
            album: track.album,
            channelTitle: track.artist,
            duration: track.duration,
            viewCount: 0,
            likeCount: 0,
            rank: track.playCount || 0,
            coverUrl: track.coverUrl,
            streamUrl:
              track.audioUrl ||
              `/api/youtube/tracks/${encodeURIComponent(track.youtubeId)}/stream`,
            link:
              track.sourceUrl ||
              `https://www.youtube.com/watch?v=${track.youtubeId}`,
          },
        ]);
      }
    },
    [
      streamingYoutubeSource,
      hydratedActiveQueue,
      handlePullYoutubeTracks,
      handlePullCollectionItems,
    ]
  );

  const handleRecordRealPlay = useCallback(() => {
    if (!activeTrack) return;
    const playSessionKey = activeTrack.id;
    if (lastRecordedPlayKeyRef.current === playSessionKey) return;
    lastRecordedPlayKeyRef.current = playSessionKey;

    setRecentPlays(recordRecentPlayLocal(activeTrack));

    const isHostedLocal = tracks.some((t) => t.id === activeTrack.id);
    if (isHostedLocal) {
      setTracks((prev) =>
        prev.map((t) =>
          t.id === activeTrack.id
            ? { ...t, playCount: (t.playCount || 0) + 1, lastPlayedAt: Date.now() }
            : t
        )
      );
      recordTrackPlayInBackend(activeTrack.id).then((updated) => {
        if (updated) {
          setTracks((prev) =>
            prev.map((t) => (t.id === updated.id ? updated : t))
          );
        }
      });
    }
  }, [activeTrack, tracks]);

  const handleOpenLyricsGuard = useCallback(() => {
    if (!activeTrack) {
      showToast('Adicione uma música primeiro para abrir as letras.');
      return;
    }
    setExpandedPlayerOpen(false);
    setAiDrawerOpen(false);
    setOptionsTrack(null);
    setLyricsOpen(true);
  }, [activeTrack, showToast]);

  const handleOpenLyricsForTrack = useCallback((t: MusicTrack) => {
    setExpandedPlayerOpen(false);
    setAiDrawerOpen(false);
    setOptionsTrack(null);
    setActiveTrackId(t.id);
    setLyricsOpen(true);
  }, []);

  const handleOpenTrackOptions = useCallback(
    (track: MusicTrack) => setOptionsTrack(track),
    []
  );

  const handleFilesDropped = useCallback(
    (files: FileList | File[]) => {
      handleImportFiles(files).catch((err) =>
        showToast(
          err instanceof Error ? err.message : 'Erro ao enviar arquivo.',
          'error'
        )
      );
    },
    [handleImportFiles, showToast]
  );

  const effectiveDuration = activeTrack
    ? duration > 0
      ? duration
      : activeTrack.duration || 0
    : 0;
  const progressPct =
    effectiveDuration > 0
      ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100))
      : 0;

  return (
    <div className="min-h-screen bg-[#0B0B0E] text-zinc-100 overflow-x-clip">
      <audio
        ref={audioRef}
        preload="auto"
        onPlay={() => {
          setIsAudioBuffering(false);
          setIsPlaying(true);
          handleRecordRealPlay();
        }}
        onPlaying={() => setIsAudioBuffering(false)}
        onCanPlay={() => setIsAudioBuffering(false)}
        onWaiting={() => {
          if (isPlayingRef.current) setIsAudioBuffering(true);
        }}
        onStalled={() => {
          if (isPlayingRef.current) setIsAudioBuffering(true);
        }}
        onPause={(e) => {
          // Keeps UI in sync with Android lock screen, phone calls, Bluetooth disconnect, etc.
          const el = e.currentTarget;
          if (!el.ended) {
            setIsPlaying(false);
            setIsAudioBuffering(false);
            if (activeTrackIdRef.current) {
              savePlaybackState({
                activeTrackId: activeTrackIdRef.current,
                positionSeconds: Number.isFinite(el.currentTime) ? el.currentTime : 0,
                shuffle,
                repeatMode,
                isMuted,
                updatedAt: Date.now(),
              });
            }
          }
        }}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          setCurrentTime(t);
          const now = Date.now();
          if (now - lastPositionSaveAtRef.current > 2000 && activeTrackIdRef.current) {
            lastPositionSaveAtRef.current = now;
            savePlaybackState({
              activeTrackId: activeTrackIdRef.current,
              positionSeconds: Number.isFinite(t) ? t : 0,
              shuffle,
              repeatMode,
              isMuted,
              updatedAt: now,
            });
          }
          if (
            now - lastMediaPositionAtRef.current > 1000 &&
            'mediaSession' in navigator &&
            'setPositionState' in navigator.mediaSession
          ) {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0 && Number.isFinite(t) && t >= 0 && t <= d) {
              lastMediaPositionAtRef.current = now;
              try {
                navigator.mediaSession.setPositionState({
                  duration: d,
                  playbackRate: e.currentTarget.playbackRate || 1,
                  position: t,
                });
              } catch {
                // ignore
              }
            }
          }
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setDuration(d);
            if (
              activeTrack &&
              pendingRestoreSeekRef.current &&
              pendingRestoreSeekRef.current.trackId === activeTrack.id
            ) {
              const target = pendingRestoreSeekRef.current.position;
              pendingRestoreSeekRef.current = null;
              if (target > 1 && target < d - 3) {
                e.currentTarget.currentTime = target;
                setCurrentTime(target);
              }
            }
            if (
              activeTrack &&
              !activeTrack.id.startsWith('youtube_') &&
              (!activeTrack.duration || Math.abs(activeTrack.duration - d) > 1)
            ) {
              setTracks((prev) =>
                prev.map((t) => (t.id === activeTrack.id ? { ...t, duration: d } : t))
              );
              updateTrackInBackend(activeTrack.id, { duration: d }).catch(() => {});
            }
          }
        }}
        onEnded={() => {
          lastRecordedPlayKeyRef.current = '';
          setIsAudioBuffering(false);
          if (repeatMode === 'one' && audioRef.current) {
            audioRef.current.currentTime = 0;
            audioRef.current.play().catch(() => setIsPlaying(false));
          } else if (repeatMode === 'all') {
            if (playbackList.length <= 1 && audioRef.current) {
              audioRef.current.currentTime = 0;
              audioRef.current.play().catch(() => setIsPlaying(false));
            } else {
              handleNextTrack();
            }
          } else if (playbackList.length > 1) {
            if (shuffle) {
              handleNextTrack();
            } else {
              const idx = playbackList.findIndex((t) => t.id === activeTrack?.id);
              if (idx >= 0 && idx < playbackList.length - 1) {
                handleNextTrack();
              } else {
                setIsPlaying(false);
              }
            }
          } else {
            setIsPlaying(false);
          }
        }}
        onError={(e) => {
          const el = e.currentTarget;
          if (!el.getAttribute('src')) return;
          if (el.error && el.error.code === MediaError.MEDIA_ERR_ABORTED) return;
          setIsAudioBuffering(false);
          setIsPlaying(false);
          if (activeTrack) {
            showToast('Não foi possível reproduzir esta faixa. Tente outra música.', 'error');
          }
        }}
      />

      <OfflineIndicator />

      {/* Full-Scale Desktop Layout + Responsive Mobile Stack */}
      <div
        id="top"
        className="max-w-[1600px] mx-auto lg:px-5 lg:pt-4 flex flex-col lg:flex-row gap-0 lg:gap-5 items-start pb-[calc(152px+env(safe-area-inset-bottom))] lg:pb-36"
      >
        <DesktopSidebar
          activeTab={activeTab}
          filter={filter}
          tracks={tracks}
          savedPlaylistsCount={savedPlaylists.length}
          hasPlayerDock={Boolean(activeTrack)}
          isPlaylistsView={collectionSection === 'playlists'}
          onSelectNav={handleDesktopNav}
          onOpenDownloadModal={handleOpenDownloadModal}
        />

        <main className="flex-1 min-w-0 w-full space-y-6">
          {/* Desktop Compact Top Bar */}
          <div
            className={`hidden lg:flex sticky top-4 z-30 items-center justify-between gap-6 px-4 py-2.5 rounded-2xl border transition-colors duration-200 ${
              isScrolled
                ? 'bg-[#121216]/98 border-white/[0.1] shadow-[0_14px_38px_rgba(0,0,0,0.72)]'
                : 'bg-[#121216]/94 border-white/[0.07]'
            }`}
          >
            <div className="relative w-72 xl:w-96">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (e.target.value) {
                    closeBlockingOverlays();
                    if (activeTab !== 'collection') {
                      setActiveTab('collection');
                    }
                  }
                }}
                placeholder="Buscar na coleção..."
                className="w-full h-9 pl-9 pr-3 rounded-full bg-white/[0.05] border border-white/[0.07] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#EFF266] transition-colors"
              />
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {hydratedActiveQueue && (
                <button
                  type="button"
                  onClick={() => setActiveQueue(null)}
                  title="Sair da fila atual"
                  className="text-xs text-zinc-400 hover:text-white inline-flex items-center gap-1.5 transition-colors max-w-[180px]"
                >
                  <span className="truncate">Fila: {hydratedActiveQueue.title}</span>
                  <X className="w-3.5 h-3.5 shrink-0" />
                </button>
              )}

              <button
                type="button"
                onClick={handleOpenAiDrawer}
                className="h-9 px-3.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-zinc-200 hover:text-[#EFF266] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <AudioLines className="w-3.5 h-3.5 text-[#EFF266]" />
                <span>Pedir à IA</span>
              </button>

              <button
                type="button"
                onClick={handleOpenDownloadModal}
                className="h-9 px-4 rounded-full bg-[#EFF266] text-[#0B0B0E] hover:bg-[#F5F782] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Adicionar</span>
              </button>
            </div>
          </div>

          {activeTab === 'home' && (
            <div className="px-4 sm:px-6 lg:px-0 pt-3 lg:pt-0">
              <HeroPlayer
                activeTrack={activeTrack}
                tracks={tracks}
                savedPlaylists={savedPlaylists}
                youtubeFeaturedPlaylists={youtubeFeaturedPlaylists}
                youtubeFeaturedTracks={youtubeFeaturedTracks}
                isPlaying={isPlaying}
                showVisualizer={showVisualizer}
                currentTime={currentTime}
                duration={duration}
                analyser={analyserNode}
                settings={settings}
                shuffle={shuffle}
                repeatMode={repeatMode}
                onTogglePlay={handleTogglePlay}
                onToggleSave={handleToggleSave}
                onPrevTrack={handlePrevTrack}
                onNextTrack={handleNextTrack}
                onToggleShuffle={handleToggleShuffle}
                onCycleRepeat={handleCycleRepeat}
                onSeek={handleSeek}
                onSelectTrack={handleSelectTrack}
                onPlaySavedPlaylist={handlePlaySavedPlaylist}
                onPlayYoutubePlaylist={(pl) =>
                  void handlePlayYoutubeCollection('playlist', pl.id, pl.title)
                }
                onPlayYoutubeTrack={(ytTrack) => {
                  handlePlayYoutubeTrack(ytTrack);
                  setExpandedPlayerOpen(true);
                }}
                onOpenExpandedPlayer={handleOpenExpandedPlayer}
                onOpenDownloadModal={handleOpenDownloadModal}
                onOpenLyrics={handleOpenLyricsGuard}
                onOpenQuickAi={handleOpenAiDrawer}
                onOpenTrackOptions={handleOpenTrackOptions}
              />
            </div>
          )}

          <div
            className={`px-4 sm:px-6 lg:px-0 ${
              activeTab === 'home' ? 'pt-0 lg:pt-0' : 'pt-4 lg:pt-0'
            }`}
          >
            {activeTab === 'discover' ? (
              <DiscoverHub
                localTracks={tracks}
                activeTrack={activeTrack}
                isPlaying={isPlaying}
                externalRequest={externalResolveRequest}
                onPlayYoutubeTrack={(yt) => {
                  handlePlayYoutubeTrack(yt);
                  setExpandedPlayerOpen(true);
                }}
                onPlayYoutubeCollection={(type, id, title, startIndex) =>
                  void handlePlayYoutubeCollection(type, id, title, startIndex)
                }
                onPullYoutubeTracks={handlePullYoutubeTracks}
                onNotify={showToast}
              />
            ) : activeTab === 'ai' ? (
              <AiCuratorPanel
                variant="page"
                messages={aiMessages}
                busy={aiBusy}
                activeTrack={activeTrack}
                activeQueue={hydratedActiveQueue}
                isPlaying={isPlaying}
                localTracks={tracks}
                onSendPrompt={handleSendAiPrompt}
                onResetChat={handleResetAiChat}
                onPlayCollection={handlePlayCuratedCollection}
                onTogglePlay={handleTogglePlay}
                onSaveCollection={handleSaveAiCollection}
                onPullCollectionTracks={(col) =>
                  handlePullCollectionItems(col.tracks)
                }
              />
            ) : activeTab === 'settings' ? (
              <SettingsView
                settings={settings}
                tracks={tracks}
                requestedSection={requestedSettingsSection}
                onUpdate={handleUpdateSettings}
                onExportCatalog={handleExportCatalog}
                onOpenDownloadModal={handleOpenDownloadModal}
                onOpenExternalImport={handleOpenExternalImport}
                onNotify={showToast}
              />
            ) : (
              <DownloadedLibrary
                tracks={tracks}
                savedPlaylists={savedPlaylists}
                recentPlays={recentPlays}
                youtubeFeaturedTracks={youtubeFeaturedTracks}
                youtubeFeaturedPlaylists={youtubeFeaturedPlaylists}
                youtubeFeaturedAlbums={youtubeFeaturedAlbums}
                activeTrackId={activeTrack?.id || ''}
                isPlaying={isPlaying}
                activeTab={activeTab}
                filter={filter}
                searchQuery={searchQuery}
                requestedSection={requestedCollectionSection}
                onRequestedSectionConsumed={handleConsumedCollectionSection}
                onSectionChange={setCollectionSection}
                onFilterChange={setFilter}
                onSearchChange={setSearchQuery}
                onSelectTrack={handleSelectTrack}
                onToggleSave={handleToggleSave}
                onOpenLyrics={handleOpenLyricsForTrack}
                onOpenTrackOptions={handleOpenTrackOptions}
                onFilesDropped={handleFilesDropped}
                onOpenDownloadModal={handleOpenDownloadModal}
                onPlaySavedPlaylist={handlePlaySavedPlaylist}
                onPullSavedPlaylist={(pl) =>
                  handlePullCollectionItems(pl.tracks)
                }
                onDeleteSavedPlaylist={handleDeleteSavedPlaylist}
                onPlayYoutubeTrack={(yt) => {
                  handlePlayYoutubeTrack(yt);
                  setExpandedPlayerOpen(true);
                }}
                onPlayYoutubeCollection={(type, id, title, startIndex) =>
                  void handlePlayYoutubeCollection(type, id, title, startIndex)
                }
                onPullYoutubeTracks={handlePullYoutubeTracks}
                onOpenAiTab={() => handleTabChange('ai')}
                onOpenCollectionTab={(section) =>
                  handleOpenCollectionSection(section || 'overview')
                }
                onOpenDiscoverTab={() => handleTabChange('discover')}
              />
            )}
          </div>
        </main>
      </div>

      {/* Desktop Bottom Player Dock */}
      <DesktopPlayerDock
        activeTrack={activeTrack}
        isPlaying={isPlaying}
        isBuffering={isAudioBuffering}
        showVisualizer={showVisualizer}
        shuffle={shuffle}
        repeatMode={repeatMode}
        currentTime={currentTime}
        duration={duration}
        isMuted={isMuted}
        onTogglePlay={handleTogglePlay}
        onToggleVisualizer={handleToggleVisualizer}
        onToggleSave={handleToggleSave}
        onToggleShuffle={handleToggleShuffle}
        onCycleRepeat={handleCycleRepeat}
        onPrevTrack={handlePrevTrack}
        onNextTrack={handleNextTrack}
        onSeek={handleSeek}
        onToggleMute={handleToggleMute}
        onOpenLyrics={handleOpenLyricsGuard}
        onOpenQueue={() => setQueueDrawerOpen(true)}
        onOpenSettings={() => setEqDrawerOpen(true)}
        onOpenExpandedPlayer={handleOpenExpandedPlayer}
      />

      {/* Mobile Floating Frosted Pill Dock + Mini Player */}
      <BottomNavBar
        activeTab={activeTab}
        activeTrack={activeTrack}
        isPlaying={isPlaying}
        progressPct={progressPct}
        onTabChange={handleTabChange}
        onTogglePlay={handleTogglePlay}
        onToggleSave={handleToggleSave}
        onFocusPlayer={handleOpenExpandedPlayer}
      />

      {/* Screen 2: Expanded Music Player with Interactive Waveform */}
      <NowPlayingScreen
        isOpen={expandedPlayerOpen}
        track={activeTrack}
        queueTracks={playbackList}
        isPlaying={isPlaying}
        isBuffering={isAudioBuffering}
        shuffle={shuffle}
        repeatMode={repeatMode}
        currentTime={currentTime}
        duration={duration}
        queueCount={playbackList.length}
        queueIndex={Math.max(
          0,
          playbackList.findIndex((t) => t.id === activeTrack?.id)
        )}
        analyser={analyserNode}
        settings={settings}
        onClose={() => setExpandedPlayerOpen(false)}
        onSelectTrack={(next) => {
          setActiveTrackId(next.id);
          ensureAudioChain();
          setIsPlaying(true);
        }}
        onTogglePlay={handleTogglePlay}
        onPrevTrack={handlePrevTrack}
        onNextTrack={handleNextTrack}
        onToggleShuffle={handleToggleShuffle}
        onCycleRepeat={handleCycleRepeat}
        onSeek={handleSeek}
        onToggleSave={handleToggleSave}
        onOpenLyrics={() => {
          setExpandedPlayerOpen(false);
          handleOpenLyricsGuard();
        }}
        onOpenEq={() => setEqDrawerOpen(true)}
        onOpenQueue={() => setQueueDrawerOpen(true)}
        onOpenOptions={handleOpenTrackOptions}
        onPullExternalTrack={handlePullExternalTrack}
      />

      {/* Quick Global AI Curator Slide-Over Drawer */}
      {aiDrawerOpen && (
        <div
          ref={aiDrawerDialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="Painel de IA Musical"
          className="fixed inset-0 z-[55] flex justify-end bg-black/70 animate-view-enter"
          onClick={() => setAiDrawerOpen(false)}
        >
          <div
            className="w-full max-w-xl h-full border-l border-white/[0.1] shadow-[0_0_80px_rgba(0,0,0,0.85)]"
            onClick={(e) => e.stopPropagation()}
          >
            <AiCuratorPanel
              variant="drawer"
              messages={aiMessages}
              busy={aiBusy}
              activeTrack={activeTrack}
              activeQueue={hydratedActiveQueue}
              isPlaying={isPlaying}
              localTracks={tracks}
              onSendPrompt={handleSendAiPrompt}
              onResetChat={handleResetAiChat}
              onPlayCollection={handlePlayCuratedCollection}
              onTogglePlay={handleTogglePlay}
              onSaveCollection={handleSaveAiCollection}
              onPullCollectionTracks={(col) =>
                handlePullCollectionItems(col.tracks)
              }
              onCloseDrawer={() => setAiDrawerOpen(false)}
              onExpandFullPage={() => {
                setAiDrawerOpen(false);
                handleTabChange('ai');
              }}
            />
          </div>
        </div>
      )}

      <SyncedLyricsStage
        isOpen={lyricsOpen}
        track={activeTrack}
        isPlaying={isPlaying}
        currentTime={currentTime}
        duration={duration}
        settings={settings}
        analyser={analyserNode}
        audioRef={audioRef}
        onClose={() => setLyricsOpen(false)}
        onTogglePlay={handleTogglePlay}
        onSeek={handleSeek}
        onSaveLyrics={handleSaveLyrics}
      />

      <OptionsSheet
        isOpen={Boolean(optionsTrack)}
        track={optionsTrack}
        onClose={() => setOptionsTrack(null)}
        onOpenDownload={handleOpenDownloadModal}
        onOpenSettings={() => handleOpenSettings('sound')}
        onOpenLyrics={handleOpenLyricsForTrack}
        onToggleSave={handleToggleSave}
        onEdit={(t) => setEditingTrack(t)}
        onExport={handleExportTrack}
        onDelete={handleDeleteTrack}
        onPullExternalTrack={handlePullExternalTrack}
      />

      <DownloadModal
        isOpen={downloadModalOpen}
        activeTransferCount={
          hostingTasks.filter(
            (t) => t.status === 'queued' || t.status === 'active'
          ).length
        }
        onClose={() => setDownloadModalOpen(false)}
        onOpenQueue={() => setHostingMinimized(false)}
        onOpenTracksList={navigateToTracksList}
        onImportFiles={handleImportFiles}
        onDownloadFromUrl={handleDownloadFromUrl}
      />

      <QuickEqDrawer
        isOpen={eqDrawerOpen}
        settings={settings}
        onUpdate={handleUpdateSettings}
        onClose={() => setEqDrawerOpen(false)}
      />

      <QueueDrawer
        isOpen={queueDrawerOpen}
        tracks={playbackList}
        activeTrackId={activeTrack?.id || ''}
        isPlaying={isPlaying}
        queueTitle={hydratedActiveQueue?.title}
        onSelectTrack={(track) => {
          setActiveTrackId(track.id);
          ensureAudioChain();
          setIsPlaying(true);
          setQueueDrawerOpen(false);
        }}
        onClearQueue={
          hydratedActiveQueue
            ? () => {
                setActiveQueue(null);
                setQueueDrawerOpen(false);
              }
            : undefined
        }
        onClose={() => setQueueDrawerOpen(false)}
      />

      <EditTrackModal
        track={editingTrack}
        onClose={() => setEditingTrack(null)}
        onSave={handleEditSave}
      />

      <HostingProgressOverlay
        tasks={hostingTasks}
        minimized={hostingMinimized}
        onMinimize={() => setHostingMinimized(true)}
        onExpand={() => setHostingMinimized(false)}
        onDismissTask={handleDismissHostingTask}
        onRetryTask={handleRetryHostingTask}
        onClearFinished={handleClearFinishedHostingTasks}
      />

      {/* Global Drag-and-Drop Overlay */}
      {globalDragging && (
        <div className="fixed inset-0 z-[85] bg-black/82 flex items-center justify-center p-6 pointer-events-none animate-view-enter">
          <div className="max-w-md w-full rounded-3xl border-2 border-dashed border-[#EFF266]/70 bg-zinc-950/90 p-10 text-center shadow-2xl">
            <UploadCloud className="w-12 h-12 text-[#EFF266] mx-auto mb-4" />
            <p className="font-display text-xl font-bold text-white">
              Solte suas músicas aqui
            </p>
            <p className="text-sm text-zinc-400 mt-1">
              Elas serão hospedadas e sincronizadas automaticamente na plataforma
            </p>
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className={`fixed bottom-[calc(134px+env(safe-area-inset-bottom))] lg:bottom-32 right-4 sm:right-6 z-[90] max-w-[calc(100vw-2rem)] sm:max-w-sm rounded-2xl border px-4 py-3 text-xs font-medium shadow-xl flex items-center gap-3 animate-modal-pop ${
            toast.tone === 'error'
              ? 'bg-[#171214]/95 border-rose-500/35 text-rose-100'
              : 'bg-[#131317]/95 border-[#EFF266]/45 text-white'
          }`}
        >
          <span className="flex-1">{toast.text}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              onClick={() => {
                const fn = toast.onAction;
                setToast(null);
                fn?.();
              }}
              className="shrink-0 h-7 px-2.5 rounded-full bg-[#EFF266] hover:bg-[#F5F782] text-[#0B0B0E] text-[11px] font-bold transition-colors"
            >
              {toast.actionLabel}
            </button>
          )}
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Fechar aviso"
            className="text-zinc-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
