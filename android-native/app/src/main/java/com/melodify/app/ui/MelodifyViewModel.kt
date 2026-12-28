package com.melodify.app.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.melodify.app.MelodifyApplication
import com.melodify.app.data.model.CancelResearchRequest
import com.melodify.app.data.model.CreatePlaylistRequest
import com.melodify.app.data.model.EqSettings
import com.melodify.app.data.model.ImportUrlRequest
import com.melodify.app.data.model.ImportYouTubeTrackRequest
import com.melodify.app.data.model.LyricsResearchReport
import com.melodify.app.data.model.MusicTrack
import com.melodify.app.data.model.PlaylistTrackItem
import com.melodify.app.data.model.ResearchLyricsRequest
import com.melodify.app.data.model.SavedPlaylistRecord
import com.melodify.app.data.model.TrackPatchRequest
import com.melodify.app.data.model.YouTubeAlbumItem
import com.melodify.app.data.model.YouTubePlaylistItem
import com.melodify.app.data.model.YouTubeResolvedResult
import com.melodify.app.data.model.YouTubeTrackItem
import com.melodify.app.playback.PlaybackUiState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class MelodifyUiState(
    val apiBaseUrl: String = "",
    val tracks: List<MusicTrack> = emptyList(),
    val playlists: List<SavedPlaylistRecord> = emptyList(),
    val discoverTracks: List<YouTubeTrackItem> = emptyList(),
    val discoverPlaylists: List<YouTubePlaylistItem> = emptyList(),
    val discoverAlbums: List<YouTubeAlbumItem> = emptyList(),
    val searchQuery: String = "",
    val searchYoutubeTracks: List<YouTubeTrackItem> = emptyList(),
    val resolvedResult: YouTubeResolvedResult? = null,
    val youtubeConfigured: Boolean = false,
    val isLoadingLibrary: Boolean = false,
    val isLoadingDiscover: Boolean = false,
    val isSearching: Boolean = false,
    val isResolvingLink: Boolean = false,
    val isImportingTrack: Boolean = false,
    val activeLyricsResearchTrackId: String? = null,
    val latestLyricsReport: LyricsResearchReport? = null,
    val statusMessage: String? = null,
    val errorMessage: String? = null
) {
    val savedTracks: List<MusicTrack>
        get() = tracks.filter { !it.isExternalPreview }

    val favoriteTracks: List<MusicTrack>
        get() = tracks.filter { it.isSaved }

    val recentTracks: List<MusicTrack>
        get() = tracks
            .filter { (it.lastPlayedAt ?: 0L) > 0L }
            .sortedByDescending { it.lastPlayedAt ?: 0L }

    val mostPlayedTracks: List<MusicTrack>
        get() = tracks
            .filter { it.playCount > 0 }
            .sortedByDescending { it.playCount }

    val localSearchMatches: List<MusicTrack>
        get() {
            val q = searchQuery.trim().lowercase()
            if (q.isEmpty()) return emptyList()
            return tracks.filter {
                it.title.lowercase().contains(q) ||
                    it.artist.lowercase().contains(q) ||
                    it.album.lowercase().contains(q)
            }
        }
}

class MelodifyViewModel(application: Application) : AndroidViewModel(application) {

    private val app = application as MelodifyApplication
    val playbackController = app.playbackController
    val playbackState: StateFlow<PlaybackUiState> = playbackController.state

    private val _uiState = MutableStateFlow(MelodifyUiState(apiBaseUrl = app.getApiBaseUrl()))
    val uiState: StateFlow<MelodifyUiState> = _uiState.asStateFlow()

    private var searchJob: Job? = null
    private var lyricsResearchJob: Job? = null
    private var lastRestored = false

    init {
        app.onLyricsResearchRequested = { prevId, nextId ->
            val nextTrack = playbackState.value.queue.firstOrNull { it.id == nextId }
                ?: _uiState.value.tracks.firstOrNull { it.id == nextId }
            if (nextTrack != null) {
                researchLyricsForTrack(nextTrack, cancelPreviousId = prevId)
            }
        }
        app.onTrackStartedPlaying = { trackId ->
            recordPlay(trackId)
        }
        refreshAll()
        loadDiscover()
    }

