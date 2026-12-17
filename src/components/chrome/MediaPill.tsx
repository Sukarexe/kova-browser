import React from "react";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useKovaStore } from "../../store/useKovaStore";

export const MediaPill: React.FC = () => {
  const tabs = useKovaStore((s) => s.tabs);
  const activateTab = useKovaStore((s) => s.activateTab);
  const toggleMuteTab = useKovaStore((s) => s.toggleMuteTab);
  const toggleTabMedia = useKovaStore((s) => s.toggleTabMedia);

  const mediaTab = tabs.find((t) => t.isPlayingAudio || t.isMuted);
  if (!mediaTab) return null;

  return (
    <div
      data-no-drag="true"
      onMouseDown={(e) => e.stopPropagation()}
      className="flex items-center gap-1 h-[26px] px-2 rounded-full bg-[var(--accent-soft)] border border-[var(--border-hairline)] text-[11.5px] text-[var(--text-primary)] shrink-0"
    >
      <button
        type="button"
        onClick={() => activateTab(mediaTab.id)}
        title={`Jump to ${mediaTab.title}`}
        className="max-w-[96px] truncate font-medium hover:underline cursor-pointer"
      >
        {mediaTab.title || "Media"}
      </button>
      <button
        type="button"
        onClick={() => toggleTabMedia(mediaTab.id)}
        title="Play / Pause Media"
        className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
      >
        {mediaTab.isPlayingAudio ? (
          <Pause className="w-3 h-3" strokeWidth={1.8} />
        ) : (
          <Play className="w-3 h-3" strokeWidth={1.8} />
        )}
      </button>
      <button
        type="button"
        onClick={() => toggleMuteTab(mediaTab.id)}
        title={mediaTab.isMuted ? "Unmute" : "Mute"}
        className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
      >
        {mediaTab.isMuted ? (
          <VolumeX className="w-3 h-3 text-[var(--danger)]" strokeWidth={1.8} />
        ) : (
          <Volume2 className="w-3 h-3 text-[var(--accent)]" strokeWidth={1.8} />
        )}
      </button>
    </div>
  );
};
