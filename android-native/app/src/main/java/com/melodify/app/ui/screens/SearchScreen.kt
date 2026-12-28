package com.melodify.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.melodify.app.data.model.MusicTrack
import com.melodify.app.data.model.YouTubeTrackItem
import com.melodify.app.ui.components.TrackRow
import com.melodify.app.ui.theme.MelodifyColors

@Composable
fun SearchScreen(
    apiBaseUrl: String,
    query: String,
    localMatches: List<MusicTrack>,
    youtubeMatches: List<YouTubeTrackItem>,
    activeTrackId: String,
    isPlaying: Boolean,
    isSearching: Boolean,
    onQueryChange: (String) -> Unit,
    onPlayLocal: (MusicTrack) -> Unit,
    onPlayYoutube: (YouTubeTrackItem) -> Unit,
    onPullYoutube: (YouTubeTrackItem) -> Unit,
    onOpenMenu: (MusicTrack) -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp)
    ) {
        Spacer(Modifier.height(14.dp))
        Text("Buscar", style = MaterialTheme.typography.displaySmall)
        Spacer(Modifier.height(12.dp))

        OutlinedTextField(
            value = query,
            onValueChange = onQueryChange,
            placeholder = { Text("Músicas, artistas ou álbuns") },
            leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
            trailingIcon = {
                if (query.isNotBlank()) {
                    IconButton(onClick = { onQueryChange("") }) {
                        Icon(Icons.Rounded.Close, contentDescription = "Limpar")
                    }
                }
            },
            singleLine = true,
            shape = RoundedCornerShape(14.dp),
            modifier = Modifier.fillMaxWidth()
        )

        Spacer(Modifier.height(14.dp))

        when {
            query.isBlank() -> {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    SelectionContainer {
                        Text(
                            text = "Digite o nome de uma música ou artista para buscar na biblioteca e no YouTube.",
                            style = MaterialTheme.typography.bodyLarge,
                            color = MelodifyColors.TextSecondary,
                            modifier = Modifier.padding(horizontal = 24.dp)
                        )
                    }
                }
            }

            isSearching && localMatches.isEmpty() && youtubeMatches.isEmpty() -> {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = MelodifyColors.ElectricLime)
                }
            }

            else -> {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                    contentPadding = PaddingValues(bottom = 24.dp)
                ) {
                    if (localMatches.isNotEmpty()) {
                        item {
                            Text(
                                text = "Na sua biblioteca (${localMatches.size})",
                                style = MaterialTheme.typography.titleLarge,
                                color = MelodifyColors.ElectricLime,
                                modifier = Modifier.padding(vertical = 6.dp)
                            )
                        }
                        items(localMatches, key = { "loc_${it.id}" }) { track ->
                            TrackRow(
                                apiBaseUrl = apiBaseUrl,
                                track = track,
                                isActive = track.id == activeTrackId,
                                isPlaying = isPlaying,
                                onClick = { onPlayLocal(track) },
                                onMoreClick = { onOpenMenu(track) }
                            )
                        }
                    }

                    if (youtubeMatches.isNotEmpty()) {
                        item {
                            Text(
                                text = "YouTube (${youtubeMatches.size})",
                                style = MaterialTheme.typography.titleLarge,
                                modifier = Modifier.padding(top = 12.dp, bottom = 4.dp)
                            )
                        }
                        items(youtubeMatches, key = { "yt_${it.id}" }) { item ->
                            YouTubeTrackRow(
                                apiBaseUrl = apiBaseUrl,
                                item = item,
                                isImporting = false,
                                onPlay = { onPlayYoutube(item) },
                                onPull = { onPullYoutube(item) }
                            )
                        }
                    }

                    if (!isSearching && localMatches.isEmpty() && youtubeMatches.isEmpty()) {
                        item {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 40.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = "Nenhum resultado encontrado para \"$query\".",
                                    color = MelodifyColors.TextSecondary
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
