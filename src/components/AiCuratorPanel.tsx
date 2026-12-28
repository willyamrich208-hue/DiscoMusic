import React, { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  ExternalLink,
  Loader2,
  Maximize2,
  MessageSquarePlus,
  Send,
  X,
} from 'lucide-react';
import {
  ActivePlaybackQueue,
  AiChatMessage,
  CuratedCollectionPayload,
} from '../types/aiPlaylist';
import { MusicTrack } from '../types/music';
import { CuratedCollectionCard } from './CuratedCollectionCard';

interface AiCuratorPanelProps {
  variant: 'page' | 'drawer';
  messages: AiChatMessage[];
  busy: boolean;
  activeTrack: MusicTrack | null;
  activeQueue: ActivePlaybackQueue | null;
  isPlaying: boolean;
  localTracks: MusicTrack[];
  onSendPrompt: (text: string) => Promise<void>;
  onResetChat: () => void;
  onPlayCollection: (
    collection: CuratedCollectionPayload,
    startIndex?: number
  ) => void;
  onTogglePlay: () => void;
  onSaveCollection: (
    messageId: string,
    collection: CuratedCollectionPayload
  ) => Promise<void>;
  onPullCollectionTracks: (
    collection: CuratedCollectionPayload
  ) => Promise<void>;
  onCloseDrawer?: () => void;
  onExpandFullPage?: () => void;
}

function renderInlineFormatted(line: string): React.ReactNode[] {
  const parts = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic text-zinc-200">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function renderFormattedReply(text: string): React.ReactNode {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5">
      {lines.map((rawLine, idx) => {
        const trimmed = rawLine.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;
        const cleanHeading = trimmed.replace(/^#{1,4}\s+/, '');
        if (cleanHeading !== trimmed) {
          return (
            <p key={idx} className="font-display font-semibold text-white pt-1">
              {renderInlineFormatted(cleanHeading)}
            </p>
          );
        }
        return (
          <p key={idx} className="leading-relaxed">
            {renderInlineFormatted(rawLine)}
          </p>
        );
      })}
    </div>
  );
}

