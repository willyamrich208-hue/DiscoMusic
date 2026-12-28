import type { GoogleGenAI } from '@google/genai';
import {
  fetchExploreYouTubeCatalog,
  fetchYouTubePlaylistTracks,
  fetchYouTubeTrackById,
  isValidYoutubePlaylistId,
  isValidYoutubeVideoId,
  type YouTubeTrackItem,
} from './youtubeService.ts';
import type { PlaylistTrackItem, SavedPlaylistRecord } from './playlistStore.ts';

export interface LocalTrackSummary {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  coverUrl: string;
  audioUrl: string;
  isSaved: boolean;
  youtubeId?: string;
  lyricsLrc?: string;
  accentColor: string;
}

export interface NowPlayingContext {
  id: string;
  title: string;
  artist: string;
  album: string;
  sourcePlatform?: string;
  lyricsPreview?: string;
}

export type PlayerActionType =
  | 'play'
  | 'pause'
  | 'next'
  | 'previous'
  | 'shuffle_on'
  | 'shuffle_off'
  | 'repeat_all'
  | 'repeat_one'
  | 'repeat_off'
  | 'reorder_queue';

export interface CuratedCollectionPayload {
  kind: 'playlist' | 'album';
  title: string;
  subtitle: string;
  artistFocus?: string;
  description: string;
  coverUrl: string;
  accentColor: string;
  autoplay: boolean;
  tracks: PlaylistTrackItem[];
}

export interface PlayerActionPayload {
  action: PlayerActionType;
  orderedQueueTracks?: PlaylistTrackItem[];
}

export interface MusicAiResponse {
  reply: string;
  interactionId?: string;
  curatedCollection: CuratedCollectionPayload | null;
  playerActions: PlayerActionPayload[];
  sources: Array<{ url: string; title?: string }>;
}

function normalizeMatchKey(title: string, artist: string): string {
  const cleanTitle = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const cleanArtist = artist
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return `${cleanTitle}::${cleanArtist}`;
}

function registryKey(platform: 'local' | 'youtube', id: string): string {
  return `${platform}:${id}`;
}

function localToPlaylistTrack(t: LocalTrackSummary): PlaylistTrackItem {
  return {
    id: t.id,
    sourcePlatform: 'local',
    sourceId: t.id,
    title: t.title,
    artist: t.artist,
    album: t.album,
    duration: Math.round(t.duration || 0),
    coverUrl: t.coverUrl,
    audioUrl: t.audioUrl,
  };
}

function youtubeToPlaylistTrack(t: YouTubeTrackItem): PlaylistTrackItem {
  return {
    id: `youtube_${t.id}`,
    sourcePlatform: 'youtube',
    sourceId: t.id,
    title: t.title,
    artist: t.artist,
    album: t.album || 'YouTube Music',
    duration: Math.round(t.duration || 0),
    coverUrl: t.coverUrl,
    audioUrl: t.streamUrl,
    permalink: t.link,
  };
}

const MUSIC_ASSISTANT_SYSTEM_INSTRUCTION = `Você é o Curador e Assistente Musical oficial da plataforma Veloce Music. Responda sempre em português do Brasil, com tom natural, direto, humano e apaixonado por música (sem jargões técnicos, sem mencionar IDs internos ou ferramentas).

Suas capacidades reais na plataforma:
1. Montar playlists organizadas de qualquer cantor, banda, gênero, época ou clima — buscando apenas as melhores músicas reais verificadas na Biblioteca Local do usuário e no YouTube Music.
2. Montar álbuns ou coletâneas completas usando get_album_full_tracks ou get_youtube_playlist_tracks.
3. Controlar o player e a fila atual (tocar, pausar, pular, repetir, embaralhar ou reordenar faixas por clima/energia) via control_player.
4. Responder qualquer coisa sobre música: significados de letras, história de álbuns, discografias, parcerias, influências, recomendações semelhantes e análise da música que está tocando agora (use google_search quando precisar de fatos musicais atualizados ou contexto de letras/lançamentos).

Regras obrigatórias de curadoria:
- NUNCA invente nomes de músicas ou IDs. Toda música incluída em publish_playlist_or_album DEVE vir de resultados reais obtidos via get_artist_music_bundle, get_album_full_tracks, search_music_catalogs, get_youtube_playlist_tracks ou search_local_library.
- Quando o usuário pedir "as melhores músicas de [artista]" ou uma playlist organizada de um cantor:
  1) Chame get_artist_music_bundle com o nome do artista (e se necessário search_music_catalogs para participações ou hits adicionais).
  2) Evite duplicatas da mesma música (ex.: versões repetidas ou remixes, a menos que solicitado).
  3) Ordene a playlist de forma inteligente e musical (abertura impactante -> hits principais / ápice -> faixas atmosféricas/lado B marcantes -> fechamento forte), adicionando uma nota curatorial curta no campo note quando fizer sentido.
  4) Sempre chame publish_playlist_or_album com autoplay: true (a menos que o usuário diga explicitamente para apenas sugerir sem tocar).
- Quando o usuário pedir um álbum específico (ou discografia/álbum do artista):
  1) Localize o álbum via get_artist_music_bundle ou get_album_full_tracks e busque as faixas oficiais na ordem original.
  2) Chame publish_playlist_or_album com kind: "album" preservando a ordem exata das faixas do álbum.
- Se a música já existir na biblioteca local (indicada como local ou já baixada), prefira incluí-la para que toque offline com letra sincronizada.
- Quando o usuário pedir ação no player ou na fila atual (ex.: "pula", "pausa", "deixa a fila mais calma", "embaralha"), chame control_player.
- Ao responder ao usuário em texto final, apresente a curadoria de forma fluida e elegante sem listar IDs técnicos.`;

