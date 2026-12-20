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

dependencies {
    intellijPlatform {
        local(providers.gradleProperty("ide").orElse("${System.getProperty("user.home")}/Applications/IntelliJ IDEA.app/Contents").get())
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
            local(providers.gradleProperty("ide").orElse("${System.getProperty("user.home")}/Applications/IntelliJ IDEA.app/Contents").get())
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
    )
}
