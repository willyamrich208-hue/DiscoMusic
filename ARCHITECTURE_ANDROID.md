# Melodify Downloader — Arquitetura Android Nativa (Kotlin + Jetpack Compose + Media3)

Este documento registra a auditoria completa do backend web atual e define a arquitetura do aplicativo Android nativo em **`android-native/`**, completamente separado e independente da interface web (`src/`).

## 1. Auditoria do Projeto Atual

- **Versão web preservada (`/` e `src/`)**: React + Vite + Tailwind CSS + Express (`server.ts`). Continua funcionando normalmente e de forma independente.
- **Segurança de credenciais**: `GEMINI_API_KEY`, `YOUTUBE_API_KEY` e quaisquer segredos permanecem **exclusivamente no servidor Express (`server.ts`)**. O APK Android nativo **nunca** inclui chaves privadas.
- **Armazenamento no servidor**: `storage/tracks.json`, `storage/playlists.json`, `storage/audio/`, `storage/covers/`, `storage/lyrics_cache.json`.
- **Integrações reais preservadas no backend**:
  1. **Deezer** (sonda de metadados reais no pesquisador de letras).
  2. **Audius** (sonda de metadados reais no pesquisador de letras).
  3. **LRCLIB** (letras sincronizadas `.lrc` / simples com validação de título, artista, versão e duração).
  4. **YouTube** (API oficial via backend: charts, busca, resolução de URLs, playlists, streaming e importação).
  5. **Gemini** (Google Search Grounding, URL Context em fontes públicas autorizadas e fallback de transcrição/alinhamento temporal de voz).

## 2. Contratos de API Reutilizados pelo App Nativo

Base URL configurável na tela **Conta** (ou via `BuildConfig.DEFAULT_API_BASE_URL` no build):

| Método | Rota | Uso no App Nativo |
| --- | --- | --- |
| `GET` | `/api/tracks` | Lista biblioteca persistente |
| `GET` | `/api/tracks/:id/audio` | Streaming com suporte a HTTP Range (ExoPlayer) |
| `GET` | `/api/tracks/:id/cover` | Capa original (Coil) |
| `POST` | `/api/tracks/upload` | Upload de áudio bruto + `X-Track-Meta` |
| `POST` | `/api/tracks/import-url` | Importar áudio por link direto |
| `PATCH` | `/api/tracks/:id` | Atualizar título/artista/álbum, favoritas (`isSaved`), `recordPlay`, letras |
| `DELETE` | `/api/tracks/:id` | Remover música do servidor |
| `GET` | `/api/youtube/status` | Status da API oficial do YouTube |
| `GET` | `/api/youtube/explore` | Descoberta (charts, busca, playlists, álbuns) |
| `GET` | `/api/youtube/resolve` | Resolver link/busca do YouTube |
| `GET` | `/api/youtube/collections/:playlistId/tracks` | Faixas de playlist/álbum do YouTube |
| `GET` | `/api/youtube/tracks/:videoId/stream` | Streaming direto |
| `POST` | `/api/youtube/import-track` | Baixar faixa para a biblioteca do servidor |
| `POST` | `/api/tracks/:id/research-lyrics` | Pesquisador inteligente de letras (Deezer → Audius → LRCLIB → Gemini) |
| `POST` | `/api/lyrics/research/cancel` | Cancelar pesquisa ao trocar de faixa |
| `GET` | `/api/tracks/:id/lyrics-research` | Relatório de pesquisa e validação |
| `GET` | `/api/playlists` | Listar playlists salvas |
| `POST` | `/api/playlists` | Criar playlist |
| `PATCH` | `/api/playlists/:id` | Atualizar playlist |
| `DELETE` | `/api/playlists/:id` | Excluir playlist |
| `POST` | `/api/ai/music-assistant` | Curadoria musical por IA |

## 3. Arquitetura do Módulo `android-native/`

