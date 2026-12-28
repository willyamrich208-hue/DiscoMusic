package com.melodify.app.ui.screens

import com.melodify.app.ui.theme.MelodifyIcons

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.melodify.app.ui.components.shareTextIntent
import com.melodify.app.ui.theme.MelodifyColors

@Composable
fun AccountScreen(
    apiBaseUrl: String,
    youtubeConfigured: Boolean,
    savedCount: Int,
    favoriteCount: Int,
    playlistCount: Int,
    onSaveBaseUrl: (String) -> Unit,
    onOpenEq: () -> Unit,
    onRefreshBackend: () -> Unit,
    onBuildExportText: () -> String
) {
    val context = LocalContext.current
    var urlDraft by remember(apiBaseUrl) { mutableStateOf(apiBaseUrl) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Text("Conta e Servidor", style = MaterialTheme.typography.displaySmall)

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            StatCard(label = "Salvas", value = savedCount.toString(), modifier = Modifier.weight(1f))
            StatCard(label = "Favoritas", value = favoriteCount.toString(), modifier = Modifier.weight(1f))
            StatCard(label = "Playlists", value = playlistCount.toString(), modifier = Modifier.weight(1f))
        }

        Surface(
            color = MelodifyColors.SurfaceCard,
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(MelodifyIcons.Dns, contentDescription = null, tint = MelodifyColors.ElectricLime)
                    Spacer(Modifier.width(8.dp))
                    Text("Backend Melodify", style = MaterialTheme.typography.titleLarge)
                }
                Spacer(Modifier.height(6.dp))
                SelectionContainer {
                    Text(
                        text = "Nenhuma chave privada fica armazenada no APK. Deezer, Audius, LRCLIB, YouTube e Gemini rodam protegidos no servidor.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MelodifyColors.TextSecondary
                    )
                }
                Spacer(Modifier.height(12.dp))
                OutlinedTextField(
                    value = urlDraft,
                    onValueChange = { urlDraft = it },
                    label = { Text("URL do servidor") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Button(
                        onClick = { onSaveBaseUrl(urlDraft) },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = MelodifyColors.ElectricLime,
                            contentColor = Color.Black
                        )
                    ) {
                        Text("Salvar URL", fontWeight = FontWeight.SemiBold)
                    }
                    OutlinedButton(onClick = onRefreshBackend) {
                        Icon(Icons.Rounded.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Testar")
                    }
                }
                Spacer(Modifier.height(10.dp))
                Text(
                    text = if (youtubeConfigured) {
                        "Integração YouTube: ativa no backend"
                    } else {
                        "Integração YouTube: não configurada no backend"
                    },
                    style = MaterialTheme.typography.bodyMedium,
                    color = if (youtubeConfigured) MelodifyColors.SuccessGreen else MelodifyColors.TextTertiary
                )
            }
        }

        Surface(
            color = MelodifyColors.SurfaceCard,
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text("Áudio e Compartilhamento", style = MaterialTheme.typography.titleLarge)
                OutlinedButton(
                    onClick = onOpenEq,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(MelodifyIcons.Equalizer, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Abrir Equalizador Nativo")
                }
                Button(
                    onClick = { shareTextIntent(context, "Catálogo Melodify", onBuildExportText()) },
                    modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MelodifyColors.SurfaceElevated,
                        contentColor = MelodifyColors.TextPrimary
                    )
                ) {
                    Icon(Icons.Rounded.Share, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Exportar / Compartilhar catálogo")
                }
            }
        }

        Spacer(Modifier.height(16.dp))
    }
}

@Composable
private fun StatCard(label: String, value: String, modifier: Modifier = Modifier) {
    Surface(
        color = MelodifyColors.SurfaceCard,
        shape = RoundedCornerShape(14.dp),
        modifier = modifier
    ) {
        Column(
            modifier = Modifier.padding(vertical = 14.dp, horizontal = 10.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(
                text = value,
                style = MaterialTheme.typography.headlineMedium,
                color = MelodifyColors.ElectricLime
            )
            Text(
                text = label,
                style = MaterialTheme.typography.bodyMedium,
                color = MelodifyColors.TextSecondary
            )
        }
    }
}
