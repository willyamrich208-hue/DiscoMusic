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
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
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
import com.melodify.app.data.model.YouTubeAlbumItem
import com.melodify.app.data.model.YouTubePlaylistItem
import com.melodify.app.data.model.YouTubeResolvedResult
import com.melodify.app.data.model.YouTubeTrackItem
import com.melodify.app.ui.components.CoverImage
import com.melodify.app.ui.components.formatDurationSec
import com.melodify.app.ui.theme.MelodifyColors

@Composable
fun DiscoverScreen(
    apiBaseUrl: String,
    tracks: List<YouTubeTrackItem>,
    playlists: List<YouTubePlaylistItem>,
    albums: List<YouTubeAlbumItem>,
    resolvedResult: YouTubeResolvedResult?,
    isLoading: Boolean,
    isResolving: Boolean,
    isImporting: Boolean,
    onRefresh: () -> Unit,
    onResolveInput: (String) -> Unit,
    onClearResolved: () -> Unit,
    onPlayYoutubeTrack: (YouTubeTrackItem, List<YouTubeTrackItem>) -> Unit,
    onPullYoutubeTrack: (YouTubeTrackItem) -> Unit,
    onOpenImportUrl: () -> Unit
) {
    var linkInput by remember { mutableStateOf("") }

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
            Column {
                Text("Discover", style = MaterialTheme.typography.displaySmall)
                Text(
                    text = "YouTube em alta, álbuns e links",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MelodifyColors.TextSecondary
                )
            }
            Row {
                IconButton(onClick = onOpenImportUrl) {
                    Icon(MelodifyIcons.AddLink, contentDescription = "Importar URL")
                }
                IconButton(onClick = onRefresh) {
                    Icon(Icons.Rounded.Refresh, contentDescription = "Atualizar", tint = MelodifyColors.TextSecondary)
                }
            }
        }

        Spacer(Modifier.height(12.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            OutlinedTextField(
                value = linkInput,
                onValueChange = { linkInput = it },
                placeholder = { Text("Cole um link ou pesquise...") },
                leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.weight(1f)
            )
            Button(
                enabled = linkInput.isNotBlank() && !isResolving,
                onClick = { onResolveInput(linkInput) },
                shape = RoundedCornerShape(14.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = MelodifyColors.ElectricLime,
                    contentColor = Color.Black
                ),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 16.dp)
            ) {
                if (isResolving) {
                    CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = Color.Black)
                } else {
                    Text("Resolver", fontWeight = FontWeight.SemiBold)
                }
            }
        }

        Spacer(Modifier.height(14.dp))

        when {
            isLoading && tracks.isEmpty() -> {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = MelodifyColors.ElectricLime)
                }
            }

            else -> {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    contentPadding = PaddingValues(bottom = 24.dp)
                ) {
                    if (resolvedResult != null && resolvedResult.tracks.isNotEmpty()) {
                        item {
                            Surface(
                                color = MelodifyColors.SurfaceCard,
                                shape = RoundedCornerShape(16.dp),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(modifier = Modifier.padding(14.dp)) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = resolvedResult.title.ifBlank { "Resultado" },
                                                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                                                color = MelodifyColors.ElectricLime,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                            if (resolvedResult.subtitle.isNotBlank()) {
                                                Text(
                                                    text = resolvedResult.subtitle,
                                                    style = MaterialTheme.typography.bodyMedium,
                                                    color = MelodifyColors.TextSecondary,
                                                    maxLines = 1
                                                )
                                            }
                                        }
                                        IconButton(onClick = onClearResolved) {
                                            Icon(Icons.Rounded.Close, contentDescription = "Limpar")
                                        }
                                    }
                                    Spacer(Modifier.height(8.dp))
                                    resolvedResult.tracks.forEach { item ->
                                        YouTubeTrackRow(
                                            apiBaseUrl = apiBaseUrl,
                                            item = item,
                                            isImporting = isImporting,
                                            onPlay = { onPlayYoutubeTrack(item, resolvedResult.tracks) },
                                            onPull = { onPullYoutubeTrack(item) }
                                        )
                                    }
                                }
                            }
                        }
                    }

                    if (albums.isNotEmpty()) {
                        item {
                            Text(
                                text = "Álbuns em destaque",
                                style = MaterialTheme.typography.titleLarge,
                                modifier = Modifier.padding(top = 4.dp, bottom = 6.dp)
                            )
                            LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                items(albums, key = { it.id }) { album ->
                                    Column(
                                        modifier = Modifier
                                            .width(136.dp)
                                            .clickable { onResolveInput(album.link.ifBlank { "${album.title} ${album.artist}" }) }
                                    ) {
                                        CoverImage(
                                            apiBaseUrl = apiBaseUrl,
                                            coverUrl = album.coverUrl,
                                            contentDescription = album.title,
                                            modifier = Modifier.size(136.dp),
                                            shape = RoundedCornerShape(14.dp)
                                        )
                                        Spacer(Modifier.height(6.dp))
                                        Text(
                                            text = album.title,
                                            style = MaterialTheme.typography.titleMedium,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        Text(
                                            text = album.artist,
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = MelodifyColors.TextSecondary,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                }
                            }
                        }
                    }

                    if (playlists.isNotEmpty()) {
                        item {
                            Text(
                                text = "Playlists",
                                style = MaterialTheme.typography.titleLarge,
                                modifier = Modifier.padding(top = 8.dp, bottom = 6.dp)
                            )
                            LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                items(playlists, key = { it.id }) { playlist ->
                                    Column(
                                        modifier = Modifier
                                            .width(152.dp)
                                            .clickable { onResolveInput(playlist.link.ifBlank { playlist.title }) }
                                    ) {
                                        CoverImage(
                                            apiBaseUrl = apiBaseUrl,
                                            coverUrl = playlist.coverUrl,
                                            contentDescription = playlist.title,
                                            modifier = Modifier
                                                .width(152.dp)
                                                .height(96.dp),
                                            shape = RoundedCornerShape(12.dp)
                                        )
                                        Spacer(Modifier.height(6.dp))
                                        Text(
                                            text = playlist.title,
                                            style = MaterialTheme.typography.titleMedium,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        Text(
                                            text = playlist.creatorName.ifBlank { "${playlist.trackCount} faixas" },
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = MelodifyColors.TextSecondary,
                                            maxLines = 1
                                        )
                                    }
                                }
                            }
                        }
                    }

                    item {
                        Text(
                            text = "Em alta",
                            style = MaterialTheme.typography.titleLarge,
                            modifier = Modifier.padding(top = 10.dp, bottom = 2.dp)
                        )
                    }

                    items(tracks, key = { it.id }) { item ->
                        YouTubeTrackRow(
                            apiBaseUrl = apiBaseUrl,
                            item = item,
                            isImporting = isImporting,
                            onPlay = { onPlayYoutubeTrack(item, tracks) },
                            onPull = { onPullYoutubeTrack(item) }
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun YouTubeTrackRow(
    apiBaseUrl: String,
    item: YouTubeTrackItem,
    isImporting: Boolean,
    onPlay: () -> Unit,
    onPull: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onPlay)
            .padding(vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        CoverImage(
            apiBaseUrl = apiBaseUrl,
            coverUrl = item.coverUrl,
            contentDescription = item.title,
            modifier = Modifier.size(50.dp),
            shape = RoundedCornerShape(10.dp)
        )
        Spacer(Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = item.title,
                style = MaterialTheme.typography.titleMedium,
                color = MelodifyColors.TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = buildString {
                    append(item.artist)
                    if (item.duration > 0.0) {
                        append(" · ")
                        append(formatDurationSec(item.duration))
                    }
                },
                style = MaterialTheme.typography.bodyMedium,
                color = MelodifyColors.TextSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        IconButton(onClick = onPlay) {
            Icon(Icons.Rounded.PlayArrow, contentDescription = "Reproduzir", tint = MelodifyColors.TextPrimary)
        }
        IconButton(enabled = !isImporting, onClick = onPull) {
            Icon(MelodifyIcons.Download, contentDescription = "Salvar", tint = MelodifyColors.ElectricLime)
        }
    }
}