const CURATOR_FUNCTION_TOOLS = [
  {
    type: 'function' as const,
    name: 'search_local_library',
    description:
      'Busca músicas já hospedadas na biblioteca local da plataforma (incluindo informação se têm letra sincronizada). Use query vazio para listar o acervo local.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Texto de busca opcional por artista, título ou álbum.',
        },
        savedOnly: {
          type: 'boolean',
          description: 'Se verdadeiro, filtra apenas músicas curtidas/salvas.',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_artist_music_bundle',
    description:
      'Busca um artista no YouTube e na Biblioteca Local, trazendo as melhores faixas oficiais do artista, playlists e álbuns relacionados em uma única consulta.',
    parameters: {
      type: 'object',
      properties: {
        artistName: {
          type: 'string',
          description: 'Nome exato ou aproximado do cantor, cantora ou banda.',
        },
      },
      required: ['artistName'],
    },
  },
  {
    type: 'function' as const,
    name: 'get_album_full_tracks',
    description:
      'Busca as faixas de um álbum ou playlist oficial no YouTube. Pode informar playlistId ou albumTitle (+ artistName opcional).',
    parameters: {
      type: 'object',
      properties: {
        playlistId: {
          type: 'string',
          description: 'ID da playlist ou álbum oficial no YouTube.',
        },
        albumTitle: {
          type: 'string',
          description: 'Nome do álbum para buscar caso não tenha o ID.',
        },
        artistName: {
          type: 'string',
          description: 'Nome do artista para refinar a busca do álbum.',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'search_music_catalogs',
    description:
      'Pesquisa geral por músicas, gêneros, climas, playlists ou trechos no YouTube e na biblioteca local simultaneamente.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Termo de busca (gênero, clima, música, artista ou tema).',
        },
        limit: {
          type: 'number',
          description: 'Quantidade máxima aproximada de resultados (padrão 20).',
        },
      },
      required: ['query'],
    },
  },
  {
    type: 'function' as const,
    name: 'get_youtube_playlist_tracks',
    description: 'Carrega as melhores faixas musicais de uma playlist pública do YouTube pelo ID.',
    parameters: {
      type: 'object',
      properties: {
        playlistId: {
          type: 'string',
          description: 'ID da playlist no YouTube.',
        },
      },
      required: ['playlistId'],
    },
  },
  {
    type: 'function' as const,
    name: 'get_saved_playlists',
    description:
      'Lista as playlists e álbuns que o usuário já salvou na Coleção da plataforma.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function' as const,
    name: 'publish_playlist_or_album',
    description:
      'Publica na tela uma playlist organizada ou álbum completo imediatamente tocável usando apenas referências verificadas (sourcePlatform + sourceId) obtidas nas buscas anteriores.',
    parameters: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: ['playlist', 'album'],
          description: '"playlist" para coletânea organizada ou "album" para álbum completo na ordem original.',
        },
        title: {
          type: 'string',
          description: 'Título envolvente da playlist ou nome oficial do álbum.',
        },
        subtitle: {
          type: 'string',
          description: 'Subtítulo curto (ex.: "Seleção organizada · Essenciais" ou "Álbum Completo").',
        },
        artistFocus: {
          type: 'string',
          description: 'Artista principal em foco, quando aplicável.',
        },
        description: {
          type: 'string',
          description: 'Breve explicação da curadoria ou clima da lista.',
        },
        autoplay: {
          type: 'boolean',
          description: 'Verdadeiro para iniciar a reprodução automaticamente ao entregar a lista.',
        },
        items: {
          type: 'array',
          description: 'Lista ordenada de faixas verificadas.',
          items: {
            type: 'object',
            properties: {
              sourcePlatform: {
                type: 'string',
                enum: ['local', 'youtube'],
              },
              sourceId: {
                type: 'string',
                description: 'ID real da faixa retornado pelas ferramentas de busca.',
              },
              note: {
                type: 'string',
                description: 'Nota curta opcional explicando o papel da faixa na ordem.',
              },
            },
            required: ['sourcePlatform', 'sourceId'],
          },
        },
      },
      required: ['kind', 'title', 'subtitle', 'description', 'items'],
    },
  },
  {
    type: 'function' as const,
    name: 'control_player',
    description:
      'Executa ações diretas no player de áudio e na fila ativa do usuário.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: [
            'play',
            'pause',
            'next',
            'previous',
            'shuffle_on',
            'shuffle_off',
            'repeat_all',
            'repeat_one',
            'repeat_off',
            'reorder_queue',
          ],
        },
        orderedQueueRefs: {
          type: 'array',
          description: 'Usado apenas em reorder_queue com a nova ordem das faixas da fila.',
          items: {
            type: 'object',
            properties: {
              sourcePlatform: {
                type: 'string',
                enum: ['local', 'youtube'],
              },
              sourceId: { type: 'string' },
            },
            required: ['sourcePlatform', 'sourceId'],
          },
        },
      },
      required: ['action'],
    },
  },
];

export interface ExternalAiConfig {
  apiKey: string;
  baseUrl: string;
  model?: string;
}

interface OpenAiChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: {
      name: string;
      arguments: string;
    };
  }>;
  tool_call_id?: string;
}

interface ExternalSessionEntry {
  messages: OpenAiChatMessage[];
  updatedAt: number;
}

const EXTERNAL_SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const EXTERNAL_SESSION_MAX_ENTRIES = 150;
const externalSessionStore = new Map<string, ExternalSessionEntry>();