export const AiCuratorPanel: React.FC<AiCuratorPanelProps> = ({
  variant,
  messages,
  busy,
  activeTrack,
  activeQueue,
  isPlaying,
  localTracks,
  onSendPrompt,
  onResetChat,
  onPlayCollection,
  onTogglePlay,
  onSaveCollection,
  onPullCollectionTracks,
  onCloseDrawer,
  onExpandFullPage,
}) => {
  const [input, setInput] = useState('');
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, busy]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || busy) return;
    setInput('');
    await onSendPrompt(trimmed);
  };

  const applyPrefixStarter = (prefix: string) => {
    setInput(prefix);
    window.setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        const len = prefix.length;
        inputRef.current.setSelectionRange(len, len);
      }
    }, 20);
  };

  const intentStarters = [
    {
      id: 'artist-best',
      title: 'Playlist de um cantor',
      action: () =>
        applyPrefixStarter(
          'Monte todas as melhores músicas de [escreva o artista] em uma playlist organizada.'
        ),
    },
    {
      id: 'full-album',
      title: 'Álbum completo',
      action: () =>
        applyPrefixStarter(
          'Monte o álbum completo [nome do álbum ou artista] para tocar do início ao fim.'
        ),
    },
    {
      id: 'mood-order',
      title: 'Sequência por clima',
      action: () =>
        applyPrefixStarter(
          'Organize uma playlist em ordem crescente de energia com o clima '
        ),
    },
    {
      id: 'about-music',
      title: activeTrack ? `Sobre ${activeTrack.title}` : 'Descobrir por estilo',
      action: () => {
        if (activeTrack) {
          void onSendPrompt(
            `Fale sobre a música "${activeTrack.title}" de ${activeTrack.artist} que está tocando agora e monte uma fila com faixas que combinam com ela.`
          );
        } else {
          applyPrefixStarter(
            'Quais músicas e álbuns você recomenda no estilo '
          );
        }
      },
    },
  ];

  const isDrawer = variant === 'drawer';

  return (
    <div
      className={
        isDrawer
          ? 'flex flex-col h-full bg-[#0B0B0E]'
          : 'rounded-[28px] bg-[#111115] border border-white/[0.08] overflow-hidden flex flex-col h-[calc(100dvh-184px-env(safe-area-inset-bottom))] lg:h-[calc(100vh-224px)] min-h-[320px] max-h-[820px]'
      }
    >
      {/* Header */}
      <header className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded-full bg-[#EFF266] text-[#0B0B0E] flex items-center justify-center shrink-0">
            <AudioLines className="w-4.5 h-4.5" />
          </span>
          <h2 className="font-display text-base sm:text-lg font-bold text-white truncate">
            IA Musical
          </h2>
          {activeQueue && (
            <span className="font-mono text-[11px] text-zinc-400 tabular-nums shrink-0">
              · Fila {activeQueue.tracks.length}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onResetChat}
              disabled={busy}
              title="Nova conversa"
              className="h-9 px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              <span className={isDrawer ? 'hidden sm:inline' : ''}>
                Novo pedido
              </span>
            </button>
          )}

          {isDrawer && onExpandFullPage && (
            <button
              type="button"
              onClick={onExpandFullPage}
              title="Abrir na tela principal"
              aria-label="Abrir na tela principal"
              className="w-9 h-9 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 flex items-center justify-center transition-colors"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          )}

          {isDrawer && onCloseDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              aria-label="Fechar painel da IA"
              className="w-9 h-9 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Conversation Feed */}
      <div className="flex-1 overflow-y-auto studio-scroll p-4 sm:p-6 space-y-5">
        {messages.length === 0 ? (
          <div className="max-w-2xl mx-auto py-8 sm:py-12 space-y-5">
            <h3 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight text-balance">
              O que você quer montar agora?
            </h3>

            <div className="flex flex-wrap gap-2">
              {intentStarters.map((starter) => (
                <button
                  key={starter.id}
                  type="button"
                  onClick={starter.action}
                  className="h-9 px-4 rounded-full bg-[#18181D] hover:bg-[#EFF266] hover:text-[#0B0B0E] border border-white/[0.09] text-xs font-medium text-zinc-200 transition-colors"
                >
                  {starter.title}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="max-w-4xl mx-auto space-y-5">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col gap-3 animate-view-enter ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                {msg.role === 'user' ? (
                  <div className="max-w-[88%] sm:max-w-[75%] rounded-2xl rounded-tr-sm bg-[#EFF266] text-black px-4 py-2.5 text-sm font-medium shadow-md">
                    {msg.text}
                  </div>
                ) : (
                  <div className="w-full space-y-3">
                    <div
                      className={`rounded-2xl px-4 py-3.5 text-sm leading-relaxed border ${
                        msg.isError
                          ? 'bg-rose-950/50 border-rose-500/30 text-rose-100'
                          : 'bg-white/[0.04] border-white/[0.08] text-zinc-100'
                      }`}
                    >
                      {renderFormattedReply(msg.text)}

                      {msg.sources && msg.sources.length > 0 && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-3 pt-2.5 border-t border-white/[0.06] text-xs text-zinc-400">
                          <span className="text-zinc-500">Fontes:</span>
                          {msg.sources.map((src) => (
                            <a
                              key={src.url}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-zinc-300 hover:text-[#EFF266] transition-colors truncate max-w-[220px]"
                            >
                              <span className="truncate">
                                {src.title || src.url}
                              </span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>

                    {msg.curatedCollection && (
                      <CuratedCollectionCard
                        collection={msg.curatedCollection}
                        localTracks={localTracks}
                        activeTrackId={activeTrack?.id || ''}
                        isPlaying={isPlaying}
                        isSaved={Boolean(msg.savedPlaylistId)}
                        compact={isDrawer}
                        onPlayCollection={onPlayCollection}
                        onTogglePlay={onTogglePlay}
                        onSaveCollection={(col) =>
                          onSaveCollection(msg.id, col)
                        }
                        onPullCollectionTracks={onPullCollectionTracks}
                      />
                    )}
                  </div>
                )}
              </div>
            ))}

            {busy && (
              <div className="flex items-center gap-3 rounded-2xl bg-white/[0.04] border border-white/[0.08] px-4 py-3.5 text-sm text-zinc-300 animate-view-enter">
                <Loader2 className="w-4 h-4 text-[#EFF266] animate-spin shrink-0" />
                <span>
                  Consultando catálogos e organizando a melhor sequência...
                </span>
              </div>
            )}

            <div ref={feedEndRef} />
          </div>
        )}
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className={`p-3.5 sm:p-4 border-t border-white/[0.08] bg-[#0B0C11] shrink-0 ${
          isDrawer ? 'pb-[max(0.875rem,env(safe-area-inset-bottom))]' : ''
        }`}
      >
        <div className="max-w-4xl mx-auto flex items-end gap-2.5">
          <textarea
            ref={inputRef}
            rows={isDrawer ? 2 : 1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder="Digite o nome de qualquer artista, álbum, clima ou dúvida musical..."
            className="flex-1 min-h-[44px] max-h-32 resize-none rounded-2xl bg-white/[0.06] border border-white/[0.1] px-4 py-2.5 text-sm text-white placeholder:text-zinc-400 focus:outline-none focus:border-[#EFF266] transition-colors"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            aria-label="Enviar pedido"
            className="h-11 px-4 rounded-2xl bg-[#EFF266] hover:bg-[#F5F782] disabled:opacity-40 disabled:pointer-events-none text-black font-semibold text-xs inline-flex items-center gap-1.5 transition-all active:scale-95 shrink-0"
          >
            {busy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span className="hidden sm:inline">Enviar</span>
          </button>
        </div>
      </form>
    </div>
  );
};
