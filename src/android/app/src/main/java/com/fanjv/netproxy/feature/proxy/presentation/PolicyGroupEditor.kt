package com.fanjv.netproxy.feature.proxy.presentation

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.add
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.fanjv.netproxy.R
import com.fanjv.netproxy.core.di.netProxyViewModel
import com.fanjv.netproxy.core.ui.component.AppDialogButton
import com.fanjv.netproxy.core.ui.component.DialogActionRole
import com.fanjv.netproxy.core.ui.component.AdaptiveTopAppBar
import com.fanjv.netproxy.core.ui.component.BackIconButton
import com.fanjv.netproxy.core.ui.component.BlurredBar
import com.fanjv.netproxy.core.ui.component.CardItem
import com.fanjv.netproxy.core.ui.component.groupedCardSection
import com.fanjv.netproxy.core.ui.component.rememberBlurBackdrop
import com.fanjv.netproxy.core.ui.resolve
import com.fanjv.netproxy.feature.proxy.data.PolicyRegionPreset
import com.fanjv.netproxy.feature.proxy.data.regionPresets
import top.yukonga.miuix.kmp.basic.BasicComponent
import top.yukonga.miuix.kmp.basic.Icon
import com.fanjv.netproxy.core.ui.component.AppBarButton as IconButton
import top.yukonga.miuix.kmp.basic.InfiniteProgressIndicator
import top.yukonga.miuix.kmp.basic.MiuixScrollBehavior
import top.yukonga.miuix.kmp.basic.Scaffold
import top.yukonga.miuix.kmp.basic.Text
import top.yukonga.miuix.kmp.basic.TextField
import top.yukonga.miuix.kmp.blur.layerBackdrop
import top.yukonga.miuix.kmp.icon.MiuixIcons
import top.yukonga.miuix.kmp.icon.symbol.ExpandLess
import top.yukonga.miuix.kmp.icon.symbol.ExpandMore1
import top.yukonga.miuix.kmp.icon.symbol.Ok
import top.yukonga.miuix.kmp.symbol.toImageVector
import com.fanjv.netproxy.core.ui.component.AppDialog as OverlayDialog
import top.yukonga.miuix.kmp.preference.ArrowPreference
import top.yukonga.miuix.kmp.preference.CheckboxPreference
import com.fanjv.netproxy.core.ui.component.AppDropdown as OverlayDropdownPreference
import top.yukonga.miuix.kmp.preference.SwitchPreference
import top.yukonga.miuix.kmp.theme.MiuixTheme
import top.yukonga.miuix.kmp.theme.MiuixTheme.colorScheme
import top.yukonga.miuix.kmp.utils.overScrollVertical
import top.yukonga.miuix.kmp.utils.scrollEndHaptic

private enum class PolicyPicker(val title: Int) {
    Members(R.string.policy_group_members),
    Providers(R.string.policy_group_providers),
}

