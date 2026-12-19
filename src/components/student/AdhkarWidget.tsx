import React from "react";
import { DHIKR } from "../../data/curriculumData.ts";
import { AR, storage } from "../../utils/format.ts";

export function getTodayAzKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

interface AdhkarWidgetProps {
  azKey: string;
  title?: string;
  azData: Record<string, Record<number, number>>;
  onUpdate: (next: Record<string, Record<number, number>>) => void;
  onCelebrate?: (scale?: number) => void;
}

export const AdhkarWidget: React.FC<AdhkarWidgetProps> = ({
  azKey,
  title = "أذكاري",
  azData,
  onUpdate,
  onCelebrate,
}) => {
  const dayCounts = azData[azKey] || {};
  const doneCount = DHIKR.filter((item, idx) => (dayCounts[idx] || 0) >= item[1]).length;
  const radius = 40;
  const circumference = 2 * Math.PI * radius;

  const handleTap = (idx: number) => {
    const target = DHIKR[idx][1];
    const current = dayCounts[idx] || 0;
    const nextVal = current + 1;
    const nextDay = { ...dayCounts, [idx]: nextVal };
    const nextData = { ...azData, [azKey]: nextDay };
    onUpdate(nextData);
    storage.set("c15v2_azk", nextData);
    try {
      navigator.vibrate?.(10);
    } catch {
      // ignore
    }
    if (nextVal === target && onCelebrate) {
      onCelebrate(0.5);
    }
  };

  const handleReset = (idx: number) => {
    const nextDay = { ...dayCounts, [idx]: 0 };
    const nextData = { ...azData, [azKey]: nextDay };
    onUpdate(nextData);
    storage.set("c15v2_azk", nextData);
  };

  return (
    <div className="rb-pnl p-4 mt-5">
      <h4 className="font-kom text-[22px] mb-1">📿 {title}</h4>
      <p className="text-[13.5px] text-[var(--mut)] m-0">
        دوس على الدايرة مع كل تسبيحة · تتصفّر لوحدها كل يوم
      </p>

      <div className="mt-2.5 grid gap-2.5">
        {DHIKR.map(([text, target, fadl], idx) => {
          const n = dayCounts[idx] || 0;
          const full = n >= target;
          const offset = circumference * (1 - Math.min(1, n / target));
          return (
            <div
              key={text}
              className="border border-dashed border-[var(--line)] rounded-[16px] p-3 grid grid-cols-[1fr_auto] gap-3 items-center bg-[var(--panel2)]"
            >
              <div>
                <b className="block font-kom text-[20px] leading-snug">{text}</b>
                <small className="block text-[var(--mut)] text-[12.5px] leading-relaxed mt-1">
                  {fadl}
                </small>
                {n > 0 && (
                  <button
                    type="button"
                    onClick={() => handleReset(idx)}
                    className="text-[11.5px] text-[var(--mut)] underline mt-1 cursor-pointer"
                  >
                    تصفير ↺
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleTap(idx)}
                className={`w-[80px] h-[80px] rounded-full grid place-content-center text-center font-kom text-[23px] leading-none relative select-none border-2 border-[var(--line)] cursor-pointer transition-colors ${
                  full ? "bg-[var(--gold)] text-[#08182c]" : "bg-[var(--panel)] text-[var(--tx)]"
                }`}
              >
                <svg
                  viewBox="0 0 86 86"
                  className="absolute -inset-[5px] w-[86px] h-[86px] -rotate-90 pointer-events-none"
                >
                  <circle
                    cx="43"
                    cy="43"
                    r={radius}
                    fill="none"
                    stroke="var(--line)"
                    strokeWidth="5"
                  />
                  <circle
                    cx="43"
                    cy="43"
                    r={radius}
                    fill="none"
                    stroke={full ? "var(--gold)" : "var(--ok)"}
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={circumference.toFixed(1)}
                    strokeDashoffset={offset.toFixed(1)}
                  />
                </svg>
                <span className="tabular">{AR(n)}</span>
                <small
                  className={`block font-hacen text-[11px] mt-0.5 ${
                    full ? "text-[#08182c]" : "text-[var(--mut)]"
                  }`}
                >
                  من {AR(target)}
                </small>
              </button>
            </div>
          );
        })}
      </div>

      <div className="flex justify-between items-center mt-3 text-[13.5px] text-[var(--mut)]">
        <span>
          كمّلت <b className="text-[var(--gold)]">{AR(doneCount)}</b> من {AR(DHIKR.length)} أذكار النهارده
        </span>
        <span>{doneCount === DHIKR.length ? "✨ ما شاء الله عليك" : ""}</span>
      </div>
    </div>
  );
};
