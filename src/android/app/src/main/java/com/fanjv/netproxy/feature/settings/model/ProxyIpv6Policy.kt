package com.fanjv.netproxy.feature.settings.model

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put

private val DIRECT_RULE_SET_CANDIDATES = listOf("direct", "geosite/apple-cn", "geosite/cn")

/** 检查 singbox/dns 分区中是否已启用“屏蔽代理侧 IPv6”规则。 */
internal fun isProxyIpv6Blocked(dnsContent: String): Boolean {
    val root = runCatching { Json.parseToJsonElement(dnsContent).jsonObject }.getOrNull() ?: return false
    val dns = root["dns"] as? JsonObject ?: return false
    val rules = dns["rules"] as? JsonArray ?: return false
    return rules.any(::isManagedProxyIpv6BlockRule)
}

/** 在 singbox/dns 分区中开启或关闭“屏蔽代理侧 IPv6”规则，保留其余字段与规则顺序。 */
internal fun withProxyIpv6Blocked(dnsContent: String, blocked: Boolean): String {
    val root = Json.parseToJsonElement(dnsContent).jsonObject
    val dns = root["dns"]?.jsonObject ?: error("Missing dns section")
    val existingRules = (dns["rules"] as? JsonArray).orEmpty()
    val cleaned = existingRules.filterNot(::isManagedProxyIpv6BlockRule)
    val nextRules = if (blocked) {
        val directSets = detectDirectRuleSets(cleaned)
        listOf(buildManagedProxyIpv6BlockRule(directSets)) + cleaned
    } else {
        cleaned
    }
    val updatedDns = JsonObject(dns + ("rules" to JsonArray(nextRules)))
    return JsonObject(root + ("dns" to updatedDns)).toString()
}

private fun detectDirectRuleSets(rules: List<JsonElement>): List<String> {
    val referenced = buildSet {
        rules.forEach { collectRuleSetNames(it, this) }
    }
    return DIRECT_RULE_SET_CANDIDATES.filter { it in referenced }
}

private fun collectRuleSetNames(element: JsonElement, out: MutableSet<String>) {
    val obj = element as? JsonObject ?: return
    when (val rs = obj["rule_set"]) {
        is JsonPrimitive -> rs.contentOrNull?.let(out::add)
        is JsonArray -> rs.mapNotNull { (it as? JsonPrimitive)?.contentOrNull }.forEach(out::add)
        else -> Unit
    }
    (obj["rules"] as? JsonArray)?.forEach { collectRuleSetNames(it, out) }
}

private fun buildManagedProxyIpv6BlockRule(directRuleSets: List<String>): JsonObject = buildJsonObject {
    put("type", "logical")
    put("mode", "and")
    put(
        "rules",
        JsonArray(
            buildList {
                add(buildJsonObject { put("query_type", "AAAA") })
                add(
                    buildJsonObject {
                        put("clash_mode", "Direct")
                        put("invert", true)
                    }
                )
                if (directRuleSets.isNotEmpty()) {
                    add(
                        buildJsonObject {
                            put("rule_set", JsonArray(directRuleSets.map(::JsonPrimitive)))
                            put("invert", true)
                        }
                    )
                }
            }
        )
    )
    put("action", "predefined")
    put("rcode", "NOERROR")
}

private fun isManagedProxyIpv6BlockRule(element: JsonElement): Boolean {
    val obj = element as? JsonObject ?: return false
    if (obj.str("type") != "logical" || obj.str("mode") != "and") return false
    if (obj.str("action") != "predefined" || obj.str("rcode") != "NOERROR") return false
    val subRules = obj["rules"] as? JsonArray ?: return false
    if (subRules.size !in 2..3) return false
    val first = subRules[0] as? JsonObject ?: return false
    val second = subRules[1] as? JsonObject ?: return false
    val isAaaa = first.keys == setOf("query_type") && first.str("query_type") == "AAAA"
    val isNotDirect = second.keys == setOf("clash_mode", "invert") &&
        second.str("clash_mode") == "Direct" &&
        (second["invert"] as? JsonPrimitive)?.booleanOrNull == true
    if (!isAaaa || !isNotDirect) return false
    if (subRules.size == 2) return true
    val third = subRules[2] as? JsonObject ?: return false
    return third.keys == setOf("rule_set", "invert") &&
        (third["invert"] as? JsonPrimitive)?.booleanOrNull == true
}

private fun JsonObject.str(key: String): String? = (get(key) as? JsonPrimitive)?.contentOrNull
