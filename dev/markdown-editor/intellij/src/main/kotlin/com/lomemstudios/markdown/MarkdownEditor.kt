package com.lomemstudios.markdown

import com.google.gson.JsonObject
import com.intellij.lang.LanguageStructureViewBuilder
import com.intellij.openapi.util.Computable
import com.intellij.psi.PsiManager
import com.intellij.ide.BrowserUtil
import com.intellij.ide.structureView.StructureViewBuilder
import com.intellij.ide.ui.LafManagerListener
import com.intellij.openapi.actionSystem.ActionGroup
import com.intellij.openapi.actionSystem.ActionManager
import com.intellij.openapi.actionSystem.ActionUpdateThread
import com.intellij.openapi.actionSystem.AnActionEvent
import com.intellij.openapi.actionSystem.CustomShortcutSet
import com.intellij.openapi.actionSystem.DefaultActionGroup
import com.intellij.openapi.actionSystem.IdeActions
import com.intellij.openapi.actionSystem.KeyboardShortcut
import com.intellij.openapi.actionSystem.ShortcutSet
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.application.ModalityState
import com.intellij.openapi.command.WriteCommandAction
import com.intellij.openapi.command.undo.UndoManager
import com.intellij.openapi.editor.Document
import com.intellij.openapi.editor.colors.EditorColorsListener
import com.intellij.openapi.editor.colors.EditorColorsManager
import com.intellij.openapi.editor.event.DocumentEvent
import com.intellij.openapi.editor.event.DocumentListener
import com.intellij.openapi.fileEditor.DocumentsEditor
import com.intellij.openapi.fileEditor.FileDocumentManager
import com.intellij.openapi.fileEditor.FileEditor
import com.intellij.openapi.fileEditor.FileEditorPolicy
import com.intellij.openapi.fileEditor.FileEditorProvider
import com.intellij.openapi.fileEditor.FileEditorState
import com.intellij.openapi.fileEditor.FileEditorStateLevel
import com.intellij.openapi.fileEditor.NavigatableFileEditor
import com.intellij.openapi.fileEditor.OpenFileDescriptor
import com.intellij.openapi.fileEditor.ex.IdeDocumentHistory
import com.intellij.openapi.project.DumbAware
import com.intellij.openapi.project.DumbAwareAction
import com.intellij.openapi.project.Project
import com.intellij.openapi.project.guessProjectDir
import com.intellij.openapi.util.Disposer
import com.intellij.openapi.util.SystemInfo
import com.intellij.openapi.util.UserDataHolderBase
import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.openapi.vfs.ReadonlyStatusHandler
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.pom.Navigatable
import com.intellij.ui.jcef.JBCefApp
import com.intellij.util.concurrency.AppExecutorUtil
import java.awt.event.InputEvent
import java.awt.event.KeyEvent
import java.beans.PropertyChangeListener
import java.beans.PropertyChangeSupport
import java.util.concurrent.TimeUnit
import javax.swing.JComponent
import javax.swing.KeyStroke

internal const val EDITOR_TYPE = "lomem-markdown"
internal fun isMarkdown(file: VirtualFile?) = file != null && !file.isDirectory && file.extension?.lowercase() in setOf("md", "markdown")

class MarkdownEditorProvider : FileEditorProvider, DumbAware {
    override fun accept(project: Project, file: VirtualFile) = isMarkdown(file) && !file.fileType.isBinary && JBCefApp.isSupported()
    override fun createEditor(project: Project, file: VirtualFile): FileEditor = MarkdownEditor(project, file, FileDocumentManager.getInstance().getDocument(file)!!)
    override fun getEditorTypeId() = EDITOR_TYPE
    /** IntelliJ's own editor stays, as the second tab below the text. */
    override fun getPolicy() = FileEditorPolicy.PLACE_BEFORE_DEFAULT_EDITOR
    override fun readState(source: org.jdom.Element, project: Project, file: VirtualFile): FileEditorState = LineState(source.getAttributeValue("line")?.toIntOrNull() ?: 0)
    override fun writeState(state: FileEditorState, project: Project, target: org.jdom.Element) { if (state is LineState) target.setAttribute("line", state.line.toString()) }
}

/** The line the cursor is on, counted from 0. */
internal data class LineState(val line: Int) : FileEditorState { override fun canBeMergedWith(other: FileEditorState, level: FileEditorStateLevel) = other is LineState }

