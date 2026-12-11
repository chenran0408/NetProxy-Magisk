package com.fanjv.netproxy.feature.proxy.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PolicyExitCardsTest {

    private fun member(tag: String, type: String = "hysteria2", delay: Int = 0) =
        PolicyMember(tag = tag, type = type, delay = delay)

    private fun group(
        tag: String,
        type: String = "selector",
        items: List<PolicyMember> = emptyList(),
        default: String = "",
        selected: String = "",
    ) = PolicyGroup(
        tag = tag,
        type = type,
        selectable = type == "selector",
        items = items,
        selected = selected,
        configuredDefault = default,
    )

    private fun snapshot(vararg groups: PolicyGroup) = PolicySnapshot(
        groups = groups.toList(),
        live = false,
        coreIdentity = 0L,
    )

    private fun proxy(vararg members: String, default: String = "All") = group(
        tag = "Proxy",
        items = members.map { member(it, if (it == "All" || it.startsWith(REGION_GROUP_PREFIX)) "selector" else "hysteria2") },
        default = default,
    )

    @Test
    fun `cards follow proxy members and put all first`() {
        val japan = group(
            "${REGION_GROUP_PREFIX}日本",
            items = listOf(
                member("${REGION_GROUP_PREFIX}日本 Auto", "urltest", 90),
                member("a/东京01", delay = 45),
                member("b/大阪02", delay = 88),
            ),
            default = "${REGION_GROUP_PREFIX}日本 Auto",
        )
        val hongkong = group(
            "${REGION_GROUP_PREFIX}香港",
            items = listOf(member("${REGION_GROUP_PREFIX}香港 Auto", "urltest", 30), member("a/香港01", delay = 38)),
        )
        val all = group(
            "All",
            items = listOf(member("Auto", "urltest", 62), member("a/东京01", delay = 45), member("c/纽约01", delay = 200)),
            default = "Auto",
        )
        val cards = snapshot(all, hongkong, japan, proxy("All", "${REGION_GROUP_PREFIX}香港", "${REGION_GROUP_PREFIX}日本", "direct"))
            .exitCards()

        assertEquals(listOf("全部", "香港", "日本"), cards.map { it.label })
        assertTrue(cards[0].isAll)
        assertEquals(2, cards[0].nodeCount)
        assertEquals(45, cards[0].delay)
        assertEquals(1, cards[1].nodeCount)
        assertEquals(38, cards[1].delay)
        assertEquals(2, cards[2].nodeCount)
        assertEquals(45, cards[2].delay)
        assertTrue(cards[0].current)
        assertFalse(cards[1].current)
    }

    @Test
    fun `current card follows proxy default`() {
        val japan = group("${REGION_GROUP_PREFIX}日本", items = listOf(member("a/东京01", delay = 45)))
        val cards = snapshot(
            group("All", items = listOf(member("Auto", "urltest"))),
            japan,
            proxy("All", "${REGION_GROUP_PREFIX}日本", default = "${REGION_GROUP_PREFIX}日本"),
        ).exitCards()
        assertFalse(cards.first { it.isAll }.current)
        assertTrue(cards.first { !it.isAll }.current)
    }

    @Test
    fun `cards are empty for legacy configuration without system exits`() {
        val legacy = proxy("Auto", "a/东京01", default = "Auto")
        assertTrue(snapshot(legacy).exitCards().isEmpty())
    }

    @Test
    fun `user groups are not turned into exit cards`() {
        val ai = group("AI", items = listOf(member("a/东京01")), default = "a/东京01")
        val cards = snapshot(
            group("All", items = listOf(member("Auto", "urltest"))),
            ai,
            proxy("All", "AI"),
        ).exitCards()
        assertEquals(listOf("全部"), cards.map { it.label })
    }

    @Test
    fun `options split auto from nodes`() {
        val japan = group(
            "${REGION_GROUP_PREFIX}日本",
            items = listOf(
                member("${REGION_GROUP_PREFIX}日本 Auto", "urltest", 90),
                member("a/东京01", delay = 45),
                member("block", "block"),
                member("direct", "direct"),
            ),
        )
        val options = japan.options()
        assertEquals("${REGION_GROUP_PREFIX}日本 Auto", options.auto?.tag)
        assertEquals(listOf("a/东京01"), options.nodes.map { it.tag })
    }

    @Test
    fun `followed group only for all and regions`() {
        val all = group("All", items = listOf(member("Auto", "urltest")))
        val japan = group("${REGION_GROUP_PREFIX}日本")
        val ai = group("AI")
        val data = snapshot(all, japan, ai)
        assertEquals(all, data.followedExitGroup("All"))
        assertEquals(japan, data.followedExitGroup("${REGION_GROUP_PREFIX}日本"))
        assertNull(data.followedExitGroup("AI"))
    }

    @Test
    fun `query filters by tag and display name`() {
        val nodes = listOf(
            member("一分/东京01").copy(name = "Tokyo Premium"),
            member("一分/大阪02"),
            member("其它/香港01"),
        )
        assertEquals(listOf("一分/东京01"), nodes.filterByQuery("tokyo").map { it.tag })
        assertEquals(listOf("一分/大阪02"), nodes.filterByQuery("大阪").map { it.tag })
        assertEquals(3, nodes.filterByQuery("  ").size)
    }
}
