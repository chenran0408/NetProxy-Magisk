package com.fanjv.netproxy.feature.settings.model

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ProxyIpv6PolicyTest {
    private val sampleDns = """
        {
          "dns": {
            "servers": [{"tag": "dns-proxy", "type": "https"}],
            "rules": [
              {"clash_mode": "Direct", "action": "route", "server": "dns-direct"},
              {"match_response": true, "rule_set": ["direct", "geosite/apple-cn"], "action": "route", "server": "dns-direct"},
              {"rule_set": ["geosite/cn"], "action": "route", "server": "dns-direct"},
              {"rule_set": ["geosite/geolocation-!cn"], "action": "route", "server": "dns-proxy"}
            ],
            "final": "dns-proxy",
            "strategy": "prefer_ipv4"
          }
        }
    """.trimIndent()

    @Test fun enableAndDisableRoundTripPreservesRulesAndOtherFields() {
        assertFalse(isProxyIpv6Blocked(sampleDns))
        val enabled = withProxyIpv6Blocked(sampleDns, true)
        assertTrue(isProxyIpv6Blocked(enabled))
        val enabledRules = Json.parseToJsonElement(enabled).jsonObject["dns"]!!.jsonObject["rules"]!!.jsonArray
        assertEquals(5, enabledRules.size)

        val disabled = withProxyIpv6Blocked(enabled, false)
        assertFalse(isProxyIpv6Blocked(disabled))
        val disabledDns = Json.parseToJsonElement(disabled).jsonObject["dns"]!!.jsonObject
        assertEquals(4, disabledDns["rules"]!!.jsonArray.size)
        assertEquals("\"prefer_ipv4\"", disabledDns["strategy"].toString())
    }

    @Test fun customDnsWithoutDirectRuleSetsStillProducesValidManagedRule() {
        val minimal = """{"dns":{"rules":[{"clash_mode":"Direct","action":"route","server":"dns-direct"}]}}"""
        val enabled = withProxyIpv6Blocked(minimal, true)
        assertTrue(isProxyIpv6Blocked(enabled))
        val firstRule = Json.parseToJsonElement(enabled).jsonObject["dns"]!!.jsonObject["rules"]!!.jsonArray[0].jsonObject
        assertEquals(2, firstRule["rules"]!!.jsonArray.size)
        assertFalse(isProxyIpv6Blocked(withProxyIpv6Blocked(enabled, false)))
    }
}
