package com.fanjv.netproxy.feature.proxy

import com.fanjv.netproxy.feature.proxy.data.PolicyGroupDocument
import com.fanjv.netproxy.feature.proxy.data.parsePolicySection
import com.fanjv.netproxy.feature.proxy.data.text
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PolicySourcesTest {
    private val source = """
        {"outbounds":[
          {"type":"selector","tag":"Proxy","outbounds":["Auto","direct"],"default":"Auto","use_all_providers":true},
          {"type":"urltest","tag":"Auto","outbounds":["block"],"use_all_providers":true},
          {"type":"block","tag":"block"},
          {"type":"direct","tag":"direct"}]}
    """.trimIndent()

    private fun document(content: String = source) = PolicyGroupDocument(
        outbounds = parsePolicySection(content, "outbounds"),
        revision = "r1",
        originalTag = "Proxy",
        memberTags = listOf("Proxy", "Auto", "block", "direct", "机场A/香港01"),
        providerChoices = listOf("机场A", "机场B"),
    )

    @Test fun proxySelectionAlsoAppliesToGlobalAuto() {
        val document = document()
        val draft = document.initial.copy(useAll = false, providers = listOf("机场B", "机场A"))

        val saved = parsePolicySection(document.updated(draft), "outbounds")
        val expected = JsonArray(listOf(JsonPrimitive("机场B"), JsonPrimitive("机场A")))

        for (tag in listOf("Proxy", "Auto")) {
            val group = saved.single { it.text("tag") == tag }
            assertEquals(expected, group["providers"])
            // 显式列表与 use_all_providers 同时存在会让全部订阅又生效。
            assertNull(group["use_all_providers"])
        }
    }

    @Test fun switchingBackToAllClearsExplicitProvidersOnBoth() {
        val first = document()
        val explicit = first.updated(first.initial.copy(useAll = false, providers = listOf("机场A")))
        val second = document(explicit)

        val saved = parsePolicySection(second.updated(second.initial.copy(useAll = true)), "outbounds")

        for (tag in listOf("Proxy", "Auto")) {
            val group = saved.single { it.text("tag") == tag }
            assertEquals(JsonPrimitive(true), group["use_all_providers"])
            assertNull(group["providers"])
        }
    }

    @Test fun narrowingSubscriptionsDropsStaleDefaultAndNodeMembers() {
        val pinned = """
            {"outbounds":[
              {"type":"selector","tag":"Proxy","outbounds":["Auto","block","direct","一分/🇯🇵AWS日本2号"],
               "default":"一分/🇯🇵AWS日本2号","use_all_providers":true},
              {"type":"urltest","tag":"Auto","outbounds":["block"],"use_all_providers":true},
              {"type":"block","tag":"block"},
              {"type":"direct","tag":"direct"}]}
        """.trimIndent()
        val document = document(pinned)

        val saved = parsePolicySection(
            document.updated(document.initial.copy(useAll = false, providers = listOf("1T", "柚子"))),
            "outbounds",
        )
        val proxy = saved.single { it.text("tag") == "Proxy" }

        // 指向被排除订阅的默认节点会让内核直接拒绝启动。
        assertNull(proxy["default"])
        assertEquals(
            listOf("Auto", "block", "direct"),
            (proxy["outbounds"] as JsonArray).map { it.toString().trim('"') },
        )
    }

    @Test fun keepingAllSubscriptionsKeepsPinnedDefault() {
        val pinned = """
            {"outbounds":[
              {"type":"selector","tag":"Proxy","outbounds":["Auto","block","一分/🇯🇵AWS日本2号"],
               "default":"一分/🇯🇵AWS日本2号","use_all_providers":true},
              {"type":"urltest","tag":"Auto","outbounds":["block"],"use_all_providers":true},
              {"type":"block","tag":"block"},
              {"type":"direct","tag":"direct"}]}
        """.trimIndent()
        val document = document(pinned)

        val proxy = parsePolicySection(
            document.updated(document.initial.copy(providers = listOf("1T"), useAll = true)),
            "outbounds",
        ).single { it.text("tag") == "Proxy" }

        assertEquals(JsonPrimitive("一分/🇯🇵AWS日本2号"), proxy["default"])
    }

    @Test fun autoKeepsItsTestParameters() {
        val document = document()
        val draft = document.initial.copy(useAll = false, providers = listOf("机场A"))

        val auto = parsePolicySection(document.updated(draft), "outbounds").single { it.text("tag") == "Auto" }

        assertEquals(JsonPrimitive("urltest"), auto["type"])
        assertEquals(JsonArray(listOf(JsonPrimitive("block"))), auto["outbounds"])
    }
}
