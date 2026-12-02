package com.fanjv.netproxy.feature.proxy.presentation

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.fanjv.netproxy.R
import com.fanjv.netproxy.core.ui.component.AppDialogButton
import com.fanjv.netproxy.core.ui.component.DialogActionRole
import top.yukonga.miuix.kmp.basic.Text
import top.yukonga.miuix.kmp.preference.CheckboxPreference
import top.yukonga.miuix.kmp.theme.MiuixTheme
import top.yukonga.miuix.kmp.theme.MiuixTheme.colorScheme
import com.fanjv.netproxy.core.ui.component.AppDialog as OverlayDialog

/**
 * 「选中的订阅」：决定 Auto 从哪些订阅里取节点。
 *
 * 只改 Auto 的 `providers` / `use_all_providers`，不动 Proxy，也不过滤代理页的节点网格——
 * 手动选节点始终可用，这里只影响自动测速的候选池。
 */
@Composable
internal fun PolicySourceDialog(
    state: PolicySourceState,
    onToggleAll: (Boolean) -> Unit,
    onToggleProvider: (String) -> Unit,
    onDismiss: () -> Unit,
    onApply: () -> Unit,
) {
    val document = state.document
    OverlayDialog(
        show = true,
        title = stringResource(R.string.policy_sources_title),
        onDismissRequest = onDismiss,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (document == null) {
                Text(
                    text = stringResource(R.string.policy_sources_loading),
                    color = colorScheme.onSurfaceVariantSummary,
                )
            } else {
                LazyColumn(
                    modifier = Modifier.heightIn(max = 360.dp).weight(1f, fill = false),
                    overscrollEffect = null,
                ) {
                    item(key = "all") {
                        CheckboxPreference(
                            title = stringResource(R.string.policy_sources_all),
                            summary = stringResource(R.string.policy_sources_all_summary),
                            checked = state.useAll,
                            insideMargin = PaddingValues(vertical = 12.dp),
                            onCheckedChange = onToggleAll,
                        )
                    }
                    if (!state.useAll) {
                        items(document.providerChoices, key = { it }) { tag ->
                            val info = document.providerDetails[tag]
                            CheckboxPreference(
                                title = tag,
                                summary = when {
                                    info == null -> null
                                    info.failed -> stringResource(R.string.policy_sources_failed, info.nodeCount)
                                    else -> stringResource(R.string.node_count, info.nodeCount)
                                },
                                checked = tag in state.selected,
                                insideMargin = PaddingValues(vertical = 12.dp),
                                onCheckedChange = { onToggleProvider(tag) },
                            )
                        }
                    }
                }
                if (!state.useAll) {
                    Text(
                        text = stringResource(R.string.policy_sources_hint),
                        modifier = Modifier.padding(horizontal = 4.dp),
                        color = colorScheme.onSurfaceVariantSummary,
                        style = MiuixTheme.textStyles.footnote1,
                    )
                }
            }
            Text(
                text = stringResource(R.string.policy_sources_reload),
                modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp),
                color = colorScheme.onSurfaceVariantSummary,
                style = MiuixTheme.textStyles.footnote1,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                AppDialogButton(
                    text = stringResource(R.string.common_cancel),
                    modifier = Modifier.weight(1f),
                    onClick = onDismiss,
                )
                AppDialogButton(
                    text = stringResource(R.string.policy_sources_apply),
                    modifier = Modifier.weight(1f),
                    role = DialogActionRole.Primary,
                    enabled = !state.saving && document != null && (state.useAll || state.selected.isNotEmpty()),
                    onClick = onApply,
                )
            }
        }
    }
}
