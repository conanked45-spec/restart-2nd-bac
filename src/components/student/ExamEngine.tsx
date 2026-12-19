import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  EXAM_MAX_SCORE,
  EXAM_PASS_SCORE,
  examForDay,
  examScoreOutOf20,
  ExamQuestion,
  ExamResultRecord,
  isExamPassed,
  MAX_EXAM_ATTEMPTS,
  MistakeItem,
  PlanKey,
  SJN,
  StudyDayItem,
  SubjectKey,
} from "../../data/curriculumData.ts";
import { AR } from "../../utils/format.ts";
import { RichText } from "../RichText.tsx";

export interface ActiveExamRun {
  i: number;
  qs: ExamQuestion[];
  ans: Array<number | null>;
  n: number;
  start: number;
}

interface ExamEngineProps {
  dayItem: StudyDayItem;
  dayPos: number;
  plan: PlanKey;
  existingResult?: ExamResultRecord;
  savedRun: ActiveExamRun | null;
  nextDay?: StudyDayItem;
  onSaveRun: (run: ActiveExamRun | null) => void;
  onCompleteExam: (dayIndex: number, result: ExamResultRecord, mistakes: MistakeItem[]) => void;
  onOpenNextDay: (nextPos: number) => void;
  onClose: () => void;
  onToast: (msg: string) => void;
  onConfetti: () => void;
}

type ScreenState = "intro" | "taking" | "result" | "review";

function shuffleQuestion(q: ExamQuestion): ExamQuestion {
  const idx = [0, 1, 2, 3];
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return {
    ...q,
    o: idx.map((k) => q.o[k]),
    a: idx.indexOf(q.a),
  };
}

function splitContextAndQuestion(rawText: string): { ctx: string; qt: string } {
  const str = String(rawText || "");
  const m = str.match(/^(«[^»]{25,}»\.?)\s*(.+)$/);
  if (m) return { ctx: m[1], qt: m[2] };
  return { ctx: "", qt: str };
}

