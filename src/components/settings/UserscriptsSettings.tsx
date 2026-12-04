import { useState } from "react";
import { PlusIcon, TrashIcon } from "../icons/SFSymbols";
import { useBrowserStore } from "../../store/useBrowserStore";

const STARTER_CODE = `// GM_addStyle, GM_getValue, GM_setValue, GM_deleteValue are available
GM_addStyle(\`
  /* Custom CSS for matched pages */
\`);
`;

export function UserscriptsSettings() {
  const userscripts = useBrowserStore((s) => s.userscripts);
  const saveUserscript = useBrowserStore((s) => s.saveUserscript);
  const toggleUserscript = useBrowserStore((s) => s.toggleUserscript);
  const deleteUserscript = useBrowserStore((s) => s.deleteUserscript);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [matchPattern, setMatchPattern] = useState("*://*/*");
  const [code, setCode] = useState(STARTER_CODE);
  const [enabled, setEnabled] = useState(true);
  const [savedNotice, setSavedNotice] = useState(false);

  const loadNew = () => {
    setEditingId(null);
    setName("");
    setMatchPattern("*://*/*");
    setCode(STARTER_CODE);
    setEnabled(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !matchPattern.trim()) return;
    const res = await saveUserscript(
      editingId,
      name.trim(),
      matchPattern.trim(),
      code,
      enabled
    );
    if (res) {
      setEditingId(res.id);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1800);
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-[210px_1fr] gap-4 h-full min-h-[360px]">
      {/* Script List */}
      <div
        className="rounded-[10px] p-2 flex flex-col gap-1.5"
        style={{
          backgroundColor: "var(--bg-card)",
          boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
        }}
      >
        <button
          type="button"
          onClick={loadNew}
          className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-[7px] text-[12px] font-medium text-white"
          style={{ backgroundColor: "var(--accent-blue)" }}
        >
          <PlusIcon size={13} />
          New Userscript
        </button>

        <div className="flex-1 overflow-y-auto sequoia-scroll space-y-1 mt-1">
          {userscripts.length === 0 ? (
            <div className="text-[11.5px] text-[var(--text-secondary)] p-2 text-center">
              No scripts saved
            </div>
          ) : (
            userscripts.map((s) => (
              <div
                key={s.id}
                onClick={() => {
                  setEditingId(s.id);
                  setName(s.name);
                  setMatchPattern(s.matchPattern);
                  setCode(s.code);
                  setEnabled(s.enabled);
                }}
                className="group flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-[7px] cursor-default"
                style={{
                  backgroundColor:
                    editingId === s.id ? "var(--tab-active-bg)" : "transparent",
                }}
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[12px] font-medium truncate text-[var(--text-primary)]">
                    {s.name}
                  </div>
                  <div className="text-[10px] truncate text-[var(--text-secondary)]">
                    {s.matchPattern}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={s.enabled}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => toggleUserscript(s.id)}
                  className="accent-[var(--accent-blue)] w-3 h-3 shrink-0"
                />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteUserscript(s.id);
                    if (editingId === s.id) loadNew();
                  }}
                  className="opacity-0 group-hover:opacity-100 text-[#FF453A] p-0.5"
                >
                  <TrashIcon size={11} />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Editor */}
      <form
        onSubmit={handleSave}
        className="rounded-[10px] p-3 flex flex-col gap-2.5"
        style={{
          backgroundColor: "var(--bg-card)",
          boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
        }}
      >
        <div className="grid grid-cols-2 gap-2">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Script name (e.g. Dark YouTube)"
            required
            className="h-8 px-2.5 rounded-[7px] text-[12.5px] outline-none text-[var(--text-primary)]"
            style={{
              backgroundColor: "var(--bg-url-bar)",
              boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
            }}
          />
          <input
            type="text"
            value={matchPattern}
            onChange={(e) => setMatchPattern(e.target.value)}
            placeholder="@match (e.g. *://*.youtube.com/*)"
            required
            className="h-8 px-2.5 rounded-[7px] text-[12.5px] outline-none text-[var(--text-primary)]"
            style={{
              backgroundColor: "var(--bg-url-bar)",
              boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
            }}
          />
        </div>

        <textarea
          value={code}
          onChange={(e) => setCode(e.target.value)}
          spellCheck={false}
          className="flex-1 min-h-[220px] p-2.5 rounded-[8px] font-mono text-[12px] outline-none resize-none text-[var(--text-primary)]"
          style={{
            backgroundColor: "var(--bg-url-bar)",
            boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
          }}
        />

        <div className="flex items-center justify-between">
          <span className="text-[11px] text-[var(--text-secondary)]">
            {savedNotice
              ? "Saved! Script runs automatically on matching page loads."
              : "Supports GM_addStyle, GM_getValue, GM_setValue, GM_deleteValue."}
          </span>
          <button
            type="submit"
            className="px-3.5 py-1.5 rounded-[7px] text-[12px] font-medium text-white"
            style={{ backgroundColor: "var(--accent-blue)" }}
          >
            Save Userscript
          </button>
        </div>
      </form>
    </div>
  );
}
