package com.melodify.app.ui.components

import com.melodify.app.ui.theme.MelodifyIcons

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil.compose.SubcomposeAsyncImage
import com.melodify.app.data.api.MelodifyApiFactory
import com.melodify.app.data.model.EqPreset
import com.melodify.app.data.model.EqSettings
import com.melodify.app.data.model.MusicTrack
import com.melodify.app.ui.theme.MelodifyColors
import kotlin.math.roundToInt

fun formatTimeMs(ms: Long): String {
    val totalSeconds = (ms.coerceAtLeast(0L) / 1000L)
    val minutes = totalSeconds / 60L
    val seconds = totalSeconds % 60L
    return "%d:%02d".format(minutes, seconds)
}

fun formatDurationSec(seconds: Double): String = formatTimeMs((seconds * 1000.0).toLong())

fun copyToClipboard(context: Context, label: String, text: String) {
    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
    clipboard.setPrimaryClip(ClipData.newPlainText(label, text))
}

fun shareTextIntent(context: Context, subject: String, text: String) {
    val sendIntent = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_SUBJECT, subject)
        putExtra(Intent.EXTRA_TEXT, text)
    }
    val chooser = Intent.createChooser(sendIntent, "Compartilhar").apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    context.startActivity(chooser)
}

@Composable
fun CoverImage(
    apiBaseUrl: String,
    coverUrl: String,
    contentDescription: String?,
    modifier: Modifier = Modifier,
    shape: Shape = RoundedCornerShape(12.dp)
) {
    val resolvedUrl = remember(apiBaseUrl, coverUrl) {
        MelodifyApiFactory.absoluteMediaUrl(apiBaseUrl, coverUrl)
    }
    Box(
        modifier = modifier
            .clip(shape)
            .background(MelodifyColors.SurfaceCard),
        contentAlignment = Alignment.Center
    ) {
        if (resolvedUrl.isNotBlank()) {
            SubcomposeAsyncImage(
                model = resolvedUrl,
                contentDescription = contentDescription,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
                loading = {
                    Icon(
                        imageVector = MelodifyIcons.MusicNote,
                        contentDescription = null,
                        tint = MelodifyColors.TextTertiary,
                        modifier = Modifier.size(22.dp)
                    )
                },
                error = {
                    Icon(
                        imageVector = MelodifyIcons.MusicNote,
                        contentDescription = null,
                        tint = MelodifyColors.TextTertiary,
                        modifier = Modifier.size(22.dp)
                    )
                }
            )
        } else {
            Icon(
                imageVector = MelodifyIcons.MusicNote,
                contentDescription = null,
                tint = MelodifyColors.TextTertiary,
                modifier = Modifier.size(24.dp)
            )
        }
    }
}

@Composable
fun SpinningCdCover(
    apiBaseUrl: String,
    coverUrl: String,
    title: String,
    isPlaying: Boolean,
    size: Dp = 62.dp,
    modifier: Modifier = Modifier
) {
    val rotation = if (isPlaying) {
        val infiniteTransition = rememberInfiniteTransition(label = "cdSpin")
        val animated by infiniteTransition.animateFloat(
            initialValue = 0f,
            targetValue = 360f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 6200, easing = LinearEasing),
                repeatMode = RepeatMode.Restart
            ),
            label = "cdAngle"
        )
        animated
    } else {
        0f
    }

    Box(
        modifier = modifier.width(size + if (isPlaying) 24.dp else 0.dp),
        contentAlignment = Alignment.CenterStart
    ) {
        if (isPlaying) {
            Box(
                modifier = Modifier
                    .align(Alignment.CenterEnd)
                    .size(size * 0.92f)
                    .graphicsLayer { rotationZ = rotation }
                    .clip(CircleShape)
                    .background(
                        Brush.sweepGradient(
                            colors = listOf(
                                Color(0xFF1A1A20),
                                Color(0xFF3F3F46),
                                Color(0xFF18181B),
                                Color(0xFF52525B),
                                Color(0xFF1A1A20)
                            )
                        )
                    )
                    .border(1.dp, Color.White.copy(alpha = 0.25f), CircleShape),
                contentAlignment = Alignment.Center
            ) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    drawCircle(
                        color = Color.White.copy(alpha = 0.14f),
                        radius = this.size.minDimension * 0.34f,
                        style = Stroke(width = 1.5f)
                    )
                    drawLine(
                        color = MelodifyColors.ElectricLime.copy(alpha = 0.6f),
                        start = Offset(center.x, center.y),
                        end = Offset(center.x, center.y - this.size.minDimension * 0.42f),
                        strokeWidth = 2f
                    )
                }
                Box(
                    modifier = Modifier
                        .size(size * 0.24f)
                        .clip(CircleShape)
                        .background(MelodifyColors.Obsidian)
                        .border(2.dp, MelodifyColors.ElectricLime.copy(alpha = 0.7f), CircleShape)
                )
            }
        }
        CoverImage(
            apiBaseUrl = apiBaseUrl,
            coverUrl = coverUrl,
            contentDescription = title,
            shape = RoundedCornerShape(10.dp),
            modifier = Modifier.size(size)
        )
    }
}

