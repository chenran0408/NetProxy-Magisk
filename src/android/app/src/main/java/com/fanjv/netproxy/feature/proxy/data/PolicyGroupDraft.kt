package com.fanjv.netproxy.feature.proxy.data

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject

internal val editablePolicyTypes = setOf("selector", "urltest", "loadbalance")
internal const val AUTO_POLICY_TAG = "Auto"
internal const val PROXY_POLICY_TAG = "Proxy"

/** 自建组的内层自动组统一叫「组名 Auto」；它只作为成员存在，不出现在页签里。 */
internal const val AUTO_TAG_SUFFIX = " Auto"

/** 自建组的内层自动组测速间隔。组多时测速量会叠加，比全局 Auto 放得长。 */
internal const val GROUP_AUTO_INTERVAL = "10m"

internal fun autoTagOf(tag: String): String = tag + AUTO_TAG_SUFFIX

internal data class PolicyGroupDraft(
    val tag: String = "",
    val type: String = "selector",
    val outbounds: List<String> = emptyList(),
    val providers: List<String> = emptyList(),
    val useAll: Boolean = false,
    val defaultMember: String = "",
    val include: String = "",
    val exclude: String = "",
    val testUrl: String = "",
    val testInterval: String = "",
    val addAuto: Boolean = false,
    /** 自建组是否带内层自动组；Proxy 恒为真，由它引用的全局 Auto 承担。 */
    val autoEnabled: Boolean = true,
) {
    val hasMembers: Boolean get() = outbounds.isNotEmpty() || providers.isNotEmpty() || useAll || addAuto

    companion object {
        fun from(group: JsonObject) = PolicyGroupDraft(
            tag = group.text("tag"),
            type = group.text("type"),
            outbounds = group.names("outbounds"),
            providers = group.names("providers"),
            useAll = (group["use_all_providers"] as? JsonPrimitive)?.booleanOrNull == true,
            defaultMember = group.text("default"),
            include = group.text("include"),
            exclude = group.text("exclude"),
            testUrl = group.text("url"),
            testInterval = group.text("interval"),
        )
    }
}

/** 订阅规模与状态，用于在「指定订阅」里显示每个订阅有多少节点。 */
internal data class PolicyProviderInfo(
    val nodeCount: Int,
    val failed: Boolean,
)

