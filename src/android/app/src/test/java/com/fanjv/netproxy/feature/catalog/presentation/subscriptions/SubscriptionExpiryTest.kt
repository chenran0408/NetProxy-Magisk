package com.fanjv.netproxy.feature.catalog.presentation.subscriptions

import java.time.Instant
import java.time.ZoneId
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SubscriptionExpiryTest {
    private val zone = ZoneId.of("Asia/Shanghai")
    private val now = Instant.parse("2026-12-03T00:00:00Z").epochSecond
    private val day = 24L * 60 * 60

    @Test fun withoutExpireThereIsNoLabel() {
        assertNull(subscriptionExpiry(expire = 0, now = now, zone = zone))
        assertNull(subscriptionExpiry(expire = -1, now = now, zone = zone))
    }

    @Test fun expiredSubscriptionShowsExpiredState() {
        val expiry = subscriptionExpiry(expire = now, now = now, zone = zone)
        assertEquals(SubscriptionExpiryState.Expired, expiry?.state)
        assertTrue(expiry!!.urgent)
    }

    @Test fun withinSevenDaysIsUrgent() {
        val expiry = subscriptionExpiry(expire = now + 3 * day, now = now, zone = zone)
        assertEquals(SubscriptionExpiryState.ExpiringSoon, expiry?.state)
        assertEquals("12-06", expiry?.date)
        assertTrue(expiry!!.urgent)
    }

    @Test fun exactlySevenDaysIsStillUrgent() {
        val expiry = subscriptionExpiry(expire = now + 7 * day, now = now, zone = zone)
        assertEquals(SubscriptionExpiryState.ExpiringSoon, expiry?.state)
    }

    @Test fun beyondSevenDaysIsNormal() {
        val expiry = subscriptionExpiry(expire = now + 8 * day, now = now, zone = zone)
        assertEquals(SubscriptionExpiryState.Normal, expiry?.state)
        assertFalse(expiry!!.urgent)
    }

    @Test fun crossYearUsesFullDate() {
        val yearEnd = Instant.parse("2026-12-30T00:00:00Z").epochSecond
        val expiry = subscriptionExpiry(expire = yearEnd + 10 * day, now = yearEnd, zone = zone)
        assertEquals("2027-01-09", expiry?.date)
    }

    @Test fun dateFollowsProvidedZone() {
        // 同一时刻：UTC 还是 12-06，上海已经跨到 12-07。
        val expire = Instant.parse("2026-12-06T20:00:00Z").epochSecond
        assertEquals("12-06", subscriptionExpiry(expire, now, ZoneId.of("UTC"))?.date)
        assertEquals("12-07", subscriptionExpiry(expire, now, zone)?.date)
    }
}
