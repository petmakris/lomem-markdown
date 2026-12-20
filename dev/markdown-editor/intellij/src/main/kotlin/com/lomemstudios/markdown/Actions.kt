package com.lomemstudios.markdown

import com.intellij.execution.configurations.GeneralCommandLine
import com.intellij.ide.BrowserUtil
import com.intellij.ide.actions.RevealFileAction
import com.intellij.notification.NotificationAction
import com.intellij.notification.NotificationGroupManager
import com.intellij.notification.NotificationType
import com.intellij.openapi.actionSystem.ActionPromoter
import com.intellij.openapi.actionSystem.ActionUpdateThread
import com.intellij.openapi.actionSystem.AnAction
import com.intellij.openapi.actionSystem.AnActionEvent
import com.intellij.openapi.actionSystem.CommonDataKeys
import com.intellij.openapi.actionSystem.DataContext
import com.intellij.openapi.actionSystem.PlatformCoreDataKeys
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.components.service
import com.intellij.openapi.editor.LogicalPosition
import com.intellij.openapi.editor.ScrollType
import com.intellij.openapi.fileChooser.FileChooserFactory
import com.intellij.openapi.fileChooser.FileSaverDescriptor
import com.intellij.openapi.fileEditor.FileDocumentManager
import com.intellij.openapi.fileEditor.FileEditor
import com.intellij.openapi.fileEditor.FileEditorManager
import com.intellij.openapi.fileEditor.TextEditor
import com.intellij.openapi.fileEditor.TextEditorWithPreview
import com.intellij.openapi.fileEditor.ex.FileEditorManagerEx
import com.intellij.openapi.fileEditor.impl.EditorComposite
import com.intellij.openapi.progress.ProgressIndicator
import com.intellij.openapi.progress.Task
import com.intellij.openapi.project.DumbAwareAction
import com.intellij.openapi.project.Project
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.util.EnvironmentUtil
import com.intellij.util.concurrency.AppExecutorUtil
import java.io.File
import java.nio.file.Path
import java.util.concurrent.TimeUnit
import javax.swing.SwingConstants

internal abstract class MarkdownAction : DumbAwareAction() {
    override fun getActionUpdateThread() = ActionUpdateThread.BGT
    override fun update(e: AnActionEvent) { e.presentation.isEnabledAndVisible = e.project != null && isMarkdown(e.getData(CommonDataKeys.VIRTUAL_FILE)) }
    override fun actionPerformed(e: AnActionEvent) {
        val project = e.project ?: return; val file = e.getData(CommonDataKeys.VIRTUAL_FILE) ?: return
        val here = e.getData(PlatformCoreDataKeys.FILE_EDITOR) ?: project.service<FileEditorManager>().getSelectedEditor(file)
        if (here is MarkdownEditor) here.flush { run(project, file, here) } else run(project, file, here)
    }
    abstract fun run(project: Project, file: VirtualFile, here: FileEditor?)
}

/** On Linux and Windows IntelliJ has Ctrl+Shift+2 and 9 for its bookmarks 2 and 9. In a Markdown file they are this plugin's; in every other file the bookmarks keep them. */
internal class MarkdownPromoter : ActionPromoter {
    override fun promote(actions: List<AnAction>, context: DataContext): List<AnAction> = if (isMarkdown(context.getData(CommonDataKeys.VIRTUAL_FILE))) actions.filter { it is MarkdownAction } else emptyList()
}

private fun lineOf(e: FileEditor?) = when (e) { is MarkdownEditor -> e.line; is TextEditor -> e.editor.caretModel.logicalPosition.line; else -> 0 }
private fun goTo(e: FileEditor?, line: Int) {
    when (e) {
        is MarkdownEditor -> e.goTo(line)
        is TextEditor -> { e.editor.caretModel.moveToLogicalPosition(LogicalPosition(line, 0)); e.editor.scrollingModel.scrollToCaret(ScrollType.CENTER) }
    }
}

/** Shows one of a tab's editors at a line. IntelliJ's own Markdown editor comes as plain text, without its preview. */
private fun EditorComposite.show(e: FileEditor, line: Int) {
    setSelectedEditor(e)
    if (e is TextEditorWithPreview) e.setLayout(TextEditorWithPreview.Layout.SHOW_EDITOR)
    goTo(e, line)
    e.preferredFocusedComponent?.requestFocusInWindow()
}