export const ExamEngine: React.FC<ExamEngineProps> = ({
  dayItem,
  dayPos,
  plan,
  existingResult,
  savedRun,
  nextDay,
  onSaveRun,
  onCompleteExam,
  onOpenNextDay,
  onClose,
  onToast,
  onConfetti,
}) => {
  const dayData = useMemo(() => examForDay(plan, dayItem.i), [plan, dayItem.i]);
  const exMinutes = dayData.minutes;
  const exMs = exMinutes * 60_000;
  const hasSavedRun = Boolean(savedRun && savedRun.i === dayItem.i && savedRun.qs?.length);

  const [screen, setScreen] = useState<ScreenState>(
    hasSavedRun ? "intro" : existingResult ? "result" : "intro",
  );
  const [qs, setQs] = useState<ExamQuestion[]>(existingResult?.qs || []);
  const [ans, setAns] = useState<Array<number | null>>(existingResult?.ans || []);
  const [qIdx, setQIdx] = useState<number>(0);
  const [startTs, setStartTs] = useState<number>(Date.now());
  const [timeLeftMs, setTimeLeftMs] = useState<number>(exMs);
  const [confirmMissing, setConfirmMissing] = useState<number | null>(null);
  const [freshResult, setFreshResult] = useState<ExamResultRecord | null>(existingResult || null);
  const [animatedScore, setAnimatedScore] = useState<number>(0);
  const [ringOffset, setRingOffset] = useState<number>(2 * Math.PI * 54);
  const autoAdvanceRef = useRef<number | null>(null);

  const attemptsUsed = freshResult ? Math.min(MAX_EXAM_ATTEMPTS, Math.max(1, freshResult.attempts ?? 1)) : 0;
  const remainingAttempts = Math.max(0, MAX_EXAM_ATTEMPTS - attemptsUsed);
  const currentGrade20 = freshResult ? examScoreOutOf20(freshResult.score, freshResult.tot) : 0;
  const currentPassed = freshResult ? isExamPassed(freshResult.score, freshResult.tot) : false;
  const bestRawScore = freshResult
    ? Math.max(freshResult.bestScore ?? freshResult.score, freshResult.score)
    : 0;
  const bestGrade20 = freshResult ? examScoreOutOf20(bestRawScore, freshResult.tot) : 0;
  const bestPassed = freshResult ? isExamPassed(bestRawScore, freshResult.tot) : false;

  // Sync exam timer while taking exam
  useEffect(() => {
    if (screen !== "taking") return;
    const tick = () => {
      const left = exMs - (Date.now() - startTs);
      if (left <= 0) {
        submitExam(true);
        return;
      }
      setTimeLeftMs(left);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, startTs, exMs]);

  useEffect(() => {
    return () => {
      if (autoAdvanceRef.current) window.clearTimeout(autoAdvanceRef.current);
    };
  }, []);

  // Animate result ring & score count-up out of EXAM_MAX_SCORE (20)
  useEffect(() => {
    if (screen !== "result" || !freshResult) return;
    const C = 2 * Math.PI * 54;
    const targetGrade = examScoreOutOf20(freshResult.score, freshResult.tot);
    const pct = targetGrade / EXAM_MAX_SCORE;
    setRingOffset(C);
    setAnimatedScore(0);
    const t1 = window.setTimeout(() => {
      setRingOffset(C * (1 - pct));
    }, 100);
    let current = 0;
    const stepMs = Math.max(45, Math.round(900 / Math.max(1, targetGrade)));
    const counter = window.setInterval(() => {
      if (current >= targetGrade) {
        window.clearInterval(counter);
        return;
      }
      current++;
      setAnimatedScore(current);
    }, stepMs);
    return () => {
      window.clearTimeout(t1);
      window.clearInterval(counter);
    };
  }, [screen, freshResult]);

  const startExam = () => {
    if (hasSavedRun && savedRun) {
      const elapsed = Date.now() - savedRun.start;
      if (elapsed >= exMs) {
        // Run timed out offline -> auto submit immediately
        const sc = savedRun.qs.reduce((acc, q, idx) => acc + (savedRun.ans[idx] === q.a ? 1 : 0), 0);
        const nextAttempts = Math.min(MAX_EXAM_ATTEMPTS, attemptsUsed + 1);
        const bestScore = Math.max(freshResult?.bestScore ?? freshResult?.score ?? 0, sc);
        const rec: ExamResultRecord = {
          qs: savedRun.qs,
          ans: savedRun.ans,
          score: sc,
          tot: savedRun.qs.length,
          dur: exMs,
          timeout: true,
          attempts: nextAttempts,
          bestScore,
        };
        const mistakes: MistakeItem[] = [];
        savedRun.qs.forEach((q, idx) => {
          if (savedRun.ans[idx] !== q.a) {
            mistakes.push({
              d: dayPos + 1,
              s: (q.s || "ar") as SubjectKey,
              t: q.t,
              o: q.o,
              a: q.a,
              c: savedRun.ans[idx],
            });
          }
        });
        onSaveRun(null);
        onCompleteExam(dayItem.i, rec, mistakes);
        setQs(rec.qs);
        setAns(rec.ans);
        setFreshResult(rec);
        setScreen("result");
        onToast("⏱ الوقت خلص — اتسلّم اللي حليته");
        return;
      }
      setQs(savedRun.qs);
      setAns(savedRun.ans);
      setQIdx(savedRun.n || 0);
      setStartTs(savedRun.start);
      setTimeLeftMs(exMs - elapsed);
      setScreen("taking");
      return;
    }

    if (attemptsUsed >= MAX_EXAM_ATTEMPTS && bestPassed) {
      onToast(`🔒 استنفدت الـ ${AR(MAX_EXAM_ATTEMPTS)} فرص المتاحة لحل هذا الامتحان`);
      return;
    }

    const shuffled = dayData.questions.map(shuffleQuestion);
    const freshAns = Array(shuffled.length).fill(null);
    const now = Date.now();
    setQs(shuffled);
    setAns(freshAns);
    setQIdx(0);
    setStartTs(now);
    setTimeLeftMs(exMs);
    onSaveRun({
      i: dayItem.i,
      qs: shuffled,
      ans: freshAns,
      n: 0,
      start: now,
    });
    setScreen("taking");
  };

  const selectOption = (optIndex: number) => {
    if (screen !== "taking") return;
    const nextAns = [...ans];
    nextAns[qIdx] = optIndex;
    setAns(nextAns);
    onSaveRun({
      i: dayItem.i,
      qs,
      ans: nextAns,
      n: qIdx,
      start: startTs,
    });
    if (qIdx < qs.length - 1) {
      if (autoAdvanceRef.current) window.clearTimeout(autoAdvanceRef.current);
      autoAdvanceRef.current = window.setTimeout(() => {
        setQIdx((prev) => {
          const nxt = Math.min(qs.length - 1, prev + 1);
          onSaveRun({
            i: dayItem.i,
            qs,
            ans: nextAns,
            n: nxt,
            start: startTs,
          });
          return nxt;
        });
      }, 420);
    }
  };

  const goQuestion = (targetIdx: number) => {
    if (autoAdvanceRef.current) window.clearTimeout(autoAdvanceRef.current);
    const bounded = Math.max(0, Math.min(qs.length - 1, targetIdx));
    setQIdx(bounded);
    if (screen === "taking") {
      onSaveRun({
        i: dayItem.i,
        qs,
        ans,
        n: bounded,
        start: startTs,
      });
    }
  };

  const submitExam = (timeout = false) => {
    if (screen !== "taking") return;
    if (autoAdvanceRef.current) window.clearTimeout(autoAdvanceRef.current);
    const sc = qs.reduce((acc, q, idx) => acc + (ans[idx] === q.a ? 1 : 0), 0);
    const nextAttempts = Math.min(MAX_EXAM_ATTEMPTS, attemptsUsed + 1);
    const bestScore = Math.max(freshResult?.bestScore ?? freshResult?.score ?? 0, sc);
    const rec: ExamResultRecord = {
      qs,
      ans,
      score: sc,
      tot: qs.length,
      dur: Math.min(exMs, Math.max(1000, Date.now() - startTs)),
      timeout,
      attempts: nextAttempts,
      bestScore,
    };
    const newMistakes: MistakeItem[] = [];
    qs.forEach((q, idx) => {
      if (ans[idx] !== q.a) {
        newMistakes.push({
          d: dayPos + 1,
          s: (q.s || "ar") as SubjectKey,
          t: q.t,
          o: q.o,
          a: q.a,
          c: ans[idx],
        });
      }
    });
    onSaveRun(null);
    onCompleteExam(dayItem.i, rec, newMistakes);
    setFreshResult(rec);
    setConfirmMissing(null);
    setScreen("result");
    if (timeout) {
      onToast("⏱ الوقت خلص — اتسلّم اللي حليته");
    }
    if (qs.length > 0 && isExamPassed(sc, qs.length)) {
      onConfetti();
    }
  };

  const subjectCounts = useMemo(() => {
    const map: Partial<Record<SubjectKey, number>> = {};
    dayData.questions.forEach((q) => {
      const s = (q.s || "ar") as SubjectKey;
      map[s] = (map[s] || 0) + 1;
    });
    return map;
  }, [dayData.questions]);

  const answeredCount = ans.filter((a) => a != null).length;
  const minsLeft = Math.floor(timeLeftMs / 60_000);
  const secsLeft = Math.floor((timeLeftMs % 60_000) / 1000);
  const timerWarn = timeLeftMs < 3 * 60_000;

  const renderPaper = (q: ExamQuestion, idx: number, isReview: boolean) => {
    const myAns = ans[idx];
    const tot = qs.length;
    const dayNum = dayPos + 1;
    const s = (q.s || "ar") as SubjectKey;
    const letters = s === "en" ? ["A", "B", "C", "D"] : ["أ", "ب", "ج", "د"];
    const { ctx, qt } = splitContextAndQuestion(q.t);
    const unitLabel = q.g || SJN[s][3];
    const unansweredNote = isReview && myAns == null;

    const getStateClass = (k: number) => {
      if (isReview) {
        if (k === q.a) return "good";
        if (k === myAns) return "bad";
        return "";
      }
      return k === myAns ? "on" : "";
    };

    const getMarker = (k: number) => {
      if (isReview) {
        if (k === q.a) return <span className="ms-auto font-bold text-[#16a34a]">✓</span>;
        if (k === myAns) return <span className="ms-auto font-bold text-[#dc2626]">✗</span>;
        return null;
      }
      return k === myAns ? <span className="ms-auto font-bold">✓</span> : null;
    };

    const renderDotsBar = (count: number) => {
      const activeSlot = Math.min(count - 1, Math.floor((idx / Math.max(1, tot)) * count));
      return (
        <div className="flex items-center gap-1">
          {Array.from({ length: count }, (_, k) => (
            <span
              key={k}
              className={`h-1.5 rounded-full transition-all ${
                k === activeSlot
                  ? "w-4 bg-[var(--gold)]"
                  : k < activeSlot
                    ? "w-1.5 bg-current opacity-80"
                    : "w-1.5 bg-current opacity-25"
              }`}
            />
          ))}
        </div>
      );
    };

    if (s === "en") {
      return (
        <div className="xpaper eng-paper" dir="ltr">
          <div className="flex items-center justify-between text-white pb-2.5 px-1">
            <div>
              <b className="font-kom block text-[17px]">Restart Baccalureate</b>
              <span className="text-[12px] opacity-80">Day {dayNum}</span>
            </div>
            <div className="text-right">
              <span className="block text-[11px] uppercase opacity-75">Question</span>
              <b className="font-kom text-[20px] tabular">
                {String(idx + 1).padStart(2, "0")}
                <small className="text-[13px] opacity-75">/{tot}</small>
              </b>
            </div>
          </div>

          <div className="eng-card">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-dashed border-slate-300 mb-3">
              <span className="bg-[#1d3fa8] text-white text-[11.5px] font-bold px-2.5 py-1 rounded-md tracking-wide">
                ENGLISH
              </span>
              <span className="text-[12.5px] font-bold text-slate-600">{unitLabel}</span>
            </div>

            <div className="flex-1 space-y-2.5">
              {ctx && (
                <div className="bg-slate-100 border-l-4 border-[#1d3fa8] p-2.5 rounded-r-lg text-[14.5px] text-slate-700 leading-relaxed">
                  <RichText text={ctx} />
                </div>
              )}
              <div className="text-[17px] font-bold text-slate-900 leading-relaxed">
                <RichText text={qt} />
              </div>
              {unansweredNote && (
                <div className="text-[12.5px] font-bold text-amber-700 bg-amber-50 border border-amber-300 px-2.5 py-1.5 rounded-lg">
                  Not answered
                </div>
              )}
            </div>

            <div className="grid gap-2 mt-4">
              {q.o.map((optText, k) => (
                <button
                  key={k}
                  type="button"
                  disabled={isReview}
                  onClick={() => selectOption(k)}
                  className={`e-opt ${getStateClass(k)}`}
                >
                  <span className="w-7 h-7 rounded-lg bg-white/80 text-slate-900 font-bold text-[13.5px] grid place-items-center shrink-0 border border-slate-300">
                    {letters[k]}
                  </span>
                  <span className="flex-1">
                    <RichText text={optText} />
                  </span>
                  {getMarker(k)}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between text-[11.5px] text-slate-500 pt-3 mt-3 border-t border-slate-200">
              <span>Restart Baccalureate</span>
              {renderDotsBar(6)}
            </div>
          </div>
        </div>
      );
    }

    if (s === "hi") {
      return (
        <div className="xpaper hist-paper" dir="rtl">
          <div className="flex items-center justify-between text-[#fef3c7] pb-2.5 px-1">
            <div className="flex items-center gap-2">
              <div className="w-10 h-10 rounded-full border-2 border-[#f2b632] bg-[#4a2208] grid place-items-center leading-none">
                <b className="font-kom text-[16px] text-[#f2b632]">{AR(dayNum)}</b>
              </div>
              <div>
                <small className="block text-[11px] opacity-80">أرشيف</small>
                <b className="font-kom text-[16px]">امتحان اليوم {AR(dayNum)}</b>
              </div>
            </div>
            <div className="text-end">
              <small className="block text-[11px] opacity-80">وثيقة</small>
              <b className="font-kom text-[18px]">
                {AR(idx + 1)} <span className="text-[12px] opacity-75">من {AR(tot)}</span>
              </b>
            </div>
          </div>

          <div className="hist-card">
            <span className="pa-tab">التاريخ</span>
            <div className="text-[13px] font-bold text-[#7a3e10] mb-2">◆ {unitLabel}</div>

            <div className="flex-1 space-y-2.5">
              {ctx && (
                <div className="bg-[#f5e6c8] border-s-4 border-[#92400e] p-2.5 rounded-e-lg text-[15px] leading-relaxed">
                  <RichText text={ctx} />
                </div>
              )}
              <div className="text-[17.5px] font-bold leading-relaxed">
                <RichText text={qt} />
              </div>
              {unansweredNote && (
                <div className="text-[13px] font-bold text-amber-900 bg-amber-100 border border-amber-400 px-2.5 py-1.5 rounded-lg">
                  ما جاوبتش على السؤال ده
                </div>
              )}
            </div>

            <div className="grid gap-2 mt-4">
              {q.o.map((optText, k) => (
                <button
                  key={k}
                  type="button"
                  disabled={isReview}
                  onClick={() => selectOption(k)}
                  className={`h-opt ${getStateClass(k)}`}
                >
                  <span className="w-7 h-7 rounded-lg bg-[#fff8eb] text-[#5c2c0a] font-kom text-[14px] grid place-items-center shrink-0 border border-[#d4a76a]">
                    {letters[k]}
                  </span>
                  <span className="flex-1">
                    <RichText text={optText} />
                  </span>
                  {getMarker(k)}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between text-[11.5px] text-[#7a3e10] pt-3 mt-3 border-t border-[#d4a76a]/50">
              <span>Restart Baccalureate</span>
              {renderDotsBar(5)}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="xpaper pa" dir="rtl">
        <div className="flex items-center justify-between text-white pb-2.5 px-1">
          <div className="flex items-center gap-2">
            <span className="bg-white/15 px-2.5 py-1 rounded-lg font-kom text-[15px]">
              اليوم {AR(dayNum)}
            </span>
            <span className="text-[#f2b632]">✦</span>
          </div>
          <span className="text-[14px] font-bold opacity-90">
            {SJN[s][1]} امتحان اليوم {AR(dayNum)}
          </span>
        </div>

        <div className="pa-card">
          <span className="pa-tab">اللغة العربية</span>
          <div className="text-[13px] font-bold text-slate-500 mb-2">{unitLabel}</div>

          <div className="flex-1 space-y-2.5 text-[#1d2234]">
            {ctx && (
              <div className="bg-[var(--qbg)] border-s-4 border-[var(--main)] p-2.5 rounded-e-xl text-[15.5px] leading-relaxed">
                <RichText text={ctx} />
              </div>
            )}
            <div className="flex items-start gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-[var(--main)] text-white font-kom text-[16px] grid place-items-center shrink-0">
                {AR(idx + 1)}
              </span>
              <div className="text-[17.5px] font-bold leading-relaxed pt-0.5">
                <RichText text={qt} />
              </div>
            </div>
            {unansweredNote && (
              <div className="text-[13px] font-bold text-amber-800 bg-amber-50 border border-amber-300 px-2.5 py-1.5 rounded-lg">
                ما جاوبتش على السؤال ده
              </div>
            )}
          </div>

          <div className="grid gap-2 mt-4">
            {q.o.map((optText, k) => (
              <button
                key={k}
                type="button"
                disabled={isReview}
                onClick={() => selectOption(k)}
                className={`pa-opt ${getStateClass(k)}`}
              >
                <span className="w-7 h-7 rounded-lg bg-white text-[#1d2234] font-kom text-[14px] grid place-items-center shrink-0 shadow-xs">
                  {letters[k]}
                </span>
                <span className="flex-1">
                  <RichText text={optText} />
                </span>
                {getMarker(k)}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between text-[11.5px] text-slate-500 pt-3 mt-3 border-t border-slate-200">
            <span>Restart Baccalureate</span>
            {renderDotsBar(4)}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-[95] bg-[var(--bg)] overflow-y-auto pb-24">
      {/* Top Bar */}
      <div className="sticky top-0 z-20 flex items-center gap-3 px-4 py-3 bg-[var(--panel)] border-b border-[var(--edge)] shadow-sm">
        <button
          type="button"
          onClick={onClose}
          className="w-10 h-10 rounded-xl bg-[var(--panel2)] border border-[var(--line)] font-bold text-[18px] grid place-items-center cursor-pointer"
          aria-label="رجوع"
        >
          →
        </button>
        <div className="flex-1 min-w-0">
          <b className="font-kom text-[18px] block truncate">
            {screen === "review"
              ? `مراجعة امتحان اليوم ${AR(dayPos + 1)}`
              : screen === "result"
                ? `نتيجة امتحان اليوم ${AR(dayPos + 1)}`
                : `امتحان اليوم ${AR(dayPos + 1)}`}
          </b>
          {screen === "taking" && (
            <small className="text-[12.5px] text-[var(--mut)] block">
              جاوبت {AR(answeredCount)} من {AR(qs.length)}
            </small>
          )}
        </div>
        {screen === "taking" && (
          <span
            className={`px-3 py-1 rounded-full font-kom text-[16px] tabular border ${
              timerWarn
                ? "bg-[#ff8f9d26] border-[var(--bad)] text-[var(--bad)] animate-pulse"
                : "bg-[var(--panel2)] border-[var(--line)] text-[var(--gold)]"
            }`}
          >
            {AR(String(minsLeft).padStart(2, "0") + ":" + String(secsLeft).padStart(2, "0"))}
          </span>
        )}
      </div>

      <div className="max-w-[740px] mx-auto px-4 pt-5">
        {screen === "intro" && (
          <div className="rb-pnl p-6 text-center">
            <span className="inline-block px-3 py-1 rounded-lg bg-[var(--gold)] text-[#08182c] font-kom text-[13px] mb-2">
              امتحان آخر اليوم 📝
            </span>
            <h3 className="font-kom text-[26px] mb-2">📝 امتحان اليوم {AR(dayPos + 1)}</h3>

            <div className="flex flex-wrap justify-center gap-2 my-3">
              <span className="px-3 py-1 rounded-xl bg-[var(--panel2)] border border-[var(--line)] text-[14px] font-bold">
                {AR(dayData.questions.length)} أسئلة
              </span>
              <span className="px-3 py-1 rounded-xl bg-[var(--panel2)] border border-[var(--line)] text-[14px] font-bold">
                ⏱ {AR(exMinutes)} دقيقة
              </span>
              <span className="px-3 py-1 rounded-xl bg-[#24bfd820] border border-[var(--ok)] text-[14px] font-bold text-[var(--ok)]">
                ✅ النجاح: {AR(EXAM_PASS_SCORE)} من {AR(EXAM_MAX_SCORE)}
              </span>
              <span className="px-3 py-1 rounded-xl bg-[var(--panel2)] border border-[var(--line)] text-[14px] font-bold text-[var(--gold)]">
                🎯 عدد الفرص: {AR(MAX_EXAM_ATTEMPTS)} (متبقي {AR(remainingAttempts)})
              </span>
            </div>

            <div className="flex flex-wrap justify-center gap-2 my-3">
              {(Object.keys(subjectCounts) as SubjectKey[]).map((s) => (
                <span
                  key={s}
                  className="px-3 py-1 rounded-xl text-[13.5px] font-bold bg-[var(--panel2)] border border-[var(--line)]"
                >
                  {SJN[s][1]} {SJN[s][0]} · {AR(subjectCounts[s] || 0)}
                </span>
              ))}
            </div>

            <ul className="text-start bg-[var(--panel2)] border border-[var(--line)] rounded-2xl p-4 space-y-2 text-[14.5px] text-[var(--mut)] my-4 list-disc list-inside">
              <li>كل سؤال في ورقة لوحده، وتقدر تتنقل بـ <b>التالي</b> و<b>السابق</b>.</li>
              <li>لك {AR(MAX_EXAM_ATTEMPTS)} فرص لحل الامتحان الواحد في أي يوم أو كورس.</li>
              <li>
                درجة النجاح في أي امتحان هي{" "}
                <b>
                  {AR(EXAM_PASS_SCORE)} من {AR(EXAM_MAX_SCORE)}
                </b>{" "}
                — لازم تجيب {AR(EXAM_PASS_SCORE)} أو أكتر عشان تنجح.
              </li>
              <li>لو الوقت خلص هيتسلّم اللي حليته لوحده.</li>
              <li>
                اليوم اللي بعده بيفتحلك أول ما تحقق درجة النجاح ({AR(EXAM_PASS_SCORE)} من{" "}
                {AR(EXAM_MAX_SCORE)}).
              </li>
            </ul>

            <button
              type="button"
              onClick={startExam}
              disabled={!hasSavedRun && remainingAttempts === 0 && bestPassed}
              className="rb-btn rb-btn-pri w-full disabled:opacity-50"
            >
              {hasSavedRun
                ? "كمّل الامتحان ⏳"
                : remainingAttempts === 0 && bestPassed
                  ? `🔒 استنفدت الـ ${AR(MAX_EXAM_ATTEMPTS)} فرص`
                  : remainingAttempts === 0 && !bestPassed
                    ? `🔄 محاولة جديدة للنجاح (${AR(EXAM_PASS_SCORE)} من ${AR(EXAM_MAX_SCORE)})`
                    : "ابدأ الامتحان 🚀"}
            </button>
          </div>
        )}

        {(screen === "taking" || screen === "review") && qs.length > 0 && (
          <div>
            {/* Progress Bar */}
            <div className="h-2 rounded-full bg-[var(--panel2)] overflow-hidden mb-3">
              <div
                className="h-full bg-[var(--gold)] transition-all duration-300"
                style={{ width: `${((qIdx + 1) / qs.length) * 100}%` }}
              />
            </div>

            {/* Question Dots */}
            <div className="flex flex-wrap justify-center gap-1.5 mb-4">
              {qs.map((q, k) => {
                const isCur = k === qIdx;
                let cls = "bg-[var(--panel)] border-[var(--line)] text-[var(--mut)]";
                if (screen === "review") {
                  cls =
                    ans[k] === q.a
                      ? "bg-[#16a34a26] border-[#16a34a] text-[#4ade80]"
                      : "bg-[#dc262626] border-[#dc2626] text-[#f87171]";
                } else if (ans[k] != null) {
                  cls = "bg-[#24bfd826] border-[var(--ok)] text-[var(--ok)]";
                }
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => goQuestion(k)}
                    className={`w-8 h-8 rounded-lg border text-[13px] font-kom cursor-pointer transition-transform ${cls} ${
                      isCur ? "ring-2 ring-[var(--gold)] scale-110" : ""
                    }`}
                  >
                    {AR(k + 1)}
                  </button>
                );
              })}
            </div>

            {/* Paper Card */}
            {renderPaper(qs[qIdx], qIdx, screen === "review")}

            {/* Navigation */}
            <div className="flex items-center justify-between gap-3 mt-4">
              <button
                type="button"
                disabled={qIdx === 0}
                onClick={() => goQuestion(qIdx - 1)}
                className="rb-btn rb-btn-gh flex-1"
              >
                → السابق
              </button>
              {qIdx < qs.length - 1 ? (
                <button
                  type="button"
                  onClick={() => goQuestion(qIdx + 1)}
                  className="rb-btn rb-btn-pri flex-1"
                >
                  التالي ←
                </button>
              ) : screen === "review" ? (
                <button
                  type="button"
                  onClick={() => setScreen("result")}
                  className="rb-btn rb-btn-pri flex-1"
                >
                  النتيجة 📝
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const missing = ans.filter((a) => a == null).length;
                    if (missing > 0) {
                      setConfirmMissing(missing);
                    } else {
                      submitExam(false);
                    }
                  }}
                  className="rb-btn rb-btn-pri flex-1"
                >
                  سلّم الامتحان ✔
                </button>
              )}
            </div>
          </div>
        )}

        {screen === "result" && freshResult && (
          <div className="rb-pnl p-6 text-center">
            <div className="relative w-32 h-32 mx-auto my-2 grid place-items-center">
              <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
                <circle
                  cx="60"
                  cy="60"
                  r="54"
                  fill="none"
                  stroke="var(--line)"
                  strokeWidth="10"
                />
                <circle
                  cx="60"
                  cy="60"
                  r="54"
                  fill="none"
                  stroke={currentPassed ? "var(--ok)" : "var(--bad)"}
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 54}
                  strokeDashoffset={ringOffset}
                  style={{ transition: "stroke-dashoffset 1.1s var(--ease)" }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
                <b
                  className={`font-kom text-[32px] ${
                    currentPassed ? "text-[var(--ok)]" : "text-[var(--bad)]"
                  }`}
                >
                  {AR(animatedScore)}
                </b>
                <small className="text-[13px] text-[var(--mut)] mt-1">
                  من {AR(EXAM_MAX_SCORE)}
                </small>
              </div>
            </div>

            <div className="mt-2">
              <span
                className={`inline-block px-3.5 py-1 rounded-full text-[13.5px] font-bold border ${
                  currentPassed
                    ? "bg-[#24bfd820] border-[var(--ok)] text-[var(--ok)]"
                    : "bg-[#ff8f9d20] border-[var(--bad)] text-[var(--bad)]"
                }`}
              >
                {currentPassed
                  ? `🎉 ناجح — اجتزت درجة النجاح (${AR(EXAM_PASS_SCORE)} من ${AR(EXAM_MAX_SCORE)})`
                  : `❌ لم تجتز الامتحان — درجة النجاح ${AR(EXAM_PASS_SCORE)} من ${AR(EXAM_MAX_SCORE)}`}
              </span>
            </div>

            <h3 className="font-kom text-[23px] mt-3">
              {currentGrade20 >= 19
                ? "إيه الحلاوة دي! 🔥 مستوى عالي جدًا"
                : currentPassed
                  ? "مبروك النجاح! 💪 حققت درجة النجاح"
                  : currentGrade20 >= 13
                    ? `قربت جدًا 👌 فاضلك تكّة وتجيب ${AR(EXAM_PASS_SCORE)} من ${AR(EXAM_MAX_SCORE)}`
                    : `ولا يهمك… راجع أخطائك وحاول تاني عشان تجيب ${AR(EXAM_PASS_SCORE)} 🤍`}
            </h3>

            {freshResult.timeout && (
              <p className="text-[var(--mut)] text-[14px] mt-1">
                ⏱ الوقت خلص قبل ما تخلّص، فاتحسب اللي حليته بس.
              </p>
            )}

            <p className="text-[var(--mut)] text-[14.5px] mt-2">
              ✅ {AR(freshResult.score)} صح من {AR(freshResult.tot)} سؤال · ⏱ خلصت في{" "}
              {AR(Math.max(1, Math.round(freshResult.dur / 60_000)))} دقيقة · ❌{" "}
              {AR(freshResult.tot - freshResult.score)} غلط
              {freshResult.tot - freshResult.score > 0 ? " اتسجلوا في «أخطائي» 📝" : ""}
            </p>

            <div className="flex flex-wrap justify-center gap-2 mt-3">
              <span className="px-3 py-1 rounded-xl bg-[var(--panel2)] border border-[var(--line)] text-[13.5px] font-bold text-[var(--gold)]">
                🎯 المحاولة {AR(attemptsUsed)} من {AR(MAX_EXAM_ATTEMPTS)}
              </span>
              {bestGrade20 > currentGrade20 && (
                <span className="px-3 py-1 rounded-xl bg-[#24bfd820] border border-[var(--ok)] text-[13.5px] font-bold text-[var(--ok)]">
                  🏆 أعلى درجة: {AR(bestGrade20)} من {AR(EXAM_MAX_SCORE)}
                </span>
              )}
            </div>

            <div className="grid gap-2.5 mt-5">
              <button
                type="button"
                onClick={() => {
                  setQIdx(0);
                  setScreen("review");
                }}
                className="rb-btn rb-btn-gh w-full"
              >
                👁 راجع إجاباتك
              </button>

              {remainingAttempts > 0 ? (
                <button
                  type="button"
                  onClick={startExam}
                  className={`rb-btn w-full ${
                    bestPassed
                      ? "rb-btn-gh border border-[var(--gold)] text-[var(--gold)]"
                      : "rb-btn-pri"
                  }`}
                >
                  🔄 إعادة حل الامتحان (متبقي {AR(remainingAttempts)}{" "}
                  {remainingAttempts === 1 ? "فرصة" : "فرص"})
                </button>
              ) : !bestPassed ? (
                <button
                  type="button"
                  onClick={startExam}
                  className="rb-btn rb-btn-pri w-full"
                >
                  🔄 محاولة جديدة لتحقيق درجة النجاح ({AR(EXAM_PASS_SCORE)} من{" "}
                  {AR(EXAM_MAX_SCORE)})
                </button>
              ) : (
                <div className="px-3 py-2.5 rounded-xl bg-[var(--panel2)] border border-[var(--line)] text-[13.5px] font-bold text-[var(--mut)]">
                  🔒 استنفدت الـ {AR(MAX_EXAM_ATTEMPTS)} فرص المتاحة لهذا الامتحان
                </div>
              )}

              {nextDay &&
                (bestPassed ? (
                  <button
                    type="button"
                    onClick={() => onOpenNextDay(dayPos + 1)}
                    className="rb-btn rb-btn-pri w-full"
                  >
                    {nextDay.rest
                      ? "اليوم اللي بعده راحة 😴 ←"
                      : `افتح اليوم ${AR(dayPos + 2)} ←`}
                  </button>
                ) : (
                  <div className="px-3 py-2.5 rounded-xl bg-[#ff8f9d18] border border-[var(--bad)] text-[13.5px] font-bold text-[var(--bad)]">
                    🔒 اليوم {AR(dayPos + 2)} هيفتحلك أول ما تحقق {AR(EXAM_PASS_SCORE)} من{" "}
                    {AR(EXAM_MAX_SCORE)} على الأقل
                  </div>
                ))}
            </div>
          </div>
        )}
      </div>

      {/* Confirm Incomplete Modal */}
      {confirmMissing !== null && (
        <div className="fixed inset-0 z-[105] grid place-items-center p-4 bg-[#0009] backdrop-blur-xs">
          <div className="rb-pnl w-[min(400px,100%)] p-5 text-center">
            <div className="text-[44px] leading-none">⚠️</div>
            <h3 className="font-kom text-[22px] mt-2 mb-1">
              لسه فيه {AR(confirmMissing)} {confirmMissing === 1 ? "سؤال" : "أسئلة"} ما جاوبتش
              عليهم
            </h3>
            <p className="text-[var(--mut)] text-[14px] mb-4">تسلّم كده ولا ترجع تكمّل؟</p>
            <div className="grid gap-2">
              <button
                type="button"
                onClick={() => setConfirmMissing(null)}
                className="rb-btn rb-btn-gh w-full"
              >
                أرجع أكمّل
              </button>
              <button
                type="button"
                onClick={() => submitExam(false)}
                className="rb-btn rb-btn-pri w-full"
              >
                سلّم
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