/** IntelliJ's document is the truth. The page sends its text, and this writes the smallest change; undo, saving and the file are IntelliJ's. */
class MarkdownEditor(internal val project: Project, private val file: VirtualFile, internal val document: Document) : UserDataHolderBase(), FileEditor, NavigatableFileEditor, DocumentsEditor {
    private val changes = PropertyChangeSupport(this)
    /** The text the page holds, as far as this side knows. */
    private var shown = document.text
    internal var line = 0
        private set
    internal var started = false
        private set
    private var reveal: OpenFileDescriptor? = null
    private val waiting = mutableListOf<() -> Unit>()
    /** Reads an answer of the page in a test. */
    internal var probe: ((JsonObject) -> Unit)? = null
    private val folder = file.parent?.takeIf { it.isInLocalFileSystem }?.toNioPath()
    internal val page = Page(folder, listOfNotNull(folder, project.guessProjectDir()?.takeIf { it.isInLocalFileSystem }?.toNioPath()), this, ::received)

    init {
        document.addDocumentListener(object : DocumentListener { override fun documentChanged(event: DocumentEvent) { if (started && document.text != shown) sendText() } }, this)
        val bus = ApplicationManager.getApplication().messageBus.connect(this)
        bus.subscribe(LafManagerListener.TOPIC, LafManagerListener { sendTheme() })
        bus.subscribe(EditorColorsManager.TOPIC, EditorColorsListener { sendTheme() })
        bus.subscribe(Look.CHANGED, Look.Listener { if (started) page.send("look", "look" to Look.now()) })
        keys()
    }

    private fun received(m: JsonObject) {
        when (m["type"].asString) {
            "ready" -> {
                sendTheme()
                shown = document.text
                page.send("start", "text" to shown, "line" to line + 1, "look" to Look.now(), "readOnly" to !file.isWritable)
                started = true
                reveal?.let(::show)
            }
            "edit" -> write(m["text"].asString)
            "flushed" -> { m["text"]?.takeIf { !it.isJsonNull }?.let { write(it.asString) }; flushed() }
            "selection" -> line = m["head"].asJsonObject["line"].asInt
            "width" -> Look.setWidth(m["width"]?.takeIf { !it.isJsonNull }?.asInt)
            "open" -> openLink(m)
            "tested" -> probe?.invoke(m)
        }
    }

    private fun sendTheme() = page.send("theme", *theme())
    private fun sendText() { shown = document.text; page.send("text", "text" to shown) }

    private fun write(text: String) {
        shown = text
        val old = document.charsSequence
        var from = 0
        while (from < old.length && from < text.length && old[from] == text[from]) from++
        var a = old.length; var b = text.length
        while (a > from && b > from && old[a - 1] == text[b - 1]) { a--; b-- }
        if (a == from && b == from) return
        if (ReadonlyStatusHandler.getInstance(project).ensureFilesWritable(listOf(file)).hasReadonlyFiles()) return sendText()
        WriteCommandAction.writeCommandAction(project).withName("Typing").withUndoConfirmationPolicy(com.intellij.openapi.command.UndoConfirmationPolicy.DO_NOT_REQUEST_CONFIRMATION).run<RuntimeException> {
            IdeDocumentHistory.getInstance(project).includeCurrentCommandAsNavigation()
            document.replaceString(from, a, text.subSequence(from, b))
        }
        if (document.text != shown) sendText()
    }

    /** Runs [then] once what was typed in the last moments, which the page has not sent yet, is in the document. */
    internal fun flush(then: () -> Unit) {
        if (!started) return then()
        waiting += then
        if (waiting.size > 1) return
        page.send("flush")
        AppExecutorUtil.getAppScheduledExecutorService().schedule({ ApplicationManager.getApplication().invokeLater({ flushed() }, ModalityState.any()) }, 500, TimeUnit.MILLISECONDS)
    }
    private fun flushed() { val all = waiting.toList(); waiting.clear(); all.forEach { it() } }

