import React, { useEffect, useState } from "react";

function formatClock(now: Date): { time: string; date: string } {
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const weekday = now.toLocaleDateString("en-US", { weekday: "short" }).toUpperCase();
  const day = now.getDate();
  const month = now.toLocaleDateString("en-US", { month: "short" }).toUpperCase();
  return { time: `${hh}:${mm}`, date: `${weekday} ${day} ${month}` };
}

export const ClockReadout: React.FC = () => {
  const [snap, setSnap] = useState(() => formatClock(new Date()));

  useEffect(() => {
    let timer = 0;
    const scheduleNext = () => {
      const now = new Date();
      setSnap(formatClock(now));
      const msUntilNextMinute = (60 - now.getSeconds()) * 1000 - now.getMilliseconds() + 40;
      timer = window.setTimeout(scheduleNext, Math.max(500, msUntilNextMinute));
    };
    scheduleNext();
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="flex items-center gap-2 font-mono kova-num select-none">
      <span className="text-[13px] font-medium text-[var(--text-primary)]">{snap.time}</span>
      <span className="text-[11px] text-[var(--text-dim)]">·</span>
      <span className="text-[11px] tracking-[0.06em] uppercase text-[var(--text-muted)]">
        {snap.date}
      </span>
    </div>
  );
};