@Composable
internal fun PolicyGroupEditorScreen(
    tag: String?,
    onBack: () -> Unit,
    viewModel: PolicyGroupEditorViewModel = netProxyViewModel(),
) {
    val state by viewModel.editor.collectAsStateWithLifecycle()
    LaunchedEffect(tag) { viewModel.openEditor(tag) }
    LaunchedEffect(state?.saved) { if (state?.saved == true) onBack() }

    val draft = state?.draft
    val document = state?.document
    val editing = tag != null
    val saving = state?.saving == true
    val enabled = !saving && state?.conflict != true
    val error = state?.error?.resolve().orEmpty()
    val change = viewModel::changeGroupDraft
    val scroll = MiuixScrollBehavior()
    val backdrop = rememberBlurBackdrop()
    val focus = LocalFocusManager.current
    var picker by rememberSaveable { mutableStateOf<PolicyPicker?>(null) }
    var advanced by rememberSaveable { mutableStateOf(false) }
    var pendingRegion by remember { mutableStateOf<PolicyRegionPreset?>(null) }
    // 选择器里每行的补充说明需要预先解析文案，避免在非 Composable 的 lambda 里取资源。
    val providerNodeCountFormat = stringResource(R.string.policy_provider_node_count)
    val providerFailedLabel = stringResource(R.string.policy_provider_update_failed)
    BackHandler(saving) { }

    Scaffold(
        topBar = {
            BlurredBar(backdrop) {
                AdaptiveTopAppBar(
                    title = stringResource(if (editing) R.string.policy_edit_group else R.string.policy_add_group),
                    color = if (backdrop != null) Color.Transparent else colorScheme.surface,
                    scrollBehavior = scroll,
                    navigationIcon = { BackIconButton { if (!saving) onBack() } },
                    actions = {
                        IconButton(
                            enabled = state?.canSave == true,
                            onClick = {
                                focus.clearFocus()
                                viewModel.saveEditor()
                            },
                        ) {
                            if (saving) InfiniteProgressIndicator(Modifier.size(20.dp))
                            else Icon(MiuixIcons.Symbol.Ok.toImageVector(), stringResource(R.string.save_text), tint = colorScheme.onSurface)
                        }
                    },
                )
            }
        },
        contentWindowInsets = WindowInsets.systemBars.add(WindowInsets.displayCutout)
            .only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom),
    ) { padding ->
        Box(Modifier.fillMaxSize().then(if (backdrop != null) Modifier.layerBackdrop(backdrop) else Modifier)) {
            LazyColumn(
                modifier = Modifier.fillMaxSize().imePadding().scrollEndHaptic().overScrollVertical()
                    .nestedScroll(scroll.nestedScrollConnection).padding(horizontal = 12.dp),
                contentPadding = padding,
                overscrollEffect = null,
            ) {
                if (state?.loading != false) {
                    item("progress") {
                        Box(Modifier.fillMaxWidth().padding(16.dp), contentAlignment = Alignment.Center) {
                            InfiniteProgressIndicator()
                        }
                    }
                }
                if (error.isNotBlank()) {
                    item("error") {
                        Text(error, Modifier.padding(horizontal = 14.dp, vertical = 12.dp), color = colorScheme.error)
                    }
                }
                if (draft == null || document == null) return@LazyColumn

                groupedCardSection("basics", { stringResource(R.string.basic_settings) }, buildList {
                    if (editing) {
                        add(CardItem("name") {
                            BasicComponent(title = stringResource(R.string.policy_group_name), summary = draft.tag)
                            Text(
                                stringResource(R.string.policy_group_name_locked),
                                Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
                                color = colorScheme.onSurfaceVariantSummary,
                                style = MiuixTheme.textStyles.footnote1,
                            )
                        })
                    } else {
                        add(CardItem("name") {
                            PolicyField(R.string.policy_group_name, draft.tag, enabled, first = true) { value ->
                                change { it.copy(tag = value) }
                            }
                            if (draft.tag.trim() in document.memberTags) {
                                Text(
                                    stringResource(R.string.policy_group_duplicate),
                                    Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
                                    color = colorScheme.error,
                                    style = MiuixTheme.textStyles.footnote1,
                                )
                            }
                        })
                    }
                    add(CardItem("type") {
                        val types = document.typeChoices
                        OverlayDropdownPreference(
                            title = stringResource(R.string.policy_group_type),
                            items = policyTypeLabels(
                                types,
                                selector = stringResource(R.string.policy_type_selector),
                                urltest = stringResource(R.string.policy_type_urltest),
                                loadbalance = stringResource(R.string.policy_type_loadbalance),
                            ),
                            selectedIndex = types.indexOf(draft.type).coerceAtLeast(0),
                            enabled = enabled,
                            onSelectedIndexChange = { index ->
                                val type = types[index]
                                change { it.copy(type = type, addAuto = it.addAuto && type == "selector") }
                            },
                        )
                    })
                    if (state?.regions.orEmpty().isNotEmpty()) add(CardItem("region") {
                        RegionChips(
                            presets = state?.regions.orEmpty(),
                            selected = draft.regionPresets,
                            enabled = enabled,
                            onSelect = { preset ->
                                // 已有固定成员时先确认，避免用户莫名丢掉已选节点。
                                if (draft.outbounds.isNotEmpty() && draft.regionPresets.isEmpty()) {
                                    pendingRegion = preset
                                } else {
                                    viewModel.toggleRegion(preset)
                                }
                            },
                            onClear = viewModel::clearRegion,
                        )
                    })
                }, titleTopPadding = 12.dp)

                groupedCardSection("sources", { stringResource(R.string.policy_group_sources) }, buildList {
                    if (draft.type == "selector" && document.canAddAuto) add(CardItem("add_auto") {
                        SwitchPreference(
                            title = stringResource(R.string.policy_add_auto),
                            summary = stringResource(R.string.policy_add_auto_summary),
                            checked = draft.addAuto,
                            enabled = enabled,
                            onCheckedChange = { value -> change { it.copy(addAuto = value) } },
                        )
                    })
                    add(CardItem("members") {
                        PolicyPickerPreference(PolicyPicker.Members, draft.outbounds.size, enabled) {
                            focus.clearFocus()
                            picker = PolicyPicker.Members
                        }
                    })
                    add(CardItem("all_providers") {
                        SwitchPreference(
                            title = stringResource(R.string.policy_group_all_providers),
                            summary = stringResource(R.string.policy_group_all_providers_summary),
                            checked = draft.useAll,
                            enabled = enabled,
                            onCheckedChange = { value -> change { it.copy(useAll = value) } },
                        )
                    })
                    if (!draft.useAll) add(CardItem("providers") {
                        if (document.providerChoices.isEmpty()) {
                            BasicComponent(
                                title = stringResource(R.string.policy_group_providers),
                                summary = stringResource(R.string.policy_group_no_providers),
                            )
                        } else {
                            val providerTotal = draft.providers.sumOf {
                                document.providerDetails[it]?.nodeCount ?: 0
                            }
                            // 有筛选条件时节点数会算不准，宁可不显示。
                            val providerSummary = when {
                                draft.providers.isEmpty() -> null
                                draft.include.isNotBlank() || draft.exclude.isNotBlank() ->
                                    stringResource(R.string.policy_provider_selected_count_only, draft.providers.size)
                                else -> stringResource(
                                    R.string.policy_provider_selected_summary,
                                    draft.providers.size,
                                    providerTotal,
                                )
                            }
                            PolicyPickerPreference(
                                PolicyPicker.Providers,
                                draft.providers.size,
                                enabled,
                                summary = providerSummary,
                            ) {
                                focus.clearFocus()
                                picker = PolicyPicker.Providers
                            }
                        }
                    })
                    if (draft.useAll || draft.providers.isNotEmpty()) add(CardItem("node_hint") {
                        Text(
                            stringResource(R.string.policy_group_node_hint),
                            Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                            color = colorScheme.onSurfaceVariantSummary,
                            style = MiuixTheme.textStyles.footnote1,
                        )
                    })
                })

                if (draft.type == "selector") {
                    groupedCardSection("behavior", { stringResource(R.string.policy_group_behavior) }, listOf(CardItem("default") {
                        val defaults = (listOf("") + draft.outbounds + draft.defaultMember).distinct()
                        OverlayDropdownPreference(
                            title = stringResource(R.string.policy_group_default),
                            items = defaults.map {
                                if (it.isEmpty()) {
                                    stringResource(R.string.policy_group_default_auto)
                                } else {
                                    policyMemberLabel(it)
                                }
                            },
                            selectedIndex = defaults.indexOf(draft.defaultMember).coerceAtLeast(0),
                            enabled = enabled,
                            onSelectedIndexChange = { index -> change { it.copy(defaultMember = defaults[index]) } },
                        )
                    }))
                } else if (draft.type == "urltest") {
                    groupedCardSection("behavior", { stringResource(R.string.policy_group_behavior) }, listOf(
                        CardItem("url") {
                            PolicyField(R.string.policy_group_test_url, draft.testUrl, enabled, first = true) { value ->
                                change { it.copy(testUrl = value.trim()) }
                            }
                        },
                        CardItem("interval") {
                            PolicyField(R.string.policy_group_test_interval, draft.testInterval, enabled) { value ->
                                change { it.copy(testInterval = value.trim()) }
                            }
                        },
                    ))
                }

                if (draft.useAll || draft.providers.isNotEmpty() || draft.include.isNotEmpty() || draft.exclude.isNotEmpty()) {
                    groupedCardSection("advanced", { stringResource(R.string.inbound_advanced) }, buildList {
                        add(CardItem("filters") {
                            BasicComponent(
                                title = stringResource(R.string.policy_group_filters),
                                endActions = {
                                    Icon(
                                        if (advanced) MiuixIcons.Symbol.ExpandLess.toImageVector() else MiuixIcons.Symbol.ExpandMore1.toImageVector(),
                                        contentDescription = null,
                                        tint = colorScheme.onSurfaceVariantActions,
                                    )
                                },
                                onClick = { advanced = !advanced },
                            )
                        })
                        if (advanced) {
                            if (draft.regionPresets.isNotEmpty()) {
                                // 地区模式下正则由预设生成，直接暴露给用户只会造成误改。
                                add(CardItem("region_generated") {
                                    Text(
                                        stringResource(R.string.policy_region_generated),
                                        Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                                        color = colorScheme.onSurfaceVariantSummary,
                                        style = MiuixTheme.textStyles.footnote1,
                                    )
                                })
                            } else {
                                add(CardItem("include") {
                                    PolicyField(R.string.policy_group_include, draft.include, enabled) { value ->
                                        change { it.copy(include = value) }
                                    }
                                })
                                add(CardItem("exclude") {
                                    PolicyField(R.string.policy_group_exclude, draft.exclude, enabled) { value ->
                                        change { it.copy(exclude = value) }
                                    }
                                })
                            }
                        }
                    })
                }
                item("bottom") { Spacer(Modifier.height(16.dp)) }
            }
        }
    }

    if (draft != null && document != null) picker?.let { kind ->
        val members = kind == PolicyPicker.Members
        PolicyChoicesDialog(
            kind = kind,
            selected = if (members) draft.outbounds else draft.providers,
            choices = if (members) {
                document.memberTags.filter { it != (tag ?: draft.tag.trim()) }
            } else document.providerChoices,
            detail = if (members) {
                { null }
            } else {
                val details = document.providerDetails
                { provider ->
                    details[provider]?.let { info ->
                        val base = providerNodeCountFormat.format(info.nodeCount)
                        if (info.failed) "$base · $providerFailedLabel" else base
                    }
                }
            },
            onDismiss = { picker = null },
            onApply = { next ->
                if (members) change { current ->
                    current.copy(
                        outbounds = next,
                        defaultMember = current.defaultMember.takeUnless { it in current.outbounds && it !in next }.orEmpty(),
                    )
                } else change { it.copy(providers = next) }
                picker = null
            },
        )
    }

    pendingRegion?.let { preset ->
        OverlayDialog(
            show = true,
            title = stringResource(R.string.policy_region_confirm_title),
            onDismissRequest = { pendingRegion = null },
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    stringResource(R.string.policy_region_confirm_body, draft?.outbounds?.size ?: 0),
                    color = colorScheme.onSurfaceVariantSummary,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    AppDialogButton(
                        stringResource(R.string.common_cancel),
                        modifier = Modifier.weight(1f),
                        onClick = { pendingRegion = null },
                    )
                    AppDialogButton(
                        stringResource(R.string.common_done),
                        modifier = Modifier.weight(1f),
                        role = DialogActionRole.Primary,
                        onClick = {
                            pendingRegion = null
                            viewModel.toggleRegion(preset)
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun PolicyField(
    label: Int, value: String, enabled: Boolean, first: Boolean = false, onChange: (String) -> Unit,
) {
    TextField(
        value = value,
        onValueChange = onChange,
        label = stringResource(label),
        enabled = enabled,
        singleLine = true,
        modifier = Modifier.fillMaxWidth().padding(start = 12.dp, top = if (first) 12.dp else 0.dp, end = 12.dp, bottom = 12.dp),
    )
}

@Composable
private fun PolicyPickerPreference(
    kind: PolicyPicker,
    count: Int,
    enabled: Boolean,
    summary: String? = null,
    onClick: () -> Unit,
) {
    ArrowPreference(
        title = stringResource(kind.title),
        summary = summary ?: if (count == 0) stringResource(R.string.policy_group_no_sources)
            else stringResource(R.string.policy_group_selected_count, count),
        enabled = enabled,
        onClick = onClick,
    )
}

@Composable
private fun PolicyChoicesDialog(
    kind: PolicyPicker,
    selected: List<String>,
    choices: List<String>,
    detail: (String) -> String? = { null },
    onDismiss: () -> Unit,
    onApply: (List<String>) -> Unit,
) {
    var checked by rememberSaveable(kind, selected) { mutableStateOf(ArrayList(selected)) }
    val entries = (choices + selected).distinct()
    OverlayDialog(show = true, title = stringResource(kind.title), onDismissRequest = onDismiss) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (entries.isEmpty()) {
                Text(stringResource(R.string.policy_group_no_choices), color = colorScheme.onSurfaceVariantSummary)
            } else {
                LazyColumn(Modifier.heightIn(max = 360.dp).weight(1f, fill = false), overscrollEffect = null) {
                    items(entries, key = { it }) { choice ->
                        CheckboxPreference(
                            title = if (kind == PolicyPicker.Members) policyMemberLabel(choice) else choice,
                            summary = detail(choice),
                            checked = choice in checked,
                            insideMargin = PaddingValues(vertical = 12.dp),
                            onCheckedChange = { value ->
                                checked = ArrayList(if (value) checked + choice else checked - choice)
                            },
                        )
                    }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                AppDialogButton(stringResource(R.string.common_cancel), modifier = Modifier.weight(1f), onClick = onDismiss)
                AppDialogButton(
                    stringResource(R.string.common_done), modifier = Modifier.weight(1f),
                    role = DialogActionRole.Primary, onClick = { onApply(checked) },
                )
            }
        }
    }
}

/** 类型下拉的显示文案；构建号与内核字段名仍用原始 type。 */
private fun policyTypeLabels(
    types: List<String>,
    selector: String,
    urltest: String,
    loadbalance: String,
): List<String> = types.map {
    when (it) {
        "selector" -> selector
        "urltest" -> urltest
        "loadbalance" -> loadbalance
        else -> it
    }
}

/** 内置出口显示为中文；其余 tag（订阅节点、自建组）保持原样。 */
@Composable
private fun policyMemberLabel(tag: String): String = when (tag) {
    "Proxy" -> stringResource(R.string.policy_member_proxy)
    "Auto" -> stringResource(R.string.policy_member_auto)
    "direct" -> stringResource(R.string.policy_member_direct)
    "block" -> stringResource(R.string.policy_member_block)
    else -> tag
}

/**
 * 地区选择：只列出当前真正有节点的地区，点一下即完成配置，并提供「清除地区」退出。
 */
@Composable
private fun RegionChips(
    presets: List<PolicyRegionPreset>,
    selected: List<PolicyRegionPreset>,
    enabled: Boolean,
    onSelect: (PolicyRegionPreset) -> Unit,
    onClear: () -> Unit,
) {
    Column(Modifier.padding(vertical = 8.dp)) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = stringResource(R.string.policy_region_title),
                modifier = Modifier.weight(1f),
                style = MiuixTheme.textStyles.body2,
            )
            if (selected.isNotEmpty() && enabled) {
                Text(
                    text = stringResource(R.string.policy_region_clear),
                    modifier = Modifier
                        .clip(RoundedCornerShape(50))
                        .clickable(onClick = onClear)
                        .padding(horizontal = 8.dp, vertical = 4.dp),
                    color = colorScheme.primary,
                    style = MiuixTheme.textStyles.footnote1,
                )
            }
        }
        LazyRow(
            modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
            contentPadding = PaddingValues(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            items(presets.size) { index ->
                val preset = presets[index]
                val active = preset in selected
                Text(
                    text = preset.label,
                    modifier = Modifier
                        .clip(RoundedCornerShape(50))
                        .background(if (active) colorScheme.primaryContainer else colorScheme.surfaceContainer)
                        .clickable(enabled = enabled) { onSelect(preset) }
                        .padding(horizontal = 14.dp, vertical = 6.dp),
                    color = if (active) colorScheme.onPrimaryContainer else colorScheme.onSurface,
                    style = MiuixTheme.textStyles.footnote1,
                )
            }
        }
        if (selected.isEmpty()) {
            Text(
                text = stringResource(R.string.policy_region_multi_hint),
                modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 8.dp),
                color = colorScheme.onSurfaceVariantSummary,
                style = MiuixTheme.textStyles.footnote1,
            )
        } else {
            Text(
                text = stringResource(
                    R.string.policy_region_hint,
                    selected.sortedBy { it.ordinal }.joinToString("、") { it.label },
                ),
                modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 8.dp),
                color = colorScheme.onSurfaceVariantSummary,
                style = MiuixTheme.textStyles.footnote1,
            )
        }
    }
}
