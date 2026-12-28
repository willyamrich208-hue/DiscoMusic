package com.melodify.app.data.model

import kotlinx.serialization.Serializable

@Serializable
enum class RepeatMode {
    OFF,
    ALL,
    ONE
}

@Serializable
enum class EqPreset(
    val label: String,
    val bassDb: Int,
    val midDb: Int,
    val trebleDb: Int
) {
    FLAT("Natural", 0, 0, 0),
    BASS("Grave Profundo", 6, -1, 1),
    VOCAL("Voz Cristalina", -2, 5, 3),
    NIGHT("Noturno", 3, 1, -2)
}

@Serializable
data class EqSettings(
    val preset: EqPreset = EqPreset.FLAT,
    val bassDb: Int = 0,
    val midDb: Int = 0,
    val trebleDb: Int = 0,
    val playbackRate: Float = 1.0f
)

@Serializable
data class LyricsSourceCheck(
    val source: String = "",
    val status: String = "",
    val detail: String = "",
    val matchedTitle: String? = null,
    val matchedArtist: String? = null,
    val url: String? = null,
    val hasSyncedTimestamps: Boolean = false,
    val confidence: Double? = null
)

@Serializable
data class LyricsValidationSummary(
    val titleMatch: Boolean = false,
    val artistMatch: Boolean = false,
    val versionMatch: Boolean = false,
    val durationCompatible: Boolean? = null,
    val officialStatus: String = "unconfirmed",
    val licenseStatus: String = "none",
    val reason: String = ""
)

@Serializable
data class LyricsResearchReport(
    val trackKey: String = "",
    val queryTitle: String = "",
    val queryArtist: String = "",
    val detectedVersion: String = "original",
    val phase: String = "researching",
    val chosenSource: String? = null,
    val hasSyncedLyrics: Boolean = false,
    val checkedAt: Long = 0L,
    val fromCache: Boolean = false,
    val checks: List<LyricsSourceCheck> = emptyList(),
    val validation: LyricsValidationSummary = LyricsValidationSummary()
)

@Serializable
data class MusicTrack(
    val id: String,
    val title: String,
    val artist: String,
    val album: String = "",
    val subtitle: String = "",
    val duration: Double = 0.0,
    val fileSize: Long = 0L,
    val format: String = "MP3",
    val coverUrl: String = "",
    val audioUrl: String = "",
    val isSaved: Boolean = false,
    val downloadedAt: Long = 0L,
    val playCount: Int = 0,
    val lastPlayedAt: Long? = null,
    val accentColor: String = "#EFF266",
    val sourceUrl: String? = null,
    val sourcePlatform: String? = null,
    val youtubeId: String? = null,
    val lyricsLrc: String? = null,
    val lyricsSource: String? = null,
    val isSyncingLyrics: Boolean = false,
    val isResearchingLyrics: Boolean = false,
    val lyricsResearch: LyricsResearchReport? = null
) {
    val isExternalPreview: Boolean get() = id.startsWith("youtube_")
    val hasSyncedLyrics: Boolean
        get() = !lyricsLrc.isNullOrBlank() && Regex("\\[\\d{1,2}:\\d{2}").containsMatchIn(lyricsLrc)
}

@Serializable
data class TracksResponse(
    val tracks: List<MusicTrack> = emptyList()
)

@Serializable
data class SingleTrackResponse(
    val track: MusicTrack? = null,
    val error: String? = null
)

@Serializable
data class TrackPatchRequest(
    val title: String? = null,
    val artist: String? = null,
    val album: String? = null,
    val isSaved: Boolean? = null,
    val lyricsLrc: String? = null,
    val recordPlay: Boolean? = null
)

@Serializable
data class ResearchLyricsRequest(
    val cancelPreviousTrackId: String? = null,
    val force: Boolean = false,
    val title: String? = null,
    val artist: String? = null,
    val album: String? = null,
    val duration: Double? = null
)

@Serializable
data class ResearchLyricsResponse(
    val status: String = "",
    val track: MusicTrack? = null,
    val lyricsLrc: String? = null,
    val synced: Boolean = false,
    val lyricsSource: String? = null,
    val research: LyricsResearchReport? = null,
    val message: String? = null
)

@Serializable
data class CancelResearchRequest(
    val trackId: String? = null
)

