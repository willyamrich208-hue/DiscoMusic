package com.melodify.app.data.api

import com.jakewharton.retrofit2.converter.kotlinx.serialization.asConverterFactory
import com.melodify.app.data.model.BasicOkResponse
import com.melodify.app.data.model.CancelResearchRequest
import com.melodify.app.data.model.CreatePlaylistRequest
import com.melodify.app.data.model.ImportUrlRequest
import com.melodify.app.data.model.ImportYouTubeTrackRequest
import com.melodify.app.data.model.PlaylistsResponse
import com.melodify.app.data.model.ResearchLyricsRequest
import com.melodify.app.data.model.ResearchLyricsResponse
import com.melodify.app.data.model.SinglePlaylistResponse
import com.melodify.app.data.model.SingleTrackResponse
import com.melodify.app.data.model.TrackPatchRequest
import com.melodify.app.data.model.TracksResponse
import com.melodify.app.data.model.YouTubeExploreResult
import com.melodify.app.data.model.YouTubeResolvedResult
import com.melodify.app.data.model.YouTubeStatus
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.Retrofit
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query
import java.util.concurrent.TimeUnit

interface MelodifyApi {

    @GET("api/tracks")
    suspend fun getTracks(): TracksResponse

    @PATCH("api/tracks/{id}")
    suspend fun patchTrack(
        @Path("id") id: String,
        @Body body: TrackPatchRequest
    ): SingleTrackResponse

    @DELETE("api/tracks/{id}")
    suspend fun deleteTrack(@Path("id") id: String): BasicOkResponse

    @POST("api/tracks/import-url")
    suspend fun importTrackFromUrl(@Body body: ImportUrlRequest): SingleTrackResponse

    @POST("api/tracks/{id}/research-lyrics")
    suspend fun researchLyrics(
        @Path("id") id: String,
        @Body body: ResearchLyricsRequest
    ): ResearchLyricsResponse

    @POST("api/lyrics/research/cancel")
    suspend fun cancelLyricsResearch(@Body body: CancelResearchRequest): BasicOkResponse

    @GET("api/playlists")
    suspend fun getPlaylists(): PlaylistsResponse

    @POST("api/playlists")
    suspend fun createPlaylist(@Body body: CreatePlaylistRequest): SinglePlaylistResponse

    @DELETE("api/playlists/{id}")
    suspend fun deletePlaylist(@Path("id") id: String): BasicOkResponse

    @GET("api/youtube/status")
    suspend fun getYoutubeStatus(): YouTubeStatus

    @GET("api/youtube/explore")
    suspend fun getYoutubeExplore(
        @Query("q") query: String? = null,
        @Query("limit") limit: Int = 24
    ): YouTubeExploreResult

    @GET("api/youtube/resolve")
    suspend fun resolveYoutube(@Query("input") input: String): YouTubeResolvedResult

    @POST("api/youtube/import-track")
    suspend fun importYoutubeTrack(
        @Body body: ImportYouTubeTrackRequest
    ): SingleTrackResponse
}

object MelodifyApiFactory {
    val json = Json {
        ignoreUnknownKeys = true
        coerceInputValues = true
        isLenient = true
    }

    fun create(baseUrl: String): MelodifyApi {
        val normalized = baseUrl.trim().trimEnd('/').let { "$it/" }
        val logger = HttpLoggingInterceptor().apply {
            level = HttpLoggingInterceptor.Level.BASIC
        }
        val client = OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(45, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .addInterceptor(logger)
            .build()

        return Retrofit.Builder()
            .baseUrl(normalized)
            .client(client)
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(MelodifyApi::class.java)
    }

    fun absoluteMediaUrl(baseUrl: String, pathOrUrl: String): String {
        if (pathOrUrl.isBlank()) return ""
        if (pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")) {
            return pathOrUrl
        }
        val cleanBase = baseUrl.trim().trimEnd('/')
        val cleanPath = if (pathOrUrl.startsWith("/")) pathOrUrl else "/$pathOrUrl"
        return "$cleanBase$cleanPath"
    }
}
