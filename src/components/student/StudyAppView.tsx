import React, { useEffect, useMemo, useState } from "react";
import {
  ALLP,
  BACC_FILES_URL,
  CHEER,
  EXAM_MAX_SCORE,
  EXAM_PASS_SCORE,
  examScoreOutOf20,
  ExamResultRecord,
  isExamPassed,
  MAX_EXAM_ATTEMPTS,
  MistakeItem,
  myDaysFor,
  mySubsFor,
  OrderRecord,
  PK,
  PlanKey,
  planName,
  PlanProgress,
  SJN,
  StudentProfile,
  StudyDayItem,
  SubjectKey,
  tasksOfDay,
} from "../../data/curriculumData.ts";
import { clearVipCanvasCache, drawVipA3Table } from "../../utils/canvasTables.ts";
import { AR, storage } from "../../utils/format.ts";
import { RichText } from "../RichText.tsx";
import { AdhkarWidget } from "./AdhkarWidget.tsx";
import { ActiveExamRun, ExamEngine } from "./ExamEngine.tsx";

interface StudyAppViewProps {
  user: StudentProfile;
  orders: OrderRecord[];
  activePlan: PlanKey;
  progress: PlanProgress;
  mistakes: MistakeItem[];
  examResults: Record<number, ExamResultRecord>;
  activeExamRun: ActiveExamRun | null;
  onChangePlan: (plan: PlanKey) => void;
  onSaveProgress: (next: PlanProgress) => void;
  onSaveMistakes: (next: MistakeItem[]) => void;
  onSaveExamRun: (run: ActiveExamRun | null) => void;
  onCompleteExam: (dayIndex: number, result: ExamResultRecord, newMistakes: MistakeItem[]) => void;
  onOpenStore: () => void;
  onBackFree: () => void;
  onToast: (msg: string) => void;
  onConfetti: () => void;
}

