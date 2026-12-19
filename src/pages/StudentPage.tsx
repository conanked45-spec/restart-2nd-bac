import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Crown,
  Download,
  FileCheck2,
  FolderOpen,
  Gift,
  Lightbulb,
  Lock,
  Moon,
  PartyPopper,
  PencilLine,
  Printer,
  Rocket,
  ShoppingBag,
  Star,
  Sun,
  Upload,
  XCircle,
  ZoomIn,
} from "lucide-react";
import { PWAInstallButton } from "../components/PWAInstallButton.tsx";
import type { AppSection } from "../components/SiteNav.tsx";
import { WhatsAppFollowButton } from "../components/WhatsAppFollowButton.tsx";
import { FreeTodoSection } from "../components/student/FreeTodoSection.tsx";
import { OnboardingModal, ProfileModal } from "../components/student/StudentModals.tsx";
import { StudyAppView } from "../components/student/StudyAppView.tsx";
import { ActiveExamRun } from "../components/student/ExamEngine.tsx";
import { useTheme } from "../context/ThemeContext.tsx";
import {
  BACC_FILES_URL,
  CORE_SUBJECTS,
  ExamResultRecord,
  isExamPassed,
  MistakeItem,
  OrderRecord,
  PKN,
  PlanKey,
  PlanProgress,
  PR,
  StudentProfile,
  SubjectKey,
  WA_PHONE,
} from "../data/curriculumData.ts";
import { apiGet, apiPost } from "../utils/api.ts";
import { drawFreeA3Table, triggerConfetti } from "../utils/canvasTables.ts";
import { AR, compressPaymentImage, storage, waLink } from "../utils/format.ts";

interface StudentPageProps {
  onNavigate: (section: AppSection) => void;
}

type StudentView = "free" | "paid" | "pay" | "app";

function planStorageKey(base: string, plan: PlanKey): string {
  return plan === "camp" ? base : `${base}_${plan}`;
}