internal data class PolicyGroupDocument(
    val outbounds: List<JsonObject>,
    val revision: String,
    val originalTag: String?,
    val memberTags: List<String>,
    val providerChoices: List<String>,
    val providerDetails: Map<String, PolicyProviderInfo> = emptyMap(),
) {
    private val index = originalTag?.let { tag ->
        outbounds.indexOfFirst { it.text("tag") == tag }.also { require(it >= 0) }
    }
    private val original = index?.let(outbounds::get)

    /** 内层自动组：名称为「组名 Auto」，类型必须是 urltest。 */
    private val inner = originalTag?.let { tag ->
        outbounds.firstOrNull { it.text("tag") == autoTagOf(tag) && it.text("type") == "urltest" }
    }

    val initial = original?.let(PolicyGroupDraft::from)?.let { draft ->
        if (originalTag == PROXY_POLICY_TAG) {
            draft.copy(autoEnabled = draft.addAuto)
        } else {
            // 旧的地区组本身是 urltest，编辑时按「含自动」处理，保存后转成两层。
            draft.copy(autoEnabled = inner != null || draft.type == "urltest")
        }
    } ?: PolicyGroupDraft(useAll = true)

    val typeChoices = when (initial.type) {
        "selector", "urltest" -> listOf("selector", "urltest")
        "loadbalance" -> listOf("selector", "urltest", "loadbalance")
        else -> emptyList()
    }
    val canAddAuto: Boolean get() = originalTag == PROXY_POLICY_TAG && initial.type == "selector" &&
        (initial.outbounds.isNotEmpty() || initial.defaultMember.isNotBlank()) &&
        AUTO_POLICY_TAG !in memberTags && AUTO_POLICY_TAG !in initial.outbounds &&
        outbounds.any { it.text("tag") == "block" && it.text("type") == "block" }

    fun updated(draft: PolicyGroupDraft): String {
        val tag = originalTag ?: draft.tag.trim()
        require(tag.isNotBlank() && tag !in draft.outbounds)
        require(originalTag == null || draft.tag == originalTag)
        require(index != null || (tag !in memberTags && autoTagOf(tag) !in memberTags))
        return when (originalTag) {
            PROXY_POLICY_TAG -> updatedProxy(draft, tag)
            AUTO_POLICY_TAG -> updatedGlobalAuto(draft, tag)
            else -> updatedGroup(draft, tag)
        }
    }

    /** 全局 `Auto` 保持 urltest 形态，只接受订阅范围与测速参数的调整。 */
    private fun updatedGlobalAuto(draft: PolicyGroupDraft, tag: String): String {
        val fields = original.orEmpty().toMutableMap()
        fields["tag"] = JsonPrimitive(tag)
        fields["type"] = JsonPrimitive("urltest")
        putSources(fields, draft)
        updateText(fields, "interval", draft.testInterval, initial.testInterval)
        updateText(fields, "url", draft.testUrl, initial.testUrl)
        fields.remove("default")
        val updated = outbounds.toMutableList()
        if (index == null) updated.add(JsonObject(fields)) else updated[index] = JsonObject(fields)
        return JsonObject(mapOf("outbounds" to JsonArray(updated))).toString()
    }

    /**
     * `Proxy` 是唯一的总出口：保持 selector，成员指向外部的全局 `Auto`，
     * 订阅范围由「选中的订阅」控制，不在这里生成内层组。
     */
    private fun updatedProxy(draft: PolicyGroupDraft, tag: String): String {
        require(draft.hasMembers)
        require(draft.type in typeChoices)
        require(!draft.addAuto || (draft.type == "selector" && canAddAuto))
        val fields = original.orEmpty().toMutableMap()
        fields["tag"] = JsonPrimitive(tag)
        fields["type"] = JsonPrimitive(draft.type)
        if (draft.type != initial.type) {
            // Remove only options known to be incompatible with the target core type.
            when (draft.type) {
                "selector" -> listOf("url", "interval", "idle_timeout", "tolerance", "fallback", "ttl", "strategy")
                "urltest" -> listOf("default", "ttl", "strategy")
                else -> emptyList()
            }.forEach(fields::remove)
        }
        updateText(fields, "default", if (draft.type == "selector") draft.scopedDefault() else "", initial.defaultMember)
        if (draft.type == "urltest") {
            updateText(fields, "url", draft.testUrl, initial.testUrl)
            updateText(fields, "interval", draft.testInterval, initial.testInterval)
        }
        val members = (if (draft.addAuto) (draft.outbounds + AUTO_POLICY_TAG).distinct() else draft.outbounds)
            .filter(draft::withinScope)
        updateNames(fields, "outbounds", members, initial.outbounds)
        putSources(fields, draft)
        val updated = outbounds.toMutableList()
        if (index == null) updated.add(JsonObject(fields)) else updated[index] = JsonObject(fields)
        // Proxy 与它引用的全局 Auto 共用同一份订阅范围：否则「自动」会选到手动列表里没有的节点，
        // 用户在界面上看到两个订阅、点自动却走了第三个订阅的线路。
        val autoIndex = updated.indexOfFirst { it.text("tag") == AUTO_POLICY_TAG }
        if (autoIndex >= 0) {
            val autoFields = updated[autoIndex].toMutableMap()
            putProviderScope(autoFields, draft)
            updated[autoIndex] = JsonObject(autoFields)
        }
        if (draft.addAuto) updated.add(JsonObject(mapOf(
            "type" to JsonPrimitive("urltest"),
            "tag" to JsonPrimitive(AUTO_POLICY_TAG),
            "outbounds" to JsonArray(listOf(JsonPrimitive("block"))),
            "use_all_providers" to JsonPrimitive(true),
        )))
        return JsonObject(mapOf("outbounds" to JsonArray(updated))).toString()
    }

    /**
     * 自建组固定写成两层：外层 selector 供用户手选，内层 urltest 负责自动挑最快。
     * 两层共用同一份订阅范围与筛选条件，保证「自动里有的节点手动列表里也一定有」。
     */
    private fun updatedGroup(draft: PolicyGroupDraft, tag: String): String {
        val innerTag = autoTagOf(tag)
        val blockTag = outbounds.firstOrNull { it.text("tag") == "block" && it.text("type") == "block" }
            ?.text("tag") ?: "block"
        require(draft.autoEnabled || draft.providers.isNotEmpty() || draft.useAll)
        val outer = JsonObject(buildMap {
            put("type", JsonPrimitive("selector"))
            put("tag", JsonPrimitive(tag))
            if (draft.autoEnabled) {
                put("outbounds", JsonArray(listOf(JsonPrimitive(innerTag))))
                put("default", JsonPrimitive(innerTag))
            }
            putSources(this, draft)
        })
        val result = outbounds.filterNot { it.text("tag") == tag || it.text("tag") == innerTag }
            .toMutableList<JsonObject>()
        result.add(outer)
        if (draft.autoEnabled) {
            result.add(JsonObject(buildMap {
                put("type", JsonPrimitive("urltest"))
                put("tag", JsonPrimitive(innerTag))
                put("outbounds", JsonArray(listOf(JsonPrimitive(blockTag))))
                put("interval", JsonPrimitive(draft.testInterval.ifBlank { GROUP_AUTO_INTERVAL }))
                if (draft.testUrl.isNotBlank()) put("url", JsonPrimitive(draft.testUrl))
                putSources(this, draft)
            }))
        }
        return JsonObject(mapOf("outbounds" to JsonArray(result))).toString()
    }
}

