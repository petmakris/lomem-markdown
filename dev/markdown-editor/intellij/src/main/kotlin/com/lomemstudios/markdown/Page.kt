package com.lomemstudios.markdown

import com.google.gson.Gson
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import com.intellij.openapi.Disposable
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.application.ModalityState
import com.intellij.openapi.application.PathManager
import com.intellij.openapi.util.Disposer
import com.intellij.ui.jcef.JBCefBrowser
import com.intellij.ui.jcef.JBCefBrowserBase
import com.intellij.ui.jcef.JBCefJSQuery
import org.cef.browser.CefBrowser
import org.cef.browser.CefFrame
import org.cef.callback.CefCallback
import org.cef.callback.CefContextMenuParams
import org.cef.callback.CefMenuModel
import org.cef.handler.CefContextMenuHandlerAdapter
import org.cef.handler.CefRequestHandlerAdapter
import org.cef.handler.CefResourceHandler
import org.cef.handler.CefResourceHandlerAdapter
import org.cef.handler.CefResourceRequestHandler
import org.cef.handler.CefResourceRequestHandlerAdapter
import org.cef.misc.BoolRef
import org.cef.misc.IntRef
import org.cef.misc.StringRef
import org.cef.network.CefRequest
import org.cef.network.CefResponse
import java.net.URI
import java.nio.file.Files
import java.nio.file.Path
import javax.swing.JComponent
import kotlin.math.min

/** An address that exists only in this browser: every request to it is answered here, from the plugin's folder or the document's. */
private const val ORIGIN = "https://markdown-editor.invalid"

/** The plugin's folder `web`, beside the `lib` that holds this class. */
internal val web: Path by lazy { PathManager.getJarForClass(Page::class.java)!!.parent.parent.resolve("web") }

/** The browser with the page of the editor in it. [received] is called on the event thread. [roots] are the folders whose pictures it may show. */
internal class Page(private val dir: Path?, private val roots: List<Path>, parent: Disposable, private val received: (JsonObject) -> Unit) {
    private val browser: JBCefBrowser = JBCefBrowser.createBuilder().setEnableOpenDevToolsMenuItem(false).build()
    private val alive = Disposer.newCheckedDisposable(parent)
    private val query = JBCefJSQuery.create(browser as JBCefBrowserBase)
    val component: JComponent get() = browser.component
    val focusable: JComponent get() = browser.cefBrowser.uiComponent as? JComponent ?: browser.component

    init {
        Disposer.register(parent, browser)
        Disposer.register(browser, query)
        query.addHandler { text ->
            ApplicationManager.getApplication().invokeLater({ if (!alive.isDisposed) received(JsonParser.parseString(text).asJsonObject) }, ModalityState.stateForComponent(component))
            null
        }
        browser.jbCefClient.addRequestHandler(object : CefRequestHandlerAdapter() {
            // A link in the document is opened by the IDE, so the page itself never goes anywhere.
            override fun onBeforeBrowse(b: CefBrowser?, f: CefFrame?, r: CefRequest, gesture: Boolean, redirect: Boolean) = !r.url.startsWith("$ORIGIN/")
            override fun getResourceRequestHandler(b: CefBrowser?, f: CefFrame?, r: CefRequest, nav: Boolean, download: Boolean, by: String?, off: BoolRef?): CefResourceRequestHandler? =
                if (!r.url.startsWith("$ORIGIN/")) null else object : CefResourceRequestHandlerAdapter() {
                    override fun getResourceHandler(b: CefBrowser?, f: CefFrame?, r: CefRequest): CefResourceHandler = Answer(answer(URI(r.url).path))
                }
        }, browser.cefBrowser)
        browser.jbCefClient.addContextMenuHandler(object : CefContextMenuHandlerAdapter() {
            override fun onBeforeContextMenu(b: CefBrowser?, f: CefFrame?, p: CefContextMenuParams?, m: CefMenuModel) {
                m.clear()
                m.addItem(CefMenuModel.MenuId.MENU_ID_CUT, "Cut"); m.addItem(CefMenuModel.MenuId.MENU_ID_COPY, "Copy"); m.addItem(CefMenuModel.MenuId.MENU_ID_PASTE, "Paste")
            }
        }, browser.cefBrowser)
        browser.loadURL("$ORIGIN/")
    }

    fun send(type: String, vararg parts: Pair<String, Any?>) = run("fromIde(${gson.toJson(mapOf("type" to type, *parts))})")
    fun run(code: String) { if (!alive.isDisposed) browser.cefBrowser.executeJavaScript(code, ORIGIN, 0) }

    private fun answer(path: String): Pair<String, ByteArray>? = when {
        path == "/" -> "text/html" to index().toByteArray()
        path == "/toIde.js" -> "text/javascript" to "window.toIde = (message) => { ${query.inject("message")} };".toByteArray()
        path.startsWith("/page/") -> read(web.resolve("dist/page"), path.removePrefix("/page/"))
        path.startsWith("/file/") -> Path.of(URI("file", null, "/" + path.removePrefix("/file/"), null)).normalize().let { p ->
            val type = TYPES[p.toString().substringAfterLast('.').lowercase()]
            if (type?.startsWith("image/") == true && roots.any { p.startsWith(it) } && Files.isRegularFile(p)) type to Files.readAllBytes(p) else null
        }
        else -> null
    }

    private fun read(root: Path, name: String): Pair<String, ByteArray>? {
        val p = root.resolve(name).normalize()
        return if (p.startsWith(root) && Files.isRegularFile(p)) (TYPES[name.substringAfterLast('.')] ?: "application/octet-stream") to Files.readAllBytes(p) else null
    }

    private fun index(): String {
        val base = dir?.let { "/file/" + it.toUri().rawPath.trim('/') + "/" } ?: "/none/" // a Windows folder keeps its drive
        return """<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' https: data:">
<base href="$base"><link rel="stylesheet" href="/page/page.css"></head>
<body><main id="editor"></main><script src="/toIde.js"></script><script src="/page/bridge.js"></script><script type="module" src="/page/page.js"></script></body></html>"""
    }

    private class Answer(private val found: Pair<String, ByteArray>?) : CefResourceHandlerAdapter() {
        private var at = 0
        override fun processRequest(r: CefRequest?, c: CefCallback): Boolean { c.Continue(); return true }
        override fun getResponseHeaders(r: CefResponse, length: IntRef, redirect: StringRef?) {
            r.status = if (found == null) 404 else 200
            r.mimeType = found?.first ?: "text/plain"
            r.setHeaderByName("Cache-Control", "no-store", true)
            length.set(found?.second?.size ?: 0)
        }
        override fun readResponse(out: ByteArray, most: Int, read: IntRef, c: CefCallback?): Boolean {
            val bytes = found?.second ?: return false
            val n = min(most, bytes.size - at)
            if (n <= 0) { read.set(0); return false }
            System.arraycopy(bytes, at, out, 0, n)
            at += n
            read.set(n)
            return true
        }
    }

    companion object {
        val gson = Gson()
        private val TYPES = mapOf("js" to "text/javascript", "css" to "text/css", "woff2" to "font/woff2", "png" to "image/png", "jpg" to "image/jpeg", "jpeg" to "image/jpeg",
            "gif" to "image/gif", "svg" to "image/svg+xml", "webp" to "image/webp", "avif" to "image/avif", "bmp" to "image/bmp", "ico" to "image/x-icon")
    }
}
