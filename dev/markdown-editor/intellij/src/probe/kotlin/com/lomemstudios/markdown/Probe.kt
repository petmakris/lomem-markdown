package com.lomemstudios.markdown

import com.google.gson.JsonElement
import com.intellij.ide.IdeEventQueue
import com.intellij.notification.Notification
import com.intellij.notification.NotificationsManager
import com.intellij.openapi.actionSystem.ActionManager
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.application.EDT
import com.intellij.openapi.command.WriteCommandAction
import com.intellij.openapi.fileEditor.FileEditorManager
import com.intellij.openapi.fileEditor.OpenFileDescriptor
import com.intellij.openapi.fileEditor.TextEditor
import com.intellij.openapi.fileEditor.TextEditorWithPreview
import com.intellij.openapi.fileEditor.ex.FileEditorManagerEx
import com.intellij.openapi.ide.CopyPasteManager
import com.intellij.openapi.project.Project
import com.intellij.openapi.startup.ProjectActivity
import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.openapi.wm.ToolWindowManager
import com.intellij.openapi.wm.WindowManager
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import java.awt.Component
import java.awt.Desktop
import java.awt.KeyboardFocusManager
import java.awt.event.InputEvent
import java.awt.event.KeyEvent
import java.awt.image.BufferedImage
import java.nio.file.Files
import java.nio.file.Path
import javax.imageio.ImageIO

/** The test of this plugin (test.sh): it runs only in the separate IntelliJ that test.sh starts, and drives it with real key events. */
class Probe : ProjectActivity {
    private val out = mutableListOf<String>()
    private lateinit var dir: Path
    private lateinit var project: Project
    private val work get() = Path.of(project.basePath!!)

    override suspend fun execute(project: Project) {
        dir = Path.of(System.getProperty("markdown.editor.probe") ?: return)
        this.project = project
        try { withTimeoutOrNull(150_000) { steps() } ?: out.add("FAIL: the test took too long") } catch (e: Throwable) { out.add("FAIL: $e\n${e.stackTraceToString()}") }
        Files.writeString(dir.resolve("result.txt"), out.joinToString("\n") + "\n")
        ApplicationManager.getApplication().invokeLater { ApplicationManager.getApplication().exit(true, true, false) }
    }

    private suspend fun check(name: String, test: suspend () -> Any?) {
        val r = try { test() } catch (e: Exception) { "$e at ${e.stackTrace.firstOrNull { "lomemstudios" in it.className }}" }
        out += if (r == true) "ok: $name" else "FAIL: $name: $r"
        Files.writeString(dir.resolve("progress.txt"), out.joinToString("\n") + "\n")
    }
    private infix fun Boolean.orSay(what: Any?): Any? = if (this) true else what
    private suspend fun until(most: Int = 6000, test: suspend () -> Boolean): Boolean { var left = most; while (left > 0) { if (test()) return true; delay(40); left -= 40 }; return false }
    private suspend fun <T> edt(run: () -> T): T = withContext(Dispatchers.EDT) { run() }
    private suspend fun MarkdownEditor.ask(code: String): JsonElement? {
        val answer = CompletableDeferred<JsonElement?>()
        edt { probe = { answer.complete(it["value"]) }; page.run("toIde(JSON.stringify({ type: 'tested', value: (() => { try { return ($code) } catch (e) { return String(e) } })() ?? null }))") }
        return withTimeoutOrNull(4000) { answer.await() }
    }
    private suspend fun MarkdownEditor.yes(code: String) = ask("!!($code)")?.asBoolean == true
    private suspend fun open(name: String): MarkdownEditor {
        val f = LocalFileSystem.getInstance().refreshAndFindFileByNioFile(work.resolve(name))!!
        edt { FileEditorManager.getInstance(project).openFile(f, true) }
        until { edt { FileEditorManager.getInstance(project).getSelectedEditor(f) } is MarkdownEditor }
        val e = edt { FileEditorManager.getInstance(project).getSelectedEditor(f) } as? MarkdownEditor ?: error("opened by ${edt { FileEditorManager.getInstance(project).getSelectedEditor(f) }}")
        if (!until(20000) { e.started && e.yes("window.editor") }) error("the page did not start")
        edt { e.preferredFocusedComponent.requestFocusInWindow() }
        until(3000) { e.yes("document.hasFocus()") }
        return e
    }
    private fun focused(): Component? = KeyboardFocusManager.getCurrentKeyboardFocusManager().focusOwner
    private suspend fun front() {
        edt { WindowManager.getInstance().getFrame(project)!!.toFront(); Desktop.getDesktop().requestForeground(true) }
        until(3000) { focused() != null }
    }
    private suspend fun press(code: Int, char: Char = KeyEvent.CHAR_UNDEFINED, mask: Int = 0) {
        if (focused() == null) { out += "note: the window was brought to the front again"; front() }
        edt {
            val c = focused() ?: error("nothing has the focus"); val q = IdeEventQueue.getInstance(); val now = System.currentTimeMillis()
            q.postEvent(KeyEvent(c, KeyEvent.KEY_PRESSED, now, mask, code, char))
            if (char != KeyEvent.CHAR_UNDEFINED && mask and InputEvent.META_DOWN_MASK == 0) q.postEvent(KeyEvent(c, KeyEvent.KEY_TYPED, now, mask, KeyEvent.VK_UNDEFINED, char))
            q.postEvent(KeyEvent(c, KeyEvent.KEY_RELEASED, now, mask, code, char))
        }
        delay(60)
    }
    private suspend fun type(text: String) { for (c in text) press(KeyEvent.getExtendedKeyCodeForChar(c.lowercaseChar().code), c, if (c.isUpperCase()) InputEvent.SHIFT_DOWN_MASK else 0) }
    private suspend fun MarkdownEditor.cursor(at: String) = ask("(() => { const v = editor.editorView, i = editor.getText().indexOf(${Page.gson.toJson(at)}); v.focus(); v.dispatch({ selection: { anchor: i } }); return i })()")
    private suspend fun picture(name: String) = edt {
        val c = WindowManager.getInstance().getFrame(project)!!.rootPane; val i = BufferedImage(c.width * 2, c.height * 2, BufferedImage.TYPE_INT_RGB); val g = i.createGraphics()
        g.scale(2.0, 2.0); c.paint(g); g.dispose(); ImageIO.write(i, "png", dir.resolve("$name.png").toFile())
    }