/** Shows the file in the other editor, at the same line. */
internal class ToggleAction : MarkdownAction() {
    override fun run(project: Project, file: VirtualFile, here: FileEditor?) {
        val window = FileEditorManagerEx.getInstanceEx(project).windows.firstOrNull { w -> w.selectedComposite?.allEditors?.any { it === here } == true }
        val composite = window?.selectedComposite ?: return
        val other = composite.allEditors.firstOrNull { (it is MarkdownEditor) != (here is MarkdownEditor) } ?: return
        val line = lineOf(here)
        composite.show(other, line)
    }
}

/** Opens the file in the other editor beside this one. */
internal class BesideAction : MarkdownAction() {
    override fun run(project: Project, file: VirtualFile, here: FileEditor?) {
        val line = lineOf(here); val wanted = here !is MarkdownEditor
        val window = FileEditorManagerEx.getInstanceEx(project).currentWindow?.split(SwingConstants.VERTICAL, true, file, true) ?: return
        // The editors of the new window are made a moment later.
        fun pick(tries: Int) {
            val composite = window.selectedComposite; val other = composite?.allEditors?.firstOrNull { (it is MarkdownEditor) == wanted }
            if (other != null) composite.show(other, line)
            else if (tries > 0) AppExecutorUtil.getAppScheduledExecutorService().schedule({ ApplicationManager.getApplication().invokeLater { pick(tries - 1) } }, 50, TimeUnit.MILLISECONDS)
        }
        pick(60)
    }
}

/** Saves the document as a PDF with the files the command `@markdown-pdf` is made of, so both make the same one. */
internal class PdfAction : MarkdownAction() {
    override fun run(project: Project, file: VirtualFile, here: FileEditor?) {
        val to = FileChooserFactory.getInstance().createSaveFileDialog(FileSaverDescriptor("Save as PDF", "", "pdf"), project).save(file.parent, "${file.nameWithoutExtension}.pdf")?.file ?: return
        savePdf(project, file, to.toPath()) { error ->
            if (error != null) say(project, error, NotificationType.ERROR)
            else say(project, "Saved ${to.name}", NotificationType.INFORMATION,
                NotificationAction.createSimpleExpiring("Open") { BrowserUtil.open(to.path) }, NotificationAction.createSimpleExpiring(RevealFileAction.getActionName()) { RevealFileAction.openFile(to) })
        }
    }
}

/** An IDE started from the Dock has a short PATH, so the usual folders are looked at too. */
private fun findNode(): String? = (EnvironmentUtil.getValue("PATH").orEmpty().split(File.pathSeparator) + listOf("/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"))
    .filter { it.isNotBlank() }.flatMap { listOf(File(it, "node"), File(it, "node.exe")) }.firstOrNull { it.isFile && it.canExecute() }?.path

internal fun savePdf(project: Project, file: VirtualFile, to: Path, done: (String?) -> Unit) {
    val text = FileDocumentManager.getInstance().getDocument(file)?.text ?: return
    object : Task.Backgroundable(project, "Saving ${to.fileName}", false) {
        var error: String? = null
        override fun run(indicator: ProgressIndicator) {
            val node = findNode()
            if (node == null) { error = "Saving as PDF needs Node.js on this computer."; return }
            error = runCatching {
                val p = GeneralCommandLine(node, web.resolve("src/cli.js").toString(), "-", "-o", to.toString(), "--look", Page.gson.toJson(Look.now()))
                    .withWorkingDirectory(Path.of(file.parent.path)).withRedirectErrorStream(true).createProcess()
                p.outputStream.use { it.write(text.toByteArray()) }
                val said = p.inputStream.bufferedReader().readText().trim()
                if (p.waitFor() == 0) null else said.ifEmpty { "The PDF could not be made." }
            }.getOrElse { it.message ?: it.toString() }
        }
        override fun onFinished() = done(error)
    }.queue()
}

internal fun say(project: Project, text: String, type: NotificationType, vararg actions: NotificationAction) =
    NotificationGroupManager.getInstance().getNotificationGroup("Lomem Markdown").createNotification(text, type).apply { actions.forEach { addAction(it) } }.notify(project)
