package com.melodify.app.playback

import android.app.PendingIntent
import android.content.Intent
import android.media.audiofx.Equalizer
import android.os.Bundle
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import com.melodify.app.MainActivity

/**
 * Native AndroidX Media3 Foreground Playback Service.
 * Handles:
 * - Background playback (independent of UI / screen off)
 * - Lockscreen controls & Android media notification
 * - Bluetooth headset play/pause/skip/seek buttons
 * - Audio focus interruptions (calls, notifications) & headset unplug pause
 * - Hardware 3-band EQ mapped to ExoPlayer's audioSessionId
 */
@OptIn(UnstableApi::class)
class MelodifyPlaybackService : MediaSessionService() {

    private var exoPlayer: ExoPlayer? = null
    private var mediaSession: MediaSession? = null
    private var equalizer: Equalizer? = null

    private var lastBassDb: Int = 0
    private var lastMidDb: Int = 0
    private var lastTrebleDb: Int = 0

    override fun onCreate() {
        super.onCreate()

        val audioAttributes = AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
            .build()

        val player = ExoPlayer.Builder(this)
            .setAudioAttributes(audioAttributes, true) // Real Android audio focus management
            .setHandleAudioBecomingNoisy(true) // Auto-pause on Bluetooth / headset unplug
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .build()

        player.addListener(object : Player.Listener {
            override fun onAudioSessionIdChanged(audioSessionId: Int) {
                attachEqualizer(audioSessionId)
            }
        })

        attachEqualizer(player.audioSessionId)

        val launchIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val sessionActivity = PendingIntent.getActivity(
            this,
            0,
            launchIntent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        val callback = object : MediaSession.Callback {
            override fun onConnect(
                session: MediaSession,
                controller: MediaSession.ControllerInfo
            ): MediaSession.ConnectionResult {
                val base = super.onConnect(session, controller)
                val sessionCommands = base.availableSessionCommands.buildUpon()
                    .add(SessionCommand(ACTION_APPLY_EQ, Bundle.EMPTY))
                    .build()
                return MediaSession.ConnectionResult.AcceptedResultBuilder(session)
                    .setAvailableSessionCommands(sessionCommands)
                    .setAvailablePlayerCommands(base.availablePlayerCommands)
                    .build()
            }

            override fun onCustomCommand(
                session: MediaSession,
                controller: MediaSession.ControllerInfo,
                customCommand: SessionCommand,
                args: Bundle
            ): ListenableFuture<SessionResult> {
                if (customCommand.customAction == ACTION_APPLY_EQ) {
                    lastBassDb = args.getInt(EXTRA_BASS_DB, 0)
                    lastMidDb = args.getInt(EXTRA_MID_DB, 0)
                    lastTrebleDb = args.getInt(EXTRA_TREBLE_DB, 0)
                    val rate = args.getFloat(EXTRA_PLAYBACK_RATE, 1.0f).coerceIn(0.75f, 1.5f)
                    player.playbackParameters = PlaybackParameters(rate)
                    applyEqualizerGains()
                    return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
                }
                return super.onCustomCommand(session, controller, customCommand, args)
            }
        }

        exoPlayer = player
        mediaSession = MediaSession.Builder(this, player)
            .setSessionActivity(sessionActivity)
            .setCallback(callback)
            .build()
    }

    private fun attachEqualizer(sessionId: Int) {
        if (sessionId == C.AUDIO_SESSION_ID_UNSET) return
        runCatching {
            equalizer?.release()
            equalizer = Equalizer(0, sessionId).apply {
                enabled = true
            }
            applyEqualizerGains()
        }
    }

    private fun applyEqualizerGains() {
        val eq = equalizer ?: return
        runCatching {
            val bands = eq.numberOfBands.toInt()
            val range = eq.bandLevelRange
            val minMb = range[0].toInt()
            val maxMb = range[1].toInt()
            for (band in 0 until bands) {
                val centerFreqHz = eq.getCenterFreq(band.toShort()) / 1000
                val targetDb = when {
                    centerFreqHz <= 250 -> lastBassDb
                    centerFreqHz <= 2500 -> lastMidDb
                    else -> lastTrebleDb
                }
                val millibels = (targetDb * 100).coerceIn(minMb, maxMb).toShort()
                eq.setBandLevel(band.toShort(), millibels)
            }
        }
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? {
        return mediaSession
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        val player = mediaSession?.player
        if (player == null || !player.playWhenReady || player.mediaItemCount == 0) {
            stopSelf()
        }
    }

    override fun onDestroy() {
        equalizer?.release()
        equalizer = null
        mediaSession?.run {
            player.release()
            release()
        }
        mediaSession = null
        exoPlayer = null
        super.onDestroy()
    }

    companion object {
        const val ACTION_APPLY_EQ = "com.melodify.app.action.APPLY_EQ"
        const val EXTRA_BASS_DB = "bass_db"
        const val EXTRA_MID_DB = "mid_db"
        const val EXTRA_TREBLE_DB = "treble_db"
        const val EXTRA_PLAYBACK_RATE = "playback_rate"
    }
}
