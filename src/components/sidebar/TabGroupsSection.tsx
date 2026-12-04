import { useState } from "react";
import { PlusIcon, TabOverviewIcon, TrashIcon } from "../icons/SFSymbols";
import { useBrowserStore } from "../../store/useBrowserStore";

const GROUP_COLORS = ["#007AFF", "#34C759", "#FF9500", "#FF3B30", "#AF52DE"];

export function TabGroupsSection() {
  const tabs = useBrowserStore((s) => s.tabs);
  const tabGroups = useBrowserStore((s) => s.tabGroups);
  const activeGroupId = useBrowserStore((s) => s.activeGroupId);
  const setActiveGroupId = useBrowserStore((s) => s.setActiveGroupId);
  const createTabGroup = useBrowserStore((s) => s.createTabGroup);
  const renameTabGroup = useBrowserStore((s) => s.renameTabGroup);
  const deleteTabGroup = useBrowserStore((s) => s.deleteTabGroup);

  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState(GROUP_COLORS[0]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    await createTabGroup(trimmed, newColor);
    setNewName("");
    setAdding(false);
  };

  const commitRename = async (id: string) => {
    const trimmed = editingName.trim();
    if (trimmed) {
      await renameTabGroup(id, trimmed);
    }
    setEditingId(null);
  };

  return (
    <section className="px-2.5 py-2">
      <div className="flex items-center justify-between px-2 mb-1">
        <span className="sequoia-section-header">Tab Groups</span>
        <button
          type="button"
          title="New Tab Group"
          onClick={() => setAdding((v) => !v)}
          className="w-5 h-5 rounded-[5px] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--tab-hover-bg)]"
        >
          <PlusIcon size={12} />
        </button>
      </div>

      {adding && (
        <form onSubmit={handleCreate} className="px-1.5 py-1.5 mb-1.5 space-y-1.5">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Group name..."
            autoFocus
            className="w-full h-7 px-2 rounded-[6px] text-[12px] outline-none text-[var(--text-primary)]"
            style={{
              backgroundColor: "var(--bg-url-bar-focus)",
              boxShadow: "inset 0 0 0 1px var(--border-focus)",
            }}
          />
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1">
              {GROUP_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewColor(c)}
                  className="w-3 h-3 rounded-full"
                  style={{
                    backgroundColor: c,
                    outline: newColor === c ? "1.5px solid var(--text-primary)" : "none",
                    outlineOffset: "1px",
                  }}
                />
              ))}
            </div>
            <button
              type="submit"
              className="text-[11px] px-2 py-0.5 rounded-[5px] text-white font-medium"
              style={{ backgroundColor: "var(--accent-blue)" }}
            >
              Create
            </button>
          </div>
        </form>
      )}

      <div className="space-y-0.5">
        <button
          type="button"
          onClick={() => setActiveGroupId(null)}
          className="w-full flex items-center justify-between px-2 py-1.5 rounded-[7px] text-[12.5px] font-medium transition-colors"
          style={{
            backgroundColor:
              activeGroupId === null ? "var(--tab-active-bg)" : "transparent",
            color: "var(--text-primary)",
          }}
        >
          <span className="flex items-center gap-2">
            <TabOverviewIcon size={14} className="text-[var(--accent-blue)]" />
            <span>{tabs.length} {tabs.length === 1 ? "Tab" : "Tabs"}</span>
          </span>
        </button>

        {tabGroups.map((group) => {
          const count = tabs.filter((t) => t.groupId === group.id).length;
          const isSelected = activeGroupId === group.id;

          return (
            <div
              key={group.id}
              onClick={() => setActiveGroupId(group.id)}
              onDoubleClick={() => {
                setEditingId(group.id);
                setEditingName(group.name);
              }}
              className="group flex items-center justify-between px-2 py-1.5 rounded-[7px] cursor-default transition-colors"
              style={{
                backgroundColor: isSelected ? "var(--tab-active-bg)" : "transparent",
              }}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: group.color }}
                />
                {editingId === group.id ? (
                  <input
                    type="text"
                    value={editingName}
                    onChange={(e) => setEditingName(e.target.value)}
                    onBlur={() => commitRename(group.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitRename(group.id);
                      if (e.key === "Escape") setEditingId(null);
                    }}
                    autoFocus
                    onClick={(e) => e.stopPropagation()}
                    className="w-full bg-transparent outline-none text-[12.5px] font-medium text-[var(--text-primary)]"
                  />
                ) : (
                  <span className="sequoia-label truncate text-[var(--text-primary)]">
                    {group.name}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[11px] text-[var(--text-secondary)]">{count}</span>
                <button
                  type="button"
                  title="Delete Tab Group"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteTabGroup(group.id);
                  }}
                  className="opacity-0 group-hover:opacity-75 hover:!opacity-100 text-[#FF453A] p-0.5"
                >
                  <TrashIcon size={12} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
