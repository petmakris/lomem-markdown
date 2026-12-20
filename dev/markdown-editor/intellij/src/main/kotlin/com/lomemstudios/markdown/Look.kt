package com.lomemstudios.markdown

import com.google.gson.JsonObject
import com.google.gson.JsonParser
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.components.PersistentStateComponent
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.State
import com.intellij.openapi.components.Storage
import com.intellij.openapi.components.service
import com.intellij.openapi.editor.colors.EditorColorsManager
import com.intellij.openapi.options.BoundConfigurable
import com.intellij.ui.ColorUtil
import com.intellij.ui.dsl.builder.bindText
import com.intellij.ui.dsl.builder.panel
import com.intellij.util.messages.Topic
import com.intellij.util.ui.JBUI
import com.intellij.util.ui.UIUtil
import java.awt.Color
import java.nio.file.Files
import java.nio.file.Path

/** Fonts, size and width. What is empty here is as in the VS Code editor, which writes its look to a file, so both look the same. */
@Service
@State(name = "LomemMarkdown", storages = [Storage("lomem-markdown.xml")])
internal class Look : PersistentStateComponent<Look.Own> {
    class Own { var width = 0; var size = 0; var font = ""; var mono = "" }
    private var own = Own()
    override fun getState() = own
    override fun loadState(state: Own) { own = state }

    fun interface Listener { fun changed() }
    companion object {
        val CHANGED = Topic.create("markdown editor look", Listener::class.java)
        val own get() = service<Look>().own
        fun tell() = ApplicationManager.getApplication().messageBus.syncPublisher(CHANGED).changed()
        fun setWidth(width: Int?) { own.width = width ?: 0; tell() }
        fun now(): Map<String, Any> {
            fun read(p: Path) = runCatching { JsonParser.parseString(Files.readString(p)).asJsonObject }.getOrElse { JsonObject() }
            val state = System.getenv("XDG_STATE_HOME")?.takeIf { it.isNotEmpty() } ?: "${System.getProperty("user.home")}/.local/state"
            val shared = read(Path.of(state, "markdown-editor", "look.json")); val first = read(web.resolve("src/look.json"))
            fun text(name: String) = shared[name]?.takeIf { it.isJsonPrimitive }?.asString?.ifBlank { null }
            return mapOf(
                "width" to (own.width.takeIf { it >= 400 } ?: text("width")?.toIntOrNull() ?: first["width"].asInt),
                "size" to (own.size.takeIf { it in 8..40 } ?: text("size")?.toIntOrNull() ?: first["size"].asInt),
                "font" to own.font.ifBlank { text("font") ?: first["font"].asString },
                "mono" to own.mono.ifBlank { text("mono") ?: "'${EditorColorsManager.getInstance().globalScheme.editorFontName}', monospace" },
            )
        }
    }
}

internal class LookSettings : BoundConfigurable("Lomem Markdown") {
    override fun createPanel() = panel {
        val own = Look.own
        fun number(v: Int) = if (v == 0) "" else v.toString()
        row("Text font:") { textField().bindText(own::font) }
        row("Code font:") { textField().bindText(own::mono) }
        row("Text size:") { textField().bindText({ number(own.size) }, { own.size = it.trim().toIntOrNull() ?: 0 }) }
        row("Width:") { textField().bindText({ number(own.width) }, { own.width = it.trim().toIntOrNull() ?: 0 }) }
        row { comment("An empty field takes the value of the VS Code editor.") }
        onApply { Look.tell() }
    }
}

/** The colours of the IDE, under the names VS Code gives its own. */
internal fun theme(): Array<Pair<String, Any?>> {
    val s = EditorColorsManager.getInstance().globalScheme
    fun css(c: Color) = "rgb(${c.red} ${c.green} ${c.blue} / ${c.alpha / 255.0})"
    val fg = s.defaultForeground; val bg = s.defaultBackground; val accent = JBUI.CurrentTheme.Focus.focusColor()
    return arrayOf("dark" to ColorUtil.isDark(bg), "colors" to mapOf(
        "editor-background" to css(bg), "editor-foreground" to css(fg), "focusBorder" to css(accent),
        "font-family" to "'${UIUtil.getLabelFont().family}', system-ui",
        "editorWidget-background" to css(UIUtil.getPanelBackground()), "editorWidget-foreground" to css(UIUtil.getLabelForeground()), "editorWidget-border" to css(JBUI.CurrentTheme.Popup.borderColor(true)),
        "input-background" to css(UIUtil.getTextFieldBackground()), "input-foreground" to css(UIUtil.getTextFieldForeground()), "input-border" to css(JBUI.CurrentTheme.CustomFrameDecorations.separatorForeground()),
        "input-placeholderForeground" to css(UIUtil.getContextHelpForeground()), "descriptionForeground" to css(UIUtil.getContextHelpForeground()),
        "errorForeground" to css(UIUtil.getErrorForeground()), "inputValidation-errorBorder" to css(UIUtil.getErrorForeground()),
        "toolbar-hoverBackground" to css(JBUI.CurrentTheme.ActionButton.hoverBackground()),
        "inputOption-activeBackground" to css(JBUI.CurrentTheme.ActionButton.pressedBackground()), "inputOption-activeForeground" to css(UIUtil.getLabelForeground()), "inputOption-activeBorder" to css(accent),
    ))
}
