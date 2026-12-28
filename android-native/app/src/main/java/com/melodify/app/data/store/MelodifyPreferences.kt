package com.melodify.app.data.store

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.floatPreferencesKey
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.melodify.app.BuildConfig
import com.melodify.app.data.model.EqPreset
import com.melodify.app.data.model.EqSettings
import com.melodify.app.data.model.RepeatMode
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.melodifyDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "melodify_native_prefs"
)

data class StoredAppPreferences(
    val apiBaseUrl: String = BuildConfig.DEFAULT_API_BASE_URL,
    val lastTrackId: String = "",
    val lastPositionMs: Long = 0L,
    val shuffle: Boolean = false,
    val repeatMode: RepeatMode = RepeatMode.ALL,
    val eqSettings: EqSettings = EqSettings()
)

class MelodifyPreferences(private val context: Context) {

    private object Keys {
        val API_BASE_URL = stringPreferencesKey("api_base_url")
        val LAST_TRACK_ID = stringPreferencesKey("last_track_id")
        val LAST_POSITION_MS = longPreferencesKey("last_position_ms")
        val SHUFFLE = booleanPreferencesKey("shuffle")
        val REPEAT_MODE = stringPreferencesKey("repeat_mode")
        val EQ_PRESET = stringPreferencesKey("eq_preset")
        val EQ_BASS = intPreferencesKey("eq_bass")
        val EQ_MID = intPreferencesKey("eq_mid")
        val EQ_TREBLE = intPreferencesKey("eq_treble")
        val PLAYBACK_RATE = floatPreferencesKey("playback_rate")
    }

    val preferencesFlow: Flow<StoredAppPreferences> = context.melodifyDataStore.data.map { prefs ->
        val repeat = runCatching {
            RepeatMode.valueOf(prefs[Keys.REPEAT_MODE] ?: RepeatMode.ALL.name)
        }.getOrDefault(RepeatMode.ALL)
        val preset = runCatching {
            EqPreset.valueOf(prefs[Keys.EQ_PRESET] ?: EqPreset.FLAT.name)
        }.getOrDefault(EqPreset.FLAT)

        StoredAppPreferences(
            apiBaseUrl = (prefs[Keys.API_BASE_URL] ?: BuildConfig.DEFAULT_API_BASE_URL)
                .trim()
                .trimEnd('/'),
            lastTrackId = prefs[Keys.LAST_TRACK_ID] ?: "",
            lastPositionMs = (prefs[Keys.LAST_POSITION_MS] ?: 0L).coerceAtLeast(0L),
            shuffle = prefs[Keys.SHUFFLE] ?: false,
            repeatMode = repeat,
            eqSettings = EqSettings(
                preset = preset,
                bassDb = prefs[Keys.EQ_BASS] ?: 0,
                midDb = prefs[Keys.EQ_MID] ?: 0,
                trebleDb = prefs[Keys.EQ_TREBLE] ?: 0,
                playbackRate = prefs[Keys.PLAYBACK_RATE] ?: 1.0f
            )
        )
    }

    suspend fun setApiBaseUrl(url: String) {
        val clean = url.trim().trimEnd('/')
        if (clean.isBlank()) return
        context.melodifyDataStore.edit { it[Keys.API_BASE_URL] = clean }
    }

    suspend fun saveLastPlayback(trackId: String, positionMs: Long) {
        context.melodifyDataStore.edit {
            it[Keys.LAST_TRACK_ID] = trackId
            it[Keys.LAST_POSITION_MS] = positionMs.coerceAtLeast(0L)
        }
    }

    suspend fun setShuffle(enabled: Boolean) {
        context.melodifyDataStore.edit { it[Keys.SHUFFLE] = enabled }
    }

    suspend fun setRepeatMode(mode: RepeatMode) {
        context.melodifyDataStore.edit { it[Keys.REPEAT_MODE] = mode.name }
    }

    suspend fun setEqSettings(eq: EqSettings) {
        context.melodifyDataStore.edit {
            it[Keys.EQ_PRESET] = eq.preset.name
            it[Keys.EQ_BASS] = eq.bassDb.coerceIn(-10, 10)
            it[Keys.EQ_MID] = eq.midDb.coerceIn(-10, 10)
            it[Keys.EQ_TREBLE] = eq.trebleDb.coerceIn(-10, 10)
            it[Keys.PLAYBACK_RATE] = eq.playbackRate.coerceIn(0.75f, 1.5f)
        }
    }
}