- **Zero WebView / Zero Chrome**: todas as telas usam **Kotlin + Jetpack Compose + Material 3**.
- **Áudio nativo**: **AndroidX Media3 (`ExoPlayer` + `MediaSessionService`)** em `playback/MelodifyPlaybackService.kt`:
  - Reprodução em segundo plano com serviço em primeiro plano (`foregroundServiceType="mediaPlayback"`).
  - Notificação de mídia nativa e controles de tela de bloqueio / fones Bluetooth.
  - Gerenciamento real de foco de áudio e interrupções (`setHandleAudioBecomingNoisy(true)`).
  - Equalizador nativo (`android.media.audiofx.Equalizer`) conectado ao `audioSessionId` do ExoPlayer.
- **Comportamentos Android nativos (sem resquícios de navegador)**:
  - Seleção e cópia nativas via `SelectionContainer` + `ClipboardManager` (sem menu de navegador nem pesquisa inesperada no Google).
  - Compartilhamento nativo via `Intent.ACTION_SEND`.
  - Menus de contexto nativos em `ModalBottomSheet` (editar, favoritar, copiar título/artista, compartilhar, ver letra, excluir).
  - Botão voltar nativo via `NavHost` / `BackHandler`.
  - Persistência local em **DataStore Preferences** (última faixa, posição exata, shuffle, repeat, EQ, velocidade, URL do backend).
- **Telas nativas implementadas**:
  - `HomeScreen` (pilhas verticais + capa com CD girando ao tocar)
  - `DiscoverScreen` (YouTube Explore + resolver link + puxar faixas)
  - `SearchScreen` (busca instantânea local + YouTube)
  - `LibraryScreen` (Músicas, Artistas, Álbuns, Playlists, Favoritas, Ouvidas recentemente, Mais escutadas)
  - `AccountScreen` (URL do backend, status YouTube, armazenamento, exportar/compartilhar catálogo, padrões de áudio)
  - `PlayerScreen` (carrossel 3D em perspectiva com gesto horizontal, fundo atmosférico pela cor da capa, cápsula inferior com progresso arrastável e ondas ao vivo, controles circulares translúcidos, faixa de letra sincronizada e **zero logo do Spotify**)
  - `LyricsStageScreen` (tela cheia pura de letras sincronizadas com destaque palavra por palavra e botão único de sair)
  - `QuickEqSheet`, `QueueSheet`, `TrackContextMenuSheet`

## 4. Como Compilar, Assinar e Testar o APK de Lançamento

> Observação: o ambiente de build web (Linux sem JDK/Android SDK) não executa Gradle nem gera `.apk`. Execute os passos abaixo em uma máquina com **Android Studio** (JDK 17 + Android SDK 35).

1. Abra a pasta `android-native/` no **Android Studio**.
2. Aguarde a sincronização do Gradle (ou gere o wrapper com `gradle wrapper`).
3. Configure a URL pública do backend em `local.properties` ou `gradle.properties`:
   ```properties
   MELODIFY_API_BASE_URL=https://sua-url-publicada.run.app
   ```
4. Crie uma chave de assinatura (fora do Git!) para o APK de lançamento:
   ```bash
   keytool -genkeypair -v -keystore melodify-release.jks \
     -keyalg RSA -keysize 2048 -validity 10000 -alias melodify
   ```
5. Defina as variáveis de ambiente (ou `keystore.properties` não versionado):
   ```bash
   export MELODIFY_KEYSTORE_FILE=/caminho/melodify-release.jks
   export MELODIFY_KEYSTORE_PASSWORD=...
   export MELODIFY_KEY_ALIAS=melodify
   export MELODIFY_KEY_PASSWORD=...
   ```
6. Compile e valide o APK assinado:
   ```bash
   cd android-native
   ./gradlew testDebugUnitTest assembleRelease
   ```
   O APK assinado será gerado em:
   `android-native/app/build/outputs/apk/release/app-release.apk`
7. Instale no dispositivo real e teste:
   ```bash
   adb install -r app/build/outputs/apk/release/app-release.apk
   ```
   Verifique reprodução em segundo plano, tela de bloqueio, Bluetooth, equalizador, botão voltar, cópia/compartilhamento nativo, persistência após fechar o app e sincronização de letras.
