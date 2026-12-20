import groovy.json.JsonSlurper
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("org.jetbrains.kotlin.jvm") version "2.3.10"
    id("org.jetbrains.intellij.platform") version "2.16.0"
}

// One version for the editor in both IDEs.
version = (JsonSlurper().parse(file("../package.json")) as Map<*, *>)["version"] as String

repositories {
    mavenCentral()
    intellijPlatform { defaultRepositories() }
}

// The test (Probe.kt) is compiled in only for test.sh, never into what people install.
val testing = providers.gradleProperty("probe").isPresent
if (testing) kotlin.sourceSets["main"].kotlin.srcDir("src/probe/kotlin")
tasks.patchPluginXml {
    inputs.property("testing", testing)
    val probe = "<postStartupActivity implementation=\"com.lomemstudios.markdown.Probe\"/>"
    val add = testing
    doLast { if (add) outputFile.get().asFile.run { writeText(readText().replace("<!-- probe -->", probe)) } }
}

kotlin { compilerOptions { jvmTarget = JvmTarget.JVM_21 } }
java { targetCompatibility = JavaVersion.VERSION_21 }

// The IDE to build against and run: -Pide=FOLDER, else the IntelliJ IDEA installed on a Mac, else a downloaded IntelliJ IDEA of
// -PideVersion (2026.1 when not given), as on a Linux computer with a virtual screen.
val mac = System.getProperty("os.name").startsWith("Mac")
val ideFolder = providers.gradleProperty("ide").orNull ?: if (mac) "${System.getProperty("user.home")}/Applications/IntelliJ IDEA.app/Contents" else null
val ideVersion = providers.gradleProperty("ideVersion").getOrElse("2026.1")

dependencies {
    intellijPlatform {
        if (ideFolder != null) local(ideFolder) else create(org.jetbrains.intellij.platform.gradle.IntelliJPlatformType.IntellijIdea, ideVersion)
        bundledPlugin("com.intellij.modules.jcef")
        pluginVerifier()
    }
}

intellijPlatform {
    buildSearchableOptions = false
    instrumentCode = false
    pluginVerification {
        // -Pversions=2026.1,2026.2 checks older IDEs too; each is a download of about 1 GB.
        ides {
            if (ideFolder != null) local(ideFolder) else create(org.jetbrains.intellij.platform.gradle.IntelliJPlatformType.IntellijIdea, ideVersion)
            providers.gradleProperty("versions").orNull?.split(",")?.forEach { create(org.jetbrains.intellij.platform.gradle.IntelliJPlatformType.IntellijIdea, it) }
        }
    }
    pluginConfiguration { ideaVersion { sinceBuild = "261"; untilBuild = provider { null } } }
}

// The page and the PDF are the files the VS Code extension has, made by `npm run build` in the folder above.
check(file("../dist/page/bridge.js").exists()) { "run `npm run build` in the folder above first" }
tasks.prepareSandbox {
    from("..") { include("dist/page/**", "dist/print/**", "dist/NOTICES.md", "src/cli.js", "src/pdf.js", "src/kept-look.js", "src/look.js", "src/look.json", "src/text.js", "package.json"); into("markdown-editor/web") }
}

tasks.runIde {
    val probe = providers.gradleProperty("probe")
    if (probe.isPresent) {
        systemProperty("markdown.editor.probe", probe.get())
        args(probe.get() + "/" + providers.gradleProperty("work").getOrElse("ws"))
    }
    systemProperties(
        "idea.trust.all.projects" to "true", "ide.show.tips.on.startup.default.value" to "false", "idea.initially.ask.config" to "never",
        "jb.consents.confirmation.enabled" to "false", "jb.privacy.policy.text" to "<!--999.999-->", "ide.mac.file.chooser.native" to "false",
        "ide.experimental.ui.onboarding" to "false", // a modal tour of the new look on a first start, which blocks the test and its exit
    )
}