export const StudyAppView: React.FC<StudyAppViewProps> = ({
  user,
  orders,
  activePlan,
  progress,
  mistakes,
  examResults,
  activeExamRun,
  onChangePlan,
  onSaveProgress,
  onSaveMistakes,
  onSaveExamRun,
  onCompleteExam,
  onOpenStore,
  onBackFree,
  onToast,
  onConfetti,
}) => {
  const [selectedDayPos, setSelectedDayPos] = useState<number | null>(null);
  const [examDayPos, setExamDayPos] = useState<number | null>(null);
  const [showMistakes, setShowMistakes] = useState(false);
  const [showVipTables, setShowVipTables] = useState(false);
  const [unlockedDayModal, setUnlockedDayModal] = useState<{ dayPos: number; tasksCount: number } | null>(null);
  const [vipImages, setVipImages] = useState<[string, string]>(["", ""]);
  const [vipLoading, setVipLoading] = useState(false);
  const [azData, setAzData] = useState<Record<string, Record<number, number>>>(() =>
    storage.get<Record<string, Record<number, number>>>("c15v2_azk", {}),
  );

  const approvedOrders = useMemo(
    () => orders.filter((o) => o.status === "approved"),
    [orders],
  );

  const realPlans = useMemo<PlanKey[]>(() => {
    const out: PlanKey[] = [];
    approvedOrders.forEach((o) => {
      if (o.product === "camp" && !out.includes("camp")) {
        out.push("camp");
      } else if (o.product !== "camp" && PK[o.product] && !out.includes(o.product)) {
        out.push(o.product);
      }
    });
    return out;
  }, [approvedOrders]);

  const isTrial = realPlans.length === 0;
  const availablePlans = useMemo<PlanKey[]>(
    () => (isTrial ? [...ALLP] : realPlans),
    [isTrial, realPlans],
  );
  const effectivePlan: PlanKey = availablePlans.includes(activePlan)
    ? activePlan
    : availablePlans[0] || "camp";

  useEffect(() => {
    if (effectivePlan !== activePlan) {
      onChangePlan(effectivePlan);
    }
  }, [effectivePlan, activePlan, onChangePlan]);

  const ownsCurrentPlan = realPlans.includes(effectivePlan);
  const days = useMemo(() => myDaysFor(effectivePlan), [effectivePlan]);
  const subs = useMemo(() => mySubsFor(effectivePlan), [effectivePlan]);

  const isDone = (d: StudyDayItem) => Boolean(d.rest || progress.done[d.i] != null);

  const isOpenK = (k: number) => {
    if (ownsCurrentPlan) {
      return k === 0 || days.slice(0, k).every(isDone);
    }
    return k < 2;
  };

  const studyDays = useMemo(() => days.filter((d) => !d.rest), [days]);
  const doneCount = useMemo(
    () => studyDays.filter((d) => progress.done[d.i] != null).length,
    [studyDays, progress.done],
  );
  const totalStudyDays = studyDays.length;
  const firstOpenUndoneIdx = useMemo(() => days.findIndex((d) => !isDone(d)), [days, progress.done]);

  const dayPct = (d: StudyDayItem) => {
    const T = tasksOfDay(d);
    if (!T.length) return 0;
    const p = progress.todo[d.i] || {};
    let n = 0;
    T.forEach((_, k) => {
      const v = p[k] || [0, 0];
      n += (v[0] ? 1 : 0) + (v[1] ? 1 : 0);
    });
    return n / (T.length * 2);
  };

  const openDay = (k: number) => {
    const item = days[k];
    if (!item || item.rest) return;
    if (!isOpenK(k)) {
      if (!ownsCurrentPlan) {
        onToast("🎁 دي النسخة المجانية — اشترك عشان تكمّل باقي الأيام");
        onOpenStore();
        return;
      }
      onToast(`🔒 لازم تنجح في امتحان اليوم اللي قبله (${AR(EXAM_PASS_SCORE)} من ${AR(EXAM_MAX_SCORE)} على الأقل)`);
      return;
    }

    setSelectedDayPos(k);
    if (!progress.seen.includes(item.i)) {
      const nextProgress: PlanProgress = {
        ...progress,
        seen: [...progress.seen, item.i],
      };
      onSaveProgress(nextProgress);
      window.setTimeout(() => {
        onConfetti();
        setUnlockedDayModal({ dayPos: k, tasksCount: (item.ts || []).length });
      }, 200);
    }
  };

  const toggleDayTask = (dayIndex: number, taskIdx: number, col: 0 | 1) => {
    const dayObj = days.find((d) => d.i === dayIndex);
    const dayTodo = { ...(progress.todo[dayIndex] || {}) };
    const current = dayTodo[taskIdx] ? [...dayTodo[taskIdx]] : [0, 0];
    current[col] = current[col] ? 0 : 1;
    dayTodo[taskIdx] = [current[0], current[1]];

    const nextProgress: PlanProgress = {
      ...progress,
      todo: { ...progress.todo, [dayIndex]: dayTodo },
    };
    onSaveProgress(nextProgress);

    if (dayObj) {
      const T = tasksOfDay(dayObj);
      let completedChecks = 0;
      T.forEach((_, idx) => {
        const pair = dayTodo[idx] || [0, 0];
        completedChecks += (pair[0] ? 1 : 0) + (pair[1] ? 1 : 0);
      });
      if (T.length > 0 && completedChecks === T.length * 2) {
        onConfetti();
        onToast("🏅 عاش! خلّصت مهام النهارده… فاضل الامتحان");
      }
    }
  };

  const handleOpenVipTables = async () => {
    setShowVipTables(true);
    setVipLoading(true);
    clearVipCanvasCache();
    try {
      const [img1, img2] = await Promise.all([
        drawVipA3Table(1, effectivePlan, user),
        drawVipA3Table(2, effectivePlan, user),
      ]);
      setVipImages([img1, img2]);
    } catch {
      onToast("تعذر إنشاء الجدول المخصص");
    } finally {
      setVipLoading(false);
    }
  };

  const cheerLine = CHEER[doneCount % CHEER.length];
  const heroRadius = 44;
  const heroCirc = 2 * Math.PI * heroRadius;
  const heroSeg = heroCirc / Math.max(totalStudyDays, 1);
  const heroGap = Math.min(3, heroSeg / 3);

  const progCirc = 2 * Math.PI * 40;
  const progOffset = progCirc * (1 - (totalStudyDays ? doneCount / totalStudyDays : 0));

  const selectedDay = selectedDayPos !== null ? days[selectedDayPos] : null;
  const selectedDayTasks = selectedDay ? tasksOfDay(selectedDay) : [];
  const selectedDaySubjects = useMemo(() => {
    const set = new Set<SubjectKey>();
    selectedDayTasks.forEach((t) => set.add(t.s));
    return [...set];
  }, [selectedDayTasks]);

  return (
    <div className="space-y-4">
      {/* Study App Top Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onBackFree} className="rb-btn rb-btn-gh text-[13.5px]">
            ← الجدول المجاني
          </button>
          <button
            type="button"
            onClick={() => setShowMistakes(true)}
            className="rb-btn rb-btn-gh text-[13.5px]"
          >
            📝 أخطائي ({AR(mistakes.length)})
          </button>
          <button
            type="button"
            onClick={handleOpenVipTables}
            className="rb-btn rb-btn-gh text-[13.5px]"
          >
            🖨️ جدولي باسمي
          </button>
          {!isTrial && (
            <a
              href={BACC_FILES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="rb-btn rb-btn-pri text-[13.5px] no-underline"
            >
              📂 ملفات البكالوريا
            </a>
          )}
        </div>
        {isTrial && (
          <button type="button" onClick={onOpenStore} className="rb-btn rb-btn-pri text-[13.5px]">
            👑 فعّل الكامب الكامل
          </button>
        )}
      </div>

      {/* Hero Progress Summary */}
      <section className="rb-pnl p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex-1 text-center sm:text-start">
          <span className="inline-block px-3 py-1 rounded-full bg-[var(--panel2)] border border-[var(--line)] text-[12.5px] font-bold text-[var(--gold)] mb-2">
            {isTrial ? "🎁 تجربة مجانية (أول يومين)" : `👑 ${planName(effectivePlan)}`}
          </span>
          <h2 className="font-kom text-[24px] leading-tight">
            {planName(effectivePlan)} · {effectivePlan === "camp" ? "٣٠ يوم" : `${AR(days.length)} يوم`}
          </h2>
          <div className="flex flex-wrap justify-center sm:justify-start gap-1.5 mt-2.5">
            {subs.map((s) => (
              <span
                key={s}
                className="px-2.5 py-1 rounded-lg bg-[var(--panel2)] border border-[var(--line)] text-[13px] font-bold"
              >
                {SJN[s][1]} {SJN[s][0]}
              </span>
            ))}
          </div>
        </div>

        <div className="relative w-24 h-24 shrink-0 grid place-items-center">
          <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
            {Array.from({ length: totalStudyDays }, (_, k) => (
              <circle
                key={k}
                cx="50"
                cy="50"
                r={heroRadius}
                fill="none"
                stroke={k < doneCount ? "var(--gold)" : "var(--line)"}
                strokeWidth="10"
                strokeDasharray={`${Math.max(1, heroSeg - heroGap)} ${heroCirc - heroSeg + heroGap}`}
                strokeDashoffset={-k * heroSeg}
              />
            ))}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
            <b className="font-kom text-[22px] text-[var(--gold)]">{AR(doneCount)}</b>
            <small className="text-[11px] text-[var(--mut)]">من {AR(totalStudyDays)}</small>
          </div>
        </div>
      </section>

      {/* Plan Switcher */}
      {availablePlans.length > 1 && (
        <div className="rb-pnl p-3.5">
          <small className="block text-[13px] text-[var(--mut)] mb-2">
            {isTrial
              ? "🎁 نسخة مجانية: أول يومين من الكامب ومن كل باقة"
              : "اشتراكاتك — اختار اللي هتذاكره"}
          </small>
          <div className="flex flex-wrap gap-2">
            {availablePlans.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  onChangePlan(p);
                  onToast("✅ " + planName(p));
                }}
                className={`px-3.5 py-2 rounded-xl font-kom text-[14px] border cursor-pointer transition-all ${
                  p === effectivePlan
                    ? "bg-[var(--gold)] text-[#08182c] border-[var(--gold)]"
                    : "bg-[var(--panel2)] text-[var(--tx)] border-[var(--line)] hover:border-[var(--gold)]"
                }`}
              >
                {p === "camp" ? "📚" : SJN[p][1]} {planName(p)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Baccalaureate Files Card (Unlocked on Activation) */}
      {!isTrial && (
        <a
          href={BACC_FILES_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="rb-pnl p-4 border-2 border-[var(--gold)] flex flex-wrap items-center justify-between gap-3 cursor-pointer hover:bg-[var(--panel2)] transition-colors no-underline text-[var(--tx)]"
        >
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[var(--gold)] text-[#08182c] grid place-items-center text-[24px] shrink-0">
              📂
            </div>
            <div>
              <h3 className="font-kom text-[19px] m-0">ملفات البكالوريا</h3>
              <p className="text-[13.5px] text-[var(--mut)] m-0">
                مبروك عليك التفعيل 🎉 — افتح ملفات وخطة مواد البكالوريا من هنا
              </p>
            </div>
          </div>
          <span className="rb-btn rb-btn-pri text-[13.5px] px-4">افتح الملفات ↗</span>
        </a>
      )}

      {/* Progress & Motivation Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <div className="rb-pnl p-4 flex items-center gap-4">
          <div className="relative w-24 h-24 shrink-0 grid place-items-center">
            <svg viewBox="0 0 96 96" className="w-full h-full -rotate-90">
              <circle cx="48" cy="48" r="40" fill="none" stroke="var(--line)" strokeWidth="9" />
              <circle
                cx="48"
                cy="48"
                r="40"
                fill="none"
                stroke="var(--gold)"
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={progCirc}
                strokeDashoffset={progOffset}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
              <b className="font-kom text-[22px]">{AR(doneCount)}</b>
              <small className="text-[11px] text-[var(--mut)]">من {AR(totalStudyDays)} يوم</small>
            </div>
          </div>

          <div className="flex-1 space-y-2">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-[var(--panel2)] rounded-xl p-2">
                <b className="font-kom text-[18px] block text-[var(--ok)]">{AR(doneCount)}</b>
                <span className="text-[11.5px] text-[var(--mut)]">خلصتهم ✅</span>
              </div>
              <div className="bg-[var(--panel2)] rounded-xl p-2">
                <b className="font-kom text-[18px] block text-[var(--gold)]">
                  {AR(Math.max(0, totalStudyDays - doneCount))}
                </b>
                <span className="text-[11.5px] text-[var(--mut)]">فاضلين ⏳</span>
              </div>
              <div className="bg-[var(--panel2)] rounded-xl p-2">
                <b className="font-kom text-[18px] block text-[var(--bad)]">
                  {AR(mistakes.length)}
                </b>
                <span className="text-[11.5px] text-[var(--mut)]">أخطائي 📝</span>
              </div>
            </div>
            <div className="text-[13px] text-[var(--mut)]">
              {doneCount === totalStudyDays && totalStudyDays > 0
                ? "🎉 خلّصت الكامب كله! إنت بطل"
                : `🔓 النجاح من ${AR(EXAM_PASS_SCORE)} من ${AR(EXAM_MAX_SCORE)} — لما تنجح، اليوم اللي بعده بيفتح`}
            </div>
          </div>
        </div>

        <div className="rb-pnl p-4 flex flex-col justify-center bg-[var(--panel2)]">
          <small className="text-[var(--gold)] font-bold text-[12.5px]">✨ رسالة النهارده</small>
          <p className="font-kom text-[18px] my-1.5 leading-snug">{cheerLine}</p>
          <em className="not-italic text-[13.5px] text-[var(--mut)]">
            كمّل يا {user.name.split(" ")[0]}
          </em>
        </div>
      </div>

      {/* Days Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {days.map((d, k) => {
          const open = isOpenK(k);
          const done = isDone(d);
          if (d.rest) {
            return (
              <article
                key={d.i}
                className={`rb-pnl p-4 ${open ? "" : "opacity-60"}`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-11 h-11 rounded-xl bg-[var(--panel2)] border border-[var(--line)] grid place-items-center leading-none">
                      <b className="font-kom text-[18px]">{AR(k + 1)}</b>
                    </div>
                    <div>
                      <b className="font-kom text-[17px] block">اليوم {AR(k + 1)}</b>
                      <small className="text-[13px] text-[var(--mut)]">يوم راحة</small>
                    </div>
                  </div>
                  <span className="text-[22px]">😴</span>
                </div>
                <span className="inline-block px-3 py-1 rounded-xl bg-[#24bfd820] text-[var(--ok)] text-[13px] font-bold">
                  ريّح دماغك النهارده وارجع أقوى 💛
                </span>
              </article>
            );
          }

          const pc = dayPct(d);
          const isToday = open && k === firstOpenUndoneIdx;

          return (
            <article
              key={d.i}
              onClick={() => openDay(k)}
              className={`rb-pnl p-4 cursor-pointer transition-transform hover:-translate-y-0.5 ${
                !open ? "opacity-70" : ""
              } ${isToday ? "ring-2 ring-[var(--gold)]" : ""}`}
            >
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-11 h-11 rounded-xl grid place-items-center leading-none ${
                      done
                        ? "bg-[#24bfd826] border border-[var(--ok)] text-[var(--ok)]"
                        : open
                          ? "bg-[var(--gold)] text-[#08182c]"
                          : "bg-[var(--panel2)] border border-[var(--line)]"
                    }`}
                  >
                    <b className="font-kom text-[18px]">{AR(k + 1)}</b>
                  </div>
                  <div>
                    <b className="font-kom text-[17px] block">اليوم {AR(k + 1)}</b>
                    <small className="text-[12.5px] text-[var(--mut)]">
                      {AR((d.ts || []).length)} {(d.ts || []).length > 2 ? "مهام" : "مهمة"} · امتحان
                    </small>
                  </div>
                </div>

                <span
                  className={`text-[13px] font-bold px-2.5 py-1 rounded-lg ${
                    done
                      ? "bg-[#24bfd822] text-[var(--ok)]"
                      : open
                        ? "bg-[#f2b63222] text-[var(--gold)]"
                        : "bg-[var(--panel2)] text-[var(--mut)]"
                  }`}
                >
                  {done
                    ? "✅ خلص"
                    : open
                      ? pc > 0
                        ? `✏️ ${AR(Math.round(pc * 100))}٪`
                        : "✏️ مفتوح"
                      : "🔒"}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {tasksOfDay(d).map((t, idx) => (
                  <span
                    key={idx}
                    className="px-2.5 py-1 rounded-lg bg-[var(--panel2)] border border-[var(--line)] text-[12.5px]"
                  >
                    <b className="me-1">{t.t}</b>
                    <small className="text-[var(--mut)]">{t.d || SJN[t.s][3]}</small>
                  </span>
                ))}
              </div>

              {!open && (
                <div className="mt-2.5 text-[12.5px] text-[var(--mut)] font-bold">
                  {ownsCurrentPlan
                    ? `🔒 بيفتح أول ما تنجح في امتحان اليوم اللي قبله (${AR(EXAM_PASS_SCORE)} من ${AR(EXAM_MAX_SCORE)})`
                    : "🔒 النسخة المجانية أول يومين بس — اشترك وكمّل"}
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* Day Detail Overlay */}
      {selectedDay && selectedDayPos !== null && (
        <div className="fixed inset-0 z-[92] bg-[var(--bg)] overflow-y-auto pb-24">
          <div className="sticky top-0 z-20 flex items-center gap-3 px-4 py-3 bg-[var(--panel)] border-b border-[var(--edge)] shadow-sm">
            <button
              type="button"
              onClick={() => setSelectedDayPos(null)}
              className="w-10 h-10 rounded-xl bg-[var(--panel2)] border border-[var(--line)] font-bold text-[18px] grid place-items-center cursor-pointer"
              aria-label="رجوع"
            >
              →
            </button>
            <b className="font-kom text-[20px]">اليوم {AR(selectedDayPos + 1)}</b>
          </div>

          <div className="w-[min(920px,calc(100%-clamp(20px,4vw,48px)))] mx-auto pt-4 sm:pt-5 space-y-4">
            {/* Tasks Card */}
            <div className="rb-pnl p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div>
                  <span className="inline-block px-2.5 py-0.5 rounded-lg bg-[var(--gold)] text-[#08182c] font-kom text-[12.5px] mb-1">
                    مطلوب منك النهارده ✍️
                  </span>
                  <h3 className="font-kom text-[22px]">مهام اليوم</h3>
                  <p className="text-[13.5px] text-[var(--mut)]">
                    {selectedDaySubjects.map((s) => `${SJN[s][1]} ${SJN[s][0]}`).join(" · ")}
                  </p>
                </div>
                <div className="w-12 h-12 rounded-xl bg-[var(--panel2)] border border-[var(--edge)] grid place-items-center leading-none">
                  <b className="font-kom text-[20px] text-[var(--gold)]">
                    {AR(selectedDayPos + 1)}
                  </b>
                </div>
              </div>

              <div className="h-2.5 rounded-full bg-[var(--panel2)] overflow-hidden mb-1.5">
                <div
                  className="h-full bg-[var(--gold)] transition-all duration-300"
                  style={{ width: `${dayPct(selectedDay) * 100}%` }}
                />
              </div>
              <div className="flex justify-between text-[13px] text-[var(--mut)] font-bold mb-3">
                <span>
                  {dayPct(selectedDay) === 1 ? "🎉 خلّصت المهام كلها!" : "كمّل… إنت قدها"}
                </span>
                <span>{AR(Math.round(dayPct(selectedDay) * 100))}٪</span>
              </div>

              <div className="grid grid-cols-[1fr_54px_54px] gap-2 pb-1.5 border-b border-[var(--line)] text-[12.5px] text-[var(--mut)] text-center font-bold">
                <span className="text-start">الدرس</span>
                <span>ذاكرت</span>
                <span>حليت</span>
              </div>

              <div className="divide-y divide-[var(--line)]">
                {selectedDayTasks.map((task, j) => {
                  const pair = (progress.todo[selectedDay.i] || {})[j] || [0, 0];
                  return (
                    <div
                      key={j}
                      className="grid grid-cols-[1fr_54px_54px] gap-2 items-center py-3"
                    >
                      <div>
                        <span
                          className="inline-block px-2 py-0.5 rounded-md text-[11.5px] font-bold text-white mb-1"
                          style={{ background: SJN[task.s][2] }}
                        >
                          {SJN[task.s][0]}
                        </span>
                        <b className="block text-[15px]">{task.t}</b>
                        {task.d && <small className="text-[13px] text-[var(--mut)]">{task.d}</small>}
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleDayTask(selectedDay.i, j, 0)}
                        aria-label="ذاكرت"
                        className={`w-10 h-10 mx-auto rounded-xl border-2 grid place-items-center font-bold cursor-pointer transition-all ${
                          pair[0]
                            ? "bg-[var(--ok)] border-[var(--ok)] text-[#08182c]"
                            : "bg-[var(--panel2)] border-[var(--line)] text-transparent"
                        }`}
                      >
                        ✓
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleDayTask(selectedDay.i, j, 1)}
                        aria-label="حليت"
                        className={`w-10 h-10 mx-auto rounded-xl border-2 grid place-items-center font-bold cursor-pointer transition-all ${
                          pair[1]
                            ? "bg-[var(--gold)] border-[var(--gold)] text-[#08182c]"
                            : "bg-[var(--panel2)] border-[var(--line)] text-transparent"
                        }`}
                      >
                        ✓
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Exam Card */}
            <div className="rb-pnl p-5">
              <h4 className="font-kom text-[19px]">📝 امتحان اليوم</h4>
              {(() => {
                const doneScore = progress.done[selectedDay.i];
                const existing = examResults[selectedDay.i];
                const bestRaw = existing
                  ? Math.max(existing.bestScore ?? existing.score, doneScore ?? 0)
                  : doneScore ?? 0;
                const hasAttempt = Boolean(existing || doneScore != null);
                const grade20 = existing ? examScoreOutOf20(bestRaw, existing.tot) : null;
                const hasPassed = existing
                  ? isExamPassed(bestRaw, existing.tot)
                  : doneScore != null;
                const attemptsUsed = existing
                  ? Math.min(MAX_EXAM_ATTEMPTS, Math.max(1, existing.attempts ?? 1))
                  : 0;
                const remainingAttempts = Math.max(0, MAX_EXAM_ATTEMPTS - attemptsUsed);
                return (
                  <>
                    <p className="text-[13.5px] text-[var(--mut)] mb-3">
                      درجة النجاح في الامتحان {AR(EXAM_PASS_SCORE)} من {AR(EXAM_MAX_SCORE)} · لك{" "}
                      {AR(MAX_EXAM_ATTEMPTS)} فرص لكل امتحان
                    </p>
                    <button
                      type="button"
                      onClick={() => setExamDayPos(selectedDayPos)}
                      className={`w-full flex items-center gap-3 p-3.5 rounded-2xl border-2 text-start cursor-pointer transition-all ${
                        hasPassed
                          ? "bg-[#24bfd820] border-[var(--ok)] text-[var(--tx)]"
                          : hasAttempt
                            ? "bg-[#ff8f9d18] border-[var(--bad)] text-[var(--tx)]"
                            : "bg-[var(--panel2)] border-[var(--gold)] text-[var(--tx)] hover:bg-[#f2b63218]"
                      }`}
                    >
                      <span className="text-[24px]">{hasPassed ? "🏅" : hasAttempt ? "⚠️" : "📝"}</span>
                      <span className="flex-1">
                        <b className="font-kom text-[16px] block">
                          {hasPassed
                            ? grade20 != null
                              ? `ناجح — درجتك ${AR(grade20)} من ${AR(EXAM_MAX_SCORE)}`
                              : `ناجح — درجتك ${AR(doneScore ?? 0)}`
                            : hasAttempt && grade20 != null
                              ? `درجتك ${AR(grade20)} من ${AR(EXAM_MAX_SCORE)} — أقل من درجة النجاح (${AR(EXAM_PASS_SCORE)})`
                              : "ابدأ امتحان اليوم"}
                        </b>
                        <small className="text-[12.5px] text-[var(--mut)]">
                          {hasAttempt
                            ? `${existing ? `${AR(bestRaw)} صح من ${AR(existing.tot)} · ` : ""}الفرص: ${AR(attemptsUsed)} من ${AR(MAX_EXAM_ATTEMPTS)} · ${
                                hasPassed
                                  ? remainingAttempts > 0
                                    ? `متبقي ${AR(remainingAttempts)} ${remainingAttempts === 1 ? "فرصة" : "فرص"} لتحسين درجتك`
                                    : "اجتزت الامتحان وفتحت اليوم التالي"
                                  : remainingAttempts > 0
                                    ? `متبقي ${AR(remainingAttempts)} ${remainingAttempts === 1 ? "فرصة" : "فرص"} — أعد المحاولة للنجاح`
                                    : `أعد المحاولة لتحقيق ${AR(EXAM_PASS_SCORE)} من ${AR(EXAM_MAX_SCORE)}`
                              }`
                            : `النجاح من ${AR(EXAM_PASS_SCORE)} من ${AR(EXAM_MAX_SCORE)} — اليوم اللي بعده هيفتح لما تنجح`}
                        </small>
                      </span>
                      {hasAttempt ? (
                        <span
                          className={`px-2.5 py-0.5 rounded-lg border text-[12px] font-bold ${
                            hasPassed
                              ? "bg-[#24bfd820] border-[var(--ok)] text-[var(--ok)]"
                              : "bg-[#ff8f9d20] border-[var(--bad)] text-[var(--bad)]"
                          }`}
                        >
                          {hasPassed ? "✅ ناجح" : "❌ أعد المحاولة"}
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-lg bg-[var(--gold)] text-[#08182c] text-[12px] font-bold">
                          مطلوب
                        </span>
                      )}
                      <span className="text-[18px]">←</span>
                    </button>
                  </>
                );
              })()}
            </div>

            {/* Adhkar */}
            <AdhkarWidget
              azKey={`p:${effectivePlan}:${selectedDay.i}`}
              title="أذكاري"
              azData={azData}
              onUpdate={setAzData}
              onCelebrate={() => onConfetti()}
            />
          </div>
        </div>
      )}

      {/* Exam Engine Overlay */}
      {examDayPos !== null && days[examDayPos] && (
        <ExamEngine
          dayItem={days[examDayPos]}
          dayPos={examDayPos}
          plan={effectivePlan}
          existingResult={examResults[days[examDayPos].i]}
          savedRun={activeExamRun}
          nextDay={days[examDayPos + 1]}
          onSaveRun={onSaveExamRun}
          onCompleteExam={onCompleteExam}
          onOpenNextDay={(nextPos) => {
            setExamDayPos(null);
            if (days[nextPos]?.rest) {
              setSelectedDayPos(null);
              onToast("😴 اليوم اللي بعده يوم راحة — استريح وارجع أقوى");
            } else {
              openDay(nextPos);
            }
          }}
          onClose={() => setExamDayPos(null)}
          onToast={onToast}
          onConfetti={onConfetti}
        />
      )}

      {/* Mistakes Layer */}
      {showMistakes && (
        <div className="fixed inset-0 z-[94] bg-[var(--bg)] overflow-y-auto pb-24">
          <div className="sticky top-0 z-20 flex items-center gap-3 px-4 py-3 bg-[var(--panel)] border-b border-[var(--edge)] shadow-sm">
            <button
              type="button"
              onClick={() => setShowMistakes(false)}
              className="w-10 h-10 rounded-xl bg-[var(--panel2)] border border-[var(--line)] font-bold text-[18px] grid place-items-center cursor-pointer"
              aria-label="رجوع"
            >
              →
            </button>
            <b className="font-kom text-[20px]">📝 أخطائي</b>
          </div>

          <div className="w-[min(920px,calc(100%-clamp(20px,4vw,48px)))] mx-auto pt-4 sm:pt-5 space-y-3">
            {mistakes.length === 0 ? (
              <div className="rb-pnl p-8 text-center">
                <div className="text-[48px]">📝</div>
                <h3 className="font-kom text-[22px] mt-2">مفيش أخطاء لسه</h3>
                <p className="text-[14px] text-[var(--mut)] mt-1">
                  أي سؤال هتغلط فيه في امتحان اليوم هيتسجل هنا عشان ترجعله
                </p>
              </div>
            ) : (
              <>
                <p className="text-center text-[13.5px] text-[var(--mut)]">
                  كل غلطة هنا ارجعلها، ولما تفهمها دوس «فهمتها» 💡
                </p>
                {mistakes.map((m, idx) => (
                  <div
                    key={idx}
                    className="rb-pnl p-4 space-y-2.5"
                    dir={m.s === "en" ? "ltr" : "rtl"}
                  >
                    <div className="flex items-center justify-between text-[13px]">
                      <span
                        className="px-2.5 py-0.5 rounded-lg text-white font-bold"
                        style={{ background: SJN[m.s]?.[2] || "#2563eb" }}
                      >
                        {SJN[m.s]?.[1]} {SJN[m.s]?.[0]}
                      </span>
                      <span className="text-[var(--mut)] font-bold">اليوم {AR(m.d)}</span>
                    </div>
                    <div className="font-bold text-[16px]">
                      <RichText text={m.t} />
                    </div>
                    <div className="grid gap-1.5 text-[14px]">
                      <div className="px-3 py-2 rounded-xl bg-[#ff8f9d20] border border-[var(--bad)] text-[var(--bad)]">
                        ✗ {m.c == null ? "ما جاوبتش" : <RichText text={m.o[m.c] || ""} />}
                      </div>
                      <div className="px-3 py-2 rounded-xl bg-[#24bfd820] border border-[var(--ok)] text-[var(--ok)]">
                        ✓ <RichText text={m.o[m.a] || ""} />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = mistakes.filter((_, i) => i !== idx);
                        onSaveMistakes(next);
                        onToast("عاش! أزيلت من قائمة الأخطاء 💡");
                      }}
                      className="rb-btn rb-btn-gh w-full text-[14px]"
                    >
                      💡 فهمتها
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      )}

      {/* VIP A3 Custom Timetable Layer */}
      {showVipTables && (
        <div className="fixed inset-0 z-[94] bg-[var(--bg)] overflow-y-auto pb-24">
          <div className="sticky top-0 z-20 flex items-center gap-3 px-4 py-3 bg-[var(--panel)] border-b border-[var(--edge)] shadow-sm">
            <button
              type="button"
              onClick={() => setShowVipTables(false)}
              className="w-10 h-10 rounded-xl bg-[var(--panel2)] border border-[var(--line)] font-bold text-[18px] grid place-items-center cursor-pointer"
              aria-label="رجوع"
            >
              →
            </button>
            <b className="font-kom text-[20px]">🖨️ جدولي باسمي</b>
          </div>

          <div className="w-[min(980px,calc(100%-clamp(20px,4vw,48px)))] mx-auto pt-4 sm:pt-5 space-y-4">
            <p className="text-center text-[14px] text-[var(--mut)]">
              جدولك باسمك A3 عرضي — نزّله واطبعه وحطه قدامك 🖨️
            </p>
            {vipLoading ? (
              <div className="rb-pnl p-8 text-center text-[var(--mut)]">
                جارٍ تجهيز الجداول المخصصة بدقة عالية…
              </div>
            ) : (
              [0, 1].map((idx) => (
                <div key={idx} className="rb-pnl p-4 space-y-3">
                  {vipImages[idx] && (
                    <img
                      src={vipImages[idx]}
                      alt={`جدول ${user.name} ${idx + 1}`}
                      className="w-full rounded-xl border border-[var(--line)]"
                    />
                  )}
                  <a
                    href={vipImages[idx] || "#"}
                    download={`جدول-${user.name}-${idx + 1}.png`}
                    className="rb-btn rb-btn-pri w-full no-underline"
                  >
                    ⬇️ نزّل الجدول {idx === 0 ? "الأول" : "التاني"}
                  </a>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* First-Time Day Unlock Modal */}
      {unlockedDayModal && (
        <div
          className="fixed inset-0 z-[105] grid place-items-center p-4 bg-[#0009] backdrop-blur-xs"
          onClick={() => setUnlockedDayModal(null)}
        >
          <div className="rb-pnl w-[min(420px,100%)] p-5 text-center">
            <div className="text-[48px] leading-none">🎉</div>
            <h3 className="font-kom text-[24px] mt-2">
              اليوم {AR(unlockedDayModal.dayPos + 1)} فتح!
            </h3>
            <p className="text-[15px] mt-2">
              {CHEER[unlockedDayModal.dayPos % CHEER.length]}
            </p>
            <p className="text-[13.5px] text-[var(--mut)] mt-2 mb-4">
              مهامك النهارده {AR(unlockedDayModal.tasksCount)}، وبعدها امتحان صغير… يلا بينا 💪
            </p>
            <button
              type="button"
              onClick={() => setUnlockedDayModal(null)}
              className="rb-btn rb-btn-pri w-full"
            >
              يلا نبدأ
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
