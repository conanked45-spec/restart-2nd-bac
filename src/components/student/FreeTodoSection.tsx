import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  Check,
  CheckSquare,
  Coffee,
  Lock,
  Pin,
} from "lucide-react";
import { MN, SCH } from "../../data/curriculumData.ts";
import { AR, storage } from "../../utils/format.ts";
import { AdhkarWidget, getTodayAzKey } from "./AdhkarWidget.tsx";

export interface FreeTaskItem {
  s: string;
  t: string;
  d: string;
}

export interface FreeDayState {
  t?: Record<string, [number, number]>;
}

interface FreeTodoSectionProps {
  azData: Record<string, Record<number, number>>;
  onUpdateAz: (next: Record<string, Record<number, number>>) => void;
  onToast: (msg: string) => void;
  onCelebrate: (scale?: number) => void;
}

function getDateObj(idx: number): Date {
  const [dd, mm] = SCH.dates[idx];
  return new Date(mm === 12 ? 2026 : 2027, mm - 1, dd);
}

function getTodayIndex(): number {
  const n = new Date();
  n.setHours(0, 0, 0, 0);
  for (let i = 0; i < SCH.dates.length; i++) {
    if (+getDateObj(i) === +n) return i;
  }
  return -1;
}

function getCurrentIndex(): number {
  const t = getTodayIndex();
  if (t >= 0) return t;
  const n = new Date();
  n.setHours(0, 0, 0, 0);
  return +n < +getDateObj(0) ? 0 : SCH.dates.length - 1;
}

const fKey = (item: FreeTaskItem) => `${item.s}|${item.t}`;

