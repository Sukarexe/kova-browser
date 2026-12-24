import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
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
  Moon,
  Pin,
  Printer,
  QrCode,
  RotateCcw,
  RotateCw,
  Scissors,
  Search,
  Sparkles,
  Trash2,
  VolumeX,
  X,
} from "lucide-react";
import { TRANSLATIONS, type UiLanguage } from "../../i18n/translations";
import type { PageContextMenuPayload } from "../../types/kova";

interface PopupTabPayload {
  tabId: string;
  isPinned: boolean;
  isMuted: boolean;
  canGoBack?: boolean;
  canGoForward?: boolean;
}

type PopupEnvelope =
  | { kind: "page"; payload: PageContextMenuPayload }
  | { kind: "tab"; payload: PopupTabPayload };

export const PopupMenuWindow: React.FC = () => {
  const [data, setData] = useState<PopupEnvelope | null>(null);
  const [lang, setLang] = useState<UiLanguage>(() => {
    try {
      return localStorage.getItem("kova-lang") === "ar" ? "ar" : "en";
    } catch {
      return "en";
    }
  });
  const t = TRANSLATIONS[lang];

  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    const root = document.getElementById("root");
    if (root) root.style.background = "transparent";

    invoke<PopupEnvelope | null>("get_popup_menu_data")
      .then((res) => {
        if (res) setData(res);
      })
      .catch(() => {});

    const unlistenProm = listen<PopupEnvelope>("popup-menu-data", (e) => {
      try {
        setLang(localStorage.getItem("kova-lang") === "ar" ? "ar" : "en");
      } catch {}
      setData(e.payload);
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        invoke("hide_popup_menu").catch(() => {});
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      unlistenProm.then((fn) => fn()).catch(() => {});
    };
  }, []);

  const hide = () => {
    invoke("hide_popup_menu").catch(() => {});
  };

  const emitAction = (action: string, extra: Record<string, unknown> = {}) => {
    hide();
    invoke("emit_to_main", {
      event: "popup-action",
      payload: { action, ...extra },
    }).catch(() => {});
  };

  const itemCls =
    "w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-3 text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] transition-colors cursor-pointer text-start";
  const hintCls = "text-[10.5px] font-mono text-[var(--text-muted)] shrink-0";

  if (!data) return null;

  if (data.kind === "tab") {
    const tb = data.payload;
    return (
      <div
        dir={lang === "ar" ? "rtl" : "ltr"}
        className="w-full h-full p-1 bg-transparent overflow-hidden"
        onContextMenu={(e) => e.preventDefault()}
      >
        <div
          style={{ boxShadow: "0 12px 32px rgba(0,0,0,0.55)" }}
          className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-1.5"
        >
          <button type="button" className={itemCls} onClick={() => emitAction("tab-reload", { tabId: tb.tabId })}>
            <span className="flex items-center gap-2"><RotateCw className="w-3.5 h-3.5" />{t.tabMenu.reload}</span>
          </button>
          <button type="button" className={itemCls} onClick={() => emitAction("tab-duplicate", { tabId: tb.tabId })}>
            <span className="flex items-center gap-2"><Copy className="w-3.5 h-3.5" />{t.tabMenu.duplicate}</span>
          </button>
          <button type="button" className={itemCls} onClick={() => emitAction("tab-pin", { tabId: tb.tabId })}>
            <span className="flex items-center gap-2"><Pin className="w-3.5 h-3.5" />{tb.isPinned ? t.tabMenu.unpin : t.tabMenu.pin}</span>
          </button>
          <button type="button" className={itemCls} onClick={() => emitAction("tab-mute", { tabId: tb.tabId })}>
            <span className="flex items-center gap-2"><VolumeX className="w-3.5 h-3.5" />{tb.isMuted ? t.tabMenu.unmute : t.tabMenu.mute}</span>
          </button>
          <button type="button" className={itemCls} onClick={() => emitAction("tab-sleep", { tabId: tb.tabId })}>
            <span className="flex items-center gap-2"><Moon className="w-3.5 h-3.5" />{t.tabMenu.sleep}</span>
          </button>
          <div className="my-1 border-t border-[var(--border-hairline)]" />
          <button type="button" className={itemCls} onClick={() => emitAction("tab-reopen")}>
            <span className="flex items-center gap-2"><RotateCcw className="w-3.5 h-3.5" />{t.tabMenu.reopenClosed}</span>
          </button>
          <button type="button" className={itemCls} onClick={() => emitAction("tab-close-others", { tabId: tb.tabId })}>
            <span className="flex items-center gap-2"><Trash2 className="w-3.5 h-3.5" />{t.tabMenu.closeOthers}</span>
          </button>
          <button
            type="button"
            className={`${itemCls} text-[var(--danger)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]`}
            onClick={() => emitAction("tab-close", { tabId: tb.tabId })}
          >
            <span className="flex items-center gap-2"><X className="w-3.5 h-3.5" />{t.tabMenu.close}</span>
          </button>
        </div>
      </div>
    );
  }

  const menu = data.payload;
  const pageUrl = menu.pageUri || "";
  const isImage = menu.kind === "image" && Boolean(menu.sourceUri);
  const hasLink = Boolean(menu.linkUri);
  const selection = (menu.selectionText || "").trim();
  const trimmedSel = selection.length > 26 ? `${selection.slice(0, 24)}…` : selection;
  const targetLangCode = lang === "ar" ? "en" : "ar";
  const translateUrl = `https://translate.google.com/translate?sl=auto&tl=${targetLangCode}&u=${encodeURIComponent(pageUrl)}`;

  const copyText = (text: string) => {
    hide();
    invoke("write_clipboard_text", { text })
      .then(() => {
        invoke("emit_to_main", {
          event: "popup-action",
          payload: { action: "toast", text: t.common.copied, kind: "success" },
        }).catch(() => {});
      })
      .catch(() => {});
  };

  const editAction = (action: string) => {
    const tabId = menu.tabId;
    const sel = menu.selectionText ?? null;
    hide();
    window.setTimeout(() => {
      invoke("page_edit_action", { tabId, action, selectionText: sel }).catch((err) => {
        console.error(`[Kova][popup-edit] ${action} failed:`, err);
      });
    }, 20);
  };

  const askAi = (provider: "gemini" | "chatgpt") => {
    hide();
    invoke("emit_to_main", {
      event: "popup-action",
      payload: {
        action: "toast",
        text: provider === "gemini" ? t.context.sendingGemini : t.context.sendingChatGPT,
        kind: "info",
      },
    }).catch(() => {});
    invoke("ask_ai_about_page", {
      provider,
      pageUrl,
      pageTitle: pageUrl,
      selectionText: selection || null,
      uiLanguage: lang,
    }).catch(() => {});
  };

  const saveAsset = async (url: string, defaultName: string) => {
    hide();
    try {
      const dest = await saveDialog({ defaultPath: defaultName });
      if (!dest) return;
      await invoke("save_remote_asset", { url, savePath: dest });
      invoke("emit_to_main", {
        event: "popup-action",
        payload: { action: "toast", text: "Saved", kind: "success" },
      }).catch(() => {});
    } catch (err) {
      invoke("emit_to_main", {
        event: "popup-action",
        payload: { action: "toast", text: String(err), kind: "error" },
      }).catch(() => {});
    }
  };

  return (
    <div
      dir={lang === "ar" ? "rtl" : "ltr"}
      className="w-full h-full p-1 bg-transparent overflow-hidden"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        style={{ boxShadow: "0 12px 32px rgba(0,0,0,0.55)" }}
        className="w-full max-h-full overflow-y-auto rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-1.5"
      >
        <div className="flex items-center gap-1 pb-1 mb-1 border-b border-[var(--border-hairline)]">
          <button
            type="button"
            onClick={() => emitAction("nav-back", { tabId: menu.tabId })}
            title={t.context.back}
            className="flex-1 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer text-[var(--text-primary)]"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => emitAction("nav-forward", { tabId: menu.tabId })}
            title={t.context.forward}
            className="flex-1 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer text-[var(--text-primary)]"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => emitAction("tab-reload", { tabId: menu.tabId })}
            title={t.context.reload}
            className="flex-1 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer text-[var(--text-primary)]"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {hasLink && menu.linkUri && (
          <>
            <button type="button" className={itemCls} onClick={() => emitAction("open-url", { url: menu.linkUri })}>
              <span className="flex items-center gap-2"><ExternalLink className="w-3.5 h-3.5" />{t.context.openLinkNewTab}</span>
            </button>
            <button type="button" className={itemCls} onClick={() => copyText(menu.linkUri!)}>
              <span className="flex items-center gap-2"><Link2 className="w-3.5 h-3.5" />{t.context.copyLink}</span>
            </button>
            <div className="my-1 border-t border-[var(--border-hairline)]" />
          </>
        )}

        {isImage && menu.sourceUri && (
          <>
            <button type="button" className={itemCls} onClick={() => emitAction("open-url", { url: menu.sourceUri })}>
              <span className="flex items-center gap-2"><Image className="w-3.5 h-3.5" />{t.context.openImageNewTab}</span>
            </button>
            <button
              type="button"
              className={itemCls}
              onClick={() => {
                const name = menu.sourceUri!.split("/").pop()?.split("?")[0] || "image.png";
                saveAsset(menu.sourceUri!, name);
              }}
            >
              <span className="flex items-center gap-2"><Download className="w-3.5 h-3.5" />{t.context.saveImageAs}</span>
            </button>
            <button type="button" className={itemCls} onClick={() => copyText(menu.sourceUri!)}>
              <span className="flex items-center gap-2"><Copy className="w-3.5 h-3.5" />{t.context.copyImage}</span>
            </button>
            <div className="my-1 border-t border-[var(--border-hairline)]" />
          </>
        )}

        {selection && (
          <>
            <button type="button" className={itemCls} onClick={() => copyText(selection)}>
              <span className="flex items-center gap-2"><Copy className="w-3.5 h-3.5" />{t.context.copy}</span>
              <span className={hintCls} dir="ltr">Ctrl+C</span>
            </button>
            <button
              type="button"
              className={itemCls}
              onClick={() =>
                emitAction("open-url", {
                  url: `https://www.google.com/search?q=${encodeURIComponent(selection)}`,
                })
              }
            >
              <span className="flex items-center gap-2 min-w-0 truncate">
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.context.searchFor.replace("{q}", trimmedSel)}</span>
              </span>
            </button>
            <div className="my-1 border-t border-[var(--border-hairline)]" />
          </>
        )}

        {menu.isEditable && (
          <>
            <button type="button" className={itemCls} onClick={() => editAction("cut")}>
              <span className="flex items-center gap-2"><Scissors className="w-3.5 h-3.5" />{t.context.cut}</span>
              <span className={hintCls} dir="ltr">Ctrl+X</span>
            </button>
            <button type="button" className={itemCls} onClick={() => editAction("copy")}>
              <span className="flex items-center gap-2"><Copy className="w-3.5 h-3.5" />{t.context.copy}</span>
              <span className={hintCls} dir="ltr">Ctrl+C</span>
            </button>
            <button type="button" className={itemCls} onClick={() => editAction("paste")}>
              <span className="flex items-center gap-2"><ClipboardPaste className="w-3.5 h-3.5" />{t.context.paste}</span>
              <span className={hintCls} dir="ltr">Ctrl+V</span>
            </button>
            <button type="button" className={itemCls} onClick={() => editAction("selectAll")}>
              <span className="flex items-center gap-2">{t.context.selectAll}</span>
              <span className={hintCls} dir="ltr">Ctrl+A</span>
            </button>
            <div className="my-1 border-t border-[var(--border-hairline)]" />
          </>
        )}

        <button type="button" className={itemCls} onClick={() => saveAsset(pageUrl, "page.html")}>
          <span className="flex items-center gap-2"><Download className="w-3.5 h-3.5" />{t.context.saveAs}</span>
          <span className={hintCls} dir="ltr">Ctrl+S</span>
        </button>
        <button type="button" className={itemCls} onClick={() => editAction("print")}>
          <span className="flex items-center gap-2"><Printer className="w-3.5 h-3.5" />{t.context.print}</span>
          <span className={hintCls} dir="ltr">Ctrl+P</span>
        </button>
        <button type="button" className={itemCls} onClick={() => emitAction("bookmark-page")}>
          <span className="flex items-center gap-2"><Bookmark className="w-3.5 h-3.5" />{t.context.bookmarkPage}</span>
          <span className={hintCls} dir="ltr">Ctrl+D</span>
        </button>
        <button type="button" className={itemCls} onClick={() => copyText(pageUrl)}>
          <span className="flex items-center gap-2"><Link2 className="w-3.5 h-3.5" />{t.context.copyPageLink}</span>
        </button>

        <div className="my-1 border-t border-[var(--border-hairline)]" />

        <button type="button" className={itemCls} onClick={() => emitAction("qr-code", { url: pageUrl })}>
          <span className="flex items-center gap-2"><QrCode className="w-3.5 h-3.5 text-[var(--accent)]" />{t.context.qrCode}</span>
        </button>
        <button type="button" className={itemCls} onClick={() => emitAction("open-url", { url: translateUrl })}>
          <span className="flex items-center gap-2"><Languages className="w-3.5 h-3.5" />{t.context.translatePage}</span>
        </button>

        <div className="my-1 border-t border-[var(--border-hairline)]" />

        <button type="button" className={itemCls} onClick={() => askAi("chatgpt")}>
          <span className="flex items-center gap-2"><Sparkles className="w-3.5 h-3.5" />{t.context.askChatGPT}</span>
        </button>
        <button type="button" className={itemCls} onClick={() => askAi("gemini")}>
          <span className="flex items-center gap-2"><Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />{t.context.askGemini}</span>
        </button>

        <div className="my-1 border-t border-[var(--border-hairline)]" />

        <button
          type="button"
          className={itemCls}
          onClick={() => {
            hide();
            invoke("view_page_source", { tabId: menu.tabId }).catch(() => {});
          }}
        >
          <span className="flex items-center gap-2"><FileCode className="w-3.5 h-3.5" />{t.context.viewSource}</span>
          <span className={hintCls} dir="ltr">Ctrl+U</span>
        </button>
        <button type="button" className={itemCls} onClick={() => emitAction("devtools", { tabId: menu.tabId })}>
          <span className="flex items-center gap-2"><Code2 className="w-3.5 h-3.5" />{t.context.inspect}</span>
          <span className={hintCls} dir="ltr">Ctrl+Shift+I</span>
        </button>
      </div>
    </div>
  );
};
