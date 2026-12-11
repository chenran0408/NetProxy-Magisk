package com.fanjv.netproxy.feature.proxy.presentation

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Search
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.fanjv.netproxy.R
import com.fanjv.netproxy.feature.proxy.data.PolicyExitCard
import top.yukonga.miuix.kmp.basic.Icon
import top.yukonga.miuix.kmp.basic.Text
import top.yukonga.miuix.kmp.theme.MiuixTheme.colorScheme

/**
 * 总出口可选的一行档位：全部、各地区。
 *
 * 和节点卡同一列表、同一视觉语言，靠紧凑的高度保证节点区不被挤走；
 * 横向滑动，选中项自动滑入视野，避免「切了地区却看不见它在哪」。
 */
@Composable
internal fun PolicyExitRow(
    cards: List<PolicyExitCard>,
    enabled: Boolean,
    onSelect: (PolicyExitCard) -> Unit,
    modifier: Modifier = Modifier,
) {
    val listState = rememberLazyListState()
    val currentIndex = cards.indexOfFirst { it.current }
    LaunchedEffect(currentIndex, cards.size) {
        if (currentIndex >= 0) listState.animateScrollToItem(currentIndex)
    }
    LazyRow(
        state = listState,
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        contentPadding = PaddingValues(end = 12.dp),
    ) {
        items(cards, key = { it.tag }) { card ->
            val active = card.current
            val background = if (active) colorScheme.primaryContainer else colorScheme.surfaceContainer
            Column(
                modifier = Modifier
                    .widthIn(min = 96.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(background)
                    .clickable(enabled = enabled && !active) { onSelect(card) }
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(
                    text = card.label,
                    fontSize = 14.sp,
                    fontWeight = if (active) FontWeight.Medium else FontWeight.Normal,
                    color = if (active) colorScheme.onPrimaryContainer else colorScheme.onSurface,
                    maxLines = 1,
                )
                Text(
                    text = card.summary(),
                    fontSize = 11.sp,
                    color = if (active) colorScheme.onPrimaryContainer else colorScheme.onSurfaceVariantSummary,
                    maxLines = 1,
                )
            }
        }
    }
}

@Composable
private fun PolicyExitCard.summary(): String = when {
    nodeCount == 0 -> stringResource(R.string.node_group_empty)
    delay > 0 -> stringResource(R.string.policy_exit_summary_delay, nodeCount, delay)
    else -> stringResource(R.string.policy_exit_summary, nodeCount)
}

/** 节点搜索：只在节点较多时出现，输入即过滤，不改变分组。 */
@Composable
internal fun PolicyNodeSearch(
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .height(42.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(colorScheme.surfaceContainer)
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(
            imageVector = Icons.Rounded.Search,
            contentDescription = null,
            tint = colorScheme.onSurfaceVariantSummary,
            modifier = Modifier.size(18.dp),
        )
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            modifier = Modifier.weight(1f),
            singleLine = true,
            textStyle = TextStyle(color = colorScheme.onSurface, fontSize = 14.sp),
            decorationBox = { inner ->
                if (value.isBlank()) {
                    Text(
                        text = stringResource(R.string.policy_search_nodes),
                        fontSize = 14.sp,
                        color = colorScheme.onSurfaceVariantSummary,
                    )
                }
                inner()
            },
        )
        if (value.isNotBlank()) {
            Icon(
                imageVector = Icons.Rounded.Close,
                contentDescription = stringResource(R.string.common_clear),
                tint = colorScheme.onSurfaceVariantSummary,
                modifier = Modifier.size(18.dp).clickable { onValueChange("") },
            )
        }
    }
}

/** 节点过多时先只铺前若干条，这里给出一次展开的入口。 */
@Composable
internal fun PolicyShowAll(total: Int, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 12.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = stringResource(R.string.policy_show_all_nodes, total),
            fontSize = 13.sp,
            color = colorScheme.primary,
        )
    }
}
