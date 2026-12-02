package com.fanjv.netproxy.feature.proxy.data

/**
 * 「选中的订阅」：决定 `Auto` 从哪些订阅里取节点。
 *
 * 只表达用户意图，不关心存储形式：
 * - [useAll] 为真时写回 `use_all_providers: true` 并清空 `providers`，之后新增的订阅自动参与；
 * - 否则写明确的 `providers` 列表，新增订阅不会自动进来。
 *
 * 两种写法在配置里的差别只有这一点，但对用户意味着「以后导入的订阅要不要自动用上」，
 * 因此界面用「使用全部订阅」而不是「全选」来表达。
 */
internal data class PolicySourceSelection(
    val useAll: Boolean,
    val providers: List<String>,
) {
    val isValid: Boolean get() = useAll || providers.isNotEmpty()

    /**
     * 套用到草稿上。显式列表会去重并排序，保证同样的选择总是写出同样的配置。
     */
    fun applyTo(draft: PolicyGroupDraft): PolicyGroupDraft = draft.copy(
        useAll = useAll,
        providers = if (useAll) emptyList() else providers.distinct().sorted(),
    )

    companion object {
        fun of(draft: PolicyGroupDraft): PolicySourceSelection =
            PolicySourceSelection(draft.useAll, draft.providers)
    }
}
