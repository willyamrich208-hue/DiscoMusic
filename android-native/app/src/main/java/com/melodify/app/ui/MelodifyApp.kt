package com.melodify.app.ui

import com.melodify.app.ui.theme.MelodifyIcons

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AccountCircle
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.melodify.app.data.model.MusicTrack
import com.melodify.app.ui.components.CreatePlaylistDialog
import com.melodify.app.ui.components.EditTrackDialog
import com.melodify.app.ui.components.ImportUrlDialog
import com.melodify.app.ui.components.MiniPlayerBar
import com.melodify.app.ui.components.QueueSheet
import com.melodify.app.ui.components.QuickEqSheet
import com.melodify.app.ui.components.TrackContextMenuSheet
import com.melodify.app.ui.screens.AccountScreen
import com.melodify.app.ui.screens.DiscoverScreen
import com.melodify.app.ui.screens.HomeScreen
import com.melodify.app.ui.screens.LibraryScreen
import com.melodify.app.ui.screens.LyricsStageScreen
import com.melodify.app.ui.screens.PlayerScreen
import com.melodify.app.ui.screens.SearchScreen
import com.melodify.app.ui.theme.MelodifyColors

private enum class MelodifyTab(
    val route: String,
    val label: String,
    val icon: ImageVector
) {
    HOME("home", "Início", Icons.Rounded.Home),
    DISCOVER("discover", "Discover", MelodifyIcons.Explore),
    SEARCH("search", "Buscar", Icons.Rounded.Search),
    LIBRARY("library", "Biblioteca", MelodifyIcons.LibraryMusic),
    ACCOUNT("account", "Conta", Icons.Rounded.AccountCircle)
}

