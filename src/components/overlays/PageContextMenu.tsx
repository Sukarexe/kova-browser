import React, { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  ClipboardPaste,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileCode,
  Image,
  Languages,
  Link2,
  Printer,
  QrCode,
  RotateCw,
  Scissors,
  Search,
  Sparkles,
} from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useT } from "../../i18n/translations";

export const PageContextMenu: React.FC = () => {
  const menu = useKovaStore((s) => s.pageContextMenu);
  const setMenu = useKovaStore((s) => s.setPageContextMenu);
  const tabs = useKovaStore((s) => s.tabs);
  const uiLanguage = useKovaStore((s) => s.uiLanguage);

  const goBack = useKovaStore((s) => s.goBack);
  const goForward = useKovaStore((s) => s.goForward);
  const reloadTab = useKovaStore((s) => s.reloadTab);
  const createTab = useKovaStore((s) => s.createTab);
  const toggleCurrentBookmark = useKovaStore((s) => s.toggleCurrentBookmark);
  const setQrModalUrl = useKovaStore((s) => s.setQrModalUrl);
  const openDevTools = useKovaStore((s) => s.openDevTools);
  const showToast = useKovaStore((s) => s.showToast);
  const t = useT();

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("wheel", close, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("wheel", close);
    };
  }, [menu, setMenu]);

  if (!menu) return null;

  const activeTab = tabs.find((tb) => tb.id === menu.tabId);
  const pageUrl = menu.pageUri || activeTab?.url || "";
  const pageTitle = activeTab?.title || pageUrl;
  const isImage = menu.kind === "image" && Boolean(menu.sourceUri);
  const hasLink = Boolean(menu.linkUri);
  const selection = (menu.selectionText || "").trim();
  const trimmedSel = selection.length > 26 ? `${selection.slice(0, 24)}…` : selection;

  const copyText = (text: string) => {
    setMenu(null);
    invoke("write_clipboard_text", { text })
      .then(() => showToast(t.common.copied, "success"))
      .catch(() => {
        navigator.clipboard?.writeText(text).catch(() => {});
        showToast(t.common.copied, "success");
      });
  };

  const editAction = (action: string) => {
    const tabId = menu.tabId;
    const sel = menu.selectionText ?? null;
    setMenu(null);
    // Allow overlay-hide effect to flush, then Rust clears overlay & restores focus
    window.setTimeout(() => {
      invoke("page_edit_action", { tabId, action, selectionText: sel }).catch((err) => {
        console.error(`[Kova][edit] ${action} failed:`, err);
      });
    }, 20);
  };

  const handleAskAi = (provider: "gemini" | "chatgpt") => {
    setMenu(null);
    showToast(provider === "gemini" ? t.context.sendingGemini : t.context.sendingChatGPT, "info");
    invoke("ask_ai_about_page", {
      provider,
      pageUrl,
      pageTitle,
      selectionText: selection || null,
      uiLanguage,
    }).catch((err) => showToast(String(err), "error"));
  };

  const handleSaveAsset = async (url: string, defaultName: string) => {
    setMenu(null);
    try {
      const dest = await saveDialog({ defaultPath: defaultName });
      if (!dest) return;
      await invoke("save_remote_asset", { url, savePath: dest });
      showToast("Saved", "success");
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const targetLangCode = uiLanguage === "ar" ? "en" : "ar";
  const translateUrl = `https://translate.google.com/translate?sl=auto&tl=${targetLangCode}&u=${encodeURIComponent(pageUrl)}`;

  const itemCls =
    "w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-3 text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] transition-colors cursor-pointer text-start";
  const hintCls = "text-[10.5px] font-mono text-[var(--text-muted)] shrink-0";

  const clampedX = Math.max(8, Math.min(menu.x, window.innerWidth - 268));
  const clampedY = Math.max(8, Math.min(menu.y, window.innerHeight - 440));

  return (
    <>
      <div
        className="fixed inset-0 z-[1550]"
        onMouseDown={() => setMenu(null)}
        onContextMenu={(e) => {
          e.preventDefault();
          setMenu(null);
        }}
      />
      <div
        style={{
          left: clampedX,
          top: clampedY,
          boxShadow: "var(--shadow-popover)",
        }}
        onMouseDown={(e) => e.stopPropagation()}
        className="fixed z-[1551] w-[258px] max-h-[82vh] overflow-y-auto rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-1.5"
      >
        {/* Navigation */}
        <div className="flex items-center gap-1 pb-1 mb-1 border-b border-[var(--border-hairline)]">
          <button
            type="button"
            disabled={!activeTab?.canGoBack}
            onClick={() => {
              setMenu(null);
              goBack(menu.tabId);
            }}
            title={t.context.back}
            className="flex-1 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)] disabled:opacity-30 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={!activeTab?.canGoForward}
            onClick={() => {
              setMenu(null);
              goForward(menu.tabId);
            }}
            title={t.context.forward}
            className="flex-1 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)] disabled:opacity-30 cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setMenu(null);
              reloadTab(menu.tabId);
            }}
            title={t.context.reload}
            className="flex-1 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Link Actions */}
        {hasLink && menu.linkUri && (
          <>
            <button
              type="button"
              className={itemCls}
              onClick={() => {
                const u = menu.linkUri!;
                setMenu(null);
                createTab(u);
              }}
            >
              <span className="flex items-center gap-2">
                <ExternalLink className="w-3.5 h-3.5" />
                {t.context.openLinkNewTab}
              </span>
            </button>
            <button type="button" className={itemCls} onClick={() => copyText(menu.linkUri!)}>
              <span className="flex items-center gap-2">
                <Link2 className="w-3.5 h-3.5" />
                {t.context.copyLink}
              </span>
            </button>
            <div className="my-1 border-t border-[var(--border-hairline)]" />
          </>
        )}

        {/* Image Actions */}
        {isImage && menu.sourceUri && (
          <>
            <button
              type="button"
              className={itemCls}
              onClick={() => {
                const u = menu.sourceUri!;
                setMenu(null);
                createTab(u);
              }}
            >
              <span className="flex items-center gap-2">
                <Image className="w-3.5 h-3.5" />
                {t.context.openImageNewTab}
              </span>
            </button>
            <button
              type="button"
              className={itemCls}
              onClick={() => {
                const name = menu.sourceUri!.split("/").pop()?.split("?")[0] || "image.png";
                handleSaveAsset(menu.sourceUri!, name);
              }}
            >
              <span className="flex items-center gap-2">
                <Download className="w-3.5 h-3.5" />
                {t.context.saveImageAs}
              </span>
            </button>
            <button type="button" className={itemCls} onClick={() => copyText(menu.sourceUri!)}>
              <span className="flex items-center gap-2">
                <Copy className="w-3.5 h-3.5" />
                {t.context.copyImage}
              </span>
            </button>
            <div className="my-1 border-t border-[var(--border-hairline)]" />
          </>
        )}

        {/* Selection Actions */}
        {selection && (
          <>
            <button type="button" className={itemCls} onClick={() => copyText(selection)}>
              <span className="flex items-center gap-2">
                <Copy className="w-3.5 h-3.5" />
                {t.context.copy}
              </span>
              <span className={hintCls} dir="ltr">Ctrl+C</span>
            </button>
            <button
              type="button"
              className={itemCls}
              onClick={() => {
                setMenu(null);
                createTab(`https://www.google.com/search?q=${encodeURIComponent(selection)}`);
              }}
            >
              <span className="flex items-center gap-2 min-w-0 truncate">
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.context.searchFor.replace("{q}", trimmedSel)}</span>
              </span>
            </button>
            <div className="my-1 border-t border-[var(--border-hairline)]" />
          </>
        )}

        {/* Editable Field Actions (Rust Win32 Clipboard + Focus Restore) */}
        {menu.isEditable && (
          <>
            <button type="button" className={itemCls} onClick={() => editAction("cut")}>
              <span className="flex items-center gap-2">
                <Scissors className="w-3.5 h-3.5" />
                {t.context.cut}
              </span>
              <span className={hintCls} dir="ltr">Ctrl+X</span>
            </button>
            <button type="button" className={itemCls} onClick={() => editAction("copy")}>
              <span className="flex items-center gap-2">
                <Copy className="w-3.5 h-3.5" />
                {t.context.copy}
              </span>
              <span className={hintCls} dir="ltr">Ctrl+C</span>
            </button>
            <button type="button" className={itemCls} onClick={() => editAction("paste")}>
              <span className="flex items-center gap-2">
                <ClipboardPaste className="w-3.5 h-3.5" />
                {t.context.paste}
              </span>
              <span className={hintCls} dir="ltr">Ctrl+V</span>
            </button>
            <button type="button" className={itemCls} onClick={() => editAction("selectAll")}>
              <span className="flex items-center gap-2">{t.context.selectAll}</span>
              <span className={hintCls} dir="ltr">Ctrl+A</span>
            </button>
            <div className="my-1 border-t border-[var(--border-hairline)]" />
          </>
        )}

        {/* Page Actions */}
        <button
          type="button"
          className={itemCls}
          onClick={() => handleSaveAsset(pageUrl, "page.html")}
        >
          <span className="flex items-center gap-2">
            <Download className="w-3.5 h-3.5" />
            {t.context.saveAs}
          </span>
          <span className={hintCls} dir="ltr">Ctrl+S</span>
        </button>
        <button type="button" className={itemCls} onClick={() => editAction("print")}>
          <span className="flex items-center gap-2">
            <Printer className="w-3.5 h-3.5" />
            {t.context.print}
          </span>
          <span className={hintCls} dir="ltr">Ctrl+P</span>
        </button>
        <button
          type="button"
          className={itemCls}
          onClick={() => {
            setMenu(null);
            toggleCurrentBookmark();
          }}
        >
          <span className="flex items-center gap-2">
            <Bookmark className="w-3.5 h-3.5" />
            {t.context.bookmarkPage}
          </span>
          <span className={hintCls} dir="ltr">Ctrl+D</span>
        </button>
        <button type="button" className={itemCls} onClick={() => copyText(pageUrl)}>
          <span className="flex items-center gap-2">
            <Link2 className="w-3.5 h-3.5" />
            {t.context.copyPageLink}
          </span>
        </button>

        <div className="my-1 border-t border-[var(--border-hairline)]" />

        {/* Smart Utilities */}
        <button
          type="button"
          className={itemCls}
          onClick={() => {
            setMenu(null);
            setQrModalUrl(pageUrl);
          }}
        >
          <span className="flex items-center gap-2">
            <QrCode className="w-3.5 h-3.5 text-[var(--accent)]" />
            {t.context.qrCode}
          </span>
        </button>
        <button
          type="button"
          className={itemCls}
          onClick={() => {
            setMenu(null);
            createTab(translateUrl);
          }}
        >
          <span className="flex items-center gap-2">
            <Languages className="w-3.5 h-3.5" />
            {t.context.translatePage}
          </span>
        </button>

        <div className="my-1 border-t border-[var(--border-hairline)]" />

        {/* Smart AI Context Links */}
        <button type="button" className={itemCls} onClick={() => handleAskAi("chatgpt")}>
          <span className="flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5" />
            {t.context.askChatGPT}
          </span>
        </button>
        <button type="button" className={itemCls} onClick={() => handleAskAi("gemini")}>
          <span className="flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
            {t.context.askGemini}
          </span>
        </button>

        <div className="my-1 border-t border-[var(--border-hairline)]" />

        {/* Developer */}
        <button
          type="button"
          className={itemCls}
          onClick={() => {
            setMenu(null);
            invoke("view_page_source", { tabId: menu.tabId }).catch(() => {});
          }}
        >
          <span className="flex items-center gap-2">
            <FileCode className="w-3.5 h-3.5" />
            {t.context.viewSource}
          </span>
          <span className={hintCls} dir="ltr">Ctrl+U</span>
        </button>
        <button
          type="button"
          className={itemCls}
          onClick={() => {
            setMenu(null);
            openDevTools(menu.tabId);
          }}
        >
          <span className="flex items-center gap-2">
            <Code2 className="w-3.5 h-3.5" />
            {t.context.inspect}
          </span>
          <span className={hintCls} dir="ltr">Ctrl+Shift+I</span>
        </button>
      </div>
    </>
  );
};
