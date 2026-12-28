package com.melodify.app.ui.screens

import com.melodify.app.ui.theme.MelodifyIcons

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
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import androidx.core.graphics.drawable.toBitmap
import androidx.palette.graphics.Palette
import coil.ImageLoader
import coil.request.ImageRequest
import com.melodify.app.data.api.MelodifyApiFactory
import com.melodify.app.data.lyrics.LrcParser
import com.melodify.app.data.model.MusicTrack
import com.melodify.app.data.model.RepeatMode as TrackRepeatMode
import com.melodify.app.playback.PlaybackUiState
import com.melodify.app.ui.components.CoverImage
import com.melodify.app.ui.components.formatTimeMs
import com.melodify.app.ui.theme.MelodifyColors
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlin.math.abs
import kotlin.math.sin

/**
 * Native 3D Perspective Cover-Flow Expanded Player.
 * Replicates the approved dark atmospheric card carousel layout:
 * - Flanking 3D rotated queue cards (tap or swipe to switch)
 * - Floating pill bar with scrubbable top progress edge and live waveform bars
 * - Circular translucent transport controls
 * - Live synced lyric strip opening the full-screen LyricsStage
 * - Zero third-party streaming brand logos
 */
@Composable
fun PlayerScreen(
    apiBaseUrl: String,
    playbackState: PlaybackUiState,
    isResearchingLyrics: Boolean,
    onCollapse: () -> Unit,
    onSelectTrack: (MusicTrack) -> Unit,
    onTogglePlay: () -> Unit,
    onSkipNext: () -> Unit,
    onSkipPrevious: () -> Unit,
    onSeekTo: (Long) -> Unit,
    onToggleShuffle: () -> Unit,
    onCycleRepeat: () -> Unit,
    onOpenLyrics: () -> Unit,
    onOpenEq: () -> Unit,
    onOpenQueue: () -> Unit,
    onOpenMenu: () -> Unit,
    onToggleFavorite: () -> Unit
) {
    val context = LocalContext.current
    val activeTrack = playbackState.activeTrack ?: return
    val queue = playbackState.queue.ifEmpty { listOf(activeTrack) }
    val activeIndex = playbackState.activeIndex.coerceIn(0, queue.lastIndex)

    var tintColor by remember { mutableStateOf(Color(0xFF1A2842)) }

    // Extract dominant cover color natively with AndroidX Palette
    LaunchedEffect(activeTrack.id, activeTrack.coverUrl, apiBaseUrl) {
        val url = MelodifyApiFactory.absoluteMediaUrl(apiBaseUrl, activeTrack.coverUrl)
        if (url.isBlank()) return@LaunchedEffect
        val color = withContext(Dispatchers.IO) {
            runCatching {
                val loader = ImageLoader(context)
                val req = ImageRequest.Builder(context)
                    .data(url)
                    .allowHardware(false)
                    .size(128)
                    .build()
                val bitmap = loader.execute(req).drawable?.toBitmap() ?: return@runCatching null
                val palette = Palette.from(bitmap).generate()
                val rgb = palette.getDarkVibrantColor(
                    palette.getVibrantColor(
                        palette.getDominantColor(0xFF1A2842.toInt())
                    )
                )
                Color(rgb)
            }.getOrNull()
        }
        if (color != null) tintColor = color
    }

    val parsedLyrics = remember(activeTrack.lyricsLrc) { LrcParser.parse(activeTrack.lyricsLrc) }
    val activeLyricIndex = remember(parsedLyrics, playbackState.positionMs) {
        LrcParser.findActiveIndex(parsedLyrics, playbackState.positionMs)
    }
    val activeLyricText = parsedLyrics.getOrNull(activeLyricIndex)?.text

    var dragAccumulated by remember { mutableFloatStateOf(0f) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    colors = listOf(
                        tintColor.copy(alpha = 0.65f),
                        Color(0xFF0A0E17),
                        Color(0xFF06070B)
                    )
                )
            )
            .statusBarsPadding()
            .navigationBarsPadding()
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 18.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            // Top bar (no third-party brand logo)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 6.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onCollapse) {
                    Icon(
                        imageVector = Icons.Rounded.KeyboardArrowDown,
                        contentDescription = "Minimizar player",
                        tint = Color.White,
                        modifier = Modifier.size(30.dp)
                    )
                }
                Text(
                    text = "MELODIFY",
                    style = MaterialTheme.typography.labelLarge.copy(
                        letterSpacing = 2.6.sp,
                        fontWeight = FontWeight.Bold
                    ),
                    color = Color.White.copy(alpha = 0.72f)
                )
                IconButton(onClick = onOpenMenu) {
                    Icon(
                        imageVector = MelodifyIcons.MoreHoriz,
                        contentDescription = "Opções da música",
                        tint = Color.White
                    )
                }
            }

            Spacer(Modifier.weight(0.6f))

            // 3D Perspective Cover-Flow Carousel
            val density = LocalDensity.current.density
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(370.dp)
                    .pointerInput(queue, activeIndex) {
                        detectHorizontalDragGestures(
                            onDragStart = { dragAccumulated = 0f },
                            onDragEnd = {
                                when {
                                    dragAccumulated < -90f && activeIndex < queue.lastIndex ->
                                        onSelectTrack(queue[activeIndex + 1])
                                    dragAccumulated > 90f && activeIndex > 0 ->
                                        onSelectTrack(queue[activeIndex - 1])
                                }
                                dragAccumulated = 0f
                            },
                            onHorizontalDrag = { _, dragAmount -> dragAccumulated += dragAmount }
                        )
                    },
                contentAlignment = Alignment.Center
            ) {
                val offsets = listOf(-2, -1, 1, 2, 0) // draw center card on top
                offsets.forEach { rel ->
                    val targetIndex = activeIndex + rel
                    if (targetIndex in queue.indices) {
                        val cardTrack = queue[targetIndex]
                        val isCenter = rel == 0
                        val absRel = abs(rel)
                        val translationX = rel * 112f * density
                        val rotationY = -rel * 18f
                        val scale = when (absRel) {
                            0 -> 1f
                            1 -> 0.82f
                            else -> 0.68f
                        }
                        val alpha = when (absRel) {
                            0 -> 1f
                            1 -> 0.78f
                            else -> 0.44f
                        }

                        Surface(
                            modifier = Modifier
                                .width(236.dp)
                                .height(342.dp)
                                .zIndex(if (isCenter) 5f else (4f - absRel))
                                .graphicsLayer {
                                    cameraDistance = 20f * density
                                    this.translationX = translationX
                                    this.rotationY = rotationY
                                    scaleX = scale
                                    scaleY = scale
                                    this.alpha = alpha
                                }
                                .border(
                                    width = if (isCenter) 1.dp else 0.7.dp,
                                    color = Color.White.copy(alpha = if (isCenter) 0.24f else 0.12f),
                                    shape = RoundedCornerShape(22.dp)
                                )
                                .clip(RoundedCornerShape(22.dp))
                                .clickable {
                                    if (isCenter) onOpenLyrics() else onSelectTrack(cardTrack)
                                },
                            color = Color(0xFF10131C),
                            shape = RoundedCornerShape(22.dp),
                            tonalElevation = if (isCenter) 16.dp else 4.dp
                        ) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                CoverImage(
                                    apiBaseUrl = apiBaseUrl,
                                    coverUrl = cardTrack.coverUrl,
                                    contentDescription = cardTrack.title,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .aspectRatio(1f),
                                    shape = RoundedCornerShape(14.dp)
                                )
                                Spacer(Modifier.height(14.dp))
                                Text(
                                    text = cardTrack.title,
                                    style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold),
                                    color = Color.White,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Spacer(Modifier.height(4.dp))
                                Text(
                                    text = cardTrack.artist,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = Color.White.copy(alpha = 0.65f),
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Spacer(Modifier.weight(1f))
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        text = if (isCenter) "Toque para ver letras" else cardTrack.album.ifBlank { "Melodify" },
                                        style = MaterialTheme.typography.labelMedium,
                                        color = if (isCenter) MelodifyColors.ElectricLime.copy(alpha = 0.9f) else Color.White.copy(alpha = 0.45f),
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                        }
                    }
                }
            }

            Spacer(Modifier.height(14.dp))

            // Clickable Live Synced Lyric Strip
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .clickable(onClick = onOpenLyrics)
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = when {
                        !activeLyricText.isNullOrBlank() -> activeLyricText
                        isResearchingLyrics -> "Pesquisando letras sincronizadas..."
                        else -> "Toque para abrir letras sincronizadas"
                    },
                    style = MaterialTheme.typography.bodyLarge.copy(
                        fontWeight = if (!activeLyricText.isNullOrBlank()) FontWeight.SemiBold else FontWeight.Normal
                    ),
                    color = if (!activeLyricText.isNullOrBlank()) {
                        MelodifyColors.ElectricLime
                    } else {
                        Color.White.copy(alpha = 0.62f)
                    },
                    textAlign = TextAlign.Center,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }

            Spacer(Modifier.weight(0.5f))

            // Floating Pill Bar with Top Scrubbable Progress Edge & Live Waveform
            val durationMs = playbackState.durationMs.coerceAtLeast(1L)
            val progress = (playbackState.positionMs.toFloat() / durationMs.toFloat()).coerceIn(0f, 1f)

            Surface(
                shape = RoundedCornerShape(32.dp),
                color = Color.White.copy(alpha = 0.08f),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, Color.White.copy(alpha = 0.14f), RoundedCornerShape(32.dp))
                    .clip(RoundedCornerShape(32.dp))
            ) {
                Column {
                    // Scrubbable progress track across top edge of pill
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(10.dp)
                            .pointerInput(durationMs) {
                                detectTapGestures { offset ->
                                    val ratio = (offset.x / size.width.toFloat()).coerceIn(0f, 1f)
                                    onSeekTo((ratio * durationMs).toLong())
                                }
                            }
                            .pointerInput(durationMs) {
                                detectHorizontalDragGestures { change, _ ->
                                    change.consume()
                                    val ratio = (change.position.x / size.width.toFloat()).coerceIn(0f, 1f)
                                    onSeekTo((ratio * durationMs).toLong())
                                }
                            },
                        contentAlignment = Alignment.TopStart
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(3.dp)
                                .background(Color.White.copy(alpha = 0.12f))
                        )
                        Box(
                            modifier = Modifier
                                .fillMaxWidth(progress)
                                .height(3.dp)
                                .background(Color.White)
                        )
                    }

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(start = 14.dp, end = 16.dp, top = 2.dp, bottom = 12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        CoverImage(
                            apiBaseUrl = apiBaseUrl,
                            coverUrl = activeTrack.coverUrl,
                            contentDescription = activeTrack.title,
                            modifier = Modifier.size(40.dp),
                            shape = RoundedCornerShape(8.dp)
                        )
                        Spacer(Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = activeTrack.title,
                                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                                color = Color.White,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = activeTrack.artist,
                                style = MaterialTheme.typography.bodyMedium,
                                color = Color.White.copy(alpha = 0.6f),
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                        LivePillWaveform(isPlaying = playbackState.isPlaying)
                        Spacer(Modifier.width(12.dp))
                        Text(
                            text = "${formatTimeMs(playbackState.positionMs)} / ${formatTimeMs(playbackState.durationMs)}",
                            style = MaterialTheme.typography.labelMedium,
                            color = Color.White.copy(alpha = 0.72f)
                        )
                    }
                }
            }

            Spacer(Modifier.height(22.dp))

            // Transport Controls (Shuffle · Prev · Play/Pause · Next · Repeat)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceEvenly,
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onToggleShuffle) {
                    Icon(
                        imageVector = MelodifyIcons.Shuffle,
                        contentDescription = "Aleatório",
                        tint = if (playbackState.shuffle) Color(0xFF7CA7FF) else Color.White.copy(alpha = 0.7f),
                        modifier = Modifier.size(24.dp)
                    )
                }
                IconButton(onClick = onSkipPrevious) {
                    Icon(
                        imageVector = MelodifyIcons.SkipPrevious,
                        contentDescription = "Anterior",
                        tint = Color.White,
                        modifier = Modifier.size(34.dp)
                    )
                }
                Box(
                    modifier = Modifier
                        .size(72.dp)
                        .clip(CircleShape)
                        .background(Color.White.copy(alpha = 0.12f))
                        .border(1.5.dp, Color.White.copy(alpha = 0.28f), CircleShape)
                        .clickable(onClick = onTogglePlay),
                    contentAlignment = Alignment.Center
                ) {
                    if (playbackState.isBuffering) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(28.dp),
                            strokeWidth = 2.5.dp,
                            color = Color.White
                        )
                    } else {
                        Icon(
                            imageVector = if (playbackState.isPlaying) MelodifyIcons.Pause else Icons.Rounded.PlayArrow,
                            contentDescription = if (playbackState.isPlaying) "Pausar" else "Tocar",
                            tint = Color.White,
                            modifier = Modifier.size(38.dp)
                        )
                    }
                }
                IconButton(onClick = onSkipNext) {
                    Icon(
                        imageVector = MelodifyIcons.SkipNext,
                        contentDescription = "Próxima",
                        tint = Color.White,
                        modifier = Modifier.size(34.dp)
                    )
                }
                IconButton(onClick = onCycleRepeat) {
                    val icon = if (playbackState.repeatMode == TrackRepeatMode.ONE) {
                        MelodifyIcons.RepeatOne
                    } else {
                        MelodifyIcons.Repeat
                    }
                    val active = playbackState.repeatMode != TrackRepeatMode.OFF
                    Icon(
                        imageVector = icon,
                        contentDescription = "Repetir",
                        tint = if (active) Color(0xFF7CA7FF) else Color.White.copy(alpha = 0.7f),
                        modifier = Modifier.size(24.dp)
                    )
                }
            }

            Spacer(Modifier.height(14.dp))

            // Secondary native actions row
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 12.dp),
                horizontalArrangement = Arrangement.SpaceAround,
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onToggleFavorite) {
                    Icon(
                        imageVector = if (activeTrack.isSaved) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder,
                        contentDescription = "Favoritar",
                        tint = if (activeTrack.isSaved) MelodifyColors.ElectricLime else Color.White.copy(alpha = 0.65f)
                    )
                }
                IconButton(onClick = onOpenLyrics) {
                    Icon(
                        imageVector = MelodifyIcons.Lyrics,
                        contentDescription = "Letras sincronizadas",
                        tint = if (parsedLyrics.isNotEmpty()) MelodifyColors.ElectricLime else Color.White.copy(alpha = 0.65f)
                    )
                }
                IconButton(onClick = onOpenEq) {
                    Icon(
                        imageVector = MelodifyIcons.Equalizer,
                        contentDescription = "Equalizador",
                        tint = Color.White.copy(alpha = 0.65f)
                    )
                }
                IconButton(onClick = onOpenQueue) {
                    Icon(
                        imageVector = MelodifyIcons.QueueMusic,
                        contentDescription = "Fila de reprodução",
                        tint = Color.White.copy(alpha = 0.65f)
                    )
                }
            }
        }
    }
}

@Composable
private fun LivePillWaveform(isPlaying: Boolean) {
    val phase = if (isPlaying) {
        val transition = rememberInfiniteTransition(label = "waveform")
        val animated by transition.animateFloat(
            initialValue = 0f,
            targetValue = (Math.PI * 2).toFloat(),
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 1400, easing = LinearEasing),
                repeatMode = RepeatMode.Restart
            ),
            label = "wavePhase"
        )
        animated
    } else {
        0f
    }
    Canvas(
        modifier = Modifier
            .width(34.dp)
            .height(22.dp)
    ) {
        val bars = 7
        val gap = size.width / (bars * 2f - 1f)
        for (i in 0 until bars) {
            val base = if (isPlaying) {
                0.28f + 0.65f * abs(sin(phase + i * 0.85f))
            } else {
                0.22f
            }
            val barH = size.height * base
            drawRoundRect(
                color = Color.White.copy(alpha = if (isPlaying) 0.88f else 0.45f),
                topLeft = Offset(x = i * gap * 2f, y = (size.height - barH) / 2f),
                size = Size(width = gap, height = barH),
                cornerRadius = CornerRadius(gap / 2f, gap / 2f)
            )
        }
    }
}
