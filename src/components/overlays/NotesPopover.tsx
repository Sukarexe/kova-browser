import React, { useState } from "react";
import { Plus, StickyNote, Trash2, X } from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useT } from "../../i18n/translations";

export const NotesPopover: React.FC = () => {
  const open = useKovaStore((s) => s.notesOpen);
  const setOpen = useKovaStore((s) => s.setNotesOpen);
  const notes = useKovaStore((s) => s.notes);
  const saveNote = useKovaStore((s) => s.saveNote);
  const deleteNote = useKovaStore((s) => s.deleteNote);
  const t = useT();

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");

  if (!open) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() && !title.trim()) return;
    await saveNote(`note-${Date.now()}`, title.trim() || t.menu.notes, content.trim());
    setTitle("");
    setContent("");
  };

  return (
    <aside
      data-no-drag="true"
      className="w-[332px] h-full shrink-0 bg-[var(--bg-surface)] border-s border-[var(--border-hairline)] flex flex-col overflow-hidden"
    >
      <div className="h-11 px-4 flex items-center justify-between border-b border-[var(--border-hairline)] shrink-0">
        <div className="flex items-center gap-2">
          <StickyNote className="w-4 h-4 text-[var(--accent)]" />
          <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">{t.menu.notes}</h3>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="p-1 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        <form onSubmit={handleCreate} className="space-y-2">
          <input
            type="text"
            dir="auto"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t.start.nameLabel}
            className="w-full h-8 px-2.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] outline-none"
          />
          <textarea
            rows={3}
            dir="auto"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="…"
            className="w-full p-2.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] outline-none resize-none"
          />
          <button
            type="submit"
            style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
            className="w-full h-8 rounded-lg text-[12px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.common.save}</span>
          </button>
        </form>

        <div className="space-y-2">
          {notes.map((n) => (
            <div
              key={n.id}
              className="p-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)]"
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span dir="auto" className="text-[12px] font-semibold text-[var(--text-primary)] truncate">
                  {n.title}
                </span>
                <button
                  type="button"
                  onClick={() => deleteNote(n.id)}
                  className="text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <p dir="auto" className="text-[11.5px] text-[var(--text-secondary)] whitespace-pre-wrap break-words">
                {n.content}
              </p>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
};
