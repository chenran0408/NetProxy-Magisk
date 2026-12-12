package com.fanjv.netproxy.feature.routing

import com.fanjv.netproxy.feature.apps.presentation.AppInfoModel
import com.fanjv.netproxy.feature.routing.presentation.missingAiGoogleDependencies
import com.fanjv.netproxy.feature.routing.presentation.sortRoutingPickerApps
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class RoutingRuleEditorSheetTest {
    @Test fun selectedAppsComeFirstWithNameAndPackageOrderingWithinEachGroup() {
        val alpha = AppInfoModel("com.example.alpha", "Alpha")
        val bravo = AppInfoModel("com.example.bravo", "bravo")
        val bravoAlt = AppInfoModel("com.example.bravo.alt", "Bravo")
        val charlie = AppInfoModel("com.example.charlie", "Charlie")
        val delta = AppInfoModel("com.example.delta", "delta")

        assertEquals(
            listOf(bravo, bravoAlt, charlie, alpha, delta),
            sortRoutingPickerApps(
                listOf(delta, charlie, bravoAlt, alpha, bravo),
                setOf(bravo.packageName, bravoAlt.packageName, charlie.packageName),
            ),
        )
    }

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
