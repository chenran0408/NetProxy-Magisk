package com.fanjv.netproxy.feature.proxy.data

/**
 * 策略组的地区预设。
 *
 * 用途：让不熟悉正则的用户两次点击就能得到一个「只使用某地区节点、地区内自动测速」的策略组。
 * 实现：把地区别名写进内核原生的 `include` 正则，类型切为 `urltest`，节点仍由 provider 提供，
 * 因此不需要任何后端改动，也不复制节点。
 */
internal enum class PolicyRegionPreset(private val aliases: String, val label: String) {
    HK("🇭🇰|香港|港区|港區|hong[ _-]?kong", "香港"),
    MO("🇲🇴|澳门|澳門|macau|macao", "澳门"),
    TW("🇹🇼|台湾|臺灣|台灣|台北|taiwan", "台湾"),
    JP("🇯🇵|日本|东京|東京|大阪|japan", "日本"),
    KR("🇰🇷|韩国|韓國|首尔|首爾|korea", "韩国"),
    SG("🇸🇬|新加坡|狮城|獅城|singapore", "新加坡"),
    US("🇺🇸|美国|美國|洛杉矶|洛杉磯|united[ _-]?states", "美国"),
    CA("🇨🇦|加拿大|canada", "加拿大"),
    GB("🇬🇧|英国|英國|伦敦|倫敦|united[ _-]?kingdom", "英国"),
    DE("🇩🇪|德国|德國|germany", "德国"),
    FR("🇫🇷|法国|法國|france", "法国"),
    NL("🇳🇱|荷兰|荷蘭|netherlands", "荷兰"),
    AU("🇦🇺|澳大利亚|澳大利亞|australia", "澳大利亚"),
    IN("🇮🇳|印度|india", "印度"),
    TR("🇹🇷|土耳其|turkey", "土耳其"),
    RU("🇷🇺|俄罗斯|俄羅斯|russia", "俄罗斯"),
    ;

    /** 裸地区码只接受「前后不是字母」的形式，避免 US 命中 Russia 这类误判。 */
    private val code: String
        get() = when (name) {
            "GB" -> "(?:GB|UK)"
            "US" -> "(?:US|USA)"
            else -> name
        }

    /** 只作用于节点名部分，避免订阅名里的地名把整组节点带偏。 */
    private val nodePattern: String
        get() = "(?:.*(?:$aliases)|(?:.*[^a-z])?$code(?:[^a-z]|\$))"

    /** 内核 include 字段匹配的是完整成员标签「订阅/节点」。 */
    val include: String
        get() = "(?i)^[^/]+/$nodePattern"

    val tag: String
        get() = "$label Auto"

    fun matches(memberTag: String): Boolean =
        // 只锚定开头：节点名后面还可能有序号，「香港01」要能命中「香港」。
        Regex("(?i)^$nodePattern").containsMatchIn(memberTag.substringAfterLast('/'))

    /**
     * 只返回当前确实存在节点的地区，避免给用户一堆选了没有效果的选项。
     */
    companion object {
        fun available(memberTags: List<String>): List<PolicyRegionPreset> =
            entries.filter { preset -> memberTags.any(preset::matches) }
    }

    /**
     * 把地区应用到草稿上。
     *
     * - 类型切为 urltest：地区内自动测速，用户不需要理解 URLTest
     * - 成员只保留 block：一个节点都没匹配上时落到拦截，而不是悄悄直连
     * - 组名只在原本为空（或仍是上一个地区预设名）时才替换，不覆盖用户自己起的名字
     * - 已有组必须保留原 tag，后端 `updated()` 用 require 禁止改名
     */
    fun applyTo(draft: PolicyGroupDraft, blockTag: String, originalTag: String? = null): PolicyGroupDraft =
        draft.copy(
            tag = originalTag ?: draft.tag.takeUnless { it.isBlank() || it == draft.regionPreset?.tag } ?: tag,
            type = "urltest",
            outbounds = listOf(blockTag),
            useAll = draft.useAll || draft.providers.isEmpty(),
            defaultMember = "",
            include = include,
        )
}

/** 当前草稿是否处于某个地区预设模式；用于 chip 高亮与「清除地区」的显示。 */
internal val PolicyGroupDraft.regionPreset: PolicyRegionPreset?
    get() = PolicyRegionPreset.entries.firstOrNull { type == "urltest" && include == it.include }