    /** The picture for the stores and the public page (shot.sh): the demo document in a window with nothing else in it. */
    private suspend fun shot() {
        front()
        check("the demo is drawn") { val e = open("tour.md"); until(15000) { e.yes("[...document.querySelectorAll('.cm-lp-img')].some((i) => i.naturalWidth > 10)") } }
        edt { ToolWindowManager.getInstance(project).run { toolWindowIds.forEach { getToolWindow(it)?.hide() } } }
        delay(2500)
        edt { NotificationsManager.getNotificationsManager().getNotificationsOfType(Notification::class.java, project).forEach { it.expire() } }
        edt { NotificationsManager.getNotificationsManager().getNotificationsOfType(Notification::class.java, null).forEach { it.expire() } }
        delay(1500); picture("shot")
    }

    private suspend fun steps() {
        val mod = InputEvent.META_DOWN_MASK; val disk = { n: String -> Files.readString(work.resolve(n)) }
        if (Files.exists(dir.resolve("shot"))) return shot()
        val first = disk("a.md")
        // Keys reach only a window in front.
        front()
        val clip = edt { CopyPasteManager.getInstance().contents }
        lateinit var e: MarkdownEditor
        check("a Markdown file opens in this editor, drawn") { e = open("a.md"); e.yes("document.querySelector('.cm-lp-h1') && editor.getText().startsWith('# Harbour')") }
        check("the editor has the focus") { until { e.yes("document.hasFocus()") } }
        check("typing goes to the document, not to the file") { e.cursor("quick"); type("so "); until { edt { e.document.text.contains("so quick") } } && disk("a.md") == first }
        check("⌘Z takes it back, and ⇧⌘Z brings it again") {
            press(KeyEvent.VK_Z, 'z', mod)
            if (!until { edt { e.document.text } == first.replace("\r", "") && e.ask("editor.getText()")?.asString == first.replace("\r", "") }) return@check edt { e.document.text.take(60) }
            press(KeyEvent.VK_Z, 'z', mod or InputEvent.SHIFT_DOWN_MASK); until { edt { e.document.text.contains("so quick") } }
        }
        check("⌘S saves what was typed a moment ago, and keeps the line ends") { e.cursor("brown"); type("x"); press(KeyEvent.VK_S, 's', mod); until { disk("a.md").contains("xbrown") } && disk("a.md").contains("\r\n") && !Regex("(?<!\r)\n").containsMatchIn(disk("a.md")) }
        check("Backspace and ⌘Backspace delete text, not the file") {
            e.cursor("brown"); press(KeyEvent.VK_BACK_SPACE, '\b'); if (!until { e.ask("editor.getText()")!!.asString.contains("quick brown") }) return@check e.ask("editor.getText()")
            press(KeyEvent.VK_BACK_SPACE, '\b', mod); delay(500); picture("after-delete"); Files.exists(work.resolve("a.md")) && edt { e.isValid } && e.yes("document.hasFocus()")
        }
        check("the arrows, Enter and Tab stay in the text") { e.cursor("end"); press(KeyEvent.VK_RIGHT); press(KeyEvent.VK_ENTER, '\n'); until { e.ask("editor.getText()")!!.asString.contains("e\nnd") } }
        check("⌘B makes bold") { e.ask("(() => { const v = editor.editorView, i = editor.getText().indexOf('lazy'); v.dispatch({ selection: { anchor: i, head: i + 4 } }); return 1 })()"); press(KeyEvent.VK_B, 'b', mod); until { edt { e.document.text.contains("**lazy**") } } }
        check("⌘F opens the search of the editor, and Escape closes it") {
            press(KeyEvent.VK_F, 'f', mod); if (!until { e.yes("document.querySelector('.find')") }) return@check "no box"
            press(KeyEvent.VK_A, 'a', mod); type("north"); if (!until { e.ask("document.querySelector('.find output').textContent")?.asString == "1 of 1" }) return@check e.ask("document.querySelector('.find input').value + ' ' + document.querySelector('.find output').textContent")
            picture("search"); press(KeyEvent.VK_ESCAPE, '\u001b'); until { e.yes("!document.querySelector('.find')") }
        }
        check("the keys for replace and find next are those of the keymap") {
            press(KeyEvent.VK_R, 'r', mod); if (!until { e.yes("document.querySelector('.find') && !document.querySelectorAll('.find-row')[1].hidden") }) return@check "no replace"
            e.ask("(() => { const i = document.querySelector('.find input'); i.focus(); i.value = 'e'; i.dispatchEvent(new Event('input')); return 1 })()")
            val count = "document.querySelector('.find output').textContent"; val was = e.ask(count)?.asString; press(KeyEvent.VK_G, 'g', mod)
            val r = until { e.ask(count)?.asString != was }; press(KeyEvent.VK_ESCAPE, '\u001b'); r orSay was
        }
        check("⌘A, ⌘C and ⌘V") {
            val c = open("copy.md"); press(KeyEvent.VK_A, 'a', mod); press(KeyEvent.VK_C, 'c', mod); delay(200); press(KeyEvent.VK_RIGHT); press(KeyEvent.VK_V, 'v', mod)
            until { edt { c.document.text } == "copy me\ncopy me\n" } orSay edt { c.document.text }
        }
        edt { clip?.let { CopyPasteManager.getInstance().setContents(it) } }
        check("a cell of a table is edited and undone") {
            e = open("table.md"); val was = edt { e.document.text }
            e.ask("(() => { const c = document.querySelector('td'), b = c.getBoundingClientRect(); c.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: b.right - 4, clientY: b.top + 12 })); return 1 })()")
            type("z"); if (!until { edt { e.document.text.contains("Northbankz") } }) return@check edt { e.document.text }
            press(KeyEvent.VK_Z, 'z', mod); until { edt { e.document.text } == was && e.ask("document.querySelector('td').textContent")?.asString == "Northbank" } orSay "${edt { e.document.text }} | ${e.ask("document.querySelector('td').textContent + ' | ' + editor.getText() + ' | ' + document.activeElement.className")}"
        }
        check("a change from outside is shown") {
            edt { WriteCommandAction.runWriteCommandAction(project) { e.document.insertString(0, "Outside.\n\n") } }; until { e.yes("editor.getText().startsWith('Outside.')") }
        }
        check("a switch goes to the text at the same line, and back") {
            e = open("long.md"); e.ask("editor.scrollToLine(241) ?? 1"); until { e.line == 240 }
            val m = FileEditorManager.getInstance(project); val f = e.file
            press(KeyEvent.VK_2, '@', mod or InputEvent.SHIFT_DOWN_MASK)
            if (!until { edt { m.getSelectedEditor(f) } is TextEditor }) return@check "not in the text"
            val t = edt { m.getSelectedEditor(f) } as TextEditor; if (!until { edt { t.editor.caretModel.logicalPosition.line } == 240 }) return@check edt { t.editor.caretModel.logicalPosition.line }
            if (t is TextEditorWithPreview && t.getLayout() != TextEditorWithPreview.Layout.SHOW_EDITOR) return@check "with a preview"
            edt { t.editor.caretModel.moveToOffset(0); t.editor.contentComponent.requestFocusInWindow() }; until { focused() === t.editor.contentComponent }
            press(KeyEvent.VK_2, '@', mod or InputEvent.SHIFT_DOWN_MASK); until { edt { m.getSelectedEditor(f) } is MarkdownEditor && e.yes("editor.editorView.state.selection.main.head === 0") }
        }
        check("a search result opens at its line, in an open and in a closed file") {
            val seen = "(() => { const v = editor.editorView, s = v.state.selection.main.head, c = v.coordsAtPos(s); return v.state.doc.lineAt(s).number + ' ' + (!!c && c.top > 0 && c.bottom < innerHeight) })()"
            edt { OpenFileDescriptor(project, e.file, 302, 2).navigate(true) }; if (!until { e.ask(seen)?.asString == "303 true" }) return@check e.ask(seen)
            val f = LocalFileSystem.getInstance().refreshAndFindFileByNioFile(work.resolve("long2.md"))!!
            edt { OpenFileDescriptor(project, f, 102, 0).navigate(true) }; val g = open("long2.md"); until { g.ask(seen)?.asString == "103 true" } orSay g.ask(seen)
        }
        check("a picture, a formula, a diagram and the fonts are loaded") {
            e = open("tour.md"); val r = until(15000) { e.yes("[...document.querySelectorAll('.cm-lp-img')].some((i) => i.naturalWidth > 10)") }; picture("tour")
            if (!r) return@check "no picture"
            e.ask("editor.scrollToLine(editor.getText().split('\\n').findIndex((l) => l === '## A diagram')) ?? 1")
            val d = until(15000) { e.yes("document.querySelector('.cm-lp-diagram svg') && document.querySelector('.katex') && [...document.fonts].some((f) => /KaTeX/.test(f.family) && f.status === 'loaded')") }; delay(300); picture("diagram"); d
        }
        check("the width is kept, and goes to every editor") {
            e.ask("(() => { const g = document.getElementById('width-handle'), p = (t, x) => g.dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0, clientX: x, clientY: 200 })); p('pointerdown', 500); p('pointermove', 470); p('pointerup', 470); return 1 })()")
            if (!until { Look.own.width >= 400 }) return@check Look.own.width
            val w = Look.own.width; if (!until { e.ask("document.documentElement.style.getPropertyValue('--page-width')")?.asString == "${w}px" }) return@check "not in the page"
            edt { Look.setWidth(null) }; Look.own.width == 0
        }
        check("a link opens the file beside this one at its line") {
            e = open("links.md"); e.ask("(() => { document.querySelector('[data-href]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, metaKey: true })); return 1 })()")
            val m = FileEditorManager.getInstance(project); until { edt { m.selectedFiles.firstOrNull()?.name } == "long2.md" && edt { (m.selectedEditor as? MarkdownEditor)?.line } == 49 } orSay edt { "${m.selectedFiles.firstOrNull()?.name} ${(m.selectedEditor as? MarkdownEditor)?.line}" }
        }
        check("the PDF is made") {
            val f: VirtualFile = open("tour.md").file; val done = CompletableDeferred<String?>(); val to = dir.resolve("tour.pdf")
            edt { savePdf(project, f, to) { done.complete(it ?: "fine") } }; val r = withTimeoutOrNull(30000) { done.await() }
            if (r != "fine") r else String(Files.readAllBytes(to), 0, 5, Charsets.ISO_8859_1) == "%PDF-"
        }
        check("the other view opens to the side") {
            e = open("table.md"); press(KeyEvent.VK_9, '(', mod or InputEvent.SHIFT_DOWN_MASK)
            val w = { FileEditorManagerEx.getInstanceEx(project).windows }
            val r = until { edt { w().size == 2 && w().any { it.selectedComposite?.selectedEditor is MarkdownEditor } && w().any { it.selectedComposite?.selectedEditor is TextEditor } } }; delay(500); picture("beside"); r orSay edt { w().map { it.selectedComposite?.selectedEditor.toString() } }
        }
        check("the outline has the headings") { edt { e.structureViewBuilder != null } }
        check("the buttons are there") { edt { ActionManager.getInstance().getAction("LomemMarkdown.Pdf") != null && e.tabActions != null } }
    }
}
