package com.fanjv.netproxy.feature.proxy

import com.fanjv.netproxy.feature.proxy.data.PolicyGroupDraft
import com.fanjv.netproxy.feature.proxy.data.combinedInclude
import com.fanjv.netproxy.feature.proxy.data.PolicyRegionPreset
import com.fanjv.netproxy.feature.proxy.data.regionPreset
import com.fanjv.netproxy.feature.proxy.data.regionPresets
import com.fanjv.netproxy.feature.proxy.data.withRegions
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

    @Test fun expandedRegionsAreRecognized() {
        assertEquals(listOf(PolicyRegionPreset.PH), PolicyRegionPreset.available(listOf("机场A/菲律宾马尼拉01")))
        assertEquals(listOf(PolicyRegionPreset.ID), PolicyRegionPreset.available(listOf("机场A/印度尼西亚 雅加达")))
        assertEquals(listOf(PolicyRegionPreset.TH), PolicyRegionPreset.available(listOf("机场A/泰国 曼谷")))
        assertTrue(PolicyRegionPreset.BR.matches("机场A/巴西 圣保罗 01"))
        assertTrue(PolicyRegionPreset.AE.matches("机场A/Dubai-01"))
        assertTrue(PolicyRegionPreset.ZA.matches("机场A/南非 约翰内斯堡"))
        assertTrue(PolicyRegionPreset.CH.matches("机场A/瑞士 苏黎世"))
    }

    @Test fun indiaDoesNotSwallowIndonesia() {
        // 「印度尼西亚」含有「印度」，印度不能把印尼节点算走。
        assertFalse(PolicyRegionPreset.IN.matches("机场A/印度尼西亚01"))
        assertTrue(PolicyRegionPreset.IN.matches("机场A/印度 孟买"))
    }

    @Test fun ambiguousShortCodesAreIgnored() {
        // pH 值、No.1 这类普通写法不该被当成国家。
        assertFalse(PolicyRegionPreset.PH.matches("机场A/pH7"))
        assertFalse(PolicyRegionPreset.NO.matches("机场A/No.1"))
        assertTrue(PolicyRegionPreset.NO.matches("机场A/挪威 奥斯陆"))
    }

    @Test fun everyRegionRoundTripsThroughItsOwnInclude() {
        PolicyRegionPreset.entries.forEach { preset ->
            assertEquals(
                preset.label,
                listOf(preset),
                PolicyGroupDraft(include = preset.include, type = "urltest").regionPresets,
            )
        }
    }

    @Test fun combinesMultipleRegions() {
        val applied = PolicyGroupDraft().withRegions(
            listOf(PolicyRegionPreset.HK, PolicyRegionPreset.JP),
            blockTag = "block",
        )

        assertEquals("香港+日本 Auto", applied.tag)
        assertEquals("urltest", applied.type)
        assertEquals(
            listOf(PolicyRegionPreset.HK, PolicyRegionPreset.JP),
            applied.regionPresets,
        )

        val regex = Regex(applied.include)
        assertTrue(regex.containsMatchIn("机场A/香港01"))
        assertTrue(regex.containsMatchIn("机场A/日本东京"))
        assertFalse(regex.containsMatchIn("机场A/新加坡01"))
    }

    @Test fun combinationIsOrderIndependent() {
        val forward = PolicyGroupDraft().withRegions(listOf(PolicyRegionPreset.HK, PolicyRegionPreset.JP), "block")
        val reversed = PolicyGroupDraft().withRegions(listOf(PolicyRegionPreset.JP, PolicyRegionPreset.HK), "block")
        assertEquals(forward.include, reversed.include)
        assertEquals(forward.tag, reversed.tag)
    }

    @Test fun removingOneRegionRenamesTheGroup() {
        val both = PolicyGroupDraft().withRegions(listOf(PolicyRegionPreset.HK, PolicyRegionPreset.JP), "block")
        val onlyJapan = both.withRegions(listOf(PolicyRegionPreset.JP), "block")
        assertEquals("日本 Auto", onlyJapan.tag)
    }

    @Test fun includeStaysCompatibleWithGoRegexp() {
        // 内核用 Go RE2 编译 include，前瞻/后顾/原子组都不支持；Kotlin 的 java.util.regex 支持，
        // 光靠上面的用例发现不了这个坑，因此显式禁止。
        val forbidden = listOf("(?=", "(?!", "(?<=", "(?<!", "(?>")
        val patterns = PolicyRegionPreset.entries.map { it.include } +
            listOf(
                listOf(PolicyRegionPreset.HK, PolicyRegionPreset.JP).combinedInclude,
                listOf(PolicyRegionPreset.IN, PolicyRegionPreset.ID, PolicyRegionPreset.US).combinedInclude,
            )
        patterns.forEach { pattern ->
            forbidden.forEach { token ->
                assertFalse("include 含 RE2 不支持的写法 $token：$pattern", pattern.contains(token))
            }
        }
    }

    @Test fun customRegexIsNotTreatedAsRegion() {
        val custom = PolicyGroupDraft(
            type = "urltest",
            include = "(?i)^[^/]+/(?:香港|日本)",
        )
        assertTrue(custom.regionPresets.isEmpty())
    }
}
