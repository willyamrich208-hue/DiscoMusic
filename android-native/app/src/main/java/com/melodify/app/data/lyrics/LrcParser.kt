package com.melodify.app.data.lyrics

import com.melodify.app.data.model.LyricLine
import com.melodify.app.data.model.LyricWord

object LrcParser {
    private val lineRegex = Regex("^\\[(\\d{1,2}):(\\d{2})(?:[.:](\\d{1,3}))?]\\s*(.*)$")
    private val enhancedWordRegex = Regex("<(\\d{1,2}):(\\d{2})(?:[.:](\\d{1,3}))?>\\s*([^<]+)")

    fun parse(raw: String?): List<LyricLine> {
        if (raw.isNullOrBlank()) return emptyList()
        val lines = mutableListOf<LyricLine>()

        raw.lineSequence().forEachIndexed { idx, originalLine ->
            val trimmed = originalLine.trim()
            if (trimmed.isEmpty()) return@forEachIndexed

            val match = lineRegex.find(trimmed)
            if (match != null) {
                val timeMs = toMillis(
                    match.groupValues[1],
                    match.groupValues[2],
                    match.groupValues[3]
                )
                val body = match.groupValues[4].trim()
                val wordMatches = enhancedWordRegex.findAll(body).toList()
                if (wordMatches.isNotEmpty()) {
                    val words = wordMatches.mapIndexed { wIdx, wm ->
                        val start = toMillis(
                            wm.groupValues[1],
                            wm.groupValues[2],
                            wm.groupValues[3]
                        )
                        val nextStart = wordMatches.getOrNull(wIdx + 1)?.let { nm ->
                            toMillis(nm.groupValues[1], nm.groupValues[2], nm.groupValues[3])
                        } ?: (start + 450L)
                        LyricWord(
                            text = wm.groupValues[4].trim(),
                            startMs = start,
                            endMs = maxOf(start + 120L, nextStart)
                        )
                    }.filter { it.text.isNotEmpty() }

                    val cleanText = words.joinToString(" ") { it.text }
                    if (cleanText.isNotEmpty()) {
                        lines.add(LyricLine("l_$idx", timeMs, cleanText, words))
                    }
                } else if (body.isNotEmpty()) {
                    lines.add(LyricLine("l_$idx", timeMs, body))
                }
            } else if (!trimmed.startsWith("[")) {
                lines.add(LyricLine("p_$idx", null, trimmed))
            }
        }

        // Fill word timings for standard LRC lines using syllable-like length weights
        val sorted = lines.sortedWith(compareBy<LyricLine> { it.timeMs ?: Long.MAX_VALUE })
        return sorted.mapIndexed { idx, line ->
            val lineTime = line.timeMs
            if (line.words.isNotEmpty() || lineTime == null) {
                line
            } else {
                val nextTime = sorted.getOrNull(idx + 1)?.timeMs
                val spanMs = if (nextTime != null && nextTime > lineTime) {
                    (nextTime - lineTime).coerceIn(900L, 6500L)
                } else {
                    3200L
                }
                val tokens = line.text.split(Regex("\\s+")).filter { it.isNotEmpty() }
                val weights = tokens.map { maxOf(2, it.length).toDouble() }
                val totalWeight = weights.sum().coerceAtLeast(1.0)
                var cursor: Long = lineTime
                val words = tokens.mapIndexed { wIdx, word ->
                    val dur = (spanMs * (weights[wIdx] / totalWeight)).toLong().coerceAtLeast(100L)
                    val end = if (wIdx == tokens.lastIndex) lineTime + spanMs else cursor + dur
                    val item = LyricWord(word, cursor, maxOf(cursor + 80L, end))
                    cursor = item.endMs
                    item
                }
                line.copy(words = words)
            }
        }
    }

    fun findActiveIndex(lines: List<LyricLine>, positionMs: Long): Int {
        if (lines.isEmpty()) return -1
        var active = -1
        for (i in lines.indices) {
            val t = lines[i].timeMs ?: continue
            if (positionMs >= t) {
                active = i
            } else {
                break
            }
        }
        return active
    }

    private fun toMillis(minStr: String, secStr: String, fracStr: String): Long {
        val mins = minStr.toLongOrNull() ?: 0L
        val secs = secStr.toLongOrNull() ?: 0L
        val fracMs = when (fracStr.length) {
            0 -> 0L
            1 -> (fracStr.toLongOrNull() ?: 0L) * 100L
            2 -> (fracStr.toLongOrNull() ?: 0L) * 10L
            else -> fracStr.take(3).toLongOrNull() ?: 0L
        }
        return (mins * 60_000L) + (secs * 1_000L) + fracMs
    }
}
