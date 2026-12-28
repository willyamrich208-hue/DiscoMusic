import React from 'react';
import { MusicTrack } from '../types/music';
import { YouTubeTrackItem } from '../types/youtube';
import { YouTubeHub } from './YouTubeHub';

export interface ExternalResolveRequest {
  input: string;
  nonce: number;
}

interface DiscoverHubProps {
  localTracks: MusicTrack[];
  activeTrack: MusicTrack | null;
  isPlaying: boolean;
  externalRequest?: ExternalResolveRequest | null;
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

export const DiscoverHub: React.FC<DiscoverHubProps> = React.memo(
  ({
    localTracks,
    activeTrack,
    isPlaying,
    externalRequest,
    onPlayYoutubeTrack,
    onPlayYoutubeCollection,
    onPullYoutubeTracks,
    onNotify,
  }) => {
    return (
      <div className="space-y-6 animate-view-enter">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Explorar
            </h1>
            <p className="text-xs text-zinc-400 mt-1">
              Curadoria automática com as melhores músicas oficiais do YouTube Music
            </p>
          </div>
        </header>

        <YouTubeHub
          localTracks={localTracks}
          activeTrack={activeTrack}
          isPlaying={isPlaying}
          externalResolveInput={externalRequest || null}
          onPlayYoutubeTrack={onPlayYoutubeTrack}
          onPlayYoutubeCollection={onPlayYoutubeCollection}
          onPullYoutubeTracks={onPullYoutubeTracks}
          onNotify={onNotify}
        />
      </div>
    );
  }
);

DiscoverHub.displayName = 'DiscoverHub';
