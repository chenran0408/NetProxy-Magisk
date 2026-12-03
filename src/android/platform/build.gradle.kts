import java.util.Properties

plugins { java }

val local = Properties().apply {
    rootProject.file("local.properties").takeIf { it.isFile }?.inputStream()?.use { load(it) }
}
val sdk = providers.environmentVariable("ANDROID_HOME").orNull ?: local.getProperty("sdk.dir")
    ?: error("缺少 Android SDK 路径")
val androidJar = file("$sdk/platforms/android-37.2/android.jar")

// 管理器签名白名单放在文本文件里，编译期生成常量类：换签名只需改文本，
// 不用动 Java 代码，也避免再出现「只认一个硬编码指纹」的错配。
val certificatesFile = layout.projectDirectory.file("manager-certificates.txt")
val generatedCertificates = layout.buildDirectory.dir("generated/certificates")
val generateCertificates = tasks.register("generateCertificates") {
    inputs.file(certificatesFile).withPropertyName("managerCertificates")
    outputs.dir(generatedCertificates)
    doLast {
        val digests = certificatesFile.asFile.readLines()
            .map { it.substringBefore('#').trim().lowercase() }
            .filter { it.isNotEmpty() }
            .distinct()
        require(digests.isNotEmpty()) { "manager-certificates.txt 至少需要一个签名指纹" }
        require(digests.all { it.matches(Regex("[0-9a-f]{64}")) }) {
            "manager-certificates.txt 含非法指纹：$digests"
        }
        val source = generatedCertificates.get()
            .file("com/fanjv/netproxy/platform/ManagerCertificates.java").asFile
        source.parentFile.mkdirs()
        source.writeText(buildString {
            appendLine("package com.fanjv.netproxy.platform;")
            appendLine()
            appendLine("import java.util.Arrays;")
            appendLine("import java.util.Collections;")
            appendLine("import java.util.HashSet;")
            appendLine("import java.util.Set;")
            appendLine()
            appendLine("/** 由 manager-certificates.txt 生成，请勿手改。 */")
            appendLine("final class ManagerCertificates {")
            appendLine("    static final Set<String> ALLOWED = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(")
            digests.forEachIndexed { index, digest ->
                val separator = if (index == digests.lastIndex) "" else ","
                appendLine("        \"$digest\"$separator")
            }
            appendLine("    )));")
            appendLine()
            appendLine("    private ManagerCertificates() {}")
            appendLine("}")
        })
    }
}
sourceSets["main"].java.srcDir(generateCertificates)

dependencies {
    compileOnly(files(androidJar))
    testImplementation(files(androidJar))
    testImplementation(libs.junit)
}
tasks.compileJava {
    options.release.set(25)
    dependsOn(generateCertificates)
}

val dexDirectory = layout.buildDirectory.dir("dex")
tasks.register<JavaExec>("assembleDex") {
    dependsOn(tasks.jar, tasks.test)
    classpath = files(Class.forName("com.android.tools.r8.D8").protectionDomain.codeSource.location.toURI())
    mainClass.set("com.android.tools.r8.D8")
    inputs.file(tasks.jar.flatMap { it.archiveFile })
    inputs.file(androidJar)
    inputs.files(classpath).withPropertyName("dexCompiler").withPathSensitivity(PathSensitivity.NONE)
    outputs.dir(dexDirectory)
    doFirst {
        val output = dexDirectory.get().asFile.apply { mkdirs() }
        args = listOf("--release", "--min-api", "26", "--lib", androidJar.path,
            "--output", output.path, tasks.jar.get().archiveFile.get().asFile.path)
    }
}