@Composable
fun TrackRow(
    apiBaseUrl: String,
    track: MusicTrack,
    isActive: Boolean,
    isPlaying: Boolean,
    onClick: () -> Unit,
    onMoreClick: () -> Unit,
    onFavoriteClick: (() -> Unit)? = null,
    showCdWhenPlaying: Boolean = false,
    modifier: Modifier = Modifier
) {
    val bgColor = if (isActive) MelodifyColors.SurfaceCard else Color.Transparent
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(bgColor)
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (showCdWhenPlaying) {
            SpinningCdCover(
                apiBaseUrl = apiBaseUrl,
                coverUrl = track.coverUrl,
                title = track.title,
                isPlaying = isActive && isPlaying,
                size = 54.dp
            )
        } else {
            CoverImage(
                apiBaseUrl = apiBaseUrl,
                coverUrl = track.coverUrl,
                contentDescription = track.title,
                modifier = Modifier.size(50.dp),
                shape = RoundedCornerShape(10.dp)
            )
        }

        Spacer(Modifier.width(12.dp))

        Column(modifier = Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (isActive) {
                    Icon(
                        imageVector = MelodifyIcons.GraphicEq,
                        contentDescription = null,
                        tint = MelodifyColors.ElectricLime,
                        modifier = Modifier
                            .size(15.dp)
                            .padding(end = 4.dp)
                    )
                }
                Text(
                    text = track.title,
                    style = MaterialTheme.typography.titleMedium,
                    color = if (isActive) MelodifyColors.ElectricLime else MelodifyColors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
            Spacer(Modifier.height(2.dp))
            Text(
                text = buildString {
                    append(track.artist)
                    if (track.duration > 0.0) {
                        append(" · ")
                        append(formatDurationSec(track.duration))
                    }
                },
                style = MaterialTheme.typography.bodyMedium,
                color = MelodifyColors.TextSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }

        if (onFavoriteClick != null && !track.isExternalPreview) {
            IconButton(onClick = onFavoriteClick, modifier = Modifier.size(36.dp)) {
                Icon(
                    imageVector = if (track.isSaved) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder,
                    contentDescription = "Favoritar",
                    tint = if (track.isSaved) MelodifyColors.ElectricLime else MelodifyColors.TextTertiary,
                    modifier = Modifier.size(19.dp)
                )
            }
        }

        IconButton(onClick = onMoreClick, modifier = Modifier.size(36.dp)) {
            Icon(
                imageVector = Icons.Rounded.MoreVert,
                contentDescription = "Opções",
                tint = MelodifyColors.TextSecondary,
                modifier = Modifier.size(20.dp)
            )
        }
    }
}

@Composable
fun MiniPlayerBar(
    apiBaseUrl: String,
    track: MusicTrack,
    isPlaying: Boolean,
    isBuffering: Boolean,
    positionMs: Long,
    durationMs: Long,
    onOpenPlayer: () -> Unit,
    onTogglePlay: () -> Unit,
    onSkipNext: () -> Unit,
    modifier: Modifier = Modifier
) {
    val progress = if (durationMs > 0L) (positionMs.toFloat() / durationMs.toFloat()).coerceIn(0f, 1f) else 0f

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 6.dp)
            .clip(RoundedCornerShape(16.dp))
            .clickable(onClick = onOpenPlayer),
        color = Color(0xFF1A1A22),
        tonalElevation = 8.dp
    ) {
        Column {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(2.5.dp)
                    .background(Color.White.copy(alpha = 0.08f))
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth(progress)
                        .height(2.5.dp)
                        .background(MelodifyColors.ElectricLime)
                )
            }
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                CoverImage(
                    apiBaseUrl = apiBaseUrl,
                    coverUrl = track.coverUrl,
                    contentDescription = track.title,
                    modifier = Modifier.size(44.dp),
                    shape = RoundedCornerShape(9.dp)
                )
                Spacer(Modifier.width(12.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = track.title,
                        style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = MelodifyColors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = track.artist,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MelodifyColors.TextSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                IconButton(onClick = onTogglePlay) {
                    if (isBuffering) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(20.dp),
                            strokeWidth = 2.dp,
                            color = MelodifyColors.ElectricLime
                        )
                    } else {
                        Icon(
                            imageVector = if (isPlaying) MelodifyIcons.Pause else Icons.Rounded.PlayArrow,
                            contentDescription = if (isPlaying) "Pausar" else "Tocar",
                            tint = MelodifyColors.TextPrimary,
                            modifier = Modifier.size(26.dp)
                        )
                    }
                }
                IconButton(onClick = onSkipNext) {
                    Icon(
                        imageVector = MelodifyIcons.SkipNext,
                        contentDescription = "Próxima",
                        tint = MelodifyColors.TextPrimary,
                        modifier = Modifier.size(24.dp)
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun QuickEqSheet(
    eqSettings: EqSettings,
    onUpdateEq: (EqSettings) -> Unit,
    onDismiss: () -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MelodifyColors.Graphite,
        contentColor = MelodifyColors.TextPrimary
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        imageVector = MelodifyIcons.Equalizer,
                        contentDescription = null,
                        tint = MelodifyColors.ElectricLime
                    )
                    Spacer(Modifier.width(8.dp))
                    Text("Equalizador", style = MaterialTheme.typography.titleLarge)
                }
                TextButton(onClick = { onUpdateEq(EqSettings()) }) {
                    Icon(
                        imageVector = Icons.Rounded.Refresh,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(Modifier.width(4.dp))
                    Text("Resetar")
                }
            }

            Spacer(Modifier.height(14.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                EqPreset.entries.forEach { preset ->
                    val selected = eqSettings.preset == preset
                    Surface(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .clickable {
                                onUpdateEq(
                                    eqSettings.copy(
                                        preset = preset,
                                        bassDb = preset.bassDb,
                                        midDb = preset.midDb,
                                        trebleDb = preset.trebleDb
                                    )
                                )
                            },
                        color = if (selected) MelodifyColors.ElectricLime else MelodifyColors.SurfaceCard
                    ) {
                        Text(
                            text = preset.label.substringBefore(" "),
                            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                            color = if (selected) Color.Black else MelodifyColors.TextPrimary,
                            modifier = Modifier.padding(vertical = 10.dp, horizontal = 4.dp),
                            maxLines = 1
                        )
                    }
                }
            }

            Spacer(Modifier.height(20.dp))

            EqBandSlider(
                label = "Graves (80 Hz)",
                valueDb = eqSettings.bassDb,
                onChange = { onUpdateEq(eqSettings.copy(bassDb = it)) }
            )
            EqBandSlider(
                label = "Médios (1 kHz)",
                valueDb = eqSettings.midDb,
                onChange = { onUpdateEq(eqSettings.copy(midDb = it)) }
            )
            EqBandSlider(
                label = "Agudos (8 kHz)",
                valueDb = eqSettings.trebleDb,
                onChange = { onUpdateEq(eqSettings.copy(trebleDb = it)) }
            )

            Spacer(Modifier.height(8.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text("Velocidade", style = MaterialTheme.typography.bodyMedium, color = MelodifyColors.TextSecondary)
                Text(
                    text = "%.2fx".format(eqSettings.playbackRate),
                    style = MaterialTheme.typography.labelLarge,
                    color = MelodifyColors.ElectricLime
                )
            }
            Slider(
                value = eqSettings.playbackRate,
                onValueChange = { onUpdateEq(eqSettings.copy(playbackRate = (it * 20).roundToInt() / 20f)) },
                valueRange = 0.85f..1.25f,
                colors = SliderDefaults.colors(
                    thumbColor = MelodifyColors.ElectricLime,
                    activeTrackColor = MelodifyColors.ElectricLime,
                    inactiveTrackColor = MelodifyColors.Hairline
                )
            )
        }
    }
}

