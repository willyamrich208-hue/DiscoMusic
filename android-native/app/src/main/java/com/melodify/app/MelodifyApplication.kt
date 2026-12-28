package com.melodify.app

import android.app.Application
import com.melodify.app.data.api.MelodifyApi
import com.melodify.app.data.api.MelodifyApiFactory
import com.melodify.app.data.store.MelodifyPreferences
import com.melodify.app.playback.PlaybackController
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking

class MelodifyApplication : Application() {

    lateinit var preferences: MelodifyPreferences
        private set

    @Volatile
    private var currentBaseUrl: String = BuildConfig.DEFAULT_API_BASE_URL

    @Volatile
    private var cachedApi: MelodifyApi? = null

    lateinit var playbackController: PlaybackController
        private set

    var onLyricsResearchRequested: ((previousTrackId: String, nextTrackId: String) -> Unit)? = null
    var onTrackStartedPlaying: ((trackId: String) -> Unit)? = null

    override fun onCreate() {
        super.onCreate()
        preferences = MelodifyPreferences(this)

        val initialPrefs = runBlocking {
            runCatching { preferences.preferencesFlow.first() }.getOrNull()
        }
        currentBaseUrl = initialPrefs?.apiBaseUrl
            ?.takeIf { it.isNotBlank() }
            ?: BuildConfig.DEFAULT_API_BASE_URL

        playbackController = PlaybackController(
            context = this,
            preferences = preferences,
            getApiBaseUrl = { currentBaseUrl },
            onTrackChangedForLyrics = { prevId, nextTrack ->
                onLyricsResearchRequested?.invoke(prevId, nextTrack.id)
            },
            onTrackStartedPlaying = { track ->
                onTrackStartedPlaying?.invoke(track.id)
            }
        )

        if (initialPrefs != null) {
            playbackController.applyInitialPreferences(
                shuffle = initialPrefs.shuffle,
                repeatMode = initialPrefs.repeatMode,
                eq = initialPrefs.eqSettings
            )
        }
        playbackController.connect()
    }

    fun getApiBaseUrl(): String = currentBaseUrl

    fun getApi(): MelodifyApi {
        val existing = cachedApi
        if (existing != null) return existing
        return synchronized(this) {
            cachedApi ?: MelodifyApiFactory.create(currentBaseUrl).also { cachedApi = it }
        }
    }

    fun updateApiBaseUrl(newBaseUrl: String): String {
        val normalized = normalizeBaseUrl(newBaseUrl)
        synchronized(this) {
            currentBaseUrl = normalized
            cachedApi = MelodifyApiFactory.create(normalized)
        }
        return normalized
    }

    private fun normalizeBaseUrl(raw: String): String {
        val trimmed = raw.trim().trimEnd('/')
        if (trimmed.isBlank()) return BuildConfig.DEFAULT_API_BASE_URL
        return if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
            trimmed
        } else {
            "https://$trimmed"
        }
    }

    override fun onTerminate() {
        playbackController.release()
        super.onTerminate()
    }
}
