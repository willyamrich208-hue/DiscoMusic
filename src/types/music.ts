export type RepeatMode = 'off' | 'all' | 'one';

export type LibraryFilter = 'all' | 'saved' | 'imported';

export type LyricsSourceId =
  | 'deezer'
  | 'audius'
  | 'lrclib'
  | 'google_search'
  | 'url_context'
  | 'gemini_transcription';

export type LyricsSourceCheckStatus =
  | 'found_synced'
  | 'found_plain'
  | 'metadata_only'
  | 'sources_found'
  | 'not_found'
  | 'rejected_mismatch'
  | 'restricted_license'
  | 'skipped'
  | 'error';

export interface LyricsSourceCheck {
  source: LyricsSourceId;
  status: LyricsSourceCheckStatus;
  detail: string;
  matchedTitle?: string;
  matchedArtist?: string;
  url?: string;
  hasSyncedTimestamps?: boolean;
  confidence?: number;
}

export interface LyricsGroundedSource {
  url: string;
  title?: string;
  domain: string;
  authorizedForText: boolean;
  note: string;
}

export interface LyricsValidationSummary {
  titleMatch: boolean;
  artistMatch: boolean;
  versionMatch: boolean;
  durationCompatible: boolean | null;
  officialStatus: 'confirmed' | 'unconfirmed';
  licenseStatus:
    | 'public_database_lrclib'
    | 'open_authorized'
    | 'user_provided'
    | 'reference_only'
    | 'ai_transcription'
    | 'none';
  reason: string;
}

export interface LyricsResearchReport {
  trackKey: string;
  queryTitle: string;
  queryArtist: string;
  detectedVersion: string;
  phase: 'researching' | 'found' | 'fallback_transcription' | 'not_found' | 'cancelled';
  chosenSource?: LyricsSourceId;
  hasSyncedLyrics: boolean;
  checkedAt: number;
  fromCache?: boolean;
  checks: LyricsSourceCheck[];
  groundedSources: LyricsGroundedSource[];
  validation: LyricsValidationSummary;
}

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  subtitle: string;
  duration: number;
  fileSize: number;
  format: string;
  coverUrl: string;
  audioUrl?: string;
  isStarter: boolean;
  isSaved: boolean;
  downloadedAt: number;
  playCount: number;
  lastPlayedAt?: number;
  accentColor: string;
  sourceUrl?: string;
  sourcePlatform?: 'youtube' | 'url' | 'upload';
  youtubeId?: string;
  lyricsLrc?: string;
  lyricsSource?: string;
  isSyncingLyrics?: boolean;
  isResearchingLyrics?: boolean;
  lyricsResearch?: LyricsResearchReport;
  audioBlob?: Blob;
}

export interface LyricWord {
  text: string;
  startTime: number;
  endTime: number;
}

export interface LyricLine {
  id: string;
  time: number | null;
  text: string;
  words?: LyricWord[];
}

export type EqPresetId = 'flat' | 'bass' | 'vocal' | 'night';

export interface PlayerSettings {
  eqPreset: EqPresetId;
  bassGain: number;
  midGain: number;
  trebleGain: number;
  playbackRate: number;
  showHeroLyrics: boolean;
  karaokeSweep: boolean;
  lyricsSize: 'compact' | 'standard' | 'stage';
}

export type HostingPhaseId =
  | 'reading'
  | 'transferring'
  | 'syncing'
  | 'finalizing';

export interface HostingProgressState {
  fileIndex: number;
  totalFiles: number;
  trackTitle: string;
  trackArtist?: string;
  mode: 'upload' | 'url';
  phase: HostingPhaseId;
  transferPercent?: number;
}

export type HostingTaskSource = 'upload' | 'url' | 'youtube';
export type HostingTaskStatus = 'queued' | 'active' | 'done' | 'error';

export interface HostingTaskItem {
  id: string;
  source: HostingTaskSource;
  trackTitle: string;
  trackArtist?: string;
  phase: HostingPhaseId;
  transferPercent?: number;
  status: HostingTaskStatus;
  error?: string;
  youtubeId?: string;
  createdAt: number;
}