@Composable
private fun EqBandSlider(
    label: String,
    valueDb: Int,
    onChange: (Int) -> Unit
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(label, style = MaterialTheme.typography.bodyMedium, color = MelodifyColors.TextSecondary)
        Text(
            text = if (valueDb > 0) "+${valueDb} dB" else "$valueDb dB",
            style = MaterialTheme.typography.labelLarge,
            color = if (valueDb == 0) MelodifyColors.TextTertiary else MelodifyColors.ElectricLime
        )
    }
    Slider(
        value = valueDb.toFloat(),
        onValueChange = { onChange(it.roundToInt()) },
        valueRange = -10f..10f,
        steps = 19,
        colors = SliderDefaults.colors(
            thumbColor = MelodifyColors.ElectricLime,
            activeTrackColor = MelodifyColors.ElectricLime,
            inactiveTrackColor = MelodifyColors.Hairline
        )
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun QueueSheet(
    apiBaseUrl: String,
    queue: List<MusicTrack>,
    activeTrackId: String,
    isPlaying: Boolean,
    onSelectTrack: (MusicTrack) -> Unit,
    onDismiss: () -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MelodifyColors.Graphite,
        contentColor = MelodifyColors.TextPrimary
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .padding(bottom = 24.dp)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 4.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Fila de reprodução (${queue.size})", style = MaterialTheme.typography.titleLarge)
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Rounded.Close, contentDescription = "Fechar")
                }
            }
            Spacer(Modifier.height(6.dp))
            if (queue.isEmpty()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(140.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text("A fila está vazia.", color = MelodifyColors.TextSecondary)
                }
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxWidth(),
                    contentPadding = PaddingValues(bottom = 12.dp)
                ) {
                    itemsIndexed(queue, key = { idx, item -> "${item.id}_$idx" }) { _, track ->
                        TrackRow(
                            apiBaseUrl = apiBaseUrl,
                            track = track,
                            isActive = track.id == activeTrackId,
                            isPlaying = isPlaying,
                            onClick = {
                                onSelectTrack(track)
                                onDismiss()
                            },
                            onMoreClick = {
                                onSelectTrack(track)
                                onDismiss()
                            }
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TrackContextMenuSheet(
    apiBaseUrl: String,
    track: MusicTrack,
    onDismiss: () -> Unit,
    onOpenLyrics: () -> Unit,
    onToggleFavorite: () -> Unit,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
    onPullToLibrary: (() -> Unit)? = null,
    onMessage: (String) -> Unit
) {
    val context = LocalContext.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MelodifyColors.Graphite,
        contentColor = MelodifyColors.TextPrimary
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                CoverImage(
                    apiBaseUrl = apiBaseUrl,
                    coverUrl = track.coverUrl,
                    contentDescription = track.title,
                    modifier = Modifier.size(52.dp),
                    shape = RoundedCornerShape(10.dp)
                )
                Spacer(Modifier.width(12.dp))
                SelectionContainer(modifier = Modifier.weight(1f)) {
                    Column {
                        Text(
                            text = track.title,
                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                            color = MelodifyColors.TextPrimary,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = track.artist,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MelodifyColors.TextSecondary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }

            Spacer(Modifier.height(14.dp))
            HorizontalDivider(color = MelodifyColors.Hairline)
            Spacer(Modifier.height(6.dp))

            if (onPullToLibrary != null && track.isExternalPreview) {
                ContextMenuItem(
                    icon = MelodifyIcons.Download,
                    label = "Salvar na biblioteca",
                    accent = true,
                    onClick = {
                        onDismiss()
                        onPullToLibrary()
                    }
                )
            } else {
                ContextMenuItem(
                    icon = if (track.isSaved) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder,
                    label = if (track.isSaved) "Remover das favoritas" else "Favoritar música",
                    onClick = {
                        onDismiss()
                        onToggleFavorite()
                    }
                )
            }

            ContextMenuItem(
                icon = MelodifyIcons.Lyrics,
                label = "Ver letras sincronizadas",
                onClick = {
                    onDismiss()
                    onOpenLyrics()
                }
            )

            ContextMenuItem(
                icon = MelodifyIcons.ContentCopy,
                label = "Copiar título e artista",
                onClick = {
                    copyToClipboard(context, "Música", "${track.title} — ${track.artist}")
                    onMessage("Copiado para a área de transferência")
                    onDismiss()
                }
            )

            ContextMenuItem(
                icon = Icons.Rounded.Share,
                label = "Compartilhar",
                onClick = {
                    val shareBody = buildString {
                        append("${track.title} — ${track.artist}")
                        if (!track.sourceUrl.isNullOrBlank()) {
                            append("\n${track.sourceUrl}")
                        }
                    }
                    shareTextIntent(context, track.title, shareBody)
                    onDismiss()
                }
            )

            if (!track.isExternalPreview) {
                ContextMenuItem(
                    icon = Icons.Rounded.Edit,
                    label = "Editar informações",
                    onClick = {
                        onDismiss()
                        onEdit()
                    }
                )
                ContextMenuItem(
                    icon = Icons.Rounded.Delete,
                    label = "Excluir da biblioteca",
                    destructive = true,
                    onClick = {
                        onDismiss()
                        onDelete()
                    }
                )
            }
        }
    }
}

@Composable
private fun ContextMenuItem(
    icon: ImageVector,
    label: String,
    accent: Boolean = false,
    destructive: Boolean = false,
    onClick: () -> Unit
) {
    val tint = when {
        destructive -> MelodifyColors.ErrorRed
        accent -> MelodifyColors.ElectricLime
        else -> MelodifyColors.TextPrimary
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 13.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(imageVector = icon, contentDescription = null, tint = tint, modifier = Modifier.size(21.dp))
        Spacer(Modifier.width(14.dp))
        Text(text = label, style = MaterialTheme.typography.bodyLarge, color = tint)
    }
}

@Composable
fun EditTrackDialog(
    track: MusicTrack,
    onSave: (title: String, artist: String, album: String) -> Unit,
    onDismiss: () -> Unit
) {
    var title by remember(track.id) { mutableStateOf(track.title) }
    var artist by remember(track.id) { mutableStateOf(track.artist) }
    var album by remember(track.id) { mutableStateOf(track.album) }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = MelodifyColors.Graphite,
        title = { Text("Editar música") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text("Título") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = artist,
                    onValueChange = { artist = it },
                    label = { Text("Artista") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = album,
                    onValueChange = { album = it },
                    label = { Text("Álbum") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    onSave(title, artist, album)
                    onDismiss()
                },
                colors = ButtonDefaults.buttonColors(containerColor = MelodifyColors.ElectricLime, contentColor = Color.Black)
            ) {
                Text("Salvar")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancelar") }
        }
    )
}

@Composable
fun ImportUrlDialog(
    isLoading: Boolean,
    onImport: (url: String, title: String?, artist: String?) -> Unit,
    onDismiss: () -> Unit
) {
    var url by remember { mutableStateOf("") }
    var title by remember { mutableStateOf("") }
    var artist by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = MelodifyColors.Graphite,
        title = { Text("Importar áudio por URL") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = url,
                    onValueChange = { url = it },
                    label = { Text("URL direta do áudio ou YouTube") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text("Título (opcional)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = artist,
                    onValueChange = { artist = it },
                    label = { Text("Artista (opcional)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            Button(
                enabled = url.isNotBlank() && !isLoading,
                onClick = {
                    onImport(url, title.takeIf { it.isNotBlank() }, artist.takeIf { it.isNotBlank() })
                    onDismiss()
                },
                colors = ButtonDefaults.buttonColors(containerColor = MelodifyColors.ElectricLime, contentColor = Color.Black)
            ) {
                Text(if (isLoading) "Importando..." else "Importar")
            }
        },
        dismissButton = {
            OutlinedButton(onClick = onDismiss) { Text("Cancelar") }
        }
    )
}

@Composable
fun CreatePlaylistDialog(
    onCreate: (title: String, description: String) -> Unit,
    onDismiss: () -> Unit
) {
    var title by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = MelodifyColors.Graphite,
        title = { Text("Nova playlist") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text("Nome da playlist") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = description,
                    onValueChange = { description = it },
                    label = { Text("Descrição (opcional)") },
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            Button(
                enabled = title.isNotBlank(),
                onClick = {
                    onCreate(title, description)
                    onDismiss()
                },
                colors = ButtonDefaults.buttonColors(containerColor = MelodifyColors.ElectricLime, contentColor = Color.Black)
            ) {
                Text("Criar")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancelar") }
        }
    )
}
