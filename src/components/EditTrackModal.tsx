import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { MusicTrack } from '../types/music';
import { CoverArtwork } from './CoverArtwork';

interface EditTrackModalProps {
  track: MusicTrack | null;
  onClose: () => void;
  onSave: (
    id: string,
    updates: { title: string; artist: string; album: string; coverDataUrl?: string }
  ) => Promise<void>;
}

export const EditTrackModal: React.FC<EditTrackModalProps> = ({
  track,
  onClose,
  onSave,
}) => {
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [customCoverDataUrl, setCustomCoverDataUrl] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (track) {
      setTitle(track.title);
      setArtist(track.artist);
      setAlbum(track.album);
      setCoverUrl(track.coverUrl);
      setCustomCoverDataUrl(undefined);
      setErrorMsg(null);
    }
  }, [track]);

  useEffect(() => {
    if (!track) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || saving) return;
      const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (dialogs.length > 0 && dialogs[dialogs.length - 1] !== dialogRef.current) {
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [track, saving, onClose]);

  if (!track) return null;

  const handleImagePick = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCoverUrl(reader.result);
        setCustomCoverDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await onSave(track.id, {
        title: title.trim() || track.title,
        artist: artist.trim() || track.artist,
        album: album.trim() || track.album,
        coverDataUrl: customCoverDataUrl,
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível salvar as alterações.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-[72] flex items-end sm:items-center justify-center bg-black/82 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Editar informações da música"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#111115] border border-white/12 shadow-2xl overflow-hidden animate-modal-pop pb-[env(safe-area-inset-bottom)] sm:pb-0"
      >
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-white/[0.08] shrink-0">
          <h2 className="font-display text-lg font-bold text-white">
            Editar faixa
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto studio-scroll flex-1">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200"
            >
              {errorMsg}
            </div>
          )}
          <div className="flex items-center gap-4">
            <div className="relative w-20 h-20 rounded-2xl overflow-hidden border border-white/15 shrink-0 bg-zinc-900">
              <CoverArtwork
                src={coverUrl}
                alt={title}
                accentColor={track.accentColor}
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <input
                ref={imgInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => handleImagePick(e.target.files?.[0])}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => imgInputRef.current?.click()}
                className="h-10 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-white inline-flex items-center gap-2 transition-colors"
              >
                <ImagePlus className="w-4 h-4" />
                <span>Trocar capa</span>
              </button>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Título</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-white/[0.05] border border-white/12 text-sm text-white focus:outline-none focus:border-[#EFF266]"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">Artista</label>
              <input
                type="text"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-white/[0.05] border border-white/12 text-sm text-white focus:outline-none focus:border-[#EFF266]"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">Álbum</label>
              <input
                type="text"
                value={album}
                onChange={(e) => setAlbum(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-white/[0.05] border border-white/12 text-sm text-white focus:outline-none focus:border-[#EFF266]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-11 px-5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-sm font-medium text-white"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-11 px-6 rounded-full bg-[#EFF266] hover:bg-[#F5F782] text-sm font-bold text-[#0B0B0E] inline-flex items-center gap-2 disabled:opacity-60"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Salvar alterações</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