export const FreeTodoSection: React.FC<FreeTodoSectionProps> = ({
  azData,
  onUpdateAz,
  onToast,
  onCelebrate,
}) => {
  const [ftd, setFtd] = useState<Record<number, FreeDayState>>(() =>
    storage.get<Record<number, FreeDayState>>("c15v2_ftd", {}),
  );
  const [openDay, setOpenDay] = useState<number | null>(null);

  const curIdx = useMemo(() => getCurrentIndex(), []);
  const todayIdx = useMemo(() => getTodayIndex(), []);

  const subjectMap: Record<string, [string, string]> = {
    ar: ["عربي", "#16a34a"],
    en: ["إنجليزي", "#2563eb"],
    hi: ["تاريخ", "#d97706"],
  };

  const getBaseTasks = (i: number): FreeTaskItem[] => {
    const raw = (SCH.days.none || [])[i] || [];
    return raw.map((t) => ({ s: t[0], t: t[1], d: t[2] || "" }));
  };

  const getTasks = (i: number): FreeTaskItem[] => {
    return getBaseTasks(i);
  };

  const getScore = (i: number) => {
    const T = getTasks(i);
    const m = ftd[i]?.t || {};
    let n = 0;
    T.forEach((x) => {
      const v = m[fKey(x)] || [0, 0];
      n += (v[0] ? 1 : 0) + (v[1] ? 1 : 0);
    });
    return { n, tot: T.length * 2 };
  };

  const saveFtd = (next: Record<number, FreeDayState>) => {
    setFtd(next);
    storage.set("c15v2_ftd", next);
  };

  const toggleCheck = (dayIdx: number, taskIdx: number, col: 0 | 1) => {
    const T = getTasks(dayIdx);
    const task = T[taskIdx];
    if (!task) return;
    const key = fKey(task);
    const dayObj = ftd[dayIdx] || {};
    const prevMap = dayObj.t || {};
    const prevPair: [number, number] = [...(prevMap[key] || [0, 0])] as [number, number];
    prevPair[col] = prevPair[col] ? 0 : 1;
    const nextDay: FreeDayState = {
      ...dayObj,
      t: { ...prevMap, [key]: prevPair },
    };
    const nextAll = { ...ftd, [dayIdx]: nextDay };
    saveFtd(nextAll);

    // Check completion celebration
    let count = 0;
    T.forEach((item) => {
      const v = (nextDay.t || {})[fKey(item)] || [0, 0];
      count += (v[0] ? 1 : 0) + (v[1] ? 1 : 0);
    });
    if (T.length > 0 && count === T.length * 2) {
      onCelebrate(0.9);
      onToast("🔥 خلّصت مهام اليوم كله! عاش يا بطل");
    }
  };

  const renderDayCard = (i: number) => {
    const [dd, mm, wd] = SCH.dates[i];
    const T = getTasks(i);
    const m = ftd[i]?.t || {};
    const sc = getScore(i);
    const pct = sc.tot ? Math.round((sc.n / sc.tot) * 100) : 0;
    const isToday = i === todayIdx;

    return (
      <div key={i} className="rb-pnl pb-3 mb-3.5 relative">
        <div className="flex items-center gap-3 px-4 pt-3 pb-1">
          <div className="w-[54px] shrink-0 rounded-[12px] overflow-hidden text-center bg-[var(--panel2)] border-2 border-[var(--edge)] leading-tight">
            <i className="block not-italic text-[10.5px] font-extrabold bg-[#1685a8] text-white py-0.5">
              {wd}
            </i>
            <b className="block font-kom text-[22px] py-0.5">{AR(dd)}</b>
            <em className="block not-italic text-[10px] text-[var(--mut)] pb-1">{MN[mm]}</em>
          </div>

          <div className="flex-1 min-w-0">
            <b className="block font-kom text-[19px] leading-snug">
              اليوم {AR(i + 1)}
              {isToday && (
                <span className="inline-block bg-[var(--gold)] text-[#08182c] text-[11.5px] font-extrabold rounded-full px-2.5 ms-1.5 align-middle">
                  النهارده
                </span>
              )}
            </b>
            <small className="block text-[12.5px] text-[var(--mut)]">
              {AR(dd)} {MN[mm]}
            </small>
          </div>

          <div className="font-kom text-[15px] text-[var(--mut)] tabular">
            {sc.tot ? `${AR(sc.n)}/${AR(sc.tot)}` : "راحة"}
          </div>
        </div>

        {!T.length ? (
          <div className="text-center py-3 px-4 text-[var(--mut)] text-[15px] flex flex-col items-center gap-1">
            <b className="font-kom text-[20px] text-[var(--tx)] flex items-center gap-1.5">
              <Coffee className="w-5 h-5 text-[var(--gold)]" />
              <span>يوم راحة</span>
            </b>
            <span>افصل شوية وريّح دماغك النهارده</span>
          </div>
        ) : (
          <div>
            <div className="h-2 mx-4 mt-2 rounded-full bg-[#ffffff18] overflow-hidden border border-[var(--line)]">
              <div
                className="h-full transition-all duration-500"
                style={{
                  width: `${pct}%`,
                  background: "linear-gradient(90deg,var(--ok),var(--gold))",
                }}
              />
            </div>

            <div className="grid grid-cols-[1fr_56px_56px] gap-1.5 items-center px-4 pt-2 text-[12px] font-extrabold text-[var(--mut)] text-center">
              <span className="text-start">المهمة</span>
              <span>ذاكرت</span>
              <span>حليت</span>
            </div>

            {T.map((x, k) => {
              const v = m[fKey(x)] || [0, 0];
              const sj = subjectMap[x.s] || subjectMap.sp;
              return (
                <div
                  key={k}
                  className="grid grid-cols-[1fr_56px_56px] gap-1.5 items-center mx-3 py-2.5 px-1.5 border-b border-dashed border-[var(--line)] last:border-b-0"
                >
                  <div className="flex gap-2.5 items-start">
                    <span
                      className="flex-none font-kom text-[12px] rounded-[10px] px-2 py-0.5 mt-1 text-white"
                      style={{ backgroundColor: sj[1] }}
                    >
                      {sj[0]}
                    </span>
                    <div>
                      <b className="block font-kom text-[16.5px] leading-snug">{x.t}</b>
                      {x.d && <small className="block text-[12px] text-[var(--mut)]">{x.d}</small>}
                    </div>
                  </div>

                  <button
                    type="button"
                    aria-label="ذاكرت"
                    onClick={() => toggleCheck(i, k, 0)}
                    className={`w-[42px] h-[42px] mx-auto rounded-[12px] grid place-items-center transition-all cursor-pointer ${
                      v[0]
                        ? "bg-[var(--gold)] border-2 border-[var(--gold)] text-[#08182c] -rotate-6 scale-105"
                        : "border-2 border-dashed border-[var(--edge)]"
                    }`}
                  >
                    {v[0] ? <Check className="w-5 h-5" strokeWidth={3} /> : null}
                  </button>

                  <button
                    type="button"
                    aria-label="حليت"
                    onClick={() => toggleCheck(i, k, 1)}
                    className={`w-[42px] h-[42px] mx-auto rounded-[12px] grid place-items-center transition-all cursor-pointer ${
                      v[1]
                        ? "bg-[var(--ok)] border-2 border-[var(--ok)] text-[#06281b] -rotate-6 scale-105"
                        : "border-2 border-dashed border-[var(--edge)]"
                    }`}
                  >
                    {v[1] ? <Check className="w-5 h-5" strokeWidth={3} /> : null}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <div className="flex items-center gap-3 my-7">
        <div className="w-[54px] h-[54px] shrink-0 rounded-[14px] grid place-items-center bg-[var(--gold)] text-[#08182c] shadow-[0_8px_18px_#0006]">
          <CheckSquare className="w-7 h-7" strokeWidth={2.2} />
        </div>
        <h2 className="font-kom text-[clamp(22px,5.4vw,30px)] leading-tight m-0">
          مهامك يوم بيوم
          <small className="block font-hacen text-[13px] text-[var(--mut)] mt-1">
            دوس على اليوم… هتلاقي مهامه وتعلّم على «ذاكرت» و«حليت»، وبعدها أذكارك
          </small>
        </h2>
      </div>

      <div className="rb-pnl p-3">
        <div className="flex gap-2.5 overflow-x-auto px-2.5 py-2 snap-x">
          {SCH.dates.map(([dd, mm, wd], i) => {
            const isCur = i === curIdx;
            const locked = i > curIdx;
            const T = getTasks(i);
            const sc = getScore(i);
            const label = isCur ? (
              todayIdx >= 0 ? "النهارده" : "ابدأ من هنا"
            ) : locked ? (
              <Lock className="w-3.5 h-3.5 mx-auto" />
            ) : !T.length ? (
              <Coffee className="w-3.5 h-3.5 mx-auto" />
            ) : sc.n === sc.tot && sc.tot > 0 ? (
              <CalendarCheck className="w-3.5 h-3.5 mx-auto text-[var(--ok)]" />
            ) : (
              `${AR(sc.n)}/${AR(sc.tot)}`
            );

            return (
              <button
                key={i}
                type="button"
                onClick={() => {
                  if (locked) {
                    onToast(`🔒 اليوم ده هيفتح ${AR(dd)} ${MN[mm]} (${wd})`);
                    return;
                  }
                  setOpenDay(i);
                }}
                className={`flex-none snap-center rounded-[16px] text-center pb-2 overflow-hidden leading-tight transition-all cursor-pointer ${
                  isCur
                    ? "w-[116px] border-[3px] border-[var(--gold)] -translate-y-0.5 shadow-lg bg-[var(--panel2)]"
                    : "w-[84px] border-2 border-[var(--line)] bg-[var(--panel2)]"
                } ${locked ? "opacity-45 blur-[1.4px]" : ""}`}
              >
                <i
                  className={`block not-italic text-[11px] font-extrabold py-1 text-white ${
                    !T.length ? "bg-[#64748b]" : "bg-[#1685a8]"
                  }`}
                >
                  {wd}
                </i>
                <b className={`block font-kom pt-1.5 ${isCur ? "text-[32px]" : "text-[26px]"}`}>
                  {AR(dd)}
                </b>
                <em className="block not-italic text-[11px] text-[var(--mut)]">
                  {MN[mm]} · اليوم {AR(i + 1)}
                </em>
                <span
                  className={`block text-[11.5px] font-extrabold mt-1 ${
                    isCur ? "text-[var(--gold)]" : ""
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {openDay !== null && (
        <div className="fixed inset-0 z-[58] bg-[var(--bg)] overflow-auto">
          <div className="sticky top-0 z-10 flex items-center gap-2.5 h-16 px-4 bg-[var(--bg)]/95 backdrop-blur border-b border-dashed border-[var(--line)]">
            <button
              type="button"
              onClick={() => {
                setOpenDay(null);
              }}
              className="w-11 h-11 rounded-full border-2 border-[var(--edge)] bg-[var(--panel)] grid place-items-center cursor-pointer"
              aria-label="إغلاق"
            >
              <ArrowRight className="w-5 h-5" />
            </button>
            <b className="font-kom text-[19px] flex-1">
              اليوم {AR(openDay + 1)} · {AR(SCH.dates[openDay][0])} {MN[SCH.dates[openDay][1]]} (
              {SCH.dates[openDay][2]})
            </b>
          </div>

          <div className="max-w-[780px] mx-auto px-4 py-4 pb-24">
            <div className="font-kom text-[21px] my-3 flex items-center gap-2">
              <Pin className="w-5 h-5 text-[var(--gold)]" />
              <span>{openDay === todayIdx ? "النهارده" : `اليوم ${AR(openDay + 1)}`}</span>
            </div>
            {renderDayCard(openDay)}

            <AdhkarWidget
              azKey={`f:${getTodayAzKey()}`}
              title="أذكاري النهارده"
              azData={azData}
              onUpdate={onUpdateAz}
              onCelebrate={onCelebrate}
            />

            {openDay > 0 && (
              <>
                <div className="font-kom text-[21px] mt-7 mb-2.5 flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-[var(--gold)]" />
                  <span>الأيام اللي فاتت</span>
                  <small className="font-hacen text-[13px] text-[var(--mut)]">(مفتوحة لو فاتك حاجة)</small>
                </div>
                {Array.from({ length: openDay }, (_, idx) => openDay - 1 - idx).map((dayIdx) =>
                  renderDayCard(dayIdx),
                )}
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
};
