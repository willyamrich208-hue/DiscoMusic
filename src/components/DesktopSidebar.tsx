import React from 'react';
import {
  AudioLines,
  Disc3,
  Globe,
  Heart,
  Home,
  LayoutGrid,
  ListMusic,
  Plus,
  Radio,
  SlidersHorizontal,
} from 'lucide-react';
import { LibraryFilter, MusicTrack } from '../types/music';
import { NavTab } from './DownloadedLibrary';

interface DesktopSidebarProps {
  activeTab: NavTab;
  filter: LibraryFilter;
  tracks: MusicTrack[];
  savedPlaylistsCount: number;
  hasPlayerDock: boolean;
  isPlaylistsView?: boolean;
  onSelectNav: (
    tab: NavTab,
    nextFilter?: LibraryFilter,
    collectionSection?: 'overview' | 'playlists' | 'saved' | 'imported'
  ) => void;
  onOpenDownloadModal: () => void;
}

export const DesktopSidebar: React.FC<DesktopSidebarProps> = React.memo(
  ({
    activeTab,
    filter,
    tracks,
    savedPlaylistsCount,
    hasPlayerDock,
    isPlaylistsView = false,
    onSelectNav,
    onOpenDownloadModal,
  }) => {
    const savedCount = tracks.filter((t) => t.isSaved).length;
    const importedCount = tracks.filter((t) => Boolean(t.sourceUrl)).length;

    const primaryNav: Array<{
      id: NavTab;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
    }> = [
      { id: 'home', label: 'Início', icon: Home },
      { id: 'discover', label: 'Explorar', icon: Radio },
      { id: 'ai', label: 'IA Musical', icon: AudioLines },
      { id: 'collection', label: 'Coleção', icon: LayoutGrid },
      { id: 'settings', label: 'Ajustes', icon: SlidersHorizontal },
    ];

    return (
      <aside
        aria-label="Navegação lateral"
        className={`hidden lg:flex flex-col w-[240px] xl:w-[256px] shrink-0 sticky top-4 rounded-3xl bg-[#121216] border border-white/[0.08] p-3.5 justify-between gap-4 transition-[height] duration-200 ${
          hasPlayerDock ? 'h-[calc(100vh-140px)]' : 'h-[calc(100vh-32px)]'
        }`}
      >
        <div className="space-y-6 overflow-y-auto studio-scroll pr-0.5">
          {/* Brand Header */}
          <div className="px-2 pt-1">
            <button
              type="button"
              onClick={() => onSelectNav('home', 'all')}
              className="flex items-center gap-2.5 text-left"
            >
              <span className="w-8 h-8 rounded-xl bg-[#EFF266] text-[#0B0B0E] flex items-center justify-center shrink-0">
                <Disc3 className="w-4.5 h-4.5" />
              </span>
              <span className="font-display text-base font-bold tracking-tight text-white">
                Veloce
              </span>
            </button>
          </div>

          {/* 5 Primary Navigation Destinations */}
          <nav className="space-y-1">
            {primaryNav.map((item) => {
              const Icon = item.icon;
              const active =
                activeTab === item.id &&
                (item.id !== 'collection' || (filter === 'all' && !isPlaylistsView));
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    onSelectNav(
                      item.id,
                      item.id === 'collection' ? 'all' : undefined,
                      item.id === 'collection' ? 'overview' : undefined
                    )
                  }
                  className={`w-full h-10 px-3 rounded-xl flex items-center gap-3 text-[13px] font-medium transition-colors ${
                    active
                      ? 'bg-[#EFF266] text-[#0B0B0E] font-semibold'
                      : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  <Icon
                    className={`w-[17px] h-[17px] shrink-0 ${
                      active ? 'text-[#0B0B0E]' : ''
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Library Shortcuts */}
          <div className="pt-3 border-t border-white/[0.07] space-y-1">
            <p className="px-3 pb-1 text-xs font-medium text-zinc-500">
              Sua biblioteca
            </p>

            <button
              type="button"
              onClick={() => onSelectNav('collection', 'saved', 'saved')}
              className={`w-full h-9 px-3 rounded-xl flex items-center justify-between gap-2 text-xs transition-colors ${
                activeTab === 'collection' && filter === 'saved'
                  ? 'bg-white/[0.09] text-white'
                  : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Heart
                  className={`w-3.5 h-3.5 shrink-0 ${
                    activeTab === 'collection' && filter === 'saved'
                      ? 'text-[#EFF266]'
                      : 'text-zinc-500'
                  }`}
                />
                <span className="truncate">Curtidas</span>
              </span>
              <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                {savedCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onSelectNav('collection', 'imported', 'imported')}
              className={`w-full h-9 px-3 rounded-xl flex items-center justify-between gap-2 text-xs transition-colors ${
                activeTab === 'collection' && filter === 'imported'
                  ? 'bg-white/[0.09] text-white'
                  : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Globe
                  className={`w-3.5 h-3.5 shrink-0 ${
                    activeTab === 'collection' && filter === 'imported'
                      ? 'text-[#EFF266]'
                      : 'text-zinc-500'
                  }`}
                />
                <span className="truncate">Puxadas</span>
              </span>
              <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                {importedCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onSelectNav('collection', 'all', 'playlists')}
              className={`w-full h-9 px-3 rounded-xl flex items-center justify-between gap-2 text-xs transition-colors ${
                activeTab === 'collection' && isPlaylistsView
                  ? 'bg-white/[0.09] text-white'
                  : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <ListMusic
                  className={`w-3.5 h-3.5 shrink-0 ${
                    activeTab === 'collection' && isPlaylistsView
                      ? 'text-[#EFF266]'
                      : 'text-zinc-500'
                  }`}
                />
                <span className="truncate">Playlists e Álbuns</span>
              </span>
              <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                {savedPlaylistsCount}
              </span>
            </button>
          </div>
        </div>

        {/* Quiet Add Trigger */}
        <div className="pt-3 border-t border-white/[0.07]">
          <button
            type="button"
            onClick={onOpenDownloadModal}
            className="w-full h-10 px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 hover:text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <Plus className="w-4 h-4 text-[#EFF266]" />
            <span>Adicionar música</span>
          </button>
        </div>
      </aside>
    );
  }
);

DesktopSidebar.displayName = 'DesktopSidebar';
