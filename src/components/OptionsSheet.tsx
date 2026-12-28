import React, { useEffect, useRef } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  Download,
  DownloadCloud,
  Mic2,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { MusicTrack } from '../types/music';
import { CoverArtwork } from './CoverArtwork';

interface OptionsSheetProps {
  isOpen: boolean;
  track: MusicTrack | null;
  onClose: () => void;
  onOpenDownload: () => void;
  onOpenSettings: () => void;
  onOpenLyrics: (track: MusicTrack) => void;
  onToggleSave: (id: string) => void;
  onEdit: (track: MusicTrack) => void;
  onExport: (track: MusicTrack) => void;
  onDelete: (id: string) => void;
  onPullExternalTrack?: (track: MusicTrack) => void;
}

export const OptionsSheet: React.FC<OptionsSheetProps> = ({
  isOpen,
  track,
  onClose,
  onOpenDownload,
  onOpenSettings,
  onOpenLyrics,
  onToggleSave,
  onEdit,
  onExport,
  onDelete,
  onPullExternalTrack,
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);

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
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isExternalPreview = Boolean(
    track && track.id.startsWith('youtube_')
  );

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center bg-black/82 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Opções da faixa"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-sm max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#111115] border border-white/12 shadow-2xl overflow-hidden animate-modal-pop pb-[env(safe-area-inset-bottom)] sm:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1.5 bg-zinc-700 rounded-full mx-auto mt-3 shrink-0" />

        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.08] shrink-0">
          {track ? (
            <div className="flex items-center gap-3 min-w-0">
              <CoverArtwork
                src={track.coverUrl}
                alt={track.title}
                accentColor={track.accentColor}
                className="w-11 h-11 rounded-xl object-cover shrink-0"
              />
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">{track.title}</p>
                <p className="text-xs text-zinc-400 truncate">{track.artist}</p>
              </div>
            </div>
          ) : (
            <p className="text-sm font-bold text-white">Opções da plataforma</p>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar opções"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3 space-y-1 overflow-y-auto studio-scroll flex-1">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenDownload();
            }}
            className="w-full h-11 px-3 rounded-xl hover:bg-white/[0.06] text-sm font-medium text-white flex items-center gap-3 transition-colors"
          >
            <Plus className="w-4 h-4 text-zinc-300" />
            <span>Adicionar ou baixar música</span>
          </button>

          {track && (
            <>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLyrics(track);
                }}
                className="w-full h-11 px-3 rounded-xl hover:bg-white/[0.06] text-sm font-medium text-white flex items-center gap-3 transition-colors"
              >
                <Mic2 className="w-4 h-4 text-[#EFF266]" />
                <span>Legenda da música</span>
              </button>

              {isExternalPreview ? (
                onPullExternalTrack && (
                  <button
                    type="button"
                    onClick={() => {
                      onPullExternalTrack(track);
                      onClose();
                    }}
                    className="w-full h-11 px-3 rounded-xl hover:bg-white/[0.06] text-sm font-medium text-white flex items-center gap-3 transition-colors"
                  >
                    <DownloadCloud className="w-4 h-4 text-[#EFF266]" />
                    <span>Puxar faixa completa para a coleção</span>
                  </button>
                )
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onToggleSave(track.id);
                      onClose();
                    }}
                    className="w-full h-11 px-3 rounded-xl hover:bg-white/[0.06] text-sm font-medium text-white flex items-center gap-3 transition-colors"
                  >
                    {track.isSaved ? (
                      <BookmarkCheck className="w-4 h-4 text-[#EFF266]" />
                    ) : (
                      <BookmarkPlus className="w-4 h-4 text-zinc-300" />
                    )}
                    <span>{track.isSaved ? 'Remover das curtidas' : 'Salvar nas curtidas'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onEdit(track);
                    }}
                    className="w-full h-11 px-3 rounded-xl hover:bg-white/[0.06] text-sm font-medium text-white flex items-center gap-3 transition-colors"
                  >
                    <Pencil className="w-4 h-4 text-zinc-300" />
                    <span>Editar título, artista ou capa</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onExport(track);
                      onClose();
                    }}
                    className="w-full h-11 px-3 rounded-xl hover:bg-white/[0.06] text-sm font-medium text-white flex items-center gap-3 transition-colors"
                  >
                    <Download className="w-4 h-4 text-zinc-300" />
                    <span>Baixar arquivo para o aparelho</span>
                  </button>
                </>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
            className="w-full h-11 px-3 rounded-xl hover:bg-white/[0.06] text-sm font-medium text-white flex items-center gap-3 transition-colors"
          >
            <SlidersHorizontal className="w-4 h-4 text-zinc-300" />
            <span>Configurações e equalizador</span>
          </button>

          {track && !isExternalPreview && (
            <button
              type="button"
              onClick={() => {
                onDelete(track.id);
                onClose();
              }}
              className="w-full h-11 px-3 rounded-xl hover:bg-rose-500/10 text-sm font-medium text-rose-400 flex items-center gap-3 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              <span>Excluir música do armazenamento</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
