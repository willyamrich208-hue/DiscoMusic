package com.melodify.app.ui.screens

import com.melodify.app.ui.theme.MelodifyIcons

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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.melodify.app.data.model.MusicTrack
import com.melodify.app.ui.components.TrackRow
import com.melodify.app.ui.theme.MelodifyColors

/**
 * Native Home Screen.
 * Intentionally keeps only the stacked saved/pulled songs with spinning CD cover when playing.
 * "Ouvidas recentemente", "Mais escutadas" and catalog groupings live exclusively in LibraryScreen.
 */
@Composable
fun HomeScreen(
    apiBaseUrl: String,
    tracks: List<MusicTrack>,
    activeTrackId: String,
    isPlaying: Boolean,
    isLoading: Boolean,
    onRefresh: () -> Unit,
    onPlayTrack: (MusicTrack) -> Unit,
    onOpenMenu: (MusicTrack) -> Unit,
    onToggleFavorite: (MusicTrack) -> Unit,
    onOpenDiscover: () -> Unit,
    onOpenImportUrl: () -> Unit,
    onOpenEq: () -> Unit
) {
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
                Text(
                    text = "Melodify",
                    style = MaterialTheme.typography.displaySmall,
                    color = MelodifyColors.TextPrimary
                )
                Text(
                    text = "${tracks.size} músicas salvas",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MelodifyColors.TextSecondary
                )
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onOpenEq) {
                    Icon(
                        imageVector = MelodifyIcons.Equalizer,
                        contentDescription = "Equalizador",
                        tint = MelodifyColors.TextPrimary
                    )
                }
                IconButton(onClick = onOpenImportUrl) {
                    Icon(
                        imageVector = MelodifyIcons.AddLink,
                        contentDescription = "Importar URL",
                        tint = MelodifyColors.TextPrimary
                    )
                }
                IconButton(onClick = onRefresh) {
                    Icon(
                        imageVector = Icons.Rounded.Refresh,
                        contentDescription = "Atualizar",
                        tint = MelodifyColors.TextSecondary
                    )
                }
            }
        }

        Spacer(Modifier.height(16.dp))

        when {
            isLoading && tracks.isEmpty() -> {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = MelodifyColors.ElectricLime)
                }
            }

            tracks.isEmpty() -> {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    color = MelodifyColors.SurfaceCard,
                    shape = RoundedCornerShape(18.dp)
                ) {
                    Column(
                        modifier = Modifier.padding(24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Icon(
                            imageVector = MelodifyIcons.MusicNote,
                            contentDescription = null,
                            tint = MelodifyColors.ElectricLime,
                            modifier = Modifier.size(40.dp)
                        )
                        Spacer(Modifier.height(12.dp))
                        Text(
                            text = "Sua estante ainda está vazia",
                            style = MaterialTheme.typography.titleLarge,
                            color = MelodifyColors.TextPrimary
                        )
                        Spacer(Modifier.height(6.dp))
                        Text(
                            text = "Explore o Discover para puxar faixas ou importe uma URL direta.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MelodifyColors.TextSecondary
                        )
                        Spacer(Modifier.height(18.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Button(
                                onClick = onOpenDiscover,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = MelodifyColors.ElectricLime,
                                    contentColor = Color.Black
                                )
                            ) {
                                Icon(MelodifyIcons.Explore, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Abrir Discover", fontWeight = FontWeight.SemiBold)
                            }
                            OutlinedButton(onClick = onOpenImportUrl) {
                                Text("Importar URL")
                            }
                        }
                    }
                }
            }

            else -> {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                    contentPadding = PaddingValues(bottom = 24.dp)
                ) {
                    items(tracks, key = { it.id }) { track ->
                        TrackRow(
                            apiBaseUrl = apiBaseUrl,
                            track = track,
                            isActive = track.id == activeTrackId,
                            isPlaying = isPlaying,
                            showCdWhenPlaying = true,
                            onClick = { onPlayTrack(track) },
                            onMoreClick = { onOpenMenu(track) },
                            onFavoriteClick = { onToggleFavorite(track) }
                        )
                    }
                }
            }
        }
    }
}
