package com.fanjv.netproxy.feature.proxy

import com.fanjv.netproxy.feature.proxy.data.PolicyGroupDocument
import com.fanjv.netproxy.feature.proxy.data.PolicySourceSelection
import com.fanjv.netproxy.feature.proxy.data.parsePolicySection
import com.fanjv.netproxy.feature.proxy.data.text
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PolicySourcesTest {
    private val source = """
        {"outbounds":[
          {"type":"selector","tag":"Proxy","outbounds":["Auto"],"default":"Auto"},
          {"type":"urltest","tag":"Auto","outbounds":["block"],"use_all_providers":true},
          {"type":"block","tag":"block"}]}
    """.trimIndent()

    private fun document(revision: String = "r1") = PolicyGroupDocument(
        outbounds = parsePolicySection(source, "outbounds"),
        revision = revision,
        originalTag = "Auto",
        memberTags = listOf("Proxy", "block", "机场A/香港01"),
        providerChoices = listOf("机场A", "机场B"),
    )

    private fun autoOf(content: String) =
        parsePolicySection(content, "outbounds").first { it.text("tag") == "Auto" }

    @Test fun explicitSelectionWritesProviderListAndDropsUseAll() {
        val document = document()
        val selection = PolicySourceSelection(useAll = false, providers = listOf("机场B", "机场A"))

        val auto = autoOf(document.updated(selection.applyTo(document.initial)))

        assertEquals(JsonArray(listOf(JsonPrimitive("机场A"), JsonPrimitive("机场B"))), auto["providers"])
        // 显式列表必须去掉 use_all_providers，否则全部订阅和指定列表会同时生效。
        assertNull(auto["use_all_providers"])
        assertEquals(listOf("block"), (auto["outbounds"] as JsonArray).map { it.toString().trim('"') })
    }

    @Test fun allSelectionDropsExplicitList() {
        val first = document()
        val explicit = PolicySourceSelection(false, listOf("机场A")).applyTo(first.initial)
        val second = PolicyGroupDocument(
            outbounds = parsePolicySection(first.updated(explicit), "outbounds"),
            revision = "r2",
            originalTag = "Auto",
            memberTags = first.memberTags,
            providerChoices = first.providerChoices,
        )

        val auto = autoOf(second.updated(PolicySourceSelection(true, emptyList()).applyTo(second.initial)))

        assertEquals(JsonPrimitive(true), auto["use_all_providers"])
        assertNull(auto["providers"])
    }

    @Test fun emptySelectionIsInvalid() {
        assertFalse(PolicySourceSelection(false, emptyList()).isValid)
        assertTrue(PolicySourceSelection(true, emptyList()).isValid)
        assertTrue(PolicySourceSelection(false, listOf("机场A")).isValid)
    }

    @Test fun selectionSurvivesRoundTripThroughDraft() {
        val applied = PolicySourceSelection(false, listOf("机场B", "机场A")).applyTo(document().initial)
        assertEquals(listOf("机场A", "机场B"), PolicySourceSelection.of(applied).providers)
        assertFalse(PolicySourceSelection.of(applied).useAll)
    }

    @Test fun duplicatesCollapseIntoOne() {
        val applied = PolicySourceSelection(false, listOf("机场A", "机场A")).applyTo(document().initial)
        assertEquals(listOf("机场A"), applied.providers)
    }

    @Test fun unrelatedFieldsAreUntouched() {
        val document = document()
        val applied = PolicySourceSelection(false, listOf("机场A")).applyTo(document.initial)

        val auto = autoOf(document.updated(applied))

        assertEquals(JsonPrimitive("urltest"), auto["type"])
        assertEquals(JsonPrimitive("Auto"), auto["tag"])
    }
}