function pruneExternalSessions(): void {
  const now = Date.now();
  for (const [id, entry] of externalSessionStore.entries()) {
    if (now - entry.updatedAt > EXTERNAL_SESSION_TTL_MS) {
      externalSessionStore.delete(id);
    }
  }
  while (externalSessionStore.size > EXTERNAL_SESSION_MAX_ENTRIES) {
    const oldestKey = externalSessionStore.keys().next().value;
    if (!oldestKey) break;
    externalSessionStore.delete(oldestKey);
  }
}

function normalizeOpenAiBaseUrl(raw?: string): string {
  const fallback = 'https://api.xkiro.com/v1';
  if (!raw || !raw.trim()) return fallback;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return fallback;
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return fallback;
  }
}

const OPENAI_CURATOR_TOOLS = CURATOR_FUNCTION_TOOLS.map((fn) => ({
  type: 'function' as const,
  function: {
    name: fn.name,
    description: fn.description,
    parameters: fn.parameters,
  },
}));

const CURATOR_TOOLS = [
  { type: 'google_search' as const },
  ...CURATOR_FUNCTION_TOOLS,
];

function extractMusicQueryFromPrompt(prompt: string): {
  query: string;
  wantsAlbum: boolean;
} {
  const lower = prompt.toLowerCase();
  const wantsAlbum = /\b(album|álbum|disco|discografia)\b/i.test(lower);
  const cleaned = prompt
    .replace(
      /\b(monte|crie|faca|faça|organize|organizar|toca|toque|coloca|coloque|bota|bote|quero ouvir|me dê|me de|busca|busque|procura|procure|todas|todos|as|os|melhores|principais|top|maiores|sucessos|hits|musicas|músicas|faixas|cancoes|canções|em uma|em um|uma|um|playlist|lista|organizada|organizado|completo|completa|inteiro|inteira|album|álbum|disco|do|da|de|dos|das|para|pra|por|favor|com|o|a)\b/gi,
      ' '
    )
    .replace(/["""'?!.,:;()[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return {
    query: cleaned || prompt.trim(),
    wantsAlbum,
  };
}

export async function runMusicAiAssistant(params: {
  ai?: GoogleGenAI | null;
  externalAiConfig?: ExternalAiConfig | null;
  message: string;
  previousInteractionId?: string;
  nowPlaying?: NowPlayingContext | null;
  activeQueue?: PlaylistTrackItem[];
  localTracks: LocalTrackSummary[];
  savedPlaylists: SavedPlaylistRecord[];
}): Promise<MusicAiResponse> {
  const {
    ai = null,
    externalAiConfig = null,
    message,
    previousInteractionId,
    nowPlaying,
    activeQueue,
    localTracks,
    savedPlaylists,
  } = params;

  const trackRegistry = new Map<string, PlaylistTrackItem>();
  const localByYoutubeId = new Map<string, PlaylistTrackItem>();
  const localByTitleArtist = new Map<string, PlaylistTrackItem>();

  for (const t of localTracks) {
    const item = localToPlaylistTrack(t);
    trackRegistry.set(registryKey('local', t.id), item);
    if (t.youtubeId) localByYoutubeId.set(t.youtubeId, item);
    localByTitleArtist.set(normalizeMatchKey(t.title, t.artist), item);
  }

  for (const q of activeQueue || []) {
    const key = registryKey(q.sourcePlatform, q.sourceId);
    if (!trackRegistry.has(key)) {
      trackRegistry.set(key, q);
    }
  }

  const registerYoutubeTracks = (items: YouTubeTrackItem[]) => {
    for (const yt of items) {
      const converted = youtubeToPlaylistTrack(yt);
      trackRegistry.set(registryKey('youtube', yt.id), converted);
    }
  };

  const resolveTrackRef = async (ref: {
    sourcePlatform?: string;
    sourceId?: string;
    note?: string;
  }): Promise<PlaylistTrackItem | null> => {
    const platform: 'local' | 'youtube' =
      ref.sourcePlatform === 'youtube' ? 'youtube' : 'local';
    const sourceId = typeof ref.sourceId === 'string' ? ref.sourceId.trim() : '';
    if (!sourceId) return null;

    if (platform === 'youtube' && localByYoutubeId.has(sourceId)) {
      const localMatch = localByYoutubeId.get(sourceId)!;
      return ref.note ? { ...localMatch, note: ref.note } : localMatch;
    }

    let found = trackRegistry.get(registryKey(platform, sourceId));
    if (!found && platform === 'youtube' && isValidYoutubeVideoId(sourceId)) {
      try {
        const fetched = await fetchYouTubeTrackById(sourceId);
        if (fetched) {
          found = youtubeToPlaylistTrack(fetched);
          trackRegistry.set(registryKey('youtube', sourceId), found);
        }
      } catch {
        found = undefined;
      }
    }

    if (!found) return null;

    const fuzzyLocal = localByTitleArtist.get(
      normalizeMatchKey(found.title, found.artist)
    );
    const chosen = fuzzyLocal || found;
    return ref.note ? { ...chosen, note: ref.note } : chosen;
  };

  const curatorState: { collection: CuratedCollectionPayload | null } = {
    collection: null,
  };
  const playerActions: PlayerActionPayload[] = [];

  const executeTool = async (
    name: string,
    args: Record<string, unknown>
  ): Promise<unknown> => {
    switch (name) {
      case 'search_local_library': {
        const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
        const savedOnly = Boolean(args.savedOnly);
        const filtered = localTracks.filter((t) => {
          if (savedOnly && !t.isSaved) return false;
          if (!q) return true;
          return (
            t.title.toLowerCase().includes(q) ||
            t.artist.toLowerCase().includes(q) ||
            t.album.toLowerCase().includes(q)
          );
        });
        return {
          totalLocal: localTracks.length,
          tracks: filtered.slice(0, 40).map((t) => ({
            sourcePlatform: 'local',
            sourceId: t.id,
            title: t.title,
            artist: t.artist,
            album: t.album,
            duration: Math.round(t.duration || 0),
            hasSyncedLyrics: Boolean(t.lyricsLrc),
            isSaved: t.isSaved,
          })),
        };
      }

      case 'get_artist_music_bundle': {
        const artistName =
          typeof args.artistName === 'string' ? args.artistName.trim() : '';
        if (!artistName) return { error: 'Informe o nome do artista.' };

        const ytCatalog = await fetchExploreYouTubeCatalog({
          query: artistName,
          limit: 30,
        }).catch(() => null);

        const ytTracks = ytCatalog?.tracks || [];
        registerYoutubeTracks(ytTracks);

        const qLower = artistName.toLowerCase();
        const localMatches = localTracks.filter(
          (t) =>
            t.artist.toLowerCase().includes(qLower) ||
            t.title.toLowerCase().includes(qLower)
        );

        return {
          artist: { name: artistName },
          localMatches: localMatches.slice(0, 20).map((t) => ({
            sourcePlatform: 'local',
            sourceId: t.id,
            title: t.title,
            artist: t.artist,
            album: t.album,
            duration: Math.round(t.duration || 0),
          })),
          youtubeTracks: ytTracks.slice(0, 30).map((t) => ({
            sourcePlatform: 'youtube',
            sourceId: t.id,
            title: t.title,
            artist: t.artist,
            album: t.album,
            duration: Math.round(t.duration || 0),
            rank: t.rank,
          })),
          albums: (ytCatalog?.albums || []).slice(0, 12).map((a) => ({
            playlistId: a.id,
            title: a.title,
            artist: a.artist,
            releaseDate: a.releaseDate,
          })),
          playlists: (ytCatalog?.playlists || []).slice(0, 8).map((p) => ({
            playlistId: p.id,
            title: p.title,
            creatorName: p.creatorName,
          })),
        };
      }

      case 'get_album_full_tracks': {
        const playlistId =
          typeof args.playlistId === 'string' && isValidYoutubePlaylistId(args.playlistId)
            ? args.playlistId.trim()
            : '';
        const albumTitle =
          typeof args.albumTitle === 'string' ? args.albumTitle.trim() : '';
        const artistName =
          typeof args.artistName === 'string' ? args.artistName.trim() : '';

        if (playlistId) {
          try {
            const tracks = await fetchYouTubePlaylistTracks(playlistId, 40);
            registerYoutubeTracks(tracks);
            return {
              album: {
                playlistId,
                title: albumTitle || 'Álbum no YouTube',
                artist: artistName || tracks[0]?.artist || 'Artista',
                trackCount: tracks.length,
              },
              tracks: tracks.map((t, i) => ({
                trackNumber: i + 1,
                sourcePlatform: 'youtube',
                sourceId: t.id,
                title: t.title,
                artist: t.artist,
                album: t.album,
                duration: Math.round(t.duration || 0),
              })),
            };
          } catch {
            return { error: 'Não foi possível carregar as faixas deste álbum no momento.' };
          }
        }

        const q = [albumTitle, artistName].filter(Boolean).join(' ').trim();
        if (!q) return { error: 'Informe o nome ou ID do álbum.' };

        const catalog = await fetchExploreYouTubeCatalog({
          query: `${q} album`,
          limit: 24,
        }).catch(() => null);

        const targetPlaylist = catalog?.albums[0] || catalog?.playlists[0];
        if (targetPlaylist) {
          try {
            const tracks = await fetchYouTubePlaylistTracks(targetPlaylist.id, 40);
            if (tracks.length > 0) {
              registerYoutubeTracks(tracks);
              return {
                album: {
                  playlistId: targetPlaylist.id,
                  title: targetPlaylist.title,
                  artist: artistName || tracks[0].artist,
                  trackCount: tracks.length,
                },
                tracks: tracks.map((t, i) => ({
                  trackNumber: i + 1,
                  sourcePlatform: 'youtube',
                  sourceId: t.id,
                  title: t.title,
                  artist: t.artist,
                  album: t.album,
                  duration: Math.round(t.duration || 0),
                })),
              };
            }
          } catch {
            // fall through to track search results
          }
        }

        const ytTracks = catalog?.tracks || [];
        registerYoutubeTracks(ytTracks);
        return {
          album: {
            title: albumTitle || q,
            artist: artistName || ytTracks[0]?.artist || 'Artista',
            trackCount: ytTracks.length,
          },
          tracks: ytTracks.map((t, i) => ({
            trackNumber: i + 1,
            sourcePlatform: 'youtube',
            sourceId: t.id,
            title: t.title,
            artist: t.artist,
            album: t.album,
            duration: Math.round(t.duration || 0),
          })),
        };
      }

      case 'search_music_catalogs': {
        const query = typeof args.query === 'string' ? args.query.trim() : '';
        const limit =
          typeof args.limit === 'number' && Number.isFinite(args.limit)
            ? Math.min(35, Math.max(8, Math.round(args.limit)))
            : 20;

        if (!query) return { error: 'Informe um termo de busca.' };

        const ytCat = await fetchExploreYouTubeCatalog({ query, limit }).catch(
          () => null
        );

        const ytTracks = ytCat?.tracks || [];
        const ytAlbums = ytCat?.albums || [];
        const ytPlaylists = ytCat?.playlists || [];
        registerYoutubeTracks(ytTracks);

        const qLower = query.toLowerCase();
        const localMatches = localTracks.filter(
          (t) =>
            t.title.toLowerCase().includes(qLower) ||
            t.artist.toLowerCase().includes(qLower) ||
            t.album.toLowerCase().includes(qLower)
        );

        return {
          localTracks: localMatches.slice(0, 15).map((t) => ({
            sourcePlatform: 'local',
            sourceId: t.id,
            title: t.title,
            artist: t.artist,
            album: t.album,
            duration: Math.round(t.duration || 0),
          })),
          youtubeTracks: ytTracks.slice(0, limit).map((t) => ({
            sourcePlatform: 'youtube',
            sourceId: t.id,
            title: t.title,
            artist: t.artist,
            album: t.album,
            duration: Math.round(t.duration || 0),
            rank: t.rank,
          })),
          youtubeAlbums: ytAlbums.slice(0, 8).map((a) => ({
            playlistId: a.id,
            title: a.title,
            artist: a.artist,
            releaseDate: a.releaseDate,
          })),
          youtubePlaylists: ytPlaylists.slice(0, 6).map((p) => ({
            playlistId: p.id,
            title: p.title,
            creatorName: p.creatorName,
            trackCount: p.trackCount,
          })),
        };
      }

      case 'get_youtube_playlist_tracks': {
        const pid =
          typeof args.playlistId === 'string' && isValidYoutubePlaylistId(args.playlistId)
            ? args.playlistId.trim()
            : '';
        if (!pid) return { error: 'ID de playlist inválido.' };
        try {
          const tracks = await fetchYouTubePlaylistTracks(pid, 40);
          registerYoutubeTracks(tracks);
          return {
            tracks: tracks.map((t) => ({
              sourcePlatform: 'youtube',
              sourceId: t.id,
              title: t.title,
              artist: t.artist,
              album: t.album,
              duration: Math.round(t.duration || 0),
            })),
          };
        } catch {
          return { error: 'Não foi possível carregar essa playlist agora.' };
        }
      }

      case 'get_saved_playlists': {
        return {
          playlists: savedPlaylists.map((p) => ({
            id: p.id,
            kind: p.kind,
            title: p.title,
            subtitle: p.subtitle,
            trackCount: p.tracks.length,
            tracks: p.tracks.slice(0, 20).map((t) => ({
              sourcePlatform: t.sourcePlatform,
              sourceId: t.sourceId,
              title: t.title,
              artist: t.artist,
            })),
          })),
        };
      }

      case 'publish_playlist_or_album': {
        const kind: 'playlist' | 'album' =
          args.kind === 'album' ? 'album' : 'playlist';
        const rawItems = Array.isArray(args.items) ? args.items : [];
        const resolvedTracks: PlaylistTrackItem[] = [];
        const seenKeys = new Set<string>();

        for (const raw of rawItems) {
          if (!raw || typeof raw !== 'object') continue;
          const entry = raw as {
            sourcePlatform?: string;
            sourceId?: string;
            note?: string;
          };
          const resolved = await resolveTrackRef(entry);
          if (!resolved) continue;

          const dedupeKey =
            kind === 'album'
              ? `${resolved.sourcePlatform}:${resolved.sourceId}`
              : normalizeMatchKey(resolved.title, resolved.artist);
          if (seenKeys.has(dedupeKey)) continue;
          seenKeys.add(dedupeKey);
          resolvedTracks.push(resolved);
        }

        if (resolvedTracks.length === 0) {
          return {
            ok: false,
            error:
              'Nenhuma faixa verificada encontrada para montar a lista. Faça outra busca antes de publicar.',
          };
        }

        const title =
          typeof args.title === 'string' && args.title.trim()
            ? args.title.trim().slice(0, 140)
            : kind === 'album'
              ? resolvedTracks[0].album || 'Álbum Selecionado'
              : `Seleção de ${resolvedTracks[0].artist}`;
        const subtitle =
          typeof args.subtitle === 'string' && args.subtitle.trim()
            ? args.subtitle.trim().slice(0, 160)
            : kind === 'album'
              ? `Álbum completo · ${resolvedTracks.length} faixas`
              : `Playlist organizada · ${resolvedTracks.length} faixas`;
        const artistFocus =
          typeof args.artistFocus === 'string' && args.artistFocus.trim()
            ? args.artistFocus.trim().slice(0, 120)
            : resolvedTracks[0].artist;
        const description =
          typeof args.description === 'string' && args.description.trim()
            ? args.description.trim().slice(0, 500)
            : '';
        const coverUrl = resolvedTracks.find((t) => t.coverUrl)?.coverUrl || '';

        curatorState.collection = {
          kind,
          title,
          subtitle,
          artistFocus,
          description,
          coverUrl,
          accentColor: '#3898FF',
          autoplay: args.autoplay !== false,
          tracks: resolvedTracks,
        };

        return {
          ok: true,
          publishedCount: resolvedTracks.length,
          title,
          kind,
        };
      }

      case 'control_player': {
        const action = String(args.action || '') as PlayerActionType;
        const validActions: PlayerActionType[] = [
          'play',
          'pause',
          'next',
          'previous',
          'shuffle_on',
          'shuffle_off',
          'repeat_all',
          'repeat_one',
          'repeat_off',
          'reorder_queue',
        ];
        if (!validActions.includes(action)) {
          return { ok: false, error: 'Ação de player desconhecida.' };
        }

        if (action === 'reorder_queue' && Array.isArray(args.orderedQueueRefs)) {
          const ordered: PlaylistTrackItem[] = [];
          for (const raw of args.orderedQueueRefs) {
            if (!raw || typeof raw !== 'object') continue;
            const resolved = await resolveTrackRef(
              raw as { sourcePlatform?: string; sourceId?: string }
            );
            if (resolved) ordered.push(resolved);
          }
          if (ordered.length > 0) {
            playerActions.push({ action, orderedQueueTracks: ordered });
            return { ok: true, action, reorderedCount: ordered.length };
          }
        }

        playerActions.push({ action });
        return { ok: true, action };
      }

      default:
        return { error: `Ferramenta não suportada: ${name}` };
    }
  };

  // Build dynamic prompt with runtime player & library context
  const contextLines: string[] = [];
  if (nowPlaying) {
    contextLines.push(
      `[Contexto agora no player] Tocando: "${nowPlaying.title}" — ${nowPlaying.artist} (Álbum: ${nowPlaying.album || 'N/A'}).`
    );
    if (nowPlaying.lyricsPreview) {
      contextLines.push(
        `[Trecho da letra sincronizada da faixa atual]: ${nowPlaying.lyricsPreview.slice(0, 700)}`
      );
    }
  } else {
    contextLines.push('[Contexto agora no player] Nenhuma música tocando no momento.');
  }

  if (activeQueue && activeQueue.length > 0) {
    const queueSummary = activeQueue
      .slice(0, 20)
      .map(
        (t, idx) =>
          `${idx + 1}. "${t.title}" - ${t.artist} [${t.sourcePlatform}:${t.sourceId}]`
      )
      .join(' | ');
    contextLines.push(`[Fila ativa (${activeQueue.length} faixas)]: ${queueSummary}`);
  }

  if (localTracks.length > 0) {
    contextLines.push(
      `[Biblioteca local]: ${localTracks.length} faixas hospedadas disponíveis.`
    );
  }

  const enrichedInput = `${contextLines.join('\n')}\n\nPedido do usuário: ${message}`;

  const sourcesByUrl = new Map<string, { url: string; title?: string }>();
  const collectCitations = (resp: {
    steps?: Array<{
      type?: string;
      content?: Array<{
        type?: string;
        annotations?: Array<{ type?: string; url?: string; title?: string }>;
      }>;
    }>;
  }) => {
    for (const step of resp.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url && !sourcesByUrl.has(ann.url)) {
                sourcesByUrl.set(ann.url, { url: ann.url, title: ann.title });
              }
            }
          }
        }
      }
    }
  };

  const runExternalOpenAiLoop = async (
    config: ExternalAiConfig,
    modelId: string
  ): Promise<{ reply: string; interactionId: string }> => {
    const baseUrl = normalizeOpenAiBaseUrl(config.baseUrl);
    const priorHistory =
      previousInteractionId && externalSessionStore.has(previousInteractionId)
        ? externalSessionStore.get(previousInteractionId)!.messages
        : [];

    const conversation: OpenAiChatMessage[] = [
      { role: 'system', content: MUSIC_ASSISTANT_SYSTEM_INSTRUCTION },
      ...priorHistory.slice(-12),
      { role: 'user', content: enrichedInput },
    ];

    let assistantReply = '';

    for (let round = 0; round < 7; round++) {
      const resp = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({
          model: modelId,
          messages: conversation,
          tools: OPENAI_CURATOR_TOOLS,
          tool_choice: 'auto',
          temperature: 0.4,
        }),
        signal: AbortSignal.timeout(45000),
      });

      if (!resp.ok) {
        throw new Error(`AI upstream HTTP ${resp.status}`);
      }

      const payload = (await resp.json()) as {
        choices?: Array<{
          message?: {
            content?: string | null;
            tool_calls?: Array<{
              id?: string;
              type?: string;
              function?: { name?: string; arguments?: string };
            }>;
          };
        }>;
      };

      const msg = payload?.choices?.[0]?.message;
      if (!msg) {
        throw new Error('Empty AI upstream choice');
      }

      const toolCalls = Array.isArray(msg.tool_calls)
        ? msg.tool_calls.filter(
            (tc) =>
              tc &&
              typeof tc.id === 'string' &&
              tc.function &&
              typeof tc.function.name === 'string'
          )
        : [];

      if (toolCalls.length === 0) {
        assistantReply = typeof msg.content === 'string' ? msg.content.trim() : '';
        if (assistantReply) {
          conversation.push({ role: 'assistant', content: assistantReply });
        }
        break;
      }

      const formattedCalls = toolCalls.map((tc) => ({
        id: tc.id!,
        type: 'function' as const,
        function: {
          name: tc.function!.name!,
          arguments:
            typeof tc.function!.arguments === 'string'
              ? tc.function!.arguments
              : '{}',
        },
      }));

      conversation.push({
        role: 'assistant',
        content: typeof msg.content === 'string' ? msg.content : null,
        tool_calls: formattedCalls,
      });

      const toolMessages = await Promise.all(
        formattedCalls.map(async (tc) => {
          let parsedArgs: Record<string, unknown> = {};
          try {
            const raw = JSON.parse(tc.function.arguments || '{}');
            if (raw && typeof raw === 'object') {
              parsedArgs = raw as Record<string, unknown>;
            }
          } catch {
            parsedArgs = {};
          }

          let output: unknown;
          try {
            output = await executeTool(tc.function.name, parsedArgs);
          } catch {
            output = { error: 'Falha momentânea ao consultar catálogo musical.' };
          }

          return {
            role: 'tool' as const,
            tool_call_id: tc.id,
            content: JSON.stringify(output),
          };
        })
      );

      conversation.push(...toolMessages);
    }

    pruneExternalSessions();
    const nextSessionId = `ext_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    // Persist user/assistant turns cleanly without repeating system prompt
    const compactHistory = conversation
      .filter((m) => m.role === 'user' || (m.role === 'assistant' && m.content))
      .slice(-14);
    externalSessionStore.set(nextSessionId, {
      messages: compactHistory,
      updatedAt: Date.now(),
    });

    return { reply: assistantReply, interactionId: nextSessionId };
  };

  // Tier 1: Internal OpenAI-compatible Frontier Model (e.g. XKiro / GPT-6.2 Sol)
  if (externalAiConfig?.apiKey) {
    const preferredModel = externalAiConfig.model?.trim() || 'openai/gpt-6.2-sol';
    const candidateModels = Array.from(
      new Set([
        preferredModel,
        'openai/gpt-6.2-sol',
        'anthropic/claude-sonnet-5.5',
        'google/gemini-4-neon',
        'deepseek/deepseek-v4.1-flash-free',
        'qwen/qwen3.8-max:free',
      ])
    );

    for (const modelId of candidateModels) {
      try {
        const externalRes = await runExternalOpenAiLoop(externalAiConfig, modelId);
        let reply = externalRes.reply;
        const curatedCollection = curatorState.collection;
        if (!reply) {
          if (curatedCollection) {
            reply =
              curatedCollection.kind === 'album'
                ? `Pronto! Montei o álbum "${curatedCollection.title}" com ${curatedCollection.tracks.length} faixas na ordem oficial para você ouvir agora.`
                : `Pronto! Organizei a playlist "${curatedCollection.title}" com ${curatedCollection.tracks.length} faixas selecionadas e prontas para tocar.`;
          } else if (playerActions.length > 0) {
            reply = 'Ação aplicada no player.';
          }
        }
        if (reply || curatedCollection || playerActions.length > 0) {
          return {
            reply:
              reply ||
              'Curadoria concluída. Veja as faixas selecionadas logo abaixo.',
            interactionId: externalRes.interactionId,
            curatedCollection,
            playerActions,
            sources: [],
          };
        }
      } catch (err) {
        const statusHint = err instanceof Error ? err.message : 'upstream_error';
        console.warn(`[MusicAI] External model ${modelId} skipped: ${statusHint}`);
      }
    }
  }

  // Tier 2: Gemini Interactions API (best available reasoning + search grounding fallback)
  const runGeminiLoop = async (
    geminiClient: GoogleGenAI,
    modelName: string,
    toolsSet: typeof CURATOR_TOOLS | typeof CURATOR_FUNCTION_TOOLS,
    prevId?: string
  ) => {
    let interaction = await geminiClient.interactions.create({
      model: modelName,
      system_instruction: MUSIC_ASSISTANT_SYSTEM_INSTRUCTION,
      previous_interaction_id: prevId,
      input: enrichedInput,
      tools: toolsSet,
    });

    collectCitations(interaction);

    for (let round = 0; round < 6; round++) {
      const pendingCalls = (interaction.steps ?? []).filter(
        (step): step is Extract<typeof step, { type: 'function_call' }> =>
          step.type === 'function_call'
      );
      if (pendingCalls.length === 0) break;

      const resultSteps = await Promise.all(
        pendingCalls.map(async (call) => {
          let parsedArgs: Record<string, unknown> = {};
          if (call.arguments && typeof call.arguments === 'object') {
            parsedArgs = call.arguments as Record<string, unknown>;
          } else if (typeof call.arguments === 'string') {
            try {
              parsedArgs = JSON.parse(call.arguments) as Record<string, unknown>;
            } catch {
              parsedArgs = {};
            }
          }

          let output: unknown;
          try {
            output = await executeTool(call.name, parsedArgs);
          } catch (err) {
            output = {
              error: err instanceof Error ? err.message : 'Falha ao consultar catálogo.',
            };
          }

          return {
            type: 'function_result' as const,
            call_id: call.id,
            name: call.name,
            result: JSON.stringify(output),
          };
        })
      );

      interaction = await geminiClient.interactions.create({
        model: modelName,
        system_instruction: MUSIC_ASSISTANT_SYSTEM_INSTRUCTION,
        previous_interaction_id: interaction.id,
        input: resultSteps,
        tools: toolsSet,
      });

      collectCitations(interaction);
    }

    return interaction;
  };

  if (ai) {
    const geminiCandidates: Array<{
      model: string;
      tools: typeof CURATOR_TOOLS | typeof CURATOR_FUNCTION_TOOLS;
      keepPrevId: boolean;
    }> = [
      { model: 'gemini-4-neon', tools: CURATOR_TOOLS, keepPrevId: true },
      { model: 'gemini-4-hydrogen', tools: CURATOR_TOOLS, keepPrevId: true },
      { model: 'gemini-3.5-flash-lite', tools: CURATOR_FUNCTION_TOOLS, keepPrevId: false },
    ];

    const safeGeminiPrevId =
      previousInteractionId && !previousInteractionId.startsWith('ext_')
        ? previousInteractionId
        : undefined;

    for (const candidate of geminiCandidates) {
      try {
        const interaction = await runGeminiLoop(
          ai,
          candidate.model,
          candidate.tools,
          candidate.keepPrevId ? safeGeminiPrevId : undefined
        );

        let reply = (interaction.output_text || '').trim();
        const curatedCollection = curatorState.collection;
        if (!reply) {
          if (curatedCollection) {
            reply =
              curatedCollection.kind === 'album'
                ? `Pronto! Montei o álbum "${curatedCollection.title}" com ${curatedCollection.tracks.length} faixas na ordem oficial para você ouvir agora.`
                : `Pronto! Organizei a playlist "${curatedCollection.title}" com ${curatedCollection.tracks.length} faixas selecionadas e prontas para tocar.`;
          } else if (playerActions.length > 0) {
            reply = 'Ação aplicada no player.';
          } else {
            reply =
              'Não consegui concluir o pedido agora. Tente reformular com o nome do artista, álbum ou clima desejado.';
          }
        }

        return {
          reply,
          interactionId: interaction.id,
          curatedCollection,
          playerActions,
          sources: Array.from(sourcesByUrl.values()).slice(0, 6),
        };
      } catch (err) {
        console.warn(
          `[MusicAI] Gemini fallback (${candidate.model}):`,
          err instanceof Error ? err.message : 'unavailable'
        );
      }
    }
  }

  // Tier 3: Resilient Direct Catalog & Intent Curation Engine (zero-error guarantee)
  const lowerMsg = message.toLowerCase();
  if (/\b(pausa|pause|parar|pare)\b/.test(lowerMsg)) {
    await executeTool('control_player', { action: 'pause' });
    return {
      reply: 'Reprodução pausada.',
      curatedCollection: null,
      playerActions,
      sources: [],
    };
  }
  if (/\b(pula|pular|próxima|proxima|avança|avanca)\b/.test(lowerMsg)) {
    await executeTool('control_player', { action: 'next' });
    return {
      reply: 'Avançando para a próxima faixa.',
      curatedCollection: null,
      playerActions,
      sources: [],
    };
  }
  if (/\b(volta|voltar|anterior)\b/.test(lowerMsg)) {
    await executeTool('control_player', { action: 'previous' });
    return {
      reply: 'Voltando para a faixa anterior.',
      curatedCollection: null,
      playerActions,
      sources: [],
    };
  }
  if (/\b(embaralha|embaralhar|aleatório|aleatorio|shuffle)\b/.test(lowerMsg)) {
    await executeTool('control_player', { action: 'shuffle_on' });
    return {
      reply: 'Modo aleatório ativado na fila atual.',
      curatedCollection: null,
      playerActions,
      sources: [],
    };
  }

  const { query, wantsAlbum } = extractMusicQueryFromPrompt(message);
  if (query) {
    if (wantsAlbum) {
      const albumResult = (await executeTool('get_album_full_tracks', {
        albumTitle: query,
      })) as {
        album?: { title?: string; artist?: string; releaseDate?: string } | null;
        tracks?: Array<{ sourcePlatform: string; sourceId: string }>;
      };
      if (albumResult.tracks && albumResult.tracks.length > 0) {
        await executeTool('publish_playlist_or_album', {
          kind: 'album',
          title: albumResult.album?.title || query,
          subtitle: `Álbum completo · ${albumResult.tracks.length} faixas`,
          artistFocus: albumResult.album?.artist || query,
          description: `Faixas oficiais na ordem original do álbum.`,
          autoplay: true,
          items: albumResult.tracks.map((t) => ({
            sourcePlatform: t.sourcePlatform,
            sourceId: t.sourceId,
          })),
        });
      }
    }

    if (!curatorState.collection) {
      const bundle = (await executeTool('get_artist_music_bundle', {
        artistName: query,
      })) as {
        artist?: { name?: string };
        localMatches?: Array<{ sourcePlatform: string; sourceId: string }>;
        youtubeTracks?: Array<{ sourcePlatform: string; sourceId: string }>;
      };

      const combined = [
        ...(bundle.localMatches || []),
        ...(bundle.youtubeTracks || []),
      ].slice(0, 18);

      if (combined.length > 0) {
        const artistLabel = bundle.artist?.name || query;
        await executeTool('publish_playlist_or_album', {
          kind: 'playlist',
          title: `Essenciais de ${artistLabel}`,
          subtitle: `Playlist organizada · ${combined.length} faixas`,
          artistFocus: artistLabel,
          description: `Seleção organizada reunindo as melhores músicas no YouTube e na biblioteca local.`,
          autoplay: true,
          items: combined.map((t, idx) => ({
            sourcePlatform: t.sourcePlatform,
            sourceId: t.sourceId,
            note:
              idx === 0
                ? 'Abertura'
                : idx < 4
                  ? 'Destaque principal'
                  : undefined,
          })),
        });
      } else {
        const catalogSearch = (await executeTool('search_music_catalogs', {
          query,
          limit: 18,
        })) as {
          localTracks?: Array<{ sourcePlatform: string; sourceId: string }>;
          youtubeTracks?: Array<{ sourcePlatform: string; sourceId: string }>;
        };
        const searchedItems = [
          ...(catalogSearch.localTracks || []),
          ...(catalogSearch.youtubeTracks || []),
        ].slice(0, 18);

        if (searchedItems.length > 0) {
          await executeTool('publish_playlist_or_album', {
            kind: 'playlist',
            title: `Seleção · ${query}`,
            subtitle: `Playlist organizada · ${searchedItems.length} faixas`,
            description: `Melhores músicas encontradas no YouTube e na biblioteca para "${query}".`,
            autoplay: true,
            items: searchedItems,
          });
        }
      }
    }
  }

  if (curatorState.collection) {
    return {
      reply: `Montei "${curatorState.collection.title}" com ${curatorState.collection.tracks.length} faixas prontas para tocar.`,
      curatedCollection: curatorState.collection,
      playerActions,
      sources: [],
    };
  }

  return {
    reply:
      'Não encontrei faixas correspondentes agora. Tente informar o nome de um artista, álbum ou estilo musical para eu montar uma lista na hora.',
    curatedCollection: null,
    playerActions,
    sources: [],
  };
}
