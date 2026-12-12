package com.fanjv.netproxy.feature.routing

import com.fanjv.netproxy.feature.routing.presentation.missingAiGoogleDependencies
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class RoutingRuleEditorSheetTest {
    @Test fun nonAiPackagesHaveNoMissingDependencies() {
        assertTrue(missingAiGoogleDependencies(listOf("com.android.chrome")).isEmpty())
    }

    @Test fun chatGptWithoutDependenciesReturnsAllThree() {
        assertEquals(
            listOf("com.google.android.googlequicksearchbox", "com.google.android.gms", "com.android.vending"),
            missingAiGoogleDependencies(listOf("com.openai.chatgpt")),
        )
    }

    @Test fun geminiWithPlayServicesReturnsOnlyMissingDependencies() {
        assertEquals(
            listOf("com.google.android.googlequicksearchbox", "com.android.vending"),
            missingAiGoogleDependencies(listOf("com.google.android.apps.bard", "com.google.android.gms")),
        )
    }

    @Test fun aiPackagesWithAllDependenciesHaveNoneMissing() {
        assertTrue(missingAiGoogleDependencies(listOf(
            "com.openai.chatgpt",
            "com.google.android.apps.bard",
            "com.google.android.googlequicksearchbox",
            "com.google.android.gms",
            "com.android.vending",
        )).isEmpty())
    }
}
