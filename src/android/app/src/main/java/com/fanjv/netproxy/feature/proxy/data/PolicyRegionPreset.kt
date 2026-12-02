package com.fanjv.netproxy.feature.proxy.data

/**
 * 策略组的地区预设。
 *
 * 用途：让不熟悉正则的用户两次点击就能得到一个「只使用某地区节点、地区内自动测速」的策略组。
 * 实现：把地区别名写进内核原生的 `include` 正则，类型切为 `urltest`，节点仍由 provider 提供，
 * 因此不需要任何后端改动，也不复制节点。
 *
 * 枚举顺序即 chip 展示顺序，按「港澳台 → 东亚 → 东南亚 → 南亚 → 中东 → 欧洲 → 美洲 → 大洋洲 → 非洲」分区排列。
 * 新增地区只需追加一条枚举，正则生成、动态筛选与组名都由这里派生，不需要改交互逻辑。
 */
internal enum class PolicyRegionPreset(private val aliases: String, val label: String) {
    // 港澳台
    HK("🇭🇰|香港|港区|港區|hong[ _-]?kong", "香港"),
    MO("🇲🇴|澳门|澳門|macau|macao", "澳门"),
    TW("🇹🇼|台湾|臺灣|台灣|台北|taiwan", "台湾"),

    // 东亚
    JP("🇯🇵|日本|东京|東京|大阪|japan", "日本"),
    KR("🇰🇷|韩国|韓國|首尔|首爾|korea", "韩国"),

    // 东南亚
    SG("🇸🇬|新加坡|狮城|獅城|singapore", "新加坡"),
    MY("🇲🇾|马来西亚|馬來西亞|吉隆坡|malaysia", "马来西亚"),
    TH("🇹🇭|泰国|泰國|曼谷|thailand", "泰国"),
    VN("🇻🇳|越南|河内|河內|胡志明|vietnam", "越南"),
    ID("🇮🇩|印尼|印度尼西亚|印度尼西亞|雅加达|雅加達|indonesia", "印尼"),
    PH("🇵🇭|菲律宾|菲律賓|马尼拉|馬尼拉|philippines", "菲律宾"),
    KH("🇰🇭|柬埔寨|金边|金邊|cambodia", "柬埔寨"),

    // 南亚
    // 「印度尼西亚」含有「印度」，用消耗式写法排除：后面不能紧跟「尼」，否则视为印尼节点。
    // 不能用 (?!…) 负向前瞻——sing-box 用的是 Go RE2，不支持前瞻断言。
    IN("🇮🇳|印度(?:[^尼]|$)|india", "印度"),

    // 中东
    AE("🇦🇪|阿联酋|阿聯酋|迪拜|阿布扎比|uae|emirates|dubai", "阿联酋"),
    IL("🇮🇱|以色列|特拉维夫|israel", "以色列"),
    SA("🇸🇦|沙特|沙乌地|利雅得|saudi", "沙特"),
    TR("🇹🇷|土耳其|turkey", "土耳其"),

    // 欧洲
    GB("🇬🇧|英国|英國|伦敦|倫敦|united[ _-]?kingdom", "英国"),
    DE("🇩🇪|德国|德國|法兰克福|法蘭克福|germany", "德国"),
    FR("🇫🇷|法国|法國|巴黎|france", "法国"),
    NL("🇳🇱|荷兰|荷蘭|阿姆斯特丹|netherlands", "荷兰"),
    ES("🇪🇸|西班牙|马德里|馬德里|spain", "西班牙"),
    IT("🇮🇹|意大利|米兰|米蘭|罗马|羅馬|italy", "意大利"),
    CH("🇨🇭|瑞士|苏黎世|蘇黎世|switzerland", "瑞士"),
    SE("🇸🇪|瑞典|斯德哥尔摩|sweden", "瑞典"),
    NO("🇳🇴|挪威|奥斯陆|norway", "挪威"),
    DK("🇩🇰|丹麦|丹麥|哥本哈根|denmark", "丹麦"),
    FI("🇫🇮|芬兰|芬蘭|赫尔辛基|finland", "芬兰"),
    PL("🇵🇱|波兰|波蘭|华沙|poland", "波兰"),
    IE("🇮🇪|爱尔兰|愛爾蘭|都柏林|ireland", "爱尔兰"),
    AT("🇦🇹|奥地利|奧地利|维也纳|維也納|austria", "奥地利"),
    BE("🇧🇪|比利时|比利時|布鲁塞尔|brussels|belgium", "比利时"),
    PT("🇵🇹|葡萄牙|里斯本|portugal", "葡萄牙"),
    CZ("🇨🇿|捷克|布拉格|czech", "捷克"),
    UA("🇺🇦|乌克兰|烏克蘭|基辅|基輔|ukraine", "乌克兰"),
    RU("🇷🇺|俄罗斯|俄羅斯|莫斯科|russia", "俄罗斯"),

    // 美洲
    US("🇺🇸|美国|美國|洛杉矶|洛杉磯|圣何塞|united[ _-]?states", "美国"),
    CA("🇨🇦|加拿大|多伦多|多倫多|canada", "加拿大"),
    MX("🇲🇽|墨西哥|mexico", "墨西哥"),
    BR("🇧🇷|巴西|圣保罗|聖保羅|brazil", "巴西"),
    AR("🇦🇷|阿根廷|布宜诺斯艾利斯|argentina", "阿根廷"),
    CL("🇨🇱|智利|chile", "智利"),

    // 大洋洲
    AU("🇦🇺|澳大利亚|澳大利亞|悉尼|雪梨|australia", "澳大利亚"),
    NZ("🇳🇿|新西兰|新西蘭|奥克兰|奧克蘭|new[ _-]?zealand", "新西兰"),

