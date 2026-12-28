import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FolderDown,
  Globe,
  ListMusic,
  UploadCloud,
  X,
} from 'lucide-react';

interface DownloadModalProps {
  isOpen: boolean;
  activeTransferCount?: number;
  onClose: () => void;
  onOpenQueue?: () => void;
  onOpenTracksList?: () => void;
  onImportFiles: (files: FileList | File[]) => void | Promise<void>;
  onDownloadFromUrl: (url: string, title?: string, artist?: string) => void | Promise<void>;
}

export const DownloadModal: React.FC<DownloadModalProps> = ({
  isOpen,
  activeTransferCount = 0,
  onClose,
  onOpenQueue,
  onOpenTracksList,
  onImportFiles,
  onDownloadFromUrl,
}) => {
  const [tab, setTab] = useState<'device' | 'url'>('device');
  const [urlInput, setUrlInput] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [customArtist, setCustomArtist] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [queuedMsg, setQueuedMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setQueuedMsg(null);
  }, [isOpen]);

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

  const handleFileSelection = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const count = files.length;
    setErrorMsg(null);
    try {
      const maybePromise = onImportFiles(Array.from(files));
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch((err) => {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'Não foi possível enviar o arquivo de áudio.'
          );
        });
      }
      setQueuedMsg(
        count === 1
          ? '1 música enviada para a fila! Você pode adicionar mais ou puxar da plataforma ao mesmo tempo.'
          : `${count} músicas enviadas para a fila! Você pode adicionar mais ou fechar esta janela.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível enviar o arquivo de áudio.'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = urlInput.trim();
    if (!cleaned) return;
    setErrorMsg(null);
    try {
      const maybePromise = onDownloadFromUrl(
        cleaned,
        customTitle.trim() || undefined,
        customArtist.trim() || undefined
      );
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch((err) => {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'Falha ao baixar áudio deste link.'
          );
        });
      }
      setUrlInput('');
      setCustomTitle('');
      setCustomArtist('');
      setQueuedMsg(
        'Link adicionado à fila! Cole outro link ou envie arquivos do aparelho ao mesmo tempo.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Falha ao baixar áudio deste link.'
      );
    }
  };

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/82 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Adicionar ou baixar música"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#111115] border border-white/12 shadow-2xl overflow-hidden animate-modal-pop pb-[env(safe-area-inset-bottom)] sm:pb-0"
      >
        <div className="sm:hidden w-10 h-1.5 bg-zinc-700 rounded-full mx-auto mt-3 shrink-0" />

        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-white/[0.08] shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-white">
              Adicionar músicas
            </h2>
            <p className="text-[11px] text-zinc-400">
              Envie vários arquivos e puxe da plataforma ao mesmo tempo
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 pt-4 shrink-0">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/[0.05] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => {
                setTab('device');
                setErrorMsg(null);
              }}
              className={`h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                tab === 'device' ? 'bg-[#EFF266] text-[#0B0B0E]' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <FolderDown className="w-3.5 h-3.5" />
              <span>Do aparelho</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('url');
                setErrorMsg(null);
              }}
              className={`h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                tab === 'url' ? 'bg-[#EFF266] text-[#0B0B0E]' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Por link</span>
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto studio-scroll flex-1">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
            >
              {errorMsg}
            </div>
          )}

          {queuedMsg && (
            <div className="rounded-xl border border-[#EFF266]/35 bg-[#EFF266]/10 px-4 py-3 text-xs text-white flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <CheckCircle2 className="w-4 h-4 text-[#EFF266] shrink-0 mt-0.5" />
                <span className="leading-relaxed">{queuedMsg}</span>
              </div>
              {onOpenTracksList && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenTracksList();
                  }}
                  className="shrink-0 h-8 px-3 rounded-full bg-[#EFF266] hover:bg-[#F5F782] text-[#0B0B0E] text-[11px] font-bold transition-colors"
                >
                  Ver na lista
                </button>
              )}
            </div>
          )}

          {activeTransferCount > 0 && onOpenQueue && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenQueue();
              }}
              className="w-full rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.09] px-3.5 py-2.5 text-xs font-medium text-zinc-200 flex items-center justify-between gap-2 transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                <ListMusic className="w-4 h-4 text-[#EFF266]" />
                <span>
                  {activeTransferCount}{' '}
                  {activeTransferCount === 1
                    ? 'música em transferência'
                    : 'músicas em transferência'}
                </span>
              </span>
              <span className="text-[#EFF266] font-semibold">Ver fila</span>
            </button>
          )}

          {tab === 'device' && (
            <div className="space-y-3">
              <input
                ref={fileRef}
                type="file"
                multiple
                accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac,.webm,.opus"
                onChange={handleFileSelection}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-full rounded-2xl border border-dashed border-white/[0.16] bg-white/[0.025] hover:bg-white/[0.05] hover:border-white/30 p-7 flex flex-col items-center justify-center text-center transition-colors"
              >
                <div className="w-12 h-12 rounded-2xl bg-white/[0.08] flex items-center justify-center text-white mb-3">
                  <UploadCloud className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-white">
                  Selecionar uma ou várias músicas
                </p>
                <p className="text-xs text-zinc-400 mt-1 max-w-xs">
                  MP3, WAV, M4A, OGG, FLAC e AAC — sem limite de arquivos e em segundo plano
                </p>
              </button>
            </div>
          )}

          {tab === 'url' && (
            <form onSubmit={handleUrlSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="audio-url-input"
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  Link do YouTube ou áudio direto (.mp3, .wav, .m4a, .ogg)
                </label>
                <input
                  id="audio-url-input"
                  type="url"
                  required
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://youtube.com/watch?v=... ou https://servidor.com/musica.mp3"
                  className="w-full h-11 px-3.5 rounded-xl bg-black/45 border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#EFF266]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">
                    Título (opcional)
                  </label>
                  <input
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Nome da faixa"
                    className="w-full h-10 px-3 rounded-xl bg-black/45 border border-white/[0.1] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#EFF266]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">
                    Artista (opcional)
                  </label>
                  <input
                    type="text"
                    value={customArtist}
                    onChange={(e) => setCustomArtist(e.target.value)}
                    placeholder="Nome do artista"
                    className="w-full h-10 px-3 rounded-xl bg-black/45 border border-white/[0.1] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#EFF266]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={!urlInput.trim()}
                className="w-full h-11 rounded-full bg-[#EFF266] hover:bg-[#F5F782] text-black text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                <span>Adicionar à fila de download</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
