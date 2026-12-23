import React, { useEffect, useState } from "react";
import { useKovaStore } from "../store/useKovaStore";

function formatClock(now: Date, lang: "en" | "ar"): { time: string; date: string } {
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const locale = lang === "ar" ? "ar-u-nu-latn" : "en-US";
  const date = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(now);
  return { time: `${hh}:${mm}`, date };
}

export const ClockReadout: React.FC = () => {
  const uiLanguage = useKovaStore((s) => s.uiLanguage);
  const [snap, setSnap] = useState(() => formatClock(new Date(), uiLanguage));

  useEffect(() => {
    let timer = 0;
    const scheduleNext = () => {
      const now = new Date();
      setSnap(formatClock(now, uiLanguage));
      const msUntilNextMinute = (60 - now.getSeconds()) * 1000 - now.getMilliseconds() + 40;
      timer = window.setTimeout(scheduleNext, Math.max(500, msUntilNextMinute));
    };
    scheduleNext();
    return () => clearTimeout(timer);
  }, [uiLanguage]);

  return (
    <div className="flex items-center gap-2.5 kova-num select-none">
      <span className="font-mono text-[15px] font-semibold text-[var(--text-primary)] tracking-[-0.02em]">
        {snap.time}
      </span>
      <span className="text-[12px] text-[var(--text-dim)]">·</span>
      <span className="text-[12.5px] font-medium text-[var(--text-secondary)]">
        {snap.date}
      </span>
    </div>
  );
};
