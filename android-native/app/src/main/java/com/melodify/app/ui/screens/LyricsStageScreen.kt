package com.melodify.app.ui.screens

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.melodify.app.data.lyrics.LrcParser
import com.melodify.app.data.model.MusicTrack
import com.melodify.app.ui.theme.MelodifyColors

/**
 * Pure full-screen synced lyrics stage:
 * - Only lyrics animated word-by-word on the active line
 * - Lightweight bass-pulse radial backdrop running only while playing
 * - Copyable native Android text via SelectionContainer
 * - Single floating exit button
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun LyricsStageScreen(
    track: MusicTrack,
    positionMs: Long,
    isPlaying: Boolean,
    isResearching: Boolean,
    onExit: () -> Unit,
    onSeekTo: (Long) -> Unit,
    onRetryResearch: () -> Unit
) {
    val lines = remember(track.lyricsLrc) { LrcParser.parse(track.lyricsLrc) }
    val activeIndex = remember(lines, positionMs) { LrcParser.findActiveIndex(lines, positionMs) }
    val listState = rememberLazyListState()

    val pulseScale = if (isPlaying) {
        val pulseTransition = rememberInfiniteTransition(label = "bassPulse")
        val animated by pulseTransition.animateFloat(
            initialValue = 0.96f,
            targetValue = 1.09f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 1050, easing = FastOutSlowInEasing),
                repeatMode = RepeatMode.Reverse
            ),
            label = "pulseRadius"
        )
        animated
    } else {
        0.96f
    }

    LaunchedEffect(activeIndex) {
        if (activeIndex >= 0 && activeIndex < lines.size) {
            listState.animateScrollToItem((activeIndex - 2).coerceAtLeast(0))
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF060609))
    ) {
        // Lightweight bass-reactive radial glow
        Box(
            modifier = Modifier
                .fillMaxSize()
                .graphicsLayer {
                    scaleX = pulseScale
                    scaleY = pulseScale
                }
                .background(
                    Brush.radialGradient(
                        colors = listOf(
                            MelodifyColors.ElectricLime.copy(alpha = if (isPlaying) 0.12f else 0.05f),
                            Color(0xFF1A1E2E).copy(alpha = 0.18f),
                            Color.Transparent
                        ),
                        center = Offset.Unspecified,
                        radius = 850f
                    )
                )
        )

        when {
            isResearching && lines.isEmpty() -> {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = MelodifyColors.ElectricLime)
                }
            }

            lines.isEmpty() -> {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .clickable(onClick = onRetryResearch)
                        .padding(horizontal = 32.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = "Sem letra sincronizada.\nToque para pesquisar novamente.",
                        style = MaterialTheme.typography.titleLarge,
                        color = Color.White.copy(alpha = 0.65f),
                        textAlign = TextAlign.Center
                    )
                }
            }

            else -> {
                SelectionContainer {
                    LazyColumn(
                        state = listState,
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(
                            top = 120.dp,
                            bottom = 180.dp,
                            start = 24.dp,
                            end = 24.dp
                        ),
                        verticalArrangement = Arrangement.spacedBy(24.dp)
                    ) {
                        itemsIndexed(lines, key = { _, line -> line.id }) { index, line ->
                            val isActive = index == activeIndex
                            val isPast = activeIndex > index

                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable(enabled = line.timeMs != null) {
                                        line.timeMs?.let(onSeekTo)
                                    }
                            ) {
                                if (isActive && line.words.isNotEmpty()) {
                                    // Word-by-word highlight strictly on the active spoken line
                                    FlowRow(
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        verticalArrangement = Arrangement.spacedBy(4.dp)
                                    ) {
                                        line.words.forEach { word ->
                                            val spoken = positionMs >= word.startMs
                                            val speakingNow = positionMs in word.startMs..word.endMs
                                            Text(
                                                text = word.text,
                                                fontSize = 30.sp,
                                                lineHeight = 38.sp,
                                                fontWeight = FontWeight.ExtraBold,
                                                color = when {
                                                    speakingNow -> MelodifyColors.ElectricLime
                                                    spoken -> Color.White
                                                    else -> Color.White.copy(alpha = 0.34f)
                                                },
                                                modifier = Modifier.graphicsLayer {
                                                    val s = if (speakingNow) 1.08f else 1f
                                                    scaleX = s
                                                    scaleY = s
                                                }
                                            )
                                        }
                                    }
                                } else {
                                    Text(
                                        text = line.text,
                                        fontSize = if (isActive) 30.sp else 23.sp,
                                        lineHeight = if (isActive) 38.sp else 30.sp,
                                        fontWeight = if (isActive) FontWeight.ExtraBold else FontWeight.SemiBold,
                                        color = when {
                                            isActive -> Color.White
                                            isPast -> Color.White.copy(alpha = 0.42f)
                                            else -> Color.White.copy(alpha = 0.25f)
                                        }
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // Single floating exit button
        IconButton(
            onClick = onExit,
            modifier = Modifier
                .align(Alignment.TopEnd)
                .statusBarsPadding()
                .padding(16.dp)
                .size(44.dp)
                .clip(CircleShape)
                .background(Color.White.copy(alpha = 0.12f))
                .border(1.dp, Color.White.copy(alpha = 0.22f), CircleShape)
        ) {
            Icon(
                imageVector = Icons.Rounded.Close,
                contentDescription = "Sair da letra",
                tint = Color.White,
                modifier = Modifier.size(22.dp)
            )
        }
    }
}