export const StudentPage: React.FC<StudentPageProps> = ({ onNavigate }) => {
  const { light, toggleTheme } = useTheme();
  const [user, setUser] = useState<StudentProfile | null>(() =>
    storage.get<StudentProfile | null>("c15v2_user", null),
  );
  const [orders, setOrders] = useState<OrderRecord[]>(() =>
    storage.get<OrderRecord[]>("c15v2_orders", []),
  );
  const [azData, setAzData] = useState<Record<string, Record<number, number>>>(() =>
    storage.get<Record<string, Record<number, number>>>("c15v2_azk", {}),
  );
  const [verifiedSession, setVerifiedSession] = useState<boolean>(false);
  const [view, setView] = useState<StudentView>("free");
  const [showOnboarding, setShowOnboarding] = useState<boolean>(false);
  const [showProfile, setShowProfile] = useState<boolean>(false);

  // Free A3 tables
  const [freeTable1, setFreeTable1] = useState<string>("");
  const [freeTable2, setFreeTable2] = useState<string>("");
  const [zoomImg, setZoomImg] = useState<string | null>(null);

  // Payment checkout state
  const [buyProduct, setBuyProduct] = useState<PlanKey>("camp");
  const [payImageData, setPayImageData] = useState<string>("");
  const [payTime, setPayTime] = useState<string>("");
  const [payError, setPayError] = useState<string>("");
  const [payBusy, setPayBusy] = useState<boolean>(false);
  const [confirmedOrderRef, setConfirmedOrderRef] = useState<string | null>(null);
  const [activatedCelebration, setActivatedCelebration] = useState<OrderRecord | null>(null);
  const payFileRef = useRef<HTMLInputElement>(null);

  // Study App state
  const [activePlan, setActivePlan] = useState<PlanKey>(() =>
    storage.get<PlanKey>("c15v2_plan", "camp"),
  );
  const [progress, setProgress] = useState<PlanProgress>(() =>
    storage.get<PlanProgress>(planStorageKey("c15v2_prog", storage.get<PlanKey>("c15v2_plan", "camp")), {
      done: {},
      todo: {},
      seen: [],
    }),
  );
  const [mistakes, setMistakes] = useState<MistakeItem[]>(() =>
    storage.get<MistakeItem[]>(planStorageKey("c15v2_mist", storage.get<PlanKey>("c15v2_plan", "camp")), []),
  );
  const [examResults, setExamResults] = useState<Record<number, ExamResultRecord>>(() =>
    storage.get<Record<number, ExamResultRecord>>(
      planStorageKey("c15v2_exres", storage.get<PlanKey>("c15v2_plan", "camp")),
      {},
    ),
  );
  const [activeExamRun, setActiveExamRun] = useState<ActiveExamRun | null>(() =>
    storage.get<ActiveExamRun | null>(
      planStorageKey("c15v2_exrun", storage.get<PlanKey>("c15v2_plan", "camp")),
      null,
    ),
  );

  // UI feedback
  const [toastMsg, setToastMsg] = useState<string>("");
  const toastTimerRef = useRef<number | null>(null);
  const snapshotTimerRef = useRef<number | null>(null);
  const confettiRef = useRef<HTMLCanvasElement>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(""), 2600);
  }, []);

  const fireConfetti = useCallback(() => {
    triggerConfetti(confettiRef.current, 1);
  }, []);

  const loadPlanFromLocal = useCallback((plan: PlanKey) => {
    const p = storage.get<PlanProgress>(planStorageKey("c15v2_prog", plan), {
      done: {},
      todo: {},
      seen: [],
    });
    setProgress({
      done: p.done || {},
      todo: p.todo || {},
      seen: p.seen || [],
    });
    setMistakes(storage.get<MistakeItem[]>(planStorageKey("c15v2_mist", plan), []));
    setExamResults(
      storage.get<Record<number, ExamResultRecord>>(planStorageKey("c15v2_exres", plan), {}),
    );
    setActiveExamRun(storage.get<ActiveExamRun | null>(planStorageKey("c15v2_exrun", plan), null));
  }, []);

  const queueStudentSnapshot = useCallback(
    (plan: PlanKey, prog: PlanProgress, mist: MistakeItem[], exams: Record<number, ExamResultRecord>) => {
      if (!verifiedSession || !user) return;
      if (snapshotTimerRef.current) window.clearTimeout(snapshotTimerRef.current);
      snapshotTimerRef.current = window.setTimeout(async () => {
        try {
          await apiPost("/api/student/snapshot", {
            plan,
            progress: prog,
            mistakes: mist,
            exams,
          });
        } catch {
          // silently retain local persistence
        }
      }, 500);
    },
    [verifiedSession, user],
  );

  const hydrateSnapshots = useCallback(
    async (planToLoad: PlanKey) => {
      try {
        const res = await apiGet<{
          snapshots?: Record<
            string,
            {
              progress?: PlanProgress;
              mistakes?: MistakeItem[];
              exams?: Record<number, ExamResultRecord>;
            }
          >;
        }>("/api/student/snapshot");
        if (!res.ok || !res.snapshots) return;
        for (const [pl, data] of Object.entries(res.snapshots)) {
          const pKey = pl as PlanKey;
          storage.set(
            planStorageKey("c15v2_prog", pKey),
            data.progress || { done: {}, todo: {}, seen: [] },
          );
          storage.set(planStorageKey("c15v2_mist", pKey), data.mistakes || []);
          storage.set(planStorageKey("c15v2_exres", pKey), data.exams || {});
        }
        loadPlanFromLocal(planToLoad);
      } catch {
        // ignore network hiccup
      }
    },
    [loadPlanFromLocal],
  );

  const syncOrders = useCallback(async () => {
    try {
      const res = await apiPost<{ orders?: OrderRecord[] }>("/api/status", {});
      if (res.ok && res.orders) {
        setOrders(res.orders);
        storage.set("c15v2_orders", res.orders);
      }
    } catch {
      // keep cached orders
    }
  }, []);

  // Bootstrap server session check
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const me = await apiGet<{ role?: string; profile?: StudentProfile }>("/api/auth/me");
        if (!active) return;
        if (me.ok && me.role === "student" && me.profile) {
          setVerifiedSession(true);
          setUser((prev) => {
            const merged = {
              ...me.profile!,
              ...(prev?.avatar && !me.profile!.avatar ? { avatar: prev.avatar } : {}),
            };
            storage.set("c15v2_user", merged);
            return merged;
          });
          await syncOrders();
          await hydrateSnapshots(activePlan);
        } else {
          const cached = storage.get<StudentProfile | null>("c15v2_user", null);
          if (
            cached &&
            cached.name?.trim().length >= 2 &&
            cached.phone &&
            (cached.parentName || "").trim().length >= 2 &&
            (cached.parentRelation === "father" || cached.parentRelation === "mother") &&
            cached.parentPhone
          ) {
            try {
              const synced = await apiPost<{ mode?: string; profile?: StudentProfile }>(
                "/api/auth/direct-login",
                { role: "student", profile: cached },
              );
              if (!active) return;
              if (synced.ok && synced.profile) {
                setVerifiedSession(true);
                const merged = {
                  ...synced.profile,
                  ...(cached.avatar && !synced.profile.avatar ? { avatar: cached.avatar } : {}),
                };
                setUser(merged);
                storage.set("c15v2_user", merged);
                await syncOrders();
                await hydrateSnapshots(activePlan);
                return;
              }
            } catch {
              // Keep cached profile until server reconnects
            }
          }
          setVerifiedSession(false);
          if (!cached) {
            setShowOnboarding(true);
          }
        }
      } catch {
        if (!storage.get<StudentProfile | null>("c15v2_user", null)) {
          setShowOnboarding(true);
        }
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Periodic order sync when verified
  useEffect(() => {
    if (!verifiedSession) return;
    const interval = window.setInterval(syncOrders, 30_000);
    const onVis = () => {
      if (!document.hidden) syncOrders();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [verifiedSession, syncOrders]);

  // Render free A3 canvas timetables whenever user changes
  useEffect(() => {
    if (!user) return;
    let mounted = true;
    (async () => {
      try {
        const [img1, img2] = await Promise.all([
          drawFreeA3Table(1, user),
          drawFreeA3Table(2, user),
        ]);
        if (mounted) {
          setFreeTable1(img1);
          setFreeTable2(img2);
        }
      } catch {
        // ignore canvas font glitch
      }
    })();
    return () => {
      mounted = false;
    };
  }, [user]);

  const approvedOrders = useMemo(
    () => orders.filter((o) => o.status === "approved"),
    [orders],
  );
  const hasVipAccess = approvedOrders.length > 0;

  useEffect(() => {
    if (approvedOrders.length === 0) return;
    const acked = storage.get<string[]>("c15v2_activated_ack", []);
    const newlyApproved = approvedOrders.find((o) => !acked.includes(o.id));
    if (newlyApproved) {
      const nextAck = [...new Set([...acked, ...approvedOrders.map((o) => o.id)])];
      storage.set("c15v2_activated_ack", nextAck);
      setActivatedCelebration(newlyApproved);
      fireConfetti();
    }
  }, [approvedOrders, fireConfetti]);

  const storeCards: readonly SubjectKey[] = CORE_SUBJECTS;

  const handlePlanChange = (nextPlan: PlanKey) => {
    setActivePlan(nextPlan);
    storage.set("c15v2_plan", nextPlan);
    loadPlanFromLocal(nextPlan);
    if (verifiedSession) {
      hydrateSnapshots(nextPlan);
    }
  };

  const handleSaveProgress = (nextProg: PlanProgress) => {
    setProgress(nextProg);
    storage.set(planStorageKey("c15v2_prog", activePlan), nextProg);
    queueStudentSnapshot(activePlan, nextProg, mistakes, examResults);
  };

  const handleSaveMistakes = (nextMistakes: MistakeItem[]) => {
    setMistakes(nextMistakes);
    storage.set(planStorageKey("c15v2_mist", activePlan), nextMistakes);
    queueStudentSnapshot(activePlan, progress, nextMistakes, examResults);
  };

  const handleSaveExamRun = (run: ActiveExamRun | null) => {
    setActiveExamRun(run);
    storage.set(planStorageKey("c15v2_exrun", activePlan), run);
  };

  const handleCompleteExam = (
    dayIndex: number,
    result: ExamResultRecord,
    newMistakes: MistakeItem[],
  ) => {
    const prevDone = progress.done[dayIndex];
    const passedNow = isExamPassed(result.score, result.tot);
    const nextDone = { ...progress.done };
    if (passedNow) {
      nextDone[dayIndex] = prevDone != null ? Math.max(prevDone, result.score) : result.score;
    }
    const nextExams = { ...examResults, [dayIndex]: result };
    const nextProg: PlanProgress = {
      ...progress,
      done: nextDone,
    };
    const seenKeys = new Set(newMistakes.map((m) => `${m.d}:${m.s}:${m.t}`));
    const nextMist = [
      ...newMistakes,
      ...mistakes.filter((m) => !seenKeys.has(`${m.d}:${m.s}:${m.t}`)),
    ];
    setExamResults(nextExams);
    setProgress(nextProg);
    setMistakes(nextMist);
    setActiveExamRun(null);

    storage.set(planStorageKey("c15v2_exres", activePlan), nextExams);
    storage.set(planStorageKey("c15v2_prog", activePlan), nextProg);
    storage.set(planStorageKey("c15v2_mist", activePlan), nextMist);
    storage.set(planStorageKey("c15v2_exrun", activePlan), null);
    queueStudentSnapshot(activePlan, nextProg, nextMist, nextExams);
  };

  const handleStartBuy = (prod: PlanKey) => {
    if (!user) {
      setShowOnboarding(true);
      return;
    }
    if (!verifiedSession) {
      showToast("يرجى تأكيد بيانات حسابك أولًا قبل طلب الاشتراك.");
      setShowOnboarding(true);
      return;
    }
    setBuyProduct(prod);
    setPayImageData("");
    setPayTime("");
    setPayError("");
    setView("pay");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handlePayImageFile = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      setPayError("دي مش صورة! اختار صورة الإيصال 📸");
      return;
    }
    setPayError("");
    try {
      const compressed = await compressPaymentImage(file);
      setPayImageData(compressed);
    } catch {
      setPayError("تعذر قراءة الصورة، جرّب صورة أخرى.");
    }
  };

  const handleSubmitOrder = async () => {
    setPayError("");
    if (!payImageData) {
      setPayError("ارفع صورة التحويل الأول 📸");
      return;
    }
    if (!payTime.trim()) {
      setPayError("اكتب وقت التحويل ⏰");
      return;
    }
    if (!verifiedSession) {
      setPayError("يلزم تأكيد رقم الهاتف برمز التحقق أولًا.");
      return;
    }

    setPayBusy(true);
    try {
      const res = await apiPost<{ order?: OrderRecord }>("/api/order", {
        product: buyProduct,
        sender: payTime.trim(),
        img: payImageData,
        dev: navigator.userAgent.slice(0, 80),
      });
      if (!res.ok || !res.order) {
        setPayError("حدث خطأ أثناء إرسال الطلب، حاول مرة أخرى.");
        return;
      }
      await syncOrders();
      setConfirmedOrderRef(res.order.id);
    } catch {
      setPayError("تعذر الاتصال بالخادم.");
    } finally {
      setPayBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      await apiPost("/api/auth/logout", {});
    } catch {
      // continue cleanup
    }
    setVerifiedSession(false);
    setUser(null);
    setOrders([]);
    storage.set("c15v2_user", null);
    storage.set("c15v2_orders", []);
    setShowProfile(false);
    setView("free");
    setShowOnboarding(true);
    showToast("تم تسجيل الخروج");
  };

  const firstName = user?.name?.trim().split(" ")[0] || "بطل";

  return (
    <>
      <canvas
        ref={confettiRef}
        className="fixed inset-0 z-[120] pointer-events-none"
        aria-hidden="true"
      />

      {/* Top Sticky Bar */}
      <header className="sticky top-0 z-30 w-full max-w-full flex flex-wrap items-center justify-between gap-2 px-3 sm:px-5 py-2.5 bg-[var(--panel)]/95 backdrop-blur-md border-b border-[var(--edge)] shadow-xs">
        <div className="flex items-center gap-2 min-w-0 flex-1 sm:flex-none">
          {view !== "free" && (
            <button
              type="button"
              onClick={() => setView(view === "pay" ? "paid" : "free")}
              className="w-9 h-9 rounded-xl bg-[var(--panel2)] border border-[var(--line)] grid place-items-center font-bold cursor-pointer shrink-0"
              aria-label="رجوع"
            >
              <ArrowRight className="w-[18px] h-[18px]" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate("home")}
            className="flex items-center gap-2 bg-transparent border-0 text-[var(--tx)] cursor-pointer p-0 text-start min-w-0"
          >
            <img
              src="/assets/restart-logo.jpeg"
              alt=""
              className="w-9 h-9 rounded-xl border border-[var(--edge)] object-cover shrink-0"
            />
            <b className="font-kom text-[15px] sm:text-[18px] truncate">Restart Baccalureate</b>
          </button>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap max-w-full">
          {user && (
            <button
              type="button"
              onClick={() => setShowProfile(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--panel2)] border border-[var(--line)] text-[13.5px] font-bold cursor-pointer"
            >
              <span className="w-6 h-6 rounded-full overflow-hidden bg-[var(--gold)] text-[#08182c] grid place-items-center font-kom text-[12px] shrink-0">
                {user.avatar ? (
                  <img src={user.avatar} alt="" className="w-full h-full object-cover" />
                ) : (
                  user.name.trim()[0] || "ط"
                )}
              </span>
              <span className="hidden sm:inline max-w-[90px] truncate">{firstName}</span>
            </button>
          )}

          {user && <WhatsAppFollowButton compact />}

          <PWAInstallButton compact />

          <button
            type="button"
            onClick={toggleTheme}
            className="w-9 h-9 rounded-xl bg-[var(--panel2)] border border-[var(--line)] grid place-items-center cursor-pointer"
            aria-label="تغيير المظهر"
          >
            {light ? <Moon className="w-[18px] h-[18px]" /> : <Sun className="w-[18px] h-[18px]" />}
          </button>

          <button
            type="button"
            onClick={() => {
              if (!user) {
                setShowOnboarding(true);
                return;
              }
              if (view === "app") {
                setView("paid");
              } else if (hasVipAccess) {
                if (!approvedOrders.some((o) => o.product === activePlan) && approvedOrders[0]) {
                  handlePlanChange(approvedOrders[0].product);
                }
                setView("app");
              } else {
                setView(view === "paid" ? "free" : "paid");
              }
            }}
            className="rb-btn rb-btn-pri text-[13px] sm:text-[14px] px-3 min-h-[38px]"
          >
            {hasVipAccess ? (
              view === "app" ? (
                <>
                  <ShoppingBag className="w-4 h-4" />
                  <span>الباقات</span>
                </>
              ) : (
                <>
                  <Crown className="w-4 h-4" />
                  <span>حسابي</span>
                </>
              )
            ) : view === "paid" ? (
              <>
                <BookOpen className="w-4 h-4" />
                <span>الخطة المجانية</span>
              </>
            ) : (
              <>
                <Crown className="w-4 h-4" />
                <span>النسخة الكاملة</span>
              </>
            )}
          </button>
        </div>
      </header>

      <main className="w-[min(1120px,calc(100%-clamp(20px,4vw,48px)))] mx-auto pt-4 sm:pt-5 pb-12">
        {/* VIEW 1: FREE PLAN */}
        {view === "free" && (
          <div className="space-y-5">
            {/* Hero */}
            <section className="rb-pnl p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex flex-wrap items-center gap-2 text-[13.5px] font-bold">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--panel2)] border border-[var(--line)]">
                    <BookOpen className="w-4 h-4 text-[var(--gold)]" />
                    <span>الخطة الأساسية · عربي · إنجليزي · تاريخ</span>
                  </span>
                  {!verifiedSession && user && (
                    <button
                      type="button"
                      onClick={() => setShowOnboarding(true)}
                      className="px-2.5 py-1 rounded-full bg-[#f2b63220] text-[var(--wait)] text-[12px] cursor-pointer border border-[#f2b63255]"
                    >
                      وضع محلي · اضغط لتفعيل المزامنة
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (user && user.parentName && user.parentRelation) {
                      setShowProfile(true);
                    } else {
                      setShowOnboarding(true);
                    }
                  }}
                  className="rb-btn rb-btn-gh min-h-[36px] text-[13px] px-3"
                >
                  {user && user.parentName && user.parentRelation ? (
                    <>
                      <Lock className="w-4 h-4 text-[var(--gold)]" />
                      <span>بياناتي / طلب تعديل</span>
                    </>
                  ) : (
                    <>
                      <PencilLine className="w-4 h-4 text-[var(--gold)]" />
                      <span>استكمال البيانات</span>
                    </>
                  )}
                </button>
              </div>

              <h1 className="font-kom text-[clamp(24px,4.5vw,34px)] leading-snug mb-1.5">
                أهلًا بيك يا {firstName}
              </h1>
              <p className="text-[var(--mut)] text-[15px]">
                من <b className="text-[var(--tx)]">١٥ ديسمبر لـ ١٥ يناير</b> — كل جدولك ومهامك
                اليومية قدامك مجانًا. علّم على اللي ذاكرته، أو جرّب النسخة الكاملة بالامتحانات!
              </p>

              <div className="flex flex-wrap gap-2.5 mt-4">
                <button
                  type="button"
                  onClick={() => {
                    if (!user) return setShowOnboarding(true);
                    if (
                      approvedOrders.length > 0 &&
                      !approvedOrders.some((o) => o.product === activePlan)
                    ) {
                      handlePlanChange(approvedOrders[0].product);
                    }
                    setView("app");
                  }}
                  className="rb-btn rb-btn-pri"
                >
                  {hasVipAccess ? (
                    <>
                      <Rocket className="w-4 h-4" />
                      <span>افتح اشتراكي</span>
                    </>
                  ) : (
                    <>
                      <Gift className="w-4 h-4" />
                      <span>جرّب أول يومين من الكامب مجانًا</span>
                    </>
                  )}
                </button>
                {hasVipAccess && (
                  <a
                    href={BACC_FILES_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => {
                      if (!user) {
                        e.preventDefault();
                        setShowOnboarding(true);
                      }
                    }}
                    className="rb-btn rb-btn-gh border-[var(--gold)] text-[var(--gold)] no-underline"
                  >
                    <FolderOpen className="w-4 h-4" />
                    <span>ملفات البكالوريا</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (!user) return setShowOnboarding(true);
                    setView("paid");
                  }}
                  className="rb-btn rb-btn-gh"
                >
                  <Crown className="w-4 h-4 text-[var(--gold)]" />
                  <span>الباقات المدفوعة</span>
                </button>
              </div>
            </section>

            {/* VIP Gold Promo Banner */}
            <div
              onClick={() => {
                if (!user) return setShowOnboarding(true);
                setView(hasVipAccess ? "app" : "paid");
              }}
              className="paidx-card"
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  if (!user) return setShowOnboarding(true);
                  setView(hasVipAccess ? "app" : "paid");
                }
              }}
            >
              <span className="px-rib inline-flex items-center gap-1.5">
                {hasVipAccess ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>اشتراكك مفعّل</span>
                  </>
                ) : (
                  <>
                    <Crown className="w-4 h-4" />
                    <span>النسخة الكاملة</span>
                  </>
                )}
              </span>
              <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="font-kom text-[21px] sm:text-[24px] text-white leading-tight">
                    {hasVipAccess
                      ? "ادخل على أيامك والامتحانات"
                      : "معسكر ٣٠ يوم كامل بالامتحانات"}
                  </h2>
                  <p className="text-white/80 text-[14.5px] mt-1">
                    جداول باسمك للطباعة، امتحان آخر كل يوم، وسجل أخطائي!
                  </p>
                </div>
                {!hasVipAccess && (
                  <div className="rb-price">
                    <b>{AR(PR.camp.p)}</b>
                    <small>جنيه بس</small>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-4">
                <div className="px-f-item">
                  <CalendarDays className="w-5 h-5 text-[#0e4568]" />
                  <span className="text-[13.5px] font-bold">خطة ٣٠ يوم منظمة يوم بيوم</span>
                </div>
                <div className="px-f-item">
                  <FileCheck2 className="w-5 h-5 text-[#0e4568]" />
                  <span className="text-[13.5px] font-bold">امتحان قصير بعد كل يوم</span>
                </div>
                <div className="px-f-item">
                  <Lightbulb className="w-5 h-5 text-[#0e4568]" />
                  <span className="text-[13.5px] font-bold">سجل أخطائي للمراجعة السريعة</span>
                </div>
                <div className="px-f-item">
                  <Printer className="w-5 h-5 text-[#0e4568]" />
                  <span className="text-[13.5px] font-bold">جدول A3 مطبوع باسمك (VIP)</span>
                </div>
              </div>
            </div>

            {/* Free Printable A3 Tables */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-kom text-[20px] sm:text-[22px] flex items-center gap-2">
                  <Printer className="w-5 h-5 text-[var(--gold)] shrink-0" />
                  <span>الجداول المجانية للطباعة (A3)</span>
                </h2>
                <span className="text-[12.5px] sm:text-[13px] text-[var(--mut)]">اضغط على الجدول للتكبير</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  { id: 1, title: "الجدول الأول (١٥ – ٣٠ ديسمبر)", src: freeTable1 },
                  { id: 2, title: "الجدول التاني (٣١ ديسمبر – ١٥ يناير)", src: freeTable2 },
                ].map((tbl) => (
                  <div key={tbl.id} className="rb-pnl p-3.5 space-y-3">
                    <b className="font-kom text-[16px] block">{tbl.title}</b>
                    {tbl.src ? (
                      <img
                        src={tbl.src}
                        alt={tbl.title}
                        onClick={() => setZoomImg(tbl.src)}
                        className="w-full rounded-xl border border-[var(--line)] cursor-zoom-in hover:opacity-95 transition-opacity"
                      />
                    ) : (
                      <div className="aspect-[3508/2480] rounded-xl bg-[var(--panel2)] grid place-items-center text-[var(--mut)] text-[14px]">
                        جارٍ تجهيز الجدول…
                      </div>
                    )}
                    <div className="flex gap-2">
                      <a
                        href={tbl.src || "#"}
                        download={`جدول-Restart-${tbl.id}.png`}
                        className="rb-btn rb-btn-pri flex-1 no-underline text-[14px]"
                      >
                        <Download className="w-4 h-4" />
                        <span>تحميل PNG</span>
                      </a>
                      {tbl.src && (
                        <button
                          type="button"
                          onClick={() => setZoomImg(tbl.src)}
                          className="rb-btn rb-btn-gh text-[14px]"
                        >
                          <ZoomIn className="w-4 h-4" />
                          <span>تكبير</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Free 32-day To-Do & Adhkar */}
            {user && (
              <section className="pt-2">
                <FreeTodoSection
                  azData={azData}
                  onUpdateAz={setAzData}
                  onToast={showToast}
                  onCelebrate={() => fireConfetti()}
                />
              </section>
            )}
          </div>
        )}

        {/* VIEW 2: PAID STOREFRONT */}
        {view === "paid" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h1 className="font-kom text-[28px] flex items-center gap-2">
                  <Crown className="w-7 h-7 text-[var(--gold)]" />
                  <span>الباقات المدفوعة</span>
                </h1>
                <p className="text-[var(--mut)] text-[14.5px]">
                  اختار المعسكر الكامل أو مادة واحدة — أو جرّب أول يومين مجانًا قبل الاشتراك
                </p>
              </div>
              <button
                type="button"
                onClick={() => setView("app")}
                className="rb-btn rb-btn-gh"
              >
                <Gift className="w-4 h-4 text-[var(--gold)]" />
                <span>جرّب أول يومين مجانًا</span>
              </button>
            </div>

            {/* Full Camp Offer */}
            {(() => {
              const campOrder = orders.find((o) => o.product === "camp");
              return (
                <div className="rb-pnl p-5 border-2 border-[var(--gold)]">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="inline-flex items-center gap-1 px-3 py-0.5 rounded-lg bg-[var(--gold)] text-[#08182c] font-kom text-[13px] mb-1.5">
                        <Star className="w-3.5 h-3.5" />
                        <span>الأوفر والأشمل</span>
                      </span>
                      <h2 className="font-kom text-[24px] flex items-center gap-2">
                        <Rocket className="w-5 h-5 text-[var(--gold)]" />
                        <span>{PR.camp.n}</span>
                      </h2>
                      <p className="text-[var(--mut)] text-[14.5px] mt-1">
                        يشمل العربي والإنجليزي والتاريخ + كل الامتحانات + جدول VIP باسمك.
                      </p>
                    </div>
                    <div className="rb-price">
                      <b>{AR(PR.camp.p)}</b>
                      <small>جنيه</small>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2">
                    {campOrder?.status === "approved" ? (
                      <button
                        type="button"
                        onClick={() => {
                          handlePlanChange("camp");
                          setView("app");
                        }}
                        className="rb-btn rb-btn-pri w-full sm:w-auto"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>مفعّل — افتح المعسكر</span>
                      </button>
                    ) : campOrder?.status === "pending" ? (
                      <span className="text-[var(--wait)] font-bold text-[14.5px] inline-flex items-center gap-1.5">
                        <Clock className="w-4 h-4" />
                        <span>طلبك قيد المراجعة ({campOrder.id})</span>
                      </span>
                    ) : (
                      <>
                        {campOrder?.status === "rejected" && (
                          <span className="text-[var(--bad)] text-[13.5px] font-bold inline-flex items-center gap-1.5">
                            <XCircle className="w-4 h-4" />
                            <span>الطلب السابق اترفض {campOrder.note ? `(${campOrder.note})` : ""}</span>
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleStartBuy("camp")}
                          className="rb-btn rb-btn-pri"
                        >
                          <CreditCard className="w-4 h-4" />
                          <span>اشترك في المعسكر الكامل</span>
                          <ArrowLeft className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Solo Subject Packages */}
            <h3 className="font-kom text-[20px] pt-2">📚 باقات المادة الواحدة</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {storeCards.map((sj) => {
                const info = PR[sj];
                const ord = orders.find((o) => o.product === sj);
                return (
                  <div key={sj} className="rb-pnl p-4 flex flex-col justify-between gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[28px] leading-none mb-1">{info.i}</div>
                        <b className="font-kom text-[19px] block">باقة {info.n}</b>
                        <small className="text-[var(--mut)] text-[13px]">
                          خطة {PKN[sj]} كاملة بالامتحانات
                        </small>
                      </div>
                      <div className="rb-price scale-90">
                        <b>{AR(info.p)}</b>
                        <small>جنيه</small>
                      </div>
                    </div>

                    {ord?.status === "approved" ? (
                      <button
                        type="button"
                        onClick={() => {
                          handlePlanChange(sj);
                          setView("app");
                        }}
                        className="rb-btn rb-btn-pri w-full text-[14px]"
                      >
                        ✅ مفعّل — ابدأ المذاكرة
                      </button>
                    ) : ord?.status === "pending" ? (
                      <div className="text-center p-2 rounded-xl bg-[#f2b63220] text-[var(--wait)] font-bold text-[13.5px]">
                        ⏳ قيد المراجعة ({ord.id})
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {ord?.status === "rejected" && (
                          <div className="flex items-center justify-between text-[12.5px] text-[var(--bad)] font-bold">
                            <span>❌ مرفوض {ord.note ? `— ${ord.note}` : ""}</span>
                            <a
                              href={waLink(`أهلًا، بخصوص طلب باقة ${info.n} رقم ${ord.id}`)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="underline text-[var(--gold)]"
                            >
                              واتساب
                            </a>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => handleStartBuy(sj)}
                          className="rb-btn rb-btn-gh w-full text-[14px]"
                        >
                          اشترك بـ {AR(info.p)} جنيه
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* VIEW 3: INSTAPAY CHECKOUT */}
        {view === "pay" && (
          <div className="max-w-[540px] mx-auto space-y-4">
            <div className="rb-pnl p-5">
              <h2 className="font-kom text-[24px] mb-1 flex items-center gap-2">
                <CreditCard className="w-6 h-6 text-[var(--gold)]" />
                <span>تأكيد الاشتراك عبر إنستا باي</span>
              </h2>
              <p className="text-[var(--mut)] text-[14px]">
                حوّل المبلغ ثم ارفع صورة الإيصال عشان يتفعللك الحساب فور المراجعة
              </p>

              <div className="mt-4 p-3.5 rounded-2xl bg-[var(--panel2)] border border-[var(--line)] flex items-center justify-between">
                <div>
                  <span className="text-[12.5px] text-[var(--mut)] block">الباقة المختارة</span>
                  <b className="font-kom text-[18px]">
                    {PR[buyProduct].n}
                  </b>
                </div>
                <b className="font-kom text-[24px] text-[var(--gold)]">
                  {AR(PR[buyProduct].p)} جنيه
                </b>
              </div>

              <div className="mt-3 p-3.5 rounded-2xl bg-[#3b1f6e33] border border-[#8b5cf666] flex items-center justify-between gap-2">
                <div>
                  <span className="text-[12.5px] text-[var(--mut)] block">حساب InstaPay</span>
                  <b dir="ltr" className="font-kom text-[20px] tracking-wider">
                    {WA_PHONE}
                  </b>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(WA_PHONE);
                    showToast("تم نسخ الرقم: " + WA_PHONE);
                  }}
                  className="rb-btn rb-btn-gh text-[13px] min-h-[38px]"
                >
                  <Copy className="w-4 h-4" />
                  <span>نسخ</span>
                </button>
              </div>

              <div className="mt-4 space-y-3">
                <input
                  ref={payFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handlePayImageFile(f);
                  }}
                />
                <div
                  onClick={() => payFileRef.current?.click()}
                  className="border-2 border-dashed border-[var(--edge)] rounded-2xl p-5 text-center cursor-pointer bg-[var(--panel2)] hover:border-[var(--gold)] transition-colors"
                >
                  {payImageData ? (
                    <img
                      src={payImageData}
                      alt="معاينة الإيصال"
                      className="max-h-56 mx-auto rounded-xl border border-[var(--line)]"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-1.5">
                      <Upload className="w-9 h-9 text-[var(--gold)]" />
                      <b className="font-kom text-[16px] block">اضغط لرفع صورة إيصال التحويل</b>
                      <small className="text-[12.5px] text-[var(--mut)]">
                        هيتم ضغط الصورة تلقائيًا لسرعة الإرسال
                      </small>
                    </div>
                  )}
                </div>

                <div>
                  <label className="text-[13.5px] font-bold mb-1 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-[var(--gold)]" />
                    <span>وقت التحويل (مثلًا: الساعة ٨:٣٠ مساءً)</span>
                  </label>
                  <input
                    className="rb-input"
                    placeholder="اكتب وقت وتاريخ التحويل"
                    value={payTime}
                    onChange={(e) => {
                      setPayTime(e.target.value);
                      setPayError("");
                    }}
                  />
                </div>

                {payError && (
                  <p className="text-[var(--bad)] text-[13.5px] font-bold" role="alert">
                    {payError}
                  </p>
                )}

                <button
                  type="button"
                  disabled={payBusy}
                  onClick={handleSubmitOrder}
                  className="rb-btn rb-btn-pri w-full"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{payBusy ? "جارٍ الإرسال…" : "إرسال الطلب للمراجعة"}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 4: STUDY APP (SUBSCRIBED & 2-DAY TRIAL) */}
        {view === "app" && user && (
          <StudyAppView
            user={user}
            orders={orders}
            activePlan={activePlan}
            progress={progress}
            mistakes={mistakes}
            examResults={examResults}
            activeExamRun={activeExamRun}
            onChangePlan={handlePlanChange}
            onSaveProgress={handleSaveProgress}
            onSaveMistakes={handleSaveMistakes}
            onSaveExamRun={handleSaveExamRun}
            onCompleteExam={handleCompleteExam}
            onOpenStore={() => setView("paid")}
            onBackFree={() => setView("free")}
            onToast={showToast}
            onConfetti={fireConfetti}
          />
        )}
      </main>

      {/* Onboarding Modal */}
      {showOnboarding && (
        <OnboardingModal
          initialProfile={user}
          canClose={Boolean(user)}
          onClose={() => setShowOnboarding(false)}
          onComplete={async (profile, verified) => {
            setUser(profile);
            storage.set("c15v2_user", profile);
            setVerifiedSession(verified);
            setShowOnboarding(false);
            if (verified) {
              await syncOrders();
              await hydrateSnapshots(activePlan);
              showToast(`أهلًا بيك يا ${profile.name.split(" ")[0]}! تم تأكيد حسابك ✓`);
            }
          }}
          onToast={showToast}
        />
      )}

      {/* Profile Modal */}
      {showProfile && user && (
        <ProfileModal
          user={user}
          orders={orders}
          verifiedSession={verifiedSession}
          onClose={() => setShowProfile(false)}
          onOpenVerify={() => {
            setShowProfile(false);
            setShowOnboarding(true);
          }}
          onAvatarUpdated={(avatar) => {
            const next = { ...user, avatar };
            setUser(next);
            storage.set("c15v2_user", next);
          }}
          onProfileRefreshed={(freshProfile) => {
            const merged = {
              ...freshProfile,
              ...(user.avatar && !freshProfile.avatar ? { avatar: user.avatar } : {}),
            };
            setUser(merged);
            storage.set("c15v2_user", merged);
          }}
          onLogout={handleLogout}
          onToast={showToast}
        />
      )}

      {/* Zoom Image Modal */}
      {zoomImg && (
        <div
          onClick={() => setZoomImg(null)}
          className="fixed inset-0 z-[110] bg-[#000d] p-4 grid place-items-center cursor-zoom-out"
        >
          <img
            src={zoomImg}
            alt="معاينة الجدول"
            className="max-w-full max-h-[90vh] rounded-2xl shadow-2xl"
          />
        </div>
      )}

      {/* Order Confirmation Modal */}
      {confirmedOrderRef && (
        <div className="fixed inset-0 z-[110] bg-[#0009] backdrop-blur-xs p-4 grid place-items-center">
          <div className="rb-pnl w-[min(420px,100%)] p-5 text-center space-y-3">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--ok)]/15 border border-[var(--ok)] grid place-items-center text-[var(--ok)]">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h3 className="font-kom text-[24px]">تم استلام طلبك بنجاح!</h3>
            <p className="text-[14.5px] text-[var(--mut)]">
              رقم الطلب المرجعي:{" "}
              <b dir="ltr" className="text-[var(--gold)]">
                {confirmedOrderRef}
              </b>
              <br />
              هيتم مراجعة التحويل وتفعيل اشتراكك في أسرع وقت.
            </p>
            <button
              type="button"
              onClick={() => {
                setConfirmedOrderRef(null);
                setView("paid");
              }}
              className="rb-btn rb-btn-pri w-full"
            >
              حاضر
            </button>
          </div>
        </div>
      )}

      {/* Subscription Activated Celebration Modal ("مبروك عليك") */}
      {activatedCelebration && (
        <div
          className="fixed inset-0 z-[115] bg-[#000a] backdrop-blur-xs p-4 grid place-items-center"
          role="dialog"
          aria-modal="true"
          aria-label="مبروك عليك تفعيل الاشتراك"
        >
          <div className="rb-pnl w-[min(450px,100%)] p-6 text-center space-y-3 border-2 border-[var(--gold)]">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-[var(--gold)]/20 border border-[var(--gold)] grid place-items-center text-[var(--gold)]">
              <PartyPopper className="w-9 h-9" />
            </div>
            <h3 className="font-kom text-[28px] text-[var(--gold)] leading-snug">
              مبروك عليك يا {firstName}!
            </h3>
            <p className="text-[15px] text-[var(--tx)] leading-relaxed">
              تم تفعيل اشتراكك في <b>{PR[activatedCelebration.product]?.n || activatedCelebration.product}</b> بنجاح!
              <br />
              أصبح الآن بإمكانك فتح كل الأيام والامتحانات وخانة <b>ملفات البكالوريا</b>.
            </p>
            <div className="grid gap-2 pt-2">
              <a
                href={BACC_FILES_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  const prod = activatedCelebration.product;
                  setActivatedCelebration(null);
                  if (PR[prod]) handlePlanChange(prod);
                  setView("app");
                }}
                className="rb-btn rb-btn-pri w-full no-underline"
              >
                <FolderOpen className="w-4 h-4" />
                <span>افتح ملفات البكالوريا</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  const prod = activatedCelebration.product;
                  setActivatedCelebration(null);
                  if (PR[prod]) handlePlanChange(prod);
                  setView("app");
                }}
                className="rb-btn rb-btn-gh w-full"
              >
                <Rocket className="w-4 h-4 text-[var(--gold)]" />
                <span>ابدأ المذاكرة الآن</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          className="fixed top-20 left-1/2 -translate-x-1/2 z-[125] px-4 py-2.5 rounded-2xl bg-[var(--gold)] text-[#08182c] font-kom text-[15px] shadow-xl max-w-[90vw] text-center"
        >
          {toastMsg}
        </div>
      )}
    </>
  );
};
