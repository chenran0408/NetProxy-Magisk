package com.fanjv.netproxy.feature.proxy

import com.fanjv.netproxy.feature.proxy.data.PolicyGroupDraft
import com.fanjv.netproxy.feature.proxy.data.PolicyRegionPreset
import com.fanjv.netproxy.feature.proxy.data.regionPreset
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PolicyRegionPresetTest {
    @Test fun availableOnlyListsRegionsWithNodes() {
        val tags = listOf("机场A/香港01", "机场A/香港02", "机场A/日本东京", "机场B/新加坡")
        assertEquals(
            listOf(PolicyRegionPreset.HK, PolicyRegionPreset.JP, PolicyRegionPreset.SG),
            PolicyRegionPreset.available(tags),
        )
    }

    @Test fun availableIsEmptyWithoutNodes() {
        assertTrue(PolicyRegionPreset.available(emptyList()).isEmpty())
        assertTrue(PolicyRegionPreset.available(listOf("机场A/节点 1", "机场A/line-2")).isEmpty())
    }

    @Test fun matchesCommonNamingStyles() {
        assertTrue(PolicyRegionPreset.HK.matches("机场A/香港01"))
        assertTrue(PolicyRegionPreset.HK.matches("机场A/HK-02"))
        assertTrue(PolicyRegionPreset.HK.matches("机场A/🇭🇰 港區 03"))
        assertTrue(PolicyRegionPreset.HK.matches("机场A/Hong Kong IPLC"))
        assertTrue(PolicyRegionPreset.US.matches("机场A/US-01"))
        assertTrue(PolicyRegionPreset.GB.matches("机场A/UK01"))
    }

    @Test fun bareRegionCodeDoesNotMatchInsideOtherWords() {
        // 「Russia01」里含有 us，但不该被当成美国节点。
        assertFalse(PolicyRegionPreset.US.matches("机场A/Russia01"))
        assertFalse(PolicyRegionPreset.US.matches("机场A/Belarus"))
    }

    @Test fun includeOnlyAppliesToNodePart() {
        // 订阅名里带「香港」不应把日本节点也算成香港。内核用 MatchString（子串语义），对应 containsMatchIn。
        val regex = Regex(PolicyRegionPreset.HK.include)
        assertTrue(regex.containsMatchIn("机场A/香港01"))
        assertFalse(regex.containsMatchIn("香港机场专线/日本01"))
        assertFalse(regex.containsMatchIn("机场A/日本01"))
    }

    @Test fun appliesToBlankDraft() {
        val draft = PolicyGroupDraft(providers = emptyList())
        val applied = PolicyRegionPreset.HK.applyTo(draft, blockTag = "block")

        assertEquals("香港 Auto", applied.tag)
        assertEquals("urltest", applied.type)
        assertEquals(listOf("block"), applied.outbounds)
        assertEquals("", applied.defaultMember)
        assertTrue(applied.useAll)
        assertEquals(PolicyRegionPreset.HK.include, applied.include)
        assertEquals(PolicyRegionPreset.HK, applied.regionPreset)
    }

    @Test fun keepsUserChosenName() {
        val applied = PolicyRegionPreset.JP.applyTo(PolicyGroupDraft(tag = "流媒体"), blockTag = "block")
        assertEquals("流媒体", applied.tag)
    }

    @Test fun keepsOriginalTagWhenEditing() {
        val applied = PolicyRegionPreset.US.applyTo(
            PolicyGroupDraft(tag = "旧名", type = "selector"),
            blockTag = "block",
            originalTag = "旧名",
        )
        assertEquals("旧名", applied.tag)
        assertEquals("urltest", applied.type)
    }

    @Test fun keepsExplicitProviders() {
        val applied = PolicyRegionPreset.SG.applyTo(
            PolicyGroupDraft(providers = listOf("机场A"), useAll = false),
            blockTag = "block",
        )
        assertFalse(applied.useAll)
        assertEquals(listOf("机场A"), applied.providers)
    }

    @Test fun regionPresetDetectsOnlyExactMatch() {
        assertNull(PolicyGroupDraft(include = "", type = "urltest").regionPreset)
        assertNull(PolicyGroupDraft(include = "(?i)custom", type = "urltest").regionPreset)
        assertEquals(
            PolicyRegionPreset.HK,
            PolicyGroupDraft(include = PolicyRegionPreset.HK.include, type = "urltest").regionPreset,
        )
    }
}