    fun refreshAll() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingLibrary = true, errorMessage = null) }
            try {
                val api = app.getApi()
                val tracksRes = api.getTracks()
                val playlistsRes = runCatching { api.getPlaylists() }.getOrNull()
                val ytStatus = runCatching { api.getYoutubeStatus() }.getOrNull()

                _uiState.update {
                    it.copy(
                        tracks = tracksRes.tracks,
                        playlists = playlistsRes?.playlists ?: it.playlists,
                        youtubeConfigured = ytStatus?.configured ?: it.youtubeConfigured,
                        isLoadingLibrary = false
                    )
                }

                // Restore last track & exact position once on cold start without auto-playing
                if (!lastRestored && tracksRes.tracks.isNotEmpty() && playbackState.value.queue.isEmpty()) {
                    lastRestored = true
                    val prefs = app.preferences.preferencesFlow.first()
                    val startTrack = tracksRes.tracks.firstOrNull { it.id == prefs.lastTrackId }
                        ?: tracksRes.tracks.first()
                    val restorePos = if (startTrack.id == prefs.lastTrackId) prefs.lastPositionMs else 0L
                    playbackController.setQueueAndPlay(
                        tracks = tracksRes.tracks,
                        startTrackId = startTrack.id,
                        autoPlay = false,
                        restorePositionMs = restorePos
                    )
                }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        isLoadingLibrary = false,
                        errorMessage = "Sem conexão com o backend (${e.localizedMessage ?: "erro de rede"})."
                    )
                }
            }
        }
    }

    fun loadDiscover(query: String? = null) {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingDiscover = true) }
            try {
                val result = app.getApi().getYoutubeExplore(query = query, limit = 24)
                _uiState.update {
                    it.copy(
                        discoverTracks = result.tracks,
                        discoverPlaylists = result.playlists,
                        discoverAlbums = result.albums,
                        youtubeConfigured = result.apiKeyConfigured || it.youtubeConfigured,
                        isLoadingDiscover = false
                    )
                }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        isLoadingDiscover = false,
                        errorMessage = "Não foi possível carregar o Discover."
                    )
                }
            }
        }
    }

    fun updateSearchQuery(query: String) {
        _uiState.update { it.copy(searchQuery = query) }
        searchJob?.cancel()
        val trimmed = query.trim()
        if (trimmed.length < 2) {
            _uiState.update { it.copy(searchYoutubeTracks = emptyList(), isSearching = false) }
            return
        }
        searchJob = viewModelScope.launch {
            delay(380L)
            _uiState.update { it.copy(isSearching = true) }
            try {
                val res = app.getApi().getYoutubeExplore(query = trimmed, limit = 16)
                _uiState.update {
                    it.copy(
                        searchYoutubeTracks = res.tracks,
                        isSearching = false
                    )
                }
            } catch (_: CancellationException) {
                // Debounced cancellation
            } catch (_: Exception) {
                _uiState.update { it.copy(isSearching = false) }
            }
        }
    }

    fun resolveYoutubeInput(input: String) {
        val trimmed = input.trim()
        if (trimmed.isBlank()) return
        viewModelScope.launch {
            _uiState.update { it.copy(isResolvingLink = true, errorMessage = null) }
            try {
                val result = app.getApi().resolveYoutube(trimmed)
                _uiState.update {
                    it.copy(
                        resolvedResult = result,
                        isResolvingLink = false,
                        statusMessage = "Link resolvido: ${result.title.ifBlank { trimmed }}"
                    )
                }
            } catch (_: Exception) {
                _uiState.update {
                    it.copy(
                        isResolvingLink = false,
                        errorMessage = "Não foi possível resolver esse link ou busca."
                    )
                }
            }
        }
    }

    fun clearResolvedResult() {
        _uiState.update { it.copy(resolvedResult = null) }
    }

    fun playTrack(track: MusicTrack, customQueue: List<MusicTrack>? = null) {
        val queue = customQueue?.takeIf { it.isNotEmpty() }
            ?: _uiState.value.tracks.ifEmpty { listOf(track) }
        playbackController.setQueueAndPlay(
            tracks = queue,
            startTrackId = track.id,
            autoPlay = true,
            restorePositionMs = 0L
        )
    }

    fun playYoutubeTrack(item: YouTubeTrackItem, list: List<YouTubeTrackItem>) {
        val baseUrl = app.getApiBaseUrl()
        val mapped = list.map { it.toMusicTrack(baseUrl) }
        val chosen = item.toMusicTrack(baseUrl)
        playbackController.setQueueAndPlay(
            tracks = mapped.ifEmpty { listOf(chosen) },
            startTrackId = chosen.id,
            autoPlay = true,
            restorePositionMs = 0L
        )
    }

    fun pullYoutubeTrack(item: YouTubeTrackItem) {
        viewModelScope.launch {
            _uiState.update { it.copy(isImportingTrack = true, errorMessage = null) }
            try {
                val res = app.getApi().importYoutubeTrack(
                    ImportYouTubeTrackRequest(
                        youtubeId = item.id,
                        title = item.title,
                        artist = item.artist,
                        album = item.album,
                        duration = item.duration,
                        coverUrl = item.coverUrl
                    )
                )
                val added = res.track
                if (added != null) {
                    _uiState.update { st ->
                        val merged = (listOf(added) + st.tracks.filterNot { it.id == added.id })
                        st.copy(
                            tracks = merged,
                            isImportingTrack = false,
                            statusMessage = "Salva na biblioteca: ${added.title}"
                        )
                    }
                    playTrack(added)
                } else {
                    _uiState.update {
                        it.copy(
                            isImportingTrack = false,
                            errorMessage = res.error ?: "Falha ao salvar faixa."
                        )
                    }
                }
            } catch (_: Exception) {
                _uiState.update {
                    it.copy(
                        isImportingTrack = false,
                        errorMessage = "Não foi possível puxar a faixa para o servidor."
                    )
                }
            }
        }
    }

    fun importFromUrl(url: String, title: String?, artist: String?) {
        val trimmed = url.trim()
        if (trimmed.isBlank()) return
        viewModelScope.launch {
            _uiState.update { it.copy(isImportingTrack = true, errorMessage = null) }
            try {
                val res = app.getApi().importTrackFromUrl(
                    ImportUrlRequest(
                        url = trimmed,
                        title = title?.trim()?.takeIf { it.isNotBlank() },
                        artist = artist?.trim()?.takeIf { it.isNotBlank() }
                    )
                )
                val added = res.track
                if (added != null) {
                    _uiState.update { st ->
                        st.copy(
                            tracks = listOf(added) + st.tracks.filterNot { it.id == added.id },
                            isImportingTrack = false,
                            statusMessage = "Importada: ${added.title}"
                        )
                    }
                } else {
                    _uiState.update {
                        it.copy(
                            isImportingTrack = false,
                            errorMessage = res.error ?: "Não foi possível importar a URL."
                        )
                    }
                }
            } catch (_: Exception) {
                _uiState.update {
                    it.copy(
                        isImportingTrack = false,
                        errorMessage = "Erro ao importar áudio pela URL."
                    )
                }
            }
        }
    }

    fun toggleFavorite(track: MusicTrack) {
        if (track.isExternalPreview) {
            _uiState.update { it.copy(statusMessage = "Puxe a faixa para a biblioteca para favoritar.") }
            return
        }
        val nextSaved = !track.isSaved
        viewModelScope.launch {
            try {
                val res = app.getApi().patchTrack(
                    track.id,
                    TrackPatchRequest(isSaved = nextSaved)
                )
                val updated = res.track ?: track.copy(isSaved = nextSaved)
                applyTrackUpdate(updated)
                _uiState.update {
                    it.copy(
                        statusMessage = if (nextSaved) "Adicionada às favoritas" else "Removida das favoritas"
                    )
                }
            } catch (_: Exception) {
                _uiState.update { it.copy(errorMessage = "Não foi possível atualizar favorita.") }
            }
        }
    }

    fun editTrack(track: MusicTrack, title: String, artist: String, album: String) {
        if (track.isExternalPreview) return
        viewModelScope.launch {
            try {
                val res = app.getApi().patchTrack(
                    track.id,
                    TrackPatchRequest(
                        title = title.trim(),
                        artist = artist.trim(),
                        album = album.trim()
                    )
                )
                val updated = res.track ?: track.copy(title = title.trim(), artist = artist.trim(), album = album.trim())
                applyTrackUpdate(updated)
                _uiState.update { it.copy(statusMessage = "Informações atualizadas") }
            } catch (_: Exception) {
                _uiState.update { it.copy(errorMessage = "Falha ao salvar alterações.") }
            }
        }
    }

    fun deleteTrack(track: MusicTrack) {
        if (track.isExternalPreview) return
        viewModelScope.launch {
            try {
                app.getApi().deleteTrack(track.id)
                _uiState.update { st ->
                    st.copy(
                        tracks = st.tracks.filterNot { it.id == track.id },
                        statusMessage = "Faixa removida da biblioteca"
                    )
                }
            } catch (_: Exception) {
                _uiState.update { it.copy(errorMessage = "Não foi possível excluir a faixa.") }
            }
        }
    }

    fun createPlaylist(title: String, description: String, seedTrack: MusicTrack? = null) {
        val cleanTitle = title.trim()
        if (cleanTitle.isBlank()) return
        viewModelScope.launch {
            try {
                val items = if (seedTrack != null) {
                    listOf(
                        PlaylistTrackItem(
                            id = seedTrack.id,
                            sourcePlatform = seedTrack.sourcePlatform ?: "local",
                            sourceId = seedTrack.youtubeId ?: seedTrack.id,
                            title = seedTrack.title,
                            artist = seedTrack.artist,
                            album = seedTrack.album.ifBlank { "Coletânea" },
                            duration = seedTrack.duration,
                            coverUrl = seedTrack.coverUrl,
                            audioUrl = seedTrack.audioUrl,
                            permalink = seedTrack.sourceUrl
                        )
                    )
                } else {
                    emptyList()
                }
                val res = app.getApi().createPlaylist(
                    CreatePlaylistRequest(
                        title = cleanTitle,
                        description = description.trim(),
                        tracks = items
                    )
                )
                val created = res.playlist
                if (created != null) {
                    _uiState.update { st ->
                        st.copy(
                            playlists = listOf(created) + st.playlists,
                            statusMessage = "Playlist criada: ${created.title}"
                        )
                    }
                }
            } catch (_: Exception) {
                _uiState.update { it.copy(errorMessage = "Não foi possível criar a playlist.") }
            }
        }
    }

    fun deletePlaylist(playlist: SavedPlaylistRecord) {
        viewModelScope.launch {
            try {
                app.getApi().deletePlaylist(playlist.id)
                _uiState.update { st ->
                    st.copy(
                        playlists = st.playlists.filterNot { it.id == playlist.id },
                        statusMessage = "Playlist removida"
                    )
                }
            } catch (_: Exception) {
                _uiState.update { it.copy(errorMessage = "Não foi possível excluir a playlist.") }
            }
        }
    }

    fun researchLyricsForTrack(
        track: MusicTrack,
        cancelPreviousId: String? = null,
        force: Boolean = false
    ) {
        if (!force && track.hasSyncedLyrics) return
        val previous = cancelPreviousId ?: _uiState.value.activeLyricsResearchTrackId
        lyricsResearchJob?.cancel()

        lyricsResearchJob = viewModelScope.launch {
            if (!previous.isNullOrBlank() && previous != track.id) {
                runCatching { app.getApi().cancelLyricsResearch(CancelResearchRequest(previous)) }
            }

            _uiState.update { it.copy(activeLyricsResearchTrackId = track.id) }
            try {
                val res = app.getApi().researchLyrics(
                    id = track.id,
                    body = ResearchLyricsRequest(
                        cancelPreviousTrackId = previous?.takeIf { it != track.id },
                        force = force,
                        title = track.title,
                        artist = track.artist,
                        album = track.album.takeIf { it.isNotBlank() },
                        duration = track.duration.takeIf { it > 0.0 }
                    )
                )
                val updatedTrack = res.track ?: track.copy(
                    lyricsLrc = res.lyricsLrc ?: track.lyricsLrc,
                    lyricsSource = res.lyricsSource ?: track.lyricsSource,
                    lyricsResearch = res.research ?: track.lyricsResearch
                )
                applyTrackUpdate(updatedTrack)
                _uiState.update {
                    it.copy(
                        activeLyricsResearchTrackId = null,
                        latestLyricsReport = res.research
                    )
                }
            } catch (_: CancellationException) {
                // Cancelled because user switched track
            } catch (_: Exception) {
                _uiState.update { it.copy(activeLyricsResearchTrackId = null) }
            }
        }
    }

    fun updateApiBaseUrl(url: String) {
        viewModelScope.launch {
            val normalized = app.updateApiBaseUrl(url)
            app.preferences.setApiBaseUrl(normalized)
            _uiState.update {
                it.copy(
                    apiBaseUrl = normalized,
                    statusMessage = "Servidor atualizado. Reconectando..."
                )
            }
            refreshAll()
            loadDiscover()
        }
    }

    fun updateEq(eq: EqSettings) {
        playbackController.updateEq(eq)
    }

    fun showMessage(message: String) {
        _uiState.update { it.copy(statusMessage = message) }
    }

    fun clearStatusMessage() {
        _uiState.update { it.copy(statusMessage = null) }
    }

    fun clearErrorMessage() {
        _uiState.update { it.copy(errorMessage = null) }
        playbackController.clearError()
    }

    fun exportCatalogSummary(): String {
        val st = _uiState.value
        val lines = buildList {
            add("Melodify Downloader — Catálogo")
            add("Músicas salvas: ${st.savedTracks.size}")
            add("Favoritas: ${st.favoriteTracks.size}")
            add("Playlists: ${st.playlists.size}")
            add("")
            st.savedTracks.take(40).forEach { track ->
                add("• ${track.title} — ${track.artist}")
            }
        }
        return lines.joinToString("\n")
    }

    private fun recordPlay(trackId: String) {
        if (trackId.startsWith("youtube_")) return
        viewModelScope.launch {
            runCatching {
                val res = app.getApi().patchTrack(trackId, TrackPatchRequest(recordPlay = true))
                res.track?.let { applyTrackUpdate(it) }
            }
        }
    }

    private fun applyTrackUpdate(updated: MusicTrack) {
        playbackController.updateTrackInQueue(updated)
        _uiState.update { st ->
            st.copy(tracks = st.tracks.map { if (it.id == updated.id) updated else it })
        }
    }
}
