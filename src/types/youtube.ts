export interface YouTubeTrackItem {
  id: string;
  title: string;
  artist: string;
  album: string;
  channelTitle: string;
  duration: number;
  viewCount: number;
  likeCount: number;
  rank: number;
  coverUrl: string;
  streamUrl: string;
  link: string;
  publishedAt?: string;
}

export interface YouTubePlaylistItem {
  id: string;
  title: string;
  creatorName: string;
  trackCount: number;
  coverUrl: string;
  link: string;
}

export interface YouTubeAlbumItem {
  id: string;
  title: string;
  artist: string;
  coverUrl: string;
  trackCount: number;
  releaseDate: string;
  link: string;
}

export interface YouTubeGenreItem {
  id: string;
  name: string;
}

export interface YouTubeExploreResult {
  tracks: YouTubeTrackItem[];
  playlists: YouTubePlaylistItem[];
  albums: YouTubeAlbumItem[];
  genres: YouTubeGenreItem[];
  mode: 'charts' | 'search';
  apiKeyConfigured: boolean;
}

export interface YouTubeResolvedResult {
  kind: 'track' | 'playlist' | 'search';
  title: string;
  subtitle: string;
  coverUrl: string;
  tracks: YouTubeTrackItem[];
  playlists: YouTubePlaylistItem[];
  albums: YouTubeAlbumItem[];
}

export interface YouTubeStatus {
  configured: boolean;
}
