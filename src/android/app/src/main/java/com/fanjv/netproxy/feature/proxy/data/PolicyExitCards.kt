package com.fanjv.netproxy.feature.proxy.data

/** 全部节点的档位标签，与后端 allPolicyTag 一致。 */
internal const val ALL_GROUP_TAG = "All"

/** 系统地区组的标签前缀，与后端 policyRegionPrefix 一致。 */
internal const val REGION_GROUP_PREFIX = "地区 · "

/**
 * 总出口可选的一档：全部、或某个地区。
 *
 * 界面把它们做成一行可横滑的卡片，和节点卡同列表，靠 [nodeCount] 与 [delay] 让用户
 * 不点进去就能判断该选哪个。
 */
internal data class PolicyExitCard(
    val tag: String,
    val label: String,
    val nodeCount: Int,
    val delay: Int,
    val current: Boolean,
    val isAll: Boolean = false,
)

/** 某一档里的可选内容：自动 + 具体节点。 */
internal data class PolicyExitOptions(
    val auto: PolicyMember?,
    val nodes: List<PolicyMember>,
)

/** 档位内不参与选择的成员：内层自动组、直连、拦截。 */
private fun PolicyMember.isSelectableNode(): Boolean =
    type != "urltest" && type != "block" && type != "direct" && tag != "direct" && tag != "block"

internal fun PolicyGroup.exitNodes(): List<PolicyMember> = items.filter(PolicyMember::isSelectableNode)

internal fun PolicyGroup.autoMember(): PolicyMember? = items.firstOrNull { it.type == "urltest" }

internal fun PolicyGroup.options(): PolicyExitOptions = PolicyExitOptions(autoMember(), exitNodes())

/**
 * 总出口当前可选的档位，顺序为「全部 → 地区（按地区表顺序）→ 其它」，其它档不在此列。
 *
 * 只读取 [PolicySnapshot.groups] 与 Proxy 的成员关系，不依赖组名以外的约定：
 * 地区组由后端生成，tag 带固定前缀，label 取前缀之后的部分。
 */
internal fun PolicySnapshot.exitCards(): List<PolicyExitCard> {
    val proxy = groups.firstOrNull { it.tag == PROXY_POLICY_TAG } ?: return emptyList()
    if (proxy.items.none { it.tag == ALL_GROUP_TAG || it.tag.startsWith(REGION_GROUP_PREFIX) }) {
        return emptyList()
    }
    val current = proxy.configuredDefault.ifBlank { proxy.selected }
    val byTag = groups.associateBy { it.tag }
    val cards = mutableListOf<PolicyExitCard>()
    proxy.items.forEach { member ->
        val group = byTag[member.tag] ?: return@forEach
        when {
            member.tag == ALL_GROUP_TAG -> cards += cardOf(group, "全部", current, isAll = true)
            member.tag.startsWith(REGION_GROUP_PREFIX) ->
                cards += cardOf(group, member.tag.removePrefix(REGION_GROUP_PREFIX), current)
        }
    }
    // 「全部」恒在最前；地区按地区表顺序，保证卡片位置稳定，用户能记住在哪。
    val order = PolicyRegionPreset.entries.mapIndexed { index, preset -> preset.label to index }.toMap()
    return cards.sortedWith(
        compareBy({ if (it.isAll) 0 else 1 }, { order[it.label] ?: Int.MAX_VALUE }),
    )
}

private fun cardOf(group: PolicyGroup, label: String, current: String, isAll: Boolean = false): PolicyExitCard {
    val nodes = group.exitNodes()
    return PolicyExitCard(
        tag = group.tag,
        label = label,
        nodeCount = nodes.size,
        delay = nodes.map { it.delay }.filter { it > 0 }.minOrNull() ?: 0,
        current = group.tag == current,
        isAll = isAll,
    )
}

/**
 * 节点区是否要跟随某张地区卡。
 *
 * 只有当前档是「全部」或地区组时才跟随；用户自建组沿用原有行为（该组自己的节点）。
 */
internal fun PolicySnapshot.followedExitGroup(currentTag: String): PolicyGroup? {
    if (currentTag != ALL_GROUP_TAG && !currentTag.startsWith(REGION_GROUP_PREFIX)) return null
    return groups.firstOrNull { it.tag == currentTag }
}

/** 未选具体地区时，节点区默认最多显示多少条，避免一屏被几百个节点淹没。 */
internal const val POLICY_NODE_PREVIEW_LIMIT = 30

internal fun List<PolicyMember>.filterByQuery(query: String): List<PolicyMember> {
    val keyword = query.trim()
    if (keyword.isBlank()) return this
    return filter { member ->
        member.tag.contains(keyword, ignoreCase = true) ||
            member.name.contains(keyword, ignoreCase = true)
    }
}
