import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, Download, QrCode, X } from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useT } from "../../i18n/translations";

export const QrCodeModal: React.FC = () => {
  const url = useKovaStore((s) => s.qrModalUrl);
  const setQrModalUrl = useKovaStore((s) => s.setQrModalUrl);
  const t = useT();

  const [dataUrl, setDataUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!url) {
      setDataUrl("");
      return;
    }
    let active = true;
    QRCode.toDataURL(url, {
      width: 280,
      margin: 2,
      color: {
        dark: "#08131a",
        light: "#ffffff",
      },
    })
      .then((res) => {
        if (active) setDataUrl(res);
      })
      .catch(() => {
        if (active) setDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [url]);

  if (!url) return null;

  const handleDownload = () => {
    if (!dataUrl) return;
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = "kova-page-qr.png";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleCopy = () => {
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div
      className="fixed inset-0 z-[1700] bg-black/65 flex items-center justify-center p-4"
      onClick={() => setQrModalUrl(null)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ boxShadow: "var(--shadow-popover)" }}
        className="w-full max-w-[340px] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-5"
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-[var(--accent)]" />
            <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
              {t.context.qrTitle}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setQrModalUrl(null)}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-white rounded-xl p-3 flex items-center justify-center mb-3">
          {dataUrl ? (
            <img src={dataUrl} alt="Page QR Code" className="w-[220px] h-[220px]" />
          ) : (
            <div className="w-[220px] h-[220px] flex items-center justify-center text-[12px] text-neutral-500">
              {t.common.loading}
            </div>
          )}
        </div>

        <div
          dir="ltr"
          className="px-3 py-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[11px] font-mono text-[var(--text-secondary)] truncate mb-4"
        >
          {url}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleDownload}
            style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
            className="h-9 rounded-xl text-[12.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t.context.qrDownload}</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="h-9 rounded-xl bg-[var(--bg-input)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[12.5px] font-medium text-[var(--text-primary)] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[var(--status-ok)]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? t.common.copied : t.context.qrCopy}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
