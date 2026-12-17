import React, { useState } from "react";
import { Plus, StickyNote, Trash2 } from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";
import { useOverlayGuard } from "../../hooks/useOverlayGuard";

export const NotesPopover: React.FC = () => {
  const open = useKovaStore((s) => s.notesOpen);
  const setOpen = useKovaStore((s) => s.setNotesOpen);
  const notes = useKovaStore((s) => s.notes);
  const saveNote = useKovaStore((s) => s.saveNote);
  const deleteNote = useKovaStore((s) => s.deleteNote);

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");

  useOverlayGuard("notes-popover", open);

  if (!open) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() && !title.trim()) return;
    await saveNote(`note-${Date.now()}`, title.trim() || "Quick Note", content.trim());
    setTitle("");
    setContent("");
  };

  return (
    <>
      <div className="fixed inset-0 z-[998]" onClick={() => setOpen(false)} />
      <div
        data-no-drag="true"
        onMouseDown={(e) => e.stopPropagation()}
        style={{ boxShadow: "var(--shadow-popover)" }}
        className="absolute right-8 top-[40px] z-[999] w-[350px] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3.5"
      >
        <div className="flex items-center gap-2 mb-3">
          <StickyNote className="w-4 h-4 text-[var(--accent)]" />
          <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">Quick Notes</h3>
        </div>

        <form onSubmit={handleCreate} className="space-y-2 mb-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title (optional)"
            className="w-full h-8 px-2.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] outline-none"
          />
          <textarea
            rows={2}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Jot down a thought, snippet, or link..."
            className="w-full p-2.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] outline-none resize-none"
          />
          <button
            type="submit"
            className="w-full h-8 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Save Note</span>
          </button>
        </form>

        <div className="max-h-56 overflow-y-auto space-y-2">
          {notes.map((n) => (
            <div
              key={n.id}
              className="p-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)]"
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[12px] font-semibold text-[var(--text-primary)] truncate">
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
              <p className="text-[11.5px] text-[var(--text-secondary)] whitespace-pre-wrap break-words">
                {n.content}
              </p>
            </div>
          ))}
        </div>
      </div>
    </>
  );
};