@Composable
fun MelodifyApp(viewModel: MelodifyViewModel) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val playbackState by viewModel.playbackState.collectAsStateWithLifecycle()
    val navController = rememberNavController()
    val navBackStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = navBackStackEntry?.destination?.route ?: MelodifyTab.HOME.route

    val snackbarHostState = remember { SnackbarHostState() }

    var showPlayer by remember { mutableStateOf(false) }
    var showLyricsStage by remember { mutableStateOf(false) }
    var showEqSheet by remember { mutableStateOf(false) }
    var showQueueSheet by remember { mutableStateOf(false) }
    var showImportDialog by remember { mutableStateOf(false) }
    var showCreatePlaylistDialog by remember { mutableStateOf(false) }
    var menuTrack by remember { mutableStateOf<MusicTrack?>(null) }
    var editingTrack by remember { mutableStateOf<MusicTrack?>(null) }

    val activeTrack = playbackState.activeTrack

    LaunchedEffect(uiState.statusMessage) {
        val msg = uiState.statusMessage ?: return@LaunchedEffect
        snackbarHostState.showSnackbar(msg)
        viewModel.clearStatusMessage()
    }

    LaunchedEffect(uiState.errorMessage, playbackState.errorMessage) {
        val err = uiState.errorMessage ?: playbackState.errorMessage ?: return@LaunchedEffect
        snackbarHostState.showSnackbar(err)
        viewModel.clearErrorMessage()
    }

    // Native Android back button hierarchy
    BackHandler(enabled = showLyricsStage || showPlayer || showEqSheet || showQueueSheet || menuTrack != null) {
        when {
            showLyricsStage -> showLyricsStage = false
            showEqSheet -> showEqSheet = false
            showQueueSheet -> showQueueSheet = false
            menuTrack != null -> menuTrack = null
            showPlayer -> showPlayer = false
        }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        Scaffold(
            containerColor = MelodifyColors.Obsidian,
            snackbarHost = { SnackbarHost(snackbarHostState) },
            bottomBar = {
                Column {
                    if (activeTrack != null) {
                        MiniPlayerBar(
                            apiBaseUrl = uiState.apiBaseUrl,
                            track = activeTrack,
                            isPlaying = playbackState.isPlaying,
                            isBuffering = playbackState.isBuffering,
                            positionMs = playbackState.positionMs,
                            durationMs = playbackState.durationMs,
                            onOpenPlayer = { showPlayer = true },
                            onTogglePlay = { viewModel.playbackController.togglePlayPause() },
                            onSkipNext = { viewModel.playbackController.skipNext() }
                        )
                    }
                    NavigationBar(
                        containerColor = MelodifyColors.Graphite,
                        contentColor = MelodifyColors.TextPrimary
                    ) {
                        MelodifyTab.entries.forEach { tab ->
                            val selected = currentRoute == tab.route
                            NavigationBarItem(
                                selected = selected,
                                onClick = {
                                    navController.navigate(tab.route) {
                                        popUpTo(MelodifyTab.HOME.route) { saveState = true }
                                        launchSingleTop = true
                                        restoreState = true
                                    }
                                },
                                icon = { Icon(tab.icon, contentDescription = tab.label) },
                                label = { Text(tab.label) },
                                colors = NavigationBarItemDefaults.colors(
                                    selectedIconColor = MelodifyColors.Obsidian,
                                    selectedTextColor = MelodifyColors.ElectricLime,
                                    indicatorColor = MelodifyColors.ElectricLime,
                                    unselectedIconColor = MelodifyColors.TextSecondary,
                                    unselectedTextColor = MelodifyColors.TextTertiary
                                )
                            )
                        }
                    }
                }
            }
        ) { innerPadding ->
            NavHost(
                navController = navController,
                startDestination = MelodifyTab.HOME.route,
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
            ) {
                composable(MelodifyTab.HOME.route) {
                    HomeScreen(
                        apiBaseUrl = uiState.apiBaseUrl,
                        tracks = uiState.savedTracks,
                        activeTrackId = playbackState.activeTrackId,
                        isPlaying = playbackState.isPlaying,
                        isLoading = uiState.isLoadingLibrary,
                        onRefresh = { viewModel.refreshAll() },
                        onPlayTrack = { viewModel.playTrack(it, uiState.savedTracks) },
                        onOpenMenu = { menuTrack = it },
                        onToggleFavorite = { viewModel.toggleFavorite(it) },
                        onOpenDiscover = {
                            navController.navigate(MelodifyTab.DISCOVER.route) {
                                launchSingleTop = true
                            }
                        },
                        onOpenImportUrl = { showImportDialog = true },
                        onOpenEq = { showEqSheet = true }
                    )
                }

                composable(MelodifyTab.DISCOVER.route) {
                    DiscoverScreen(
                        apiBaseUrl = uiState.apiBaseUrl,
                        tracks = uiState.discoverTracks,
                        playlists = uiState.discoverPlaylists,
                        albums = uiState.discoverAlbums,
                        resolvedResult = uiState.resolvedResult,
                        isLoading = uiState.isLoadingDiscover,
                        isResolving = uiState.isResolvingLink,
                        isImporting = uiState.isImportingTrack,
                        onRefresh = { viewModel.loadDiscover() },
                        onResolveInput = { viewModel.resolveYoutubeInput(it) },
                        onClearResolved = { viewModel.clearResolvedResult() },
                        onPlayYoutubeTrack = { item, list -> viewModel.playYoutubeTrack(item, list) },
                        onPullYoutubeTrack = { viewModel.pullYoutubeTrack(it) },
                        onOpenImportUrl = { showImportDialog = true }
                    )
                }

                composable(MelodifyTab.SEARCH.route) {
                    SearchScreen(
                        apiBaseUrl = uiState.apiBaseUrl,
                        query = uiState.searchQuery,
                        localMatches = uiState.localSearchMatches,
                        youtubeMatches = uiState.searchYoutubeTracks,
                        activeTrackId = playbackState.activeTrackId,
                        isPlaying = playbackState.isPlaying,
                        isSearching = uiState.isSearching,
                        onQueryChange = { viewModel.updateSearchQuery(it) },
                        onPlayLocal = { viewModel.playTrack(it, uiState.localSearchMatches) },
                        onPlayYoutube = { item -> viewModel.playYoutubeTrack(item, uiState.searchYoutubeTracks) },
                        onPullYoutube = { viewModel.pullYoutubeTrack(it) },
                        onOpenMenu = { menuTrack = it }
                    )
                }

                composable(MelodifyTab.LIBRARY.route) {
                    LibraryScreen(
                        apiBaseUrl = uiState.apiBaseUrl,
                        savedTracks = uiState.savedTracks,
                        favoriteTracks = uiState.favoriteTracks,
                        recentTracks = uiState.recentTracks,
                        mostPlayedTracks = uiState.mostPlayedTracks,
                        playlists = uiState.playlists,
                        activeTrackId = playbackState.activeTrackId,
                        isPlaying = playbackState.isPlaying,
                        isLoading = uiState.isLoadingLibrary,
                        onRefresh = { viewModel.refreshAll() },
                        onPlayTrack = { track, queue -> viewModel.playTrack(track, queue) },
                        onToggleFavorite = { viewModel.toggleFavorite(it) },
                        onOpenMenu = { menuTrack = it },
                        onOpenCreatePlaylist = { showCreatePlaylistDialog = true },
                        onDeletePlaylist = { viewModel.deletePlaylist(it) }
                    )
                }

                composable(MelodifyTab.ACCOUNT.route) {
                    AccountScreen(
                        apiBaseUrl = uiState.apiBaseUrl,
                        youtubeConfigured = uiState.youtubeConfigured,
                        savedCount = uiState.savedTracks.size,
                        favoriteCount = uiState.favoriteTracks.size,
                        playlistCount = uiState.playlists.size,
                        onSaveBaseUrl = { viewModel.updateApiBaseUrl(it) },
                        onOpenEq = { showEqSheet = true },
                        onRefreshBackend = {
                            viewModel.refreshAll()
                            viewModel.loadDiscover()
                        },
                        onBuildExportText = { viewModel.exportCatalogSummary() }
                    )
                }
            }
        }

        // Expanded 3D Cover-Flow Player Overlay
        AnimatedVisibility(
            visible = showPlayer && activeTrack != null,
            enter = slideInVertically(initialOffsetY = { it / 2 }) + fadeIn(),
            exit = slideOutVertically(targetOffsetY = { it / 2 }) + fadeOut()
        ) {
            if (activeTrack != null) {
                PlayerScreen(
                    apiBaseUrl = uiState.apiBaseUrl,
                    playbackState = playbackState,
                    isResearchingLyrics = uiState.activeLyricsResearchTrackId == activeTrack.id,
                    onCollapse = { showPlayer = false },
                    onSelectTrack = { track ->
                        viewModel.playbackController.setQueueAndPlay(
                            tracks = playbackState.queue,
                            startTrackId = track.id,
                            autoPlay = true,
                            restorePositionMs = 0L
                        )
                    },
                    onTogglePlay = { viewModel.playbackController.togglePlayPause() },
                    onSkipNext = { viewModel.playbackController.skipNext() },
                    onSkipPrevious = { viewModel.playbackController.skipPrevious() },
                    onSeekTo = { viewModel.playbackController.seekTo(it) },
                    onToggleShuffle = { viewModel.playbackController.toggleShuffle() },
                    onCycleRepeat = { viewModel.playbackController.cycleRepeatMode() },
                    onOpenLyrics = {
                        viewModel.researchLyricsForTrack(activeTrack)
                        showLyricsStage = true
                    },
                    onOpenEq = { showEqSheet = true },
                    onOpenQueue = { showQueueSheet = true },
                    onOpenMenu = { menuTrack = activeTrack },
                    onToggleFavorite = { viewModel.toggleFavorite(activeTrack) }
                )
            }
        }

        // Pure Full-Screen Animated Synced Lyrics Stage (Single Exit Button)
        AnimatedVisibility(
            visible = showLyricsStage && activeTrack != null,
            enter = fadeIn(),
            exit = fadeOut()
        ) {
            if (activeTrack != null) {
                LyricsStageScreen(
                    track = activeTrack,
                    positionMs = playbackState.positionMs,
                    isPlaying = playbackState.isPlaying,
                    isResearching = uiState.activeLyricsResearchTrackId == activeTrack.id,
                    onExit = { showLyricsStage = false },
                    onSeekTo = { viewModel.playbackController.seekTo(it) },
                    onRetryResearch = { viewModel.researchLyricsForTrack(activeTrack, force = true) }
                )
            }
        }
    }

    if (showEqSheet) {
        QuickEqSheet(
            eqSettings = playbackState.eqSettings,
            onUpdateEq = { viewModel.updateEq(it) },
            onDismiss = { showEqSheet = false }
        )
    }

    if (showQueueSheet) {
        QueueSheet(
            apiBaseUrl = uiState.apiBaseUrl,
            queue = playbackState.queue,
            activeTrackId = playbackState.activeTrackId,
            isPlaying = playbackState.isPlaying,
            onSelectTrack = { track ->
                viewModel.playbackController.setQueueAndPlay(
                    tracks = playbackState.queue,
                    startTrackId = track.id,
                    autoPlay = true,
                    restorePositionMs = 0L
                )
            },
            onDismiss = { showQueueSheet = false }
        )
    }

    menuTrack?.let { selected ->
        TrackContextMenuSheet(
            apiBaseUrl = uiState.apiBaseUrl,
            track = selected,
            onDismiss = { menuTrack = null },
            onOpenLyrics = {
                viewModel.playTrack(selected)
                viewModel.researchLyricsForTrack(selected)
                showLyricsStage = true
            },
            onToggleFavorite = { viewModel.toggleFavorite(selected) },
            onEdit = { editingTrack = selected },
            onDelete = { viewModel.deleteTrack(selected) },
            onPullToLibrary = if (selected.isExternalPreview && !selected.youtubeId.isNullOrBlank()) {
                {
                    viewModel.pullYoutubeTrack(
                        com.melodify.app.data.model.YouTubeTrackItem(
                            id = selected.youtubeId,
                            title = selected.title,
                            artist = selected.artist,
                            album = selected.album,
                            duration = selected.duration,
                            coverUrl = selected.coverUrl,
                            streamUrl = selected.audioUrl,
                            link = selected.sourceUrl.orEmpty()
                        )
                    )
                }
            } else {
                null
            },
            onMessage = { viewModel.showMessage(it) }
        )
    }

    editingTrack?.let { track ->
        EditTrackDialog(
            track = track,
            onSave = { title, artist, album -> viewModel.editTrack(track, title, artist, album) },
            onDismiss = { editingTrack = null }
        )
    }

    if (showImportDialog) {
        ImportUrlDialog(
            isLoading = uiState.isImportingTrack,
            onImport = { url, title, artist -> viewModel.importFromUrl(url, title, artist) },
            onDismiss = { showImportDialog = false }
        )
    }

    if (showCreatePlaylistDialog) {
        CreatePlaylistDialog(
            onCreate = { title, desc -> viewModel.createPlaylist(title, desc) },
            onDismiss = { showCreatePlaylistDialog = false }
        )
    }
}
