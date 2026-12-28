package com.melodify.app.playback

import android.content.ComponentName
import android.content.Context
import android.net.Uri
import android.os.Bundle
import androidx.core.content.ContextCompat
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import com.melodify.app.data.api.MelodifyApiFactory
import com.melodify.app.data.model.EqSettings
import com.melodify.app.data.model.MusicTrack
import com.melodify.app.data.model.RepeatMode
import com.melodify.app.data.store.MelodifyPreferences
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class PlaybackUiState(
    val queue: List<MusicTrack> = emptyList(),
    val activeTrackId: String = "",
    val isPlaying: Boolean = false,
    val isBuffering: Boolean = false,
    val positionMs: Long = 0L,
    val durationMs: Long = 0L,
    val shuffle: Boolean = false,
    val repeatMode: RepeatMode = RepeatMode.ALL,
    val eqSettings: EqSettings = EqSettings(),
    val errorMessage: String? = null
) {
    val activeTrack: MusicTrack?
        get() = queue.firstOrNull { it.id == activeTrackId } ?: queue.firstOrNull()
    val activeIndex: Int
        get() = queue.indexOfFirst { it.id == activeTrackId }.coerceAtLeast(0)
}

class PlaybackController(
    private val context: Context,
    private val preferences: MelodifyPreferences,
    private val getApiBaseUrl: () -> String,
    private val onTrackChangedForLyrics: (previousTrackId: String, nextTrack: MusicTrack) -> Unit,
    private val onTrackStartedPlaying: (track: MusicTrack) -> Unit
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var controllerFuture: ListenableFuture<MediaController>? = null
    private var controller: MediaController? = null
    private var tickerJob: Job? = null
    private var lastPersistedAt = 0L
    private var lastRecordedPlayTrackId = ""

    private val _state = MutableStateFlow(PlaybackUiState())
    val state: StateFlow<PlaybackUiState> = _state.asStateFlow()

    fun connect() {
        val token = SessionToken(context, ComponentName(context, MelodifyPlaybackService::class.java))
        val future = MediaController.Builder(context, token).buildAsync()
        controllerFuture = future
        future.addListener(
            {
                runCatching {
                    val mc = future.get()
                    controller = mc
                    attachListener(mc)
                    applyEqToService(_state.value.eqSettings)
                    mc.shuffleModeEnabled = _state.value.shuffle
                    mc.repeatMode = toMedia3Repeat(_state.value.repeatMode)
                    startTicker()
                }
            },
            ContextCompat.getMainExecutor(context)
        )
    }

    private fun attachListener(mc: MediaController) {
        mc.addListener(object : Player.Listener {
            override fun onIsPlayingChanged(isPlaying: Boolean) {
                _state.update { it.copy(isPlaying = isPlaying) }
                if (isPlaying) {
                    val track = _state.value.activeTrack
                    if (track != null && track.id != lastRecordedPlayTrackId) {
                        lastRecordedPlayTrackId = track.id
                        onTrackStartedPlaying(track)
                    }
                } else {
                    persistCurrentPosition()
                }
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
                _state.update {
                    it.copy(
                        isBuffering = playbackState == Player.STATE_BUFFERING,
                        durationMs = mc.duration.takeIf { d -> d > 0L } ?: it.durationMs
                    )
                }
            }

            override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
                val prevId = _state.value.activeTrackId
                val nextId = mediaItem?.mediaId ?: return
                val nextTrack = _state.value.queue.firstOrNull { it.id == nextId }
                _state.update {
                    it.copy(
                        activeTrackId = nextId,
                        positionMs = 0L,
                        durationMs = mc.duration.takeIf { d -> d > 0L }
                            ?: ((nextTrack?.duration ?: 0.0) * 1000).toLong(),
                        errorMessage = null
                    )
                }
                if (nextTrack != null && prevId != nextId) {
                    lastRecordedPlayTrackId = ""
                    onTrackChangedForLyrics(prevId, nextTrack)
                }
            }

            override fun onPlayerError(error: PlaybackException) {
                _state.update {
                    it.copy(
                        isPlaying = false,
                        isBuffering = false,
                        errorMessage = "Não foi possível reproduzir esta faixa."
                    )
                }
            }
        })
    }

    private fun startTicker() {
        tickerJob?.cancel()
        tickerJob = scope.launch {
            while (true) {
                val mc = controller
                if (mc != null && mc.mediaItemCount > 0) {
                    val pos = mc.currentPosition.coerceAtLeast(0L)
                    val dur = mc.duration.takeIf { it > 0L } ?: _state.value.durationMs
                    _state.update { it.copy(positionMs = pos, durationMs = dur) }
                    val now = System.currentTimeMillis()
                    if (mc.isPlaying && now - lastPersistedAt > 2500L) {
                        lastPersistedAt = now
                        persistCurrentPosition()
                    }
                }
                delay(250L)
            }
        }
    }

    fun applyInitialPreferences(shuffle: Boolean, repeatMode: RepeatMode, eq: EqSettings) {
        _state.update { it.copy(shuffle = shuffle, repeatMode = repeatMode, eqSettings = eq) }
        controller?.shuffleModeEnabled = shuffle
        controller?.repeatMode = toMedia3Repeat(repeatMode)
        applyEqToService(eq)
    }

    fun setQueueAndPlay(
        tracks: List<MusicTrack>,
        startTrackId: String,
        autoPlay: Boolean = true,
        restorePositionMs: Long = 0L
    ) {
        if (tracks.isEmpty()) return
        val baseUrl = getApiBaseUrl()
        val prevId = _state.value.activeTrackId
        val startIndex = tracks.indexOfFirst { it.id == startTrackId }.coerceAtLeast(0)
        val chosen = tracks[startIndex]

        _state.update {
            it.copy(
                queue = tracks,
                activeTrackId = chosen.id,
                positionMs = restorePositionMs,
                durationMs = (chosen.duration * 1000).toLong(),
                errorMessage = null
            )
        }

        val mc = controller
        if (mc != null) {
            val items = tracks.map { it.toMediaItem(baseUrl) }
            mc.setMediaItems(items, startIndex, restorePositionMs.coerceAtLeast(0L))
            mc.prepare()
            mc.playWhenReady = autoPlay
        }

        if (prevId != chosen.id) {
            onTrackChangedForLyrics(prevId, chosen)
        }
    }

    fun updateTrackInQueue(updated: MusicTrack) {
        _state.update { st ->
            st.copy(queue = st.queue.map { if (it.id == updated.id) updated else it })
        }
    }

    fun togglePlayPause() {
        val mc = controller ?: return
        if (mc.isPlaying) {
            mc.pause()
        } else {
            if (mc.playbackState == Player.STATE_ENDED) {
                mc.seekTo(0L)
            }
            mc.play()
        }
    }

    fun skipNext() {
        controller?.seekToNextMediaItem()
    }

    fun skipPrevious() {
        val mc = controller ?: return
        if (mc.currentPosition > 3000L) {
            mc.seekTo(0L)
        } else {
            mc.seekToPreviousMediaItem()
        }
    }

    fun seekTo(positionMs: Long) {
        val clamped = positionMs.coerceAtLeast(0L)
        controller?.seekTo(clamped)
        _state.update { it.copy(positionMs = clamped) }
        persistCurrentPosition()
    }

    fun toggleShuffle() {
        val next = !_state.value.shuffle
        _state.update { it.copy(shuffle = next) }
        controller?.shuffleModeEnabled = next
        scope.launch { preferences.setShuffle(next) }
    }

    fun cycleRepeatMode() {
        val next = when (_state.value.repeatMode) {
            RepeatMode.ALL -> RepeatMode.ONE
            RepeatMode.ONE -> RepeatMode.OFF
            RepeatMode.OFF -> RepeatMode.ALL
        }
        _state.update { it.copy(repeatMode = next) }
        controller?.repeatMode = toMedia3Repeat(next)
        scope.launch { preferences.setRepeatMode(next) }
    }

    fun updateEq(eq: EqSettings) {
        _state.update { it.copy(eqSettings = eq) }
        applyEqToService(eq)
        scope.launch { preferences.setEqSettings(eq) }
    }

    fun clearError() {
        _state.update { it.copy(errorMessage = null) }
    }

    private fun applyEqToService(eq: EqSettings) {
        val mc = controller ?: return
        val args = Bundle().apply {
            putInt(MelodifyPlaybackService.EXTRA_BASS_DB, eq.bassDb)
            putInt(MelodifyPlaybackService.EXTRA_MID_DB, eq.midDb)
            putInt(MelodifyPlaybackService.EXTRA_TREBLE_DB, eq.trebleDb)
            putFloat(MelodifyPlaybackService.EXTRA_PLAYBACK_RATE, eq.playbackRate)
        }
        mc.sendCustomCommand(SessionCommand(MelodifyPlaybackService.ACTION_APPLY_EQ, Bundle.EMPTY), args)
    }

    private fun persistCurrentPosition() {
        val st = _state.value
        if (st.activeTrackId.isNotBlank()) {
            scope.launch { preferences.saveLastPlayback(st.activeTrackId, st.positionMs) }
        }
    }

    private fun toMedia3Repeat(mode: RepeatMode): Int = when (mode) {
        RepeatMode.OFF -> Player.REPEAT_MODE_OFF
        RepeatMode.ALL -> Player.REPEAT_MODE_ALL
        RepeatMode.ONE -> Player.REPEAT_MODE_ONE
    }

    private fun MusicTrack.toMediaItem(baseUrl: String): MediaItem {
        val fullAudio = MelodifyApiFactory.absoluteMediaUrl(baseUrl, audioUrl)
        val fullCover = MelodifyApiFactory.absoluteMediaUrl(baseUrl, coverUrl)
        val metadata = MediaMetadata.Builder()
            .setTitle(title)
            .setArtist(artist)
            .setAlbumTitle(album.ifBlank { "Melodify" })
            .setArtworkUri(fullCover.takeIf { it.isNotBlank() }?.let(Uri::parse))
            .build()

        return MediaItem.Builder()
            .setMediaId(id)
            .setUri(fullAudio)
            .setMediaMetadata(metadata)
            .build()
    }

    fun release() {
        persistCurrentPosition()
        tickerJob?.cancel()
        controllerFuture?.let(MediaController::releaseFuture)
        controllerFuture = null
        controller = null
    }
}