    // 非洲
    ZA("🇿🇦|南非|约翰内斯堡|約翰尼斯堡|south[ _-]?africa", "南非"),
    EG("🇪🇬|埃及|开罗|開羅|egypt", "埃及"),
    ;

    /**
     * 裸地区码分支。
     *
     * - GB / US 补充常见写法
     * - PH、NO 返回 null：`pH` 值、`No.1` 这类普通写法会被误判成国家
     * - 裸码只接受「前面不是字母」，避免 US 命中 Russia
     */
    private val code: String?
        get() = when (name) {
            "GB" -> "(?:GB|UK)"
            "US" -> "(?:US|USA)"
            "PH", "NO" -> null
            else -> name
        }

    /** 只作用于节点名部分，避免订阅名里的地名把整组节点带偏。 */
    internal val nodePattern: String
        get() {
            val alias = "(?:.*(?:$aliases))"
            val code = code ?: return alias
            // 裸码后面必须是数字、分隔符或结尾，减少把普通单词当成地区码。
            // 这里必须写成消耗式 `(?:…)` 而不是前瞻 `(?=…)`：内核用 Go RE2，不支持前瞻。
            return "(?:$alias|(?:.*[^a-z])?$code(?:[0-9 _-]|\$))"
        }

    /** 内核 include 字段匹配的是完整成员标签「订阅/节点」。 */
    val include: String
        get() = "(?i)^[^/]+/$nodePattern"

    val tag: String
        get() = "$label Auto"

    /** 编译结果缓存：`available()` 会对每个节点跑一遍全部地区，重复编译代价没必要。 */
    private val nodeRegex: Regex by lazy(LazyThreadSafetyMode.PUBLICATION) { Regex("(?i)^$nodePattern") }

    fun matches(memberTag: String): Boolean =
        // 只锚定开头：节点名后面还可能有序号，「香港01」要能命中「香港」。
        nodeRegex.containsMatchIn(memberTag.substringAfterLast('/'))

    /**
     * 只返回当前确实存在节点的地区，避免给用户一堆选了没有效果的选项。
     */
    companion object {
        fun available(memberTags: List<String>): List<PolicyRegionPreset> =
            entries.filter { preset -> memberTags.any(preset::matches) }

        /**
         * 从 `include` 反解出选中的地区。
         *
         * 做法是「先按别名粗筛，再重新生成后要求字符串完全相等」：只有由本预设生成的组合才会相等，
         * 用户手写的正则即便包含「香港」也不会被误判成地区模式。
         */
        fun selectionOf(include: String, type: String = "urltest"): List<PolicyRegionPreset> {
            if (type != "urltest" || include.isBlank()) return emptyList()
            val candidates = entries.filter { it.aliases in include }
            if (candidates.isEmpty()) return emptyList()
            return if (candidates.combinedInclude == include) candidates else emptyList()
        }
    }

    /**
     * 把单个地区应用到草稿上；保留该入口以兼容既有调用与测试。
     *
     * 多地区组合由 [withRegions] 处理。
     */
    fun applyTo(draft: PolicyGroupDraft, blockTag: String, originalTag: String? = null): PolicyGroupDraft =
        draft.withRegions(listOf(this), blockTag, originalTag)
}

/**
 * 把一组地区应用到草稿上。
 *
 * - 类型切为 urltest：地区内自动测速，用户不需要理解 URLTest
 * - 成员只保留 block：一个节点都没匹配上时落到拦截，而不是悄悄直连
 * - `include` 生成为「命中任一地区即入选」
 * - 组名只在原本为空（或仍是上一个地区预设名）时才替换，不覆盖用户自己起的名字
 * - 已有组必须保留原 tag，后端 `updated()` 用 require 禁止改名
 */
internal fun PolicyGroupDraft.withRegions(
    presets: List<PolicyRegionPreset>,
    blockTag: String,
    originalTag: String? = null,
): PolicyGroupDraft {
    if (presets.isEmpty()) return this
    val nextTag = presets.combinedTag
    return copy(
        tag = originalTag ?: tag.takeUnless { it.isBlank() || it == regionPresets.combinedTag } ?: nextTag,
        type = "urltest",
        outbounds = listOf(blockTag),
        useAll = useAll || providers.isEmpty(),
        defaultMember = "",
        include = presets.combinedInclude,
    )
}

/** 当前草稿是否处于地区预设模式；用于 chip 高亮与「清除地区」的显示。 */
internal val PolicyGroupDraft.regionPreset: PolicyRegionPreset?
    get() = regionPresets.singleOrNull()

/** 当前草稿选中的地区集合；空表示未启用地区模式。 */
internal val PolicyGroupDraft.regionPresets: List<PolicyRegionPreset>
    get() = PolicyRegionPreset.selectionOf(include, type)

/** 组名用的地区组合，例如「香港+日本 Auto」。按枚举顺序拼接，保证同样选择总能得到同样名字。 */
internal val List<PolicyRegionPreset>.combinedTag: String
    get() = if (isEmpty()) "" else sortedBy { it.ordinal }.joinToString("+") { it.label } + " Auto"

/** 生成 `include` 正则；单地区时保持原有形式，多地区合并为「命中任一」。 */
internal val List<PolicyRegionPreset>.combinedInclude: String
    get() = when (size) {
        0 -> ""
        1 -> first().include
        else -> {
            val inner = sortedBy { it.ordinal }.joinToString("|") { "(?:${it.nodePattern})" }
            "(?i)^[^/]+/(?:$inner)"
        }
    }
