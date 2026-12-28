package com.melodify.app.ui.screens

import com.melodify.app.ui.theme.MelodifyIcons

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.melodify.app.data.model.MusicTrack
import com.melodify.app.data.model.SavedPlaylistRecord
import com.melodify.app.ui.components.CoverImage
import com.melodify.app.ui.components.TrackRow
import com.melodify.app.ui.theme.MelodifyColors

private enum class LibraryFilter(val label: String) {
    TRACKS("Músicas"),
    ARTISTS("Artistas"),
    ALBUMS("Álbuns"),
    PLAYLISTS("Playlists"),
    FAVORITES("Favoritas"),
    RECENT("Ouvidas recentemente"),
    MOST_PLAYED("Mais escutadas")
}

@Composable
fun LibraryScreen(
    apiBaseUrl: String,
    savedTracks: List<MusicTrack>,
    favoriteTracks: List<MusicTrack>,
    recentTracks: List<MusicTrack>,
    mostPlayedTracks: List<MusicTrack>,
    playlists: List<SavedPlaylistRecord>,
    activeTrackId: String,
    isPlaying: Boolean,
    isLoading: Boolean,
    onRefresh: () -> Unit,
    onPlayTrack: (MusicTrack, List<MusicTrack>) -> Unit,
    onToggleFavorite: (MusicTrack) -> Unit,
    onOpenMenu: (MusicTrack) -> Unit,
    onOpenCreatePlaylist: () -> Unit,
    onDeletePlaylist: (SavedPlaylistRecord) -> Unit
) {
    var selectedFilter by remember { mutableStateOf(LibraryFilter.TRACKS) }

    val groupedByArtist = remember(savedTracks) {
        savedTracks.groupBy { it.artist.ifBlank { "Artista desconhecido" } }
            .entries
            .sortedByDescending { it.value.size }
    }
    val groupedByAlbum = remember(savedTracks) {
        savedTracks.groupBy { it.album.ifBlank { "Singles" } }
            .entries
            .sortedByDescending { it.value.size }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp)
    ) {
        Spacer(Modifier.height(14.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("Biblioteca", style = MaterialTheme.typography.displaySmall)
            Row {
                IconButton(onClick = onOpenCreatePlaylist) {
                    Icon(Icons.Rounded.Add, contentDescription = "Nova playlist", tint = MelodifyColors.ElectricLime)
                }
                IconButton(onClick = onRefresh) {
                    Icon(Icons.Rounded.Refresh, contentDescription = "Atualizar", tint = MelodifyColors.TextSecondary)
                }
            }
        }

        Spacer(Modifier.height(10.dp))

        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            items(LibraryFilter.entries) { filter ->
                val selected = selectedFilter == filter
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = if (selected) MelodifyColors.ElectricLime else MelodifyColors.SurfaceCard,
                    modifier = Modifier.clickable { selectedFilter = filter }
                ) {
                    Text(
                        text = filter.label,
                        style = MaterialTheme.typography.labelLarge,
                        color = if (selected) Color.Black else MelodifyColors.TextSecondary,
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 9.dp)
                    )
                }
            }
        }

        Spacer(Modifier.height(14.dp))

        if (isLoading && savedTracks.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = MelodifyColors.ElectricLime)
            }
            return@Column
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(6.dp),
            contentPadding = PaddingValues(bottom = 24.dp)
        ) {
            when (selectedFilter) {
                LibraryFilter.TRACKS -> {
                    if (savedTracks.isEmpty()) {
                        item { EmptyLibraryNote("Nenhuma música salva ainda.") }
                    } else {
                        items(savedTracks, key = { it.id }) { track ->
                            TrackRow(
                                apiBaseUrl = apiBaseUrl,
                                track = track,
                                isActive = track.id == activeTrackId,
                                isPlaying = isPlaying,
                                onClick = { onPlayTrack(track, savedTracks) },
                                onMoreClick = { onOpenMenu(track) },
                                onFavoriteClick = { onToggleFavorite(track) }
                            )
                        }
                    }
                }

                LibraryFilter.FAVORITES -> {
                    if (favoriteTracks.isEmpty()) {
                        item { EmptyLibraryNote("Você ainda não favoritou nenhuma música.") }
                    } else {
                        items(favoriteTracks, key = { it.id }) { track ->
                            TrackRow(
                                apiBaseUrl = apiBaseUrl,
                                track = track,
                                isActive = track.id == activeTrackId,
                                isPlaying = isPlaying,
                                onClick = { onPlayTrack(track, favoriteTracks) },
                                onMoreClick = { onOpenMenu(track) },
                                onFavoriteClick = { onToggleFavorite(track) }
                            )
                        }
                    }
                }

                LibraryFilter.RECENT -> {
                    if (recentTracks.isEmpty()) {
                        item { EmptyLibraryNote("As músicas ouvidas aparecerão aqui.") }
                    } else {
                        items(recentTracks, key = { it.id }) { track ->
                            TrackRow(
                                apiBaseUrl = apiBaseUrl,
                                track = track,
                                isActive = track.id == activeTrackId,
                                isPlaying = isPlaying,
                                onClick = { onPlayTrack(track, recentTracks) },
                                onMoreClick = { onOpenMenu(track) },
                                onFavoriteClick = { onToggleFavorite(track) }
                            )
                        }
                    }
                }

                LibraryFilter.MOST_PLAYED -> {
                    if (mostPlayedTracks.isEmpty()) {
                        item { EmptyLibraryNote("Toque suas músicas para formar o ranking.") }
                    } else {
                        items(mostPlayedTracks, key = { it.id }) { track ->
                            TrackRow(
                                apiBaseUrl = apiBaseUrl,
                                track = track,
                                isActive = track.id == activeTrackId,
                                isPlaying = isPlaying,
                                onClick = { onPlayTrack(track, mostPlayedTracks) },
                                onMoreClick = { onOpenMenu(track) },
                                onFavoriteClick = { onToggleFavorite(track) }
                            )
                        }
                    }
                }

                LibraryFilter.ARTISTS -> {
                    if (groupedByArtist.isEmpty()) {
                        item { EmptyLibraryNote("Nenhum artista catalogado.") }
                    } else {
                        items(groupedByArtist, key = { it.key }) { (artist, artistTracks) ->
                            Surface(
                                color = MelodifyColors.SurfaceCard,
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { onPlayTrack(artistTracks.first(), artistTracks) }
                            ) {
                                Row(
                                    modifier = Modifier.padding(14.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.Person,
                                        contentDescription = null,
                                        tint = MelodifyColors.ElectricLime,
                                        modifier = Modifier.size(32.dp)
                                    )
                                    Spacer(Modifier.width(12.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(artist, style = MaterialTheme.typography.titleMedium, maxLines = 1)
                                        Text(
                                            text = "${artistTracks.size} músicas",
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = MelodifyColors.TextSecondary
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                LibraryFilter.ALBUMS -> {
                    if (groupedByAlbum.isEmpty()) {
                        item { EmptyLibraryNote("Nenhum álbum catalogado.") }
                    } else {
                        items(groupedByAlbum, key = { it.key }) { (album, albumTracks) ->
                            Surface(
                                color = MelodifyColors.SurfaceCard,
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { onPlayTrack(albumTracks.first(), albumTracks) }
                            ) {
                                Row(
                                    modifier = Modifier.padding(12.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    val cover = albumTracks.firstOrNull()?.coverUrl.orEmpty()
                                    if (cover.isNotBlank()) {
                                        CoverImage(
                                            apiBaseUrl = apiBaseUrl,
                                            coverUrl = cover,
                                            contentDescription = album,
                                            modifier = Modifier.size(48.dp),
                                            shape = RoundedCornerShape(10.dp)
                                        )
                                    } else {
                                        Icon(
                                            imageVector = MelodifyIcons.Album,
                                            contentDescription = null,
                                            tint = MelodifyColors.ElectricLime,
                                            modifier = Modifier.size(42.dp)
                                        )
                                    }
                                    Spacer(Modifier.width(12.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = album,
                                            style = MaterialTheme.typography.titleMedium,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        Text(
                                            text = "${albumTracks.firstOrNull()?.artist.orEmpty()} · ${albumTracks.size} faixas",
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = MelodifyColors.TextSecondary,
                                            maxLines = 1
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                LibraryFilter.PLAYLISTS -> {
                    if (playlists.isEmpty()) {
                        item { EmptyLibraryNote("Toque no + para criar sua primeira playlist.") }
                    } else {
                        items(playlists, key = { it.id }) { playlist ->
                            Surface(
                                color = MelodifyColors.SurfaceCard,
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        val first = playlist.tracks.firstOrNull() ?: return@clickable
                                        val mappedQueue = playlist.tracks.map { pt ->
                                            MusicTrack(
                                                id = pt.id,
                                                title = pt.title,
                                                artist = pt.artist,
                                                album = pt.album,
                                                duration = pt.duration,
                                                coverUrl = pt.coverUrl,
                                                audioUrl = pt.audioUrl,
                                                sourcePlatform = pt.sourcePlatform,
                                                sourceUrl = pt.permalink
                                            )
                                        }
                                        onPlayTrack(mappedQueue.first { it.id == first.id }, mappedQueue)
                                    }
                            ) {
                                Row(
                                    modifier = Modifier.padding(12.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Icon(
                                        imageVector = MelodifyIcons.QueueMusic,
                                        contentDescription = null,
                                        tint = MelodifyColors.ElectricLime,
                                        modifier = Modifier.size(34.dp)
                                    )
                                    Spacer(Modifier.width(12.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = playlist.title,
                                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                                            maxLines = 1
                                        )
                                        Text(
                                            text = "${playlist.tracks.size} músicas",
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = MelodifyColors.TextSecondary
                                        )
                                    }
                                    IconButton(onClick = { onDeletePlaylist(playlist) }) {
                                        Icon(
                                            imageVector = Icons.Rounded.Delete,
                                            contentDescription = "Excluir playlist",
                                            tint = MelodifyColors.TextTertiary
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun EmptyLibraryNote(message: String) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 48.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(text = message, color = MelodifyColors.TextSecondary)
    }
}