/**
 * 节点 tag 形如 `<订阅>/<节点>`，只有它受订阅范围约束；
 * 内置出口与自建组 tag 不含斜杠，始终保留。
 */
private fun PolicyGroupDraft.withinScope(tag: String): Boolean =
    !tag.contains('/') || useAll || tag.substringBefore('/') in providers

/**
 * 当前订阅范围下仍然有效的默认成员。
 *
 * 收窄订阅后，原先手选的节点可能已不在候选里，内核会以
 * `default outbound not found` 拒绝启动，所以这里回退为空、由内核取首个成员。
 */
private fun PolicyGroupDraft.scopedDefault(): String =
    defaultMember.takeIf(::withinScope).orEmpty()

private fun putSources(fields: MutableMap<String, JsonElement>, draft: PolicyGroupDraft) {
    putProviderScope(fields, draft)
    fields.remove("include")
    fields.remove("exclude")
    if (draft.include.isNotBlank()) fields["include"] = JsonPrimitive(draft.include)
    if (draft.exclude.isNotBlank()) fields["exclude"] = JsonPrimitive(draft.exclude)
}

/** 只写订阅范围，不动筛选条件；给「Proxy 与全局 Auto 保持一致」用。 */
private fun putProviderScope(fields: MutableMap<String, JsonElement>, draft: PolicyGroupDraft) {
    fields.remove("providers")
    fields.remove("use_all_providers")
    if (draft.useAll) {
        fields["use_all_providers"] = JsonPrimitive(true)
    } else if (draft.providers.isNotEmpty()) {
        fields["providers"] = JsonArray(draft.providers.map(::JsonPrimitive))
    }
}

private fun updateText(fields: MutableMap<String, JsonElement>, key: String, value: String, previous: String) {
    if (value == previous) return
    if (value.isBlank()) fields.remove(key) else fields[key] = JsonPrimitive(value)
}

private fun updateNames(
    fields: MutableMap<String, JsonElement>,
    key: String,
    value: List<String>,
    previous: List<String>,
) {
    if (value == previous) return
    if (value.isEmpty()) fields.remove(key) else fields[key] = JsonArray(value.map(::JsonPrimitive))
}

internal fun parsePolicySection(content: String, key: String): List<JsonObject> =
    when (val value = Json.parseToJsonElement(content).jsonObject[key]) {
        null, JsonNull -> emptyList()
        else -> value.jsonArray.map(JsonElement::jsonObject)
    }

internal fun JsonObject.text(key: String): String = (get(key) as? JsonPrimitive)?.contentOrNull.orEmpty()

private fun JsonObject.names(key: String): List<String> = when (val field = get(key)) {
    is JsonArray -> field.mapNotNull { (it as? JsonPrimitive)?.contentOrNull }
    is JsonPrimitive -> listOfNotNull(field.contentOrNull)
    else -> emptyList()
}
