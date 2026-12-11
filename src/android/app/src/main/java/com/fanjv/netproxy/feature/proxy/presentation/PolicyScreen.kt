package com.fanjv.netproxy.feature.proxy.presentation

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.add
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.core.content.edit
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.fanjv.netproxy.R
import com.fanjv.netproxy.core.ui.component.AppDialogButton
import com.fanjv.netproxy.core.ui.component.DialogActionRole
import com.fanjv.netproxy.core.ui.component.AppSnackbarHost
import com.fanjv.netproxy.core.ui.component.BlurredBar
import com.fanjv.netproxy.core.ui.component.AppContentCard
import com.fanjv.netproxy.core.ui.component.AppOverlayList
import com.fanjv.netproxy.core.ui.component.AppOverlayListDivider
import com.fanjv.netproxy.core.ui.component.ContentStatus
import com.fanjv.netproxy.core.ui.component.EmptyCatalog
import com.fanjv.netproxy.core.ui.component.ManagerMenu
import com.fanjv.netproxy.core.ui.component.appBarOverscroll
import com.fanjv.netproxy.core.ui.component.SnackbarNoticeEffect
import com.fanjv.netproxy.core.ui.component.deferredTopPadding
import com.fanjv.netproxy.core.ui.component.rememberAppSnackbarHostState
import com.fanjv.netproxy.core.ui.component.rememberBlurBackdrop
import com.fanjv.netproxy.core.ui.resolve
import com.fanjv.netproxy.feature.catalog.presentation.nodes.list.components.NodeCard
import com.fanjv.netproxy.feature.proxy.data.ALL_GROUP_TAG
import com.fanjv.netproxy.feature.proxy.data.AUTO_POLICY_TAG
import com.fanjv.netproxy.feature.proxy.data.PROXY_POLICY_TAG
import com.fanjv.netproxy.feature.proxy.data.REGION_GROUP_PREFIX
import com.fanjv.netproxy.feature.proxy.data.autoTagOf
import com.fanjv.netproxy.feature.proxy.data.PolicyGroup
import com.fanjv.netproxy.feature.proxy.data.PolicyMember
import com.fanjv.netproxy.feature.proxy.data.POLICY_NODE_PREVIEW_LIMIT
import com.fanjv.netproxy.feature.proxy.data.editablePolicyTypes
import com.fanjv.netproxy.feature.proxy.data.exitCards
import com.fanjv.netproxy.feature.proxy.data.filterByQuery
import com.fanjv.netproxy.feature.proxy.data.followedExitGroup
import com.fanjv.netproxy.navigation.LocalNavigator
import com.fanjv.netproxy.navigation.Route
import top.yukonga.miuix.kmp.basic.DropdownEntry
import top.yukonga.miuix.kmp.basic.DropdownItem
import top.yukonga.miuix.kmp.basic.Icon
import top.yukonga.miuix.kmp.basic.MiuixScrollBehavior
import top.yukonga.miuix.kmp.basic.PullToRefresh
import top.yukonga.miuix.kmp.basic.Scaffold
import top.yukonga.miuix.kmp.basic.SmallTitle
import top.yukonga.miuix.kmp.basic.Text
import com.fanjv.netproxy.core.ui.component.AppTopAppBar as TopAppBar
import top.yukonga.miuix.kmp.basic.rememberPullToRefreshState
import top.yukonga.miuix.kmp.blur.layerBackdrop
import top.yukonga.miuix.kmp.icon.MiuixIcons
import top.yukonga.miuix.kmp.icon.symbol.ExpandLess
import top.yukonga.miuix.kmp.icon.symbol.ExpandMore1
import top.yukonga.miuix.kmp.symbol.toImageVector
import com.fanjv.netproxy.core.ui.component.AppDialog as OverlayDialog
import com.fanjv.netproxy.core.ui.component.AppDropdown as OverlayDropdownPreference
import top.yukonga.miuix.kmp.theme.MiuixTheme
import top.yukonga.miuix.kmp.theme.MiuixTheme.colorScheme
import top.yukonga.miuix.kmp.utils.scrollEndHaptic

