import { useState } from "react";
import { CheckIcon, PlusIcon, TrashIcon } from "../icons/SFSymbols";
import { useBrowserStore } from "../../store/useBrowserStore";

const COLORS = ["#007AFF", "#34C759", "#FF9500", "#FF3B30", "#AF52DE", "#5856D6"];

export function ProfilesSettings() {
  const profiles = useBrowserStore((s) => s.profiles);
  const activeProfileId = useBrowserStore((s) => s.activeProfileId);
  const createProfile = useBrowserStore((s) => s.createProfile);
  const switchProfile = useBrowserStore((s) => s.switchProfile);
  const deleteProfile = useBrowserStore((s) => s.deleteProfile);

  const [name, setName] = useState("");
  const [color, setColor] = useState(COLORS[0]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    await createProfile(trimmed, color, "person");
    setName("");
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-[14px] font-semibold text-[var(--text-primary)] mb-1">
          Isolated Browser Profiles
        </h3>
        <p className="text-[12px] text-[var(--text-secondary)] mb-3">
          Each profile uses its own isolated WebView2 storage directory, history, and tab groups.
        </p>

        <div className="space-y-2">
          {profiles.map((p) => {
            const active = p.id === activeProfileId;
            return (
              <div
                key={p.id}
                className="rounded-[10px] p-3 flex items-center justify-between gap-3"
                style={{
                  backgroundColor: "var(--bg-card)",
                  boxShadow: active
                    ? "0 0 0 1.5px var(--accent-blue)"
                    : "inset 0 0 0 0.5px var(--border-subtle)",
                }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-7 h-7 rounded-full flex items-center justify-center text-white text-[12px] font-bold shrink-0"
                    style={{ backgroundColor: p.color }}
                  >
                    {p.name.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold truncate text-[var(--text-primary)]">
                      {p.name}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {p.isDefault ? "Default Profile" : "Custom Profile"}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {active ? (
                    <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--accent-blue)]">
                      <CheckIcon size={12} /> Active
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => switchProfile(p.id)}
                      className="px-2.5 py-1 rounded-[6px] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--tab-hover-bg)]"
                      style={{ boxShadow: "inset 0 0 0 0.5px var(--border-subtle)" }}
                    >
                      Switch
                    </button>
                  )}

                  {!p.isDefault && !active && (
                    <button
                      type="button"
                      title="Delete Profile"
                      onClick={() => deleteProfile(p.id)}
                      className="p-1.5 rounded-[6px] text-[#FF453A] hover:bg-[#FF453A]/10"
                    >
                      <TrashIcon size={13} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <form
        onSubmit={handleCreate}
        className="rounded-[10px] p-3.5 space-y-3"
        style={{
          backgroundColor: "var(--bg-card)",
          boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
        }}
      >
        <div className="text-[12.5px] font-semibold text-[var(--text-primary)]">
          Create New Profile
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Work, School, Gaming..."
            className="flex-1 min-w-[160px] h-8 px-2.5 rounded-[7px] text-[12.5px] outline-none text-[var(--text-primary)]"
            style={{
              backgroundColor: "var(--bg-url-bar)",
              boxShadow: "inset 0 0 0 0.5px var(--border-subtle)",
            }}
          />

          <div className="flex items-center gap-1.5">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className="w-5 h-5 rounded-full transition-transform"
                style={{
                  backgroundColor: c,
                  transform: color === c ? "scale(1.18)" : undefined,
                  boxShadow: color === c ? "0 0 0 2px var(--text-primary)" : undefined,
                }}
              />
            ))}
          </div>

          <button
            type="submit"
            className="inline-flex items-center gap-1 h-8 px-3 rounded-[7px] text-[12px] font-medium text-white"
            style={{ backgroundColor: "var(--accent-blue)" }}
          >
            <PlusIcon size={13} />
            Create
          </button>
        </div>
      </form>
    </div>
  );
}