    /** What this editor does itself for a key of IntelliJ. The keys are those of IntelliJ's own actions in the person's keymap, and they are taken on the browser only. */
    private fun keys() {
        fun on(keys: ShortcutSet, run: () -> Unit) = object : DumbAwareAction() {
            override fun getActionUpdateThread() = ActionUpdateThread.EDT
            override fun actionPerformed(e: AnActionEvent) = run()
        }.registerCustomShortcutSet(keys, page.component, this)
        fun like(action: String, run: () -> Unit) = ActionManager.getInstance().getAction(action)?.let { on(it.shortcutSet, run) }
        like(IdeActions.ACTION_UNDO) { undo(true) }
        like(IdeActions.ACTION_REDO) { undo(false) }
        like("SaveAll") { flush { ActionManager.getInstance().run { tryToExecute(getAction("SaveAll"), null, page.component, "MarkdownEditor", true) } } }
        for ((action, name) in listOf("Find" to "find", "Replace" to "replace", "FindNext" to "findNext", "FindPrevious" to "findPrevious")) like(action) { page.send("find", "name" to name) }
        // Bold, italic and the source are keys of the page, the same in every Markdown editor.
        val mod = if (SystemInfo.isMac) InputEvent.META_DOWN_MASK else InputEvent.CTRL_DOWN_MASK
        for ((key, name, code) in listOf(Triple(KeyEvent.VK_B, "b", "KeyB"), Triple(KeyEvent.VK_I, "i", "KeyI"), Triple(KeyEvent.VK_SLASH, "/", "Slash")))
            on(CustomShortcutSet(KeyboardShortcut(KeyStroke.getKeyStroke(key, mod), null))) { page.send("key", "key" to name, "code" to code, "keyCode" to key, "meta" to SystemInfo.isMac, "ctrl" to !SystemInfo.isMac) }
    }

    private fun undo(back: Boolean) = flush {
        val m = UndoManager.getInstance(project)
        if (back) { if (m.isUndoAvailable(this)) m.undo(this) } else if (m.isRedoAvailable(this)) m.redo(this)
    }

    private fun openLink(m: JsonObject) {
        if (m["kind"].asString == "web") return BrowserUtil.browse(m["href"].asString)
        if (m["kind"].asString != "file") return
        val path = m["path"].asString; val root = project.guessProjectDir()
        val to = if (path.startsWith("/")) root?.findFileByRelativePath(path.drop(1)) ?: LocalFileSystem.getInstance().refreshAndFindFileByPath(path)
            else folder?.resolve(path)?.normalize()?.let { LocalFileSystem.getInstance().refreshAndFindFileByNioFile(it) }
        if (to == null) return say(project, "$path is not there.", com.intellij.notification.NotificationType.WARNING)
        if (to.isDirectory) com.intellij.ide.projectView.ProjectView.getInstance(project).select(null, to, true)
        else OpenFileDescriptor(project, to, (m["line"]?.takeIf { !it.isJsonNull }?.asInt ?: 1) - 1, 0).navigate(true)
    }

    /** A search result, the outline and "go to line" come here. */
    override fun canNavigateTo(navigatable: Navigatable) = navigatable is OpenFileDescriptor && navigatable.file == file
    override fun navigateTo(navigatable: Navigatable) { if (navigatable is OpenFileDescriptor) if (started) show(navigatable) else reveal = navigatable }
    private fun show(d: OpenFileDescriptor) {
        reveal = null
        val at = when {
            d.offset >= 0 -> d.offset
            d.line >= 0 && document.lineCount > 0 -> minOf(d.line, document.lineCount - 1).let { minOf(document.getLineStartOffset(it) + maxOf(0, d.column), document.getLineEndOffset(it)) }
            else -> return
        }.coerceIn(0, document.textLength)
        val l = if (document.lineCount == 0) 0 else document.getLineNumber(at)
        val place = mapOf("line" to l, "ch" to at - (if (document.lineCount == 0) 0 else document.getLineStartOffset(l)))
        line = l
        page.send("reveal", "from" to place, "selection" to mapOf("anchor" to place, "head" to place), "focus" to true)
    }
    internal fun goTo(to: Int) { line = to; if (started) page.send("line", "line" to to + 1) }

    override fun getDocuments() = arrayOf(document)
    override fun getFile() = file
    override fun getComponent(): JComponent = page.component
    override fun getPreferredFocusedComponent(): JComponent = page.focusable
    override fun getName() = "Markdown"
    override fun getState(level: FileEditorStateLevel): FileEditorState = LineState(line)
    override fun setState(state: FileEditorState) { if (state is LineState && !started) line = state.line }
    override fun isModified() = FileDocumentManager.getInstance().isFileModified(file)
    override fun isValid() = file.isValid
    override fun deselectNotify() = flush {}
    override fun getStructureViewBuilder(): StructureViewBuilder? = ApplicationManager.getApplication().runReadAction(Computable { PsiManager.getInstance(project).findFile(file)?.let { LanguageStructureViewBuilder.getInstance().getStructureViewBuilder(it) } })
    override fun getTabActions(): ActionGroup = ActionManager.getInstance().run { DefaultActionGroup(getAction("LomemMarkdown.Toggle"), getAction("LomemMarkdown.Pdf")) }
    override fun addPropertyChangeListener(l: PropertyChangeListener) = changes.addPropertyChangeListener(l)
    override fun removePropertyChangeListener(l: PropertyChangeListener) = changes.removePropertyChangeListener(l)
    override fun dispose() {}
}