@Composable
internal fun PolicyScreen(
    bottomPadding: Dp,
    isActive: Boolean,
    viewModel: PolicyViewModel,
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val navigator = LocalNavigator.current
    val snackbar = rememberAppSnackbarHostState()
    val scroll = MiuixScrollBehavior()
    val pullToRefresh = rememberPullToRefreshState()
    val refreshTexts = listOf(
        stringResource(R.string.refresh_pulling),
        stringResource(R.string.refresh_release),
        stringResource(R.string.refresh_refresh),
        stringResource(R.string.refresh_complete),
    )
    val backdrop = rememberBlurBackdrop()
    val barColor = if (backdrop != null) Color.Transparent else colorScheme.surface
    val context = LocalContext.current
    val preferences = remember(context) { context.getSharedPreferences("node_display", Context.MODE_PRIVATE) }
    var layout by remember { mutableIntStateOf(preferences.getInt("layout_style", 0).coerceIn(0, 1)) }
    var density by remember { mutableIntStateOf(preferences.getInt("density", preferences.getInt("columns", 2) - 1).coerceIn(0, 2)) }
    var cardSize by remember { mutableIntStateOf(preferences.getInt("item_size", 0).coerceIn(0, 2)) }
    var sort by remember { mutableIntStateOf(preferences.getInt("sort", 0).coerceIn(0, 3)) }
    var selectedTag by rememberSaveable { mutableStateOf("") }
    var expanded by rememberSaveable { mutableStateOf<List<String>?>(null) }
    var showDisplay by rememberSaveable { mutableStateOf(false) }
    var deleteTarget by remember { mutableStateOf<PolicyGroup?>(null) }
    var nodeQuery by rememberSaveable { mutableStateOf("") }
    var showAllNodes by rememberSaveable { mutableStateOf(false) }

    val allGroups = state.snapshot?.groups.orEmpty()
    // 系统出口（全部、地区）由代理页的地区卡选择，不单列页签；
    // 被其它组引用的自动测速组只作为成员存在（全局 Auto 与每个组的「xx Auto」）。
    val groups = allGroups.filterNot { group ->
        group.tag == ALL_GROUP_TAG ||
            group.tag.startsWith(REGION_GROUP_PREFIX) ||
            (group.type == "urltest" && allGroups.any { other ->
                other.tag != group.tag && other.items.any { it.tag == group.tag }
            })
    }
    val selectedIndex = groups.indexOfFirst { it.tag == selectedTag }.coerceAtLeast(0)
    val current = groups.getOrNull(selectedIndex)
    val openTags = expanded ?: listOfNotNull(current?.tag)
    val tabbed = layout == 0
    // 总出口页签下，节点区跟随当前档：选了地区就只看该地区，选「全部」就看全部节点。
    val focused = if (tabbed && current?.tag == PROXY_POLICY_TAG && !state.stale) {
        val exitTag = state.selectedMember(current).ifBlank { current.configuredDefault }
        state.snapshot?.followedExitGroup(exitTag) ?: current
    } else current
    val shown = if (tabbed) listOfNotNull(focused) else groups
    val canTest = state.live && !state.operating
    val canManageCurrent = !state.stale && !state.operating && current?.type in editablePolicyTypes
    val currentHasAuto = current != null && allGroups.any { it.tag == autoTagOf(current.tag) }
    val canToggleAuto = canManageCurrent && current?.tag != PROXY_POLICY_TAG && current?.tag != AUTO_POLICY_TAG

    SnackbarNoticeEffect(state.noticeId, state.notice.resolve(), state.noticeIsError, snackbar, viewModel::clearNotice)

    ManagerMenu(
        entries = listOf(DropdownEntry(items = listOf(
                                DropdownItem(
                                    text = stringResource(R.string.node_test_current_group),
                                    enabled = canTest && current?.items?.any { it.runtimeAvailable } == true,
                                    onClick = { current?.let { viewModel.delay(it.tag) } },
                                ),
                                DropdownItem(
                                    text = stringResource(R.string.node_display_settings),
                                    onClick = { showDisplay = true },
                                ),
                                DropdownItem(
                                    text = stringResource(R.string.policy_manage_groups),
                                    children = listOf(
                                        DropdownItem(
                                            text = stringResource(R.string.policy_add_group),
                                            enabled = !state.operating,
                                            onClick = { navigator.push(Route.PolicyGroupEdit()) },
                                        ),
                                        DropdownItem(
                                            text = stringResource(R.string.policy_edit_current_group),
                                            enabled = canManageCurrent,
                                            onClick = { current?.let { navigator.push(Route.PolicyGroupEdit(it.tag)) } },
                                        ),
                                        DropdownItem(
                                            text = stringResource(
                                                if (currentHasAuto) R.string.policy_auto_turn_off
                                                else R.string.policy_auto_turn_on
                                            ),
                                            enabled = canToggleAuto,
                                            onClick = { current?.let { viewModel.toggleAuto(it.tag) } },
                                        ),
                                        DropdownItem(
                                            text = stringResource(R.string.policy_delete_current_group),
                                            // Proxy 是总出口，删了路由规则就全悬空：直接置灰并说明原因，
                                            // 不能让用户点完确认框才发现没反应。
                                            enabled = canManageCurrent && current?.tag != PROXY_POLICY_TAG,
                                            summary = if (current?.tag == PROXY_POLICY_TAG) {
                                                stringResource(R.string.policy_delete_proxy_forbidden)
                                            } else null,
                                            onClick = { deleteTarget = current },
                                        ),
                                    ),
                                ),
        ))),
        description = stringResource(R.string.more_actions),
    ) { moreButton ->
    Scaffold(
        snackbarHost = { AppSnackbarHost(snackbar, Modifier.padding(bottom = bottomPadding)) },
        topBar = {
            BlurredBar(backdrop) {
                TopAppBar(
                    title = stringResource(R.string.proxies),
                    color = barColor,
                    scrollBehavior = scroll,
                    actions = { moreButton() },
                    bottomContent = {
                        if (tabbed && groups.isNotEmpty()) {
                            PolicyGroupTabs(
                                labels = groups.map { group ->
                                    if (group.tag == PROXY_POLICY_TAG) stringResource(R.string.policy_tab_default) else group.tag
                                },
                                selectedIndex = selectedIndex,
                                onSelect = { index -> groups.getOrNull(index)?.let { selectedTag = it.tag } },
                                backdrop = backdrop,
                                modifier = Modifier.padding(horizontal = 12.dp).padding(bottom = 6.dp)
                                    .deferredTopPadding { 12.dp * (1f - scroll.state.collapsedFraction) },
                            )
                        }
                    },
                )
            }
        },
        contentWindowInsets = WindowInsets.systemBars.add(WindowInsets.displayCutout).only(WindowInsetsSides.Horizontal),
    ) { padding ->
        val direction = LocalLayoutDirection.current
        Box(Modifier.fillMaxSize().then(if (backdrop != null) Modifier.layerBackdrop(backdrop) else Modifier)) {
            PullToRefresh(
                isRefreshing = state.refreshing,
                onRefresh = { viewModel.refresh(showProgress = true) },
                pullToRefreshState = pullToRefresh,
                topAppBarScrollBehavior = scroll,
                refreshTexts = refreshTexts,
                contentPadding = PaddingValues(
                    top = padding.calculateTopPadding() + if (tabbed) 6.dp else 0.dp,
                    start = padding.calculateStartPadding(direction),
                    end = padding.calculateEndPadding(direction),
                ),
            ) {
                if (groups.isEmpty() && isActive) {
                    ContentStatus(
                        padding = PaddingValues(top = padding.calculateTopPadding(), bottom = bottomPadding),
                        text = stringResource(if (state.stale) R.string.nodes_read_failed else R.string.policy_empty),
                        loading = state.loading,
                    )
                }
                val spacing = if (density == 2) 8.dp else 10.dp
                val gridState = key(layout, if (tabbed) current?.tag else null) { rememberLazyGridState() }
                LazyVerticalGrid(
                    columns = GridCells.Fixed(density + 1),
                    state = gridState,
                    modifier = Modifier.fillMaxSize().scrollEndHaptic().appBarOverscroll(scroll)
                        .nestedScroll(scroll.nestedScrollConnection),
                    contentPadding = PaddingValues(
                        start = padding.calculateStartPadding(direction) + 12.dp,
                        top = padding.calculateTopPadding() + if (tabbed) 6.dp else 12.dp,
                        end = padding.calculateEndPadding(direction) + 12.dp,
                        bottom = padding.calculateBottomPadding() + bottomPadding + 84.dp,
                    ),
                    horizontalArrangement = Arrangement.spacedBy(spacing),
                    verticalArrangement = Arrangement.spacedBy(spacing),
                    overscrollEffect = null
                ) {
                    if (groups.isNotEmpty() && (state.stale || state.runtimeUnavailable)) {
                        item(key = "status", span = { GridItemSpan(maxLineSpan) }) {
                            SmallTitle(stringResource(
                                if (state.stale) R.string.nodes_read_failed else R.string.policy_runtime_unavailable
                            ))
                        }
                    }
                    if (tabbed && current?.tag == PROXY_POLICY_TAG) {
                        val cards = state.snapshot?.exitCards().orEmpty()
                        if (cards.isNotEmpty()) {
                            item(key = "exits", span = { GridItemSpan(maxLineSpan) }) {
                                PolicyExitRow(
                                    cards = cards,
                                    enabled = !state.operating && !state.stale,
                                    onSelect = { card -> viewModel.select(PROXY_POLICY_TAG, card.tag) },
                                )
                            }
                        }
                        if ((focused?.items?.size ?: 0) > 1) {
                            item(key = "search", span = { GridItemSpan(maxLineSpan) }) {
                                PolicyNodeSearch(value = nodeQuery, onValueChange = { nodeQuery = it })
                            }
                        }
                    }
                    shown.forEach { group ->
                        val all = group.displayMembers(sort, state.live).filterByQuery(nodeQuery)
                        // 未筛选时先只铺前 30 条：几百个节点全量铺开会把地区卡挤到屏幕外。
                        val members = if (nodeQuery.isBlank() && !showAllNodes) all.take(POLICY_NODE_PREVIEW_LIMIT) else all
                        val open = tabbed || group.tag in openTags
                        if (!tabbed) {
                            item(key = "group:${group.tag}", span = { GridItemSpan(maxLineSpan) }) {
                                PolicyGroupHeader(group.tag, all.size, open) {
                                    selectedTag = group.tag
                                    expanded = if (open) openTags - group.tag else openTags + group.tag
                                }
                            }
                        }
                        if (open) {
                            if (group.unavailableProviders.isNotEmpty()) {
                                item(key = "providers:${group.tag}", span = { GridItemSpan(maxLineSpan) }) {
                                    SmallTitle(stringResource(R.string.policy_providers_unavailable, group.unavailableProviders.joinToString()))
                                }
                            }
                            if (members.isEmpty()) {
                                item(key = "empty:${group.tag}", span = { GridItemSpan(maxLineSpan) }) {
                                    EmptyCatalog(
                                        text = stringResource(R.string.node_group_empty),
                                        onRefresh = null,
                                        modifier = Modifier.fillMaxWidth().padding(vertical = 32.dp),
                                    )
                                }
                            }
                            items(members, key = { member ->
                                "member:${group.tag.length}:${group.tag}${member.tag}"
                            }) { member ->
                                NodeCard(
                                    title = member.label(),
                                    protocol = member.type.uppercase(),
                                    latency = member.delay.takeIf { state.live && it > 0 }?.toString(),
                                    selected = state.selectedMember(group) == member.tag,
                                    enabled = state.canSelect(group, member),
                                    itemSize = cardSize,
                                    onClick = { viewModel.select(group.tag, member.tag) },
                                )
                            }
                            if (all.size > members.size) {
                                item(key = "more:${group.tag}", span = { GridItemSpan(maxLineSpan) }) {
                                    PolicyShowAll(all.size) { showAllNodes = true }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    }

    val target = deleteTarget
    OverlayDialog(
        show = target != null,
        title = stringResource(R.string.policy_delete_current_group),
        summary = target?.let { stringResource(R.string.policy_delete_group_summary, it.tag) },
        onDismissRequest = { deleteTarget = null },
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            AppDialogButton(
                text = stringResource(R.string.common_cancel),
                onClick = { deleteTarget = null },
                modifier = Modifier.weight(1f),
            )
            AppDialogButton(
                text = stringResource(R.string.common_delete),
                onClick = {
                    deleteTarget = null
                    target?.let { viewModel.deleteGroup(it.tag, it.type) }
                },
                enabled = target != null && !state.stale && !state.operating,
                modifier = Modifier.weight(1f),
                role = DialogActionRole.Destructive,
            )
        }
    }

    OverlayDialog(
        show = showDisplay,
        title = stringResource(R.string.node_display_settings),
        onDismissRequest = { showDisplay = false },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            AppOverlayList(Modifier.fillMaxWidth()) {
                OverlayDropdownPreference(
                    title = stringResource(R.string.node_layout_style),
                    items = listOf(stringResource(R.string.node_layout_tabs), stringResource(R.string.node_layout_list)),
                    selectedIndex = layout,
                    onSelectedIndexChange = { layout = it; preferences.edit { putInt("layout_style", it) } },
                )
                AppOverlayListDivider()
                OverlayDropdownPreference(
                    title = stringResource(R.string.node_sort),
                    items = listOf(R.string.node_sort_default, R.string.node_sort_name, R.string.node_sort_protocol,
                        R.string.node_sort_latency).map { stringResource(it) },
                    selectedIndex = sort,
                    onSelectedIndexChange = { sort = it; preferences.edit { putInt("sort", it) } },
                )
                AppOverlayListDivider()
                OverlayDropdownPreference(
                    title = stringResource(R.string.node_density),
                    items = listOf(R.string.node_density_spacious, R.string.node_density_standard,
                        R.string.node_density_compact).map { stringResource(it) },
                    selectedIndex = density,
                    onSelectedIndexChange = { density = it; preferences.edit { putInt("density", it) } },
                )
                AppOverlayListDivider()
                OverlayDropdownPreference(
                    title = stringResource(R.string.node_card_size),
                    items = listOf(R.string.node_card_size_standard, R.string.node_card_size_compact,
                        R.string.node_card_size_minimal).map { stringResource(it) },
                    selectedIndex = cardSize,
                    onSelectedIndexChange = { cardSize = it; preferences.edit { putInt("item_size", it) } },
                )
            }
            AppDialogButton(
                text = stringResource(R.string.common_done),
                modifier = Modifier.fillMaxWidth(),
                role = DialogActionRole.Primary,
                onClick = { showDisplay = false },
            )
        }
    }
}

@Composable
private fun PolicyGroupHeader(name: String, count: Int, expanded: Boolean, onClick: () -> Unit) {
    AppContentCard(
        modifier = Modifier.fillMaxWidth(),
        cornerRadius = 16.dp,
        insideMargin = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
        onClick = onClick,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(
                    text = name,
                    style = MiuixTheme.textStyles.body1.copy(fontWeight = FontWeight.Medium),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = stringResource(R.string.node_count, count),
                    style = MiuixTheme.textStyles.body2,
                    color = colorScheme.onSurfaceVariantActions,
                )
            }
            Icon(
                imageVector = if (expanded) MiuixIcons.Symbol.ExpandLess.toImageVector() else MiuixIcons.Symbol.ExpandMore1.toImageVector(),
                contentDescription = null,
                modifier = Modifier.size(20.dp),
                tint = colorScheme.onSurfaceVariantActions,
            )
        }
    }
}

internal val PolicyMember.displayName: String
    get() = name.ifEmpty { tag }

/** 全局 `Auto` 与各组内层「xx Auto」都是自动选路入口，列表里统一显示为「自动」。 */
internal val PolicyMember.isAutoMember: Boolean
    get() = tag == AUTO_POLICY_TAG || (!tag.contains('/') && tag.endsWith(" Auto"))

@Composable
internal fun PolicyMember.label(): String = when {
    isAutoMember -> stringResource(R.string.policy_member_auto)
    tag == "direct" -> stringResource(R.string.policy_member_direct)
    tag == "block" -> stringResource(R.string.policy_member_block)
    else -> displayName
}

internal fun PolicyGroup.displayMembers(sort: Int, live: Boolean): List<PolicyMember> {
    val ordered = when (sort) {
        1 -> items.sortedBy { it.displayName.lowercase() }
        2 -> items.sortedWith(compareBy<PolicyMember> { it.type }.thenBy { it.displayName.lowercase() })
        3 -> if (live) items.sortedBy { it.delay.takeIf { delay -> delay > 0 } ?: Int.MAX_VALUE } else items
        else -> items
    }
    // 「自动」始终置顶，其余保持所选排序。
    return ordered.sortedBy { if (it.isAutoMember) 0 else 1 }
}
