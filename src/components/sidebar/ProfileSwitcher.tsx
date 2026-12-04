import { useState } from "react";
import {
  CheckIcon,
  ChevronDownIcon,
  PersonCircleIcon,
  PlusIcon,
  TrashIcon,
} from "../icons/SFSymbols";
import { useBrowserStore } from "../../store/useBrowserStore";

const PROFILE_COLORS = [
  "#007AFF",
  "#34C759",
  "#FF9500",
  "#FF3B30",
  "#AF52DE",
  "#5856D6",
];

export function ProfileSwitcher() {
  const profiles = useBrowserStore((s) => s.profiles);
  const activeProfileId = useBrowserStore((s) => s.activeProfileId);
  const switchProfile = useBrowserStore((s) => s.switchProfile);
  const createProfile = useBrowserStore((s) => s.createProfile);
  const deleteProfile = useBrowserStore((s) => s.deleteProfile);

  const [expanded, setExpanded] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState(PROFILE_COLORS[0]);

  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) || profiles[0];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    await createProfile(trimmed, color, "person");
    setName("");
    setCreating(false);
  };

  return (
    <div className="px-2.5 pt-2 pb-1">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between px-2 py-1.5 rounded-[7px] hover:bg-[var(--tab-hover-bg)] transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-5 h-5 rounded-full flex items-center justify-center text-white text-[11px] font-semibold shrink-0"
            style={{ backgroundColor: activeProfile?.color || "#007AFF" }}
          >
            {activeProfile?.name.slice(0, 1).toUpperCase() || (
              <PersonCircleIcon size={13} />
            )}
          </span>
          <span className="sequoia-label truncate text-[var(--text-primary)]">
            {activeProfile?.name || "Personal"}
          </span>
        </div>
        <ChevronDownIcon
          size={13}
          className={`text-[var(--text-secondary)] transition-transform duration-150 ${
            expanded ? "rotate-180" : ""
          }`}
        />
      </button>

      {expanded && (
        <div
          className="mt-1.5 rounded-[8px] p-1.5 space-y-1"
          style={{
            backgroundColor: "var(--tab-hover-bg)",
            boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
          }}
        >
          {profiles.map((profile) => {
            const isSelected = profile.id === activeProfileId;
            return (
              <div
                key={profile.id}
                className="group flex items-center justify-between px-2 py-1 rounded-[6px] hover:bg-[var(--tab-active-bg)] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (!isSelected) switchProfile(profile.id);
                    setExpanded(false);
                  }}
                  className="flex items-center gap-2 flex-1 min-w-0 text-left"
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full shrink-0"
                    style={{ backgroundColor: profile.color }}
                  />
                  <span className="text-[12px] truncate text-[var(--text-primary)]">
                    {profile.name}
                  </span>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  {isSelected && (
                    <CheckIcon size={12} style={{ color: "var(--accent-blue)" }} />
                  )}
                  {!profile.isDefault && !isSelected && (
                    <button
                      type="button"
                      title="Delete Profile"
                      onClick={() => deleteProfile(profile.id)}
                      className="opacity-0 group-hover:opacity-80 hover:!opacity-100 text-[#FF453A] p-0.5"
                    >
                      <TrashIcon size={12} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {creating ? (
            <form onSubmit={handleCreate} className="pt-1 space-y-1.5 px-1">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Profile name"
                autoFocus
                className="w-full h-7 px-2 rounded-[6px] text-[12px] outline-none text-[var(--text-primary)]"
                style={{
                  backgroundColor: "var(--bg-url-bar-focus)",
                  boxShadow: "inset 0 0 0 1px var(--border-focus)",
                }}
              />
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1">
                  {PROFILE_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className="w-3.5 h-3.5 rounded-full transition-transform"
                      style={{
                        backgroundColor: c,
                        transform: color === c ? "scale(1.25)" : undefined,
                        boxShadow:
                          color === c ? "0 0 0 1.5px var(--text-primary)" : undefined,
                      }}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setCreating(false)}
                    className="text-[11px] px-1.5 py-0.5 text-[var(--text-secondary)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="text-[11px] px-2 py-0.5 rounded-[5px] text-white font-medium"
                    style={{ backgroundColor: "var(--accent-blue)" }}
                  >
                    Add
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="w-full flex items-center gap-1.5 px-2 py-1 rounded-[6px] text-[11.5px] text-[var(--accent-blue)] hover:bg-[var(--tab-active-bg)] transition-colors"
            >
              <PlusIcon size={12} />
              <span>New Profile</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