@Serializable
data class BasicOkResponse(
    val ok: Boolean = true,
    val cancelled: Int = 0
)

@Serializable
data class PlaylistTrackItem(
    val id: String,
    val sourcePlatform: String = "local",
    val sourceId: String,
    val title: String,
    val artist: String = "Artista",
    val album: String = "Coletânea",
    val duration: Double = 0.0,
    val coverUrl: String = "",
    val audioUrl: String = "",
    val permalink: String? = null
)

@Serializable
data class SavedPlaylistRecord(
    val id: String,
    val kind: String = "playlist",
    val title: String,
    val subtitle: String = "",
    val artistFocus: String? = null,
    val description: String = "",
    val coverUrl: String = "",
    val accentColor: String = "#EFF266",
    val tracks: List<PlaylistTrackItem> = emptyList(),
    val createdAt: Long = 0L,
    val updatedAt: Long = 0L
)

@Serializable
data class PlaylistsResponse(
    val playlists: List<SavedPlaylistRecord> = emptyList()
)

@Serializable
data class SinglePlaylistResponse(
    val playlist: SavedPlaylistRecord? = null,
    val error: String? = null
)

@Serializable
data class CreatePlaylistRequest(
    val kind: String = "playlist",
    val title: String,
    val subtitle: String = "",
    val description: String = "",
    val tracks: List<PlaylistTrackItem>
)

@Serializable
data class YouTubeTrackItem(
    val id: String,
    val title: String,
    val artist: String,
    val album: String = "YouTube Music",
    val channelTitle: String = "",
    val duration: Double = 0.0,
    val viewCount: Long = 0L,
    val likeCount: Long = 0L,
    val rank: Int = 0,
    val coverUrl: String = "",
    val streamUrl: String = "",
    val link: String = ""
) {
    fun toMusicTrack(baseUrl: String): MusicTrack {
        val cleanBase = baseUrl.trimEnd('/')
        val fullAudio = if (streamUrl.startsWith("/")) "$cleanBase$streamUrl" else streamUrl
        return MusicTrack(
            id = "youtube_$id",
            title = title,
            artist = artist,
            album = album,
            subtitle = "$artist · YouTube",
            duration = duration,
            format = "STREAM",
            coverUrl = coverUrl,
            audioUrl = fullAudio,
            accentColor = "#EFF266",
            sourceUrl = link,
            sourcePlatform = "youtube",
            youtubeId = id
        )
    }
}

@Serializable
data class YouTubePlaylistItem(
    val id: String,
    val title: String,
    val creatorName: String = "",
    val trackCount: Int = 0,
    val coverUrl: String = "",
    val link: String = ""
)

@Serializable
data class YouTubeAlbumItem(
    val id: String,
    val title: String,
    val artist: String = "",
    val coverUrl: String = "",
    val trackCount: Int = 0,
    val releaseDate: String = "",
    val link: String = ""
)

@Serializable
data class YouTubeExploreResult(
    val tracks: List<YouTubeTrackItem> = emptyList(),
    val playlists: List<YouTubePlaylistItem> = emptyList(),
    val albums: List<YouTubeAlbumItem> = emptyList(),
    val mode: String = "charts",
    val apiKeyConfigured: Boolean = false
)

@Serializable
data class YouTubeResolvedResult(
    val kind: String = "search",
    val title: String = "",
    val subtitle: String = "",
    val coverUrl: String = "",
    val tracks: List<YouTubeTrackItem> = emptyList(),
    val playlists: List<YouTubePlaylistItem> = emptyList(),
    val albums: List<YouTubeAlbumItem> = emptyList()
)

@Serializable
data class YouTubeStatus(
    val configured: Boolean = false
)

@Serializable
data class ImportYouTubeTrackRequest(
    val youtubeId: String,
    val title: String? = null,
    val artist: String? = null,
    val album: String? = null,
    val duration: Double? = null,
    val coverUrl: String? = null
)

@Serializable
data class ImportUrlRequest(
    val url: String,
    val title: String? = null,
    val artist: String? = null
)

data class LyricWord(
    val text: String,
    val startMs: Long,
    val endMs: Long
)

data class LyricLine(
    val id: String,
    val timeMs: Long?,
    val text: String,
    val words: List<LyricWord> = emptyList()
)
