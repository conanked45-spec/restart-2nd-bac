import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Ban,
  CalendarCheck,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  FilePenLine,
  GraduationCap,
  ListChecks,
  LogIn,
  LogOut,
  MessageCircle,
  Moon,
  Phone,
  ShieldCheck,
  Sun,
  User,
  UserCheck,
  Users,
  XCircle,
} from "lucide-react";
import { useTheme } from "../context/ThemeContext.tsx";
import { PWAInstallButton } from "../components/PWAInstallButton.tsx";
import type { AppSection } from "../components/SiteNav.tsx";
import { WhatsAppFollowButton } from "../components/WhatsAppFollowButton.tsx";
import type { ParentRelation } from "../data/curriculumData.ts";
import { apiGet, apiPost } from "../utils/api.ts";
import { AR, formatDateAr } from "../utils/format.ts";

interface ParentPageProps {
  onNavigate: (section: AppSection) => void;
}

interface ChildPlanReport {
  plan: string;
  completedDays: number;
  completedTasks: number;
  mistakeCount: number;
  examCount: number;
  averageScore: number | null;
  updatedAt: number | null;
}

interface ChildOrder {
  id: string;
  product: string;
  status: "approved" | "pending" | "rejected";
  note?: string;
  created: number;
  activatedAt: number | null;
}

interface ChildRecord {
  id: string;
  name: string;
  phone: string;
  parentName?: string;
  parentRelation?: ParentRelation | "";
  track: string;
  spec: string;
  joined: number;
  banned?: boolean;
  bannedReason?: string;
  plans: ChildPlanReport[];
  orders: ChildOrder[];
}

interface ParentEditRequest {
  id: string;
  studentId: string;
  currentName: string;
  currentPhone: string;
  currentParentName: string;
  currentParentRelation: ParentRelation | "";
  currentParentPhone: string;
  requestedName: string;
  requestedPhone: string;
  requestedParentName: string;
  requestedParentRelation: ParentRelation;
  requestedParentPhone: string;
  reason: string;
  adminStatus: "pending" | "approved" | "rejected";
  parentStatus: "pending" | "approved" | "rejected";
  status: "pending" | "approved" | "rejected";
  createdAt: number;
}

const PLAN_LABELS: Record<string, string> = {
  camp: "المعسكر الكامل",
  ar: "العربي",
  en: "الإنجليزي",
  hi: "التاريخ",
};

const STATUS_LABELS: Record<string, string> = {
  approved: "مفعّل",
  pending: "قيد المراجعة",
  rejected: "مرفوض",
};

const RELATION_LABELS: Record<string, string> = {
  father: "الأب",
  mother: "الأم",
};

const EDIT_STATUS_TEXT: Record<string, string> = {
  pending: "بانتظار الموافقة",
  approved: "تمت الموافقة",
  rejected: "مرفوض",
};

function EditStatusIcon({ status }: { status: string }) {
  if (status === "approved") return <CheckCircle2 className="w-4 h-4 text-[var(--ok)] shrink-0" />;
  if (status === "rejected") return <XCircle className="w-4 h-4 text-[var(--bad)] shrink-0" />;
  return <Clock className="w-4 h-4 text-[var(--wait)] shrink-0" />;
}

function canRequestCancellation(order: ChildOrder): boolean {
  const activatedAt = Number(order.activatedAt);
  return (
    order.status === "approved" &&
    activatedAt > 0 &&
    Date.now() >= activatedAt &&
    Date.now() - activatedAt <= 7 * 24 * 60 * 60 * 1000
  );
}

export const ParentPage: React.FC<ParentPageProps> = ({ onNavigate }) => {
  const { light, toggleTheme } = useTheme();
  const [name, setName] = useState("");
  const [parentNameInput, setParentNameInput] = useState("");
  const [parentRelationInput, setParentRelationInput] = useState<ParentRelation | "">("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);
  const [parentName, setParentName] = useState("");
  const [parentRelation, setParentRelation] = useState<string>("");
  const [children, setChildren] = useState<ChildRecord[]>([]);
  const [editRequests, setEditRequests] = useState<ParentEditRequest[]>([]);
  const [decidingEditId, setDecidingEditId] = useState<string | null>(null);
  const [cancelingId, setCancelingId] = useState<string | null>(null);
  const [cancelWhatsappUrl, setCancelWhatsappUrl] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    try {
      const data = await apiGet<{
        parent?: { name: string; relation?: string };
        children?: ChildRecord[];
        editRequests?: ParentEditRequest[];
      }>("/api/parent/dashboard");
      if (!data.ok) {
        setLoggedIn(false);
        if (data.status === 404 || data.err === "server") {
          setError("لوحة ولي الأمر تتطلب اتصالًا بخادم المنصة ولا تعمل في الاستضافة الثابتة فقط.");
        }
        return false;
      }
      setParentName(data.parent?.name || "");
      setParentRelation(data.parent?.relation || "");
      setChildren(Array.isArray(data.children) ? data.children : []);
      setEditRequests(Array.isArray(data.editRequests) ? data.editRequests : []);
      setLoggedIn(true);
      return true;
    } catch {
      setLoggedIn(false);
      setError("تعذر الاتصال بالخادم. حاول تحديث الصفحة.");
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (name.trim().length < 2) {
      setError("اكتب اسم ابنك أو ابنتك أولًا.");
      return;
    }
    if (parentNameInput.trim().length < 2) {
      setError("اكتب اسم ولي الأمر (حرفان على الأقل).");
      return;
    }
    if (parentRelationInput !== "father" && parentRelationInput !== "mother") {
      setError("اختار صلة القرابة بالطالب (الأب أو الأم).");
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiPost<{ reason?: string }>("/api/parent/login", {
        phone: phone.trim(),
        childName: name.trim(),
        parentName: parentNameInput.trim(),
        parentRelation: parentRelationInput,
      });
      if (!data.ok) {
        if (data.status === 404 || data.err === "server") {
          setError("لوحة ولي الأمر تتطلب اتصالًا بخادم المنصة ولا تعمل في الاستضافة الثابتة فقط.");
          return;
        }
        const msg =
          data.err === "banned"
            ? `تم حظر هذا الحساب من المنصة${data.reason ? `: ${String(data.reason)}` : "."}`
            : data.err === "not_linked"
              ? "البيانات لا تطابق حساب الطالب المسجل (تأكد من اسم الطالب، اسم ولي الأمر، صلة القرابة، ورقم الهاتف)."
              : data.err === "login"
                ? "أدخل اسم الطالب واسم ولي الأمر وصلة القرابة ورقمًا مصريًا صحيحًا مكوّنًا من 11 رقمًا."
                : "تعذر تسجيل الدخول. حاول مرة أخرى.";
        setError(msg);
        return;
      }
      const ok = await loadDashboard();
      if (!ok) {
        setError("تعذر تحميل لوحة المتابعة، حاول تسجيل الدخول مرة أخرى.");
      }
    } catch {
      setError("تعذر الاتصال بخادم المنصة. تأكد من اتصال الإنترنت وأن الخادم يعمل.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setError("");
    try {
      await apiPost("/api/auth/logout", {});
      setLoggedIn(false);
      setChildren([]);
      setEditRequests([]);
      setCancelWhatsappUrl(null);
    } catch {
      setError("تعذر تسجيل الخروج من الخادم. أعد المحاولة.");
    }
  };

  const handleEditDecision = async (id: string, status: "approved" | "rejected") => {
    setError("");
    setDecidingEditId(id);
    try {
      const res = await apiPost("/api/parent/profile-edit-decide", { id, status });
      if (!res.ok) {
        setError(
          res.err === "phone_exists"
            ? "تعذر تنفيذ التعديل لأن رقم هاتف الطالب المطلوب مستخدم في حساب آخر."
            : "تعذر تسجيل قرارك على طلب التعديل. حاول مرة أخرى.",
        );
        return;
      }
      await loadDashboard();
    } catch {
      setError("تعذر الاتصال بالخادم.");
    } finally {
      setDecidingEditId(null);
    }
  };

  const handleCancelRequest = async (childId: string, orderId: string) => {
    setError("");
    setCancelWhatsappUrl(null);
    setCancelingId(orderId);
    try {
      const result = await apiPost<{ whatsapp?: string }>("/api/parent/cancel-request", {
        childId,
        orderId,
      });
      if (!result.ok || !result.whatsapp) {
        setError("انتهت مهلة الطلب أو تعذر التحقق منه. تواصل مع الدعم للمساعدة.");
        return;
      }
      setCancelWhatsappUrl(result.whatsapp);
    } catch {
      setError("تعذر إرسال طلب الإلغاء، حاول مرة أخرى.");
    } finally {
      setCancelingId(null);
    }
  };

  return (
    <main className="w-[min(1140px,calc(100%-clamp(20px,4vw,48px)))] mx-auto pt-4 sm:pt-6 pb-16">
      <header className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 mb-5 sm:mb-7 w-full min-w-0">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 max-w-full">
          <div
            className="w-12 h-12 sm:w-16 sm:h-16 rounded-[14px] sm:rounded-[18px] bg-[var(--panel)] border border-[var(--edge)] grid place-items-center overflow-hidden shadow-[var(--shadow)] shrink-0"
            aria-hidden="true"
          >
            <img src="/assets/restart-logo.jpeg" alt="" className="w-full h-full object-cover" />
          </div>
          <div className="min-w-0">
            <strong className="block text-[16px] sm:text-[18px] leading-snug truncate">Restart Baccalureate</strong>
            <small className="text-[var(--mut)] flex items-center gap-1.5 text-[12px] sm:text-[13px]">
              <Users className="w-3.5 h-3.5 text-[var(--gold)] shrink-0" />
              <span className="truncate">لوحة متابعة ولي الأمر</span>
            </small>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap max-w-full">
          {loggedIn && <WhatsAppFollowButton compact />}
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={() => onNavigate("student")}
            className="rb-btn rb-btn-gh"
          >
            <GraduationCap className="w-[18px] h-[18px]" />
            <span>واجهة الطلاب</span>
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="تغيير المظهر"
            className="rb-btn rb-btn-gh px-3"
          >
            {light ? <Moon className="w-[18px] h-[18px]" /> : <Sun className="w-[18px] h-[18px]" />}
          </button>
          {loggedIn && (
            <button type="button" onClick={handleLogout} className="rb-btn rb-btn-gh">
              <LogOut className="w-[18px] h-[18px]" />
              <span>تسجيل الخروج</span>
            </button>
          )}
        </div>
      </header>

      {loading ? (
        <div className="rb-pnl p-8 text-center text-[var(--mut)] flex flex-col items-center gap-2">
          <Clock className="w-7 h-7 text-[var(--gold)]" />
          <span>جارٍ التحقق من الجلسة...</span>
        </div>
      ) : !loggedIn ? (
        <section className="rb-pnl max-w-[500px] mx-auto my-6 p-6 sm:p-7">
          <div className="w-12 h-12 rounded-[14px] bg-[#f2b6321f] border border-[#f2b63255] grid place-items-center text-[var(--gold)] mb-3">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h1 className="text-[24px] font-bold mb-2">متابعة مستوى ابنك أو ابنتك</h1>
          <p className="text-[var(--mut)] text-[14px] mb-5">
            ادخل باسم ابنك أو ابنتك واسمك وصلة قرابتك بالطالب ورقم واتساب ولي الأمر المسجل.
          </p>

          <form onSubmit={handleLogin} className="space-y-4">
            <div className="grid gap-1.5">
              <label htmlFor="parent-child-name" className="text-[14px] font-bold flex items-center gap-1.5">
                <GraduationCap className="w-4 h-4 text-[var(--gold)]" />
                <span>اسم الطالب (الابن أو الابنة)</span>
              </label>
              <input
                id="parent-child-name"
                className="rb-input"
                maxLength={60}
                autoComplete="off"
                placeholder="اكتب اسم الطالب المسجل"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="grid gap-1.5">
              <label htmlFor="parent-own-name" className="text-[14px] font-bold flex items-center gap-1.5">
                <User className="w-4 h-4 text-[var(--gold)]" />
                <span>اسم ولي الأمر</span>
              </label>
              <input
                id="parent-own-name"
                className="rb-input"
                maxLength={60}
                autoComplete="name"
                placeholder="اكتب اسمك الكامل"
                required
                value={parentNameInput}
                onChange={(e) => setParentNameInput(e.target.value)}
              />
            </div>

            <div className="grid gap-1.5">
              <span className="text-[14px] font-bold flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[var(--gold)]" />
                <span>صلة القرابة بالطالب</span>
              </span>
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="صلة القرابة">
                <button
                  type="button"
                  aria-pressed={parentRelationInput === "father"}
                  onClick={() => setParentRelationInput("father")}
                  className={`rb-btn ${parentRelationInput === "father" ? "rb-btn-pri" : "rb-btn-gh"}`}
                >
                  <UserCheck className="w-4 h-4" />
                  <span>الأب</span>
                </button>
                <button
                  type="button"
                  aria-pressed={parentRelationInput === "mother"}
                  onClick={() => setParentRelationInput("mother")}
                  className={`rb-btn ${parentRelationInput === "mother" ? "rb-btn-pri" : "rb-btn-gh"}`}
                >
                  <UserCheck className="w-4 h-4" />
                  <span>الأم</span>
                </button>
              </div>
            </div>

            <div className="grid gap-1.5">
              <label htmlFor="parent-phone" className="text-[14px] font-bold flex items-center gap-1.5">
                <Phone className="w-4 h-4 text-[var(--gold)]" />
                <span>رقم واتساب ولي الأمر</span>
              </label>
              <input
                id="parent-phone"
                className="rb-input text-left"
                type="tel"
                inputMode="tel"
                dir="ltr"
                autoComplete="tel"
                placeholder="01xxxxxxxxx"
                maxLength={20}
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>

            <button type="submit" disabled={submitting} className="rb-btn rb-btn-pri w-full">
              <LogIn className="w-[18px] h-[18px]" />
              <span>{submitting ? "جارٍ الدخول..." : "دخول لوحة المتابعة"}</span>
            </button>
          </form>

          {error && (
            <p className="text-[var(--bad)] text-[14px] mt-3 flex items-center gap-1.5" role="status" aria-live="polite">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </p>
          )}
          <p className="text-[var(--mut)] text-[13px] mt-3 flex items-start gap-1.5">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[var(--ok)]" />
            <span>يظهر التقدم فقط عند تطابق اسم الطالب واسم ولي الأمر وصلة القرابة ورقم الهاتف مع البيانات المسجلة.</span>
          </p>
        </section>
      ) : (
        <section>
          <div className="pb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-[25px] font-bold mb-1 flex items-center gap-2">
                <UserCheck className="w-6 h-6 text-[var(--gold)]" />
                <span>
                  أهلًا {parentName}
                  {parentRelation ? ` (${RELATION_LABELS[parentRelation] || parentRelation})` : ""}
                </span>
              </h1>
              <p className="text-[var(--mut)] text-[14px] m-0">
                تقارير التقدم والاشتراكات وطلبات تعديل البيانات المرتبطة برقم هاتفك.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[var(--ok)]">
              <Users className="w-4 h-4" />
              <span className="tabular">{AR(children.length)} طالب مرتبط</span>
            </span>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-[14px] border border-[var(--bad)] bg-[#ff8f9d18] text-[var(--bad)] text-[14px] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {cancelWhatsappUrl && (
            <div className="mb-4 p-4 rounded-[16px] border border-[var(--edge)] bg-[var(--panel)] flex flex-wrap items-center justify-between gap-3">
              <span className="text-[14px] flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-[#25d366]" />
                <span>تم تسجيل طلب الإلغاء، أرسل الرسالة عبر واتساب لإتمام المراجعة:</span>
              </span>
              <a
                href={cancelWhatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rb-btn bg-[#25d366] text-white border-0"
              >
                <ExternalLink className="w-4 h-4" />
                <span>فتح واتساب لإرسال الطلب</span>
              </a>
            </div>
          )}

          {/* Dual-approval Profile Edit Requests */}
          {editRequests.length > 0 && (
            <section className="rb-pnl p-5 mb-5 space-y-3">
              <div>
                <h2 className="text-[19px] font-bold m-0 flex items-center gap-2">
                  <FilePenLine className="w-5 h-5 text-[var(--gold)]" />
                  <span>طلبات تعديل بيانات الطالب</span>
                </h2>
                <p className="text-[var(--mut)] text-[13px] mt-1 mb-0">
                  لا يتم تطبيق أي تعديل على بيانات الطالب إلا بعد موافقتك وموافقة إدارة المنصة معًا.
                </p>
              </div>
              <div className="grid gap-3">
                {editRequests.map((reqItem) => (
                  <article
                    key={reqItem.id}
                    className="bg-[var(--panel2)] border border-[var(--line)] rounded-[14px] p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <b className="flex items-center gap-1.5">
                        <FilePenLine className="w-4 h-4 text-[var(--gold)]" />
                        <span>طلب تعديل #{reqItem.id}</span>
                      </b>
                      <span className="text-[13px] font-bold inline-flex items-center gap-1">
                        <EditStatusIcon status={reqItem.status} />
                        <span>{EDIT_STATUS_TEXT[reqItem.status] || reqItem.status}</span>
                      </span>
                    </div>
                    <div className="text-[13.5px] text-[var(--mut)] space-y-1">
                      <div>
                        الحالي: <b>{reqItem.currentName}</b> (<span dir="ltr">{reqItem.currentPhone}</span>) · ولي الأمر:{" "}
                        <b>{reqItem.currentParentName}</b> ({RELATION_LABELS[reqItem.currentParentRelation] || "—"})
                      </div>
                      <div className="text-[var(--tx)]">
                        المطلوب: <b>{reqItem.requestedName}</b> (<span dir="ltr">{reqItem.requestedPhone}</span>) · ولي الأمر:{" "}
                        <b>{reqItem.requestedParentName}</b> ({RELATION_LABELS[reqItem.requestedParentRelation]}) · هاتف ولي الأمر:{" "}
                        <span dir="ltr">{reqItem.requestedParentPhone}</span>
                      </div>
                      {reqItem.reason && <div>السبب: {reqItem.reason}</div>}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="inline-flex items-center gap-1">
                          موافقة الإدارة: <EditStatusIcon status={reqItem.adminStatus} />
                          <b>{EDIT_STATUS_TEXT[reqItem.adminStatus]}</b>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          موافقتك: <EditStatusIcon status={reqItem.parentStatus} />
                          <b>{EDIT_STATUS_TEXT[reqItem.parentStatus]}</b>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDateAr(reqItem.createdAt)}</span>
                      </div>
                    </div>

                    {reqItem.status === "pending" && reqItem.parentStatus === "pending" && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          disabled={decidingEditId === reqItem.id}
                          onClick={() => handleEditDecision(reqItem.id, "approved")}
                          className="rb-btn bg-[#174d3e] text-[#d7ffec] border-0 text-[13px] px-4"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>موافقة ولي الأمر</span>
                        </button>
                        <button
                          type="button"
                          disabled={decidingEditId === reqItem.id}
                          onClick={() => handleEditDecision(reqItem.id, "rejected")}
                          className="rb-btn bg-[#5b252b] text-[#ffd9d9] border-0 text-[13px] px-4"
                        >
                          <XCircle className="w-4 h-4" />
                          <span>رفض التعديل</span>
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </section>
          )}

          <div className="grid gap-4">
            {children.length === 0 ? (
              <div className="rb-pnl p-9 text-center text-[var(--mut)] flex flex-col items-center gap-2">
                <Users className="w-10 h-10 text-[var(--gold)]" />
                <h2 className="text-[20px] font-bold text-[var(--tx)] m-0">لا يوجد طالب مرتبط بهذا الرقم حتى الآن</h2>
                <p className="m-0">تأكد أن هذا الرقم هو نفسه المسجل كرقم ولي الأمر في حساب الطالب.</p>
              </div>
            ) : (
              children.map((child) => (
                <article key={child.id} className="rb-pnl p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[var(--line)]">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-[13px] bg-[var(--panel2)] border border-[var(--edge)] grid place-items-center text-[var(--gold)] shrink-0">
                        <GraduationCap className="w-6 h-6" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-[19px] sm:text-[21px] font-bold m-0 break-words">{child.name}</h2>
                        <p className="text-[var(--mut)] text-[13.5px] sm:text-[14px] mt-0.5 mb-0 flex flex-wrap items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5 shrink-0" />
                          <span>رقم الطالب:</span>
                          <span dir="ltr">{child.phone}</span>
                        </p>
                        {child.banned && (
                          <p className="text-[var(--bad)] text-[13px] font-bold mt-1 mb-0 flex items-center gap-1">
                            <Ban className="w-4 h-4" />
                            <span>حساب الطالب محظور{child.bannedReason ? `: ${child.bannedReason}` : ""}</span>
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f2b63220] border border-[#f2b63266] text-[var(--gold)] px-3 py-1 text-[13px] font-bold whitespace-nowrap">
                      <ShieldCheck className="w-4 h-4" />
                      <span>متابعة فقط</span>
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
                    {child.plans.length === 0 ? (
                      <div className="bg-[var(--panel2)] border border-[var(--line)] rounded-[16px] p-4">
                        <h3 className="text-[17px] font-bold mb-2 flex items-center gap-2">
                          <Award className="w-4 h-4 text-[var(--gold)]" />
                          <span>التقارير</span>
                        </h3>
                        <p className="text-[var(--mut)] text-[14px] m-0">لم تتم مزامنة تقدم الطالب بعد.</p>
                      </div>
                    ) : (
                      child.plans.map((plan) => (
                        <div
                          key={plan.plan}
                          className="bg-[var(--panel2)] border border-[var(--line)] rounded-[16px] p-4"
                        >
                          <h3 className="text-[17px] font-bold mb-2.5 flex items-center gap-2">
                            <Award className="w-4 h-4 text-[var(--gold)]" />
                            <span>{PLAN_LABELS[plan.plan] || plan.plan}</span>
                          </h3>
                          <div className="grid grid-cols-2 gap-2">
                            <div className="bg-[var(--panel)] border border-[var(--line)] rounded-[11px] p-2.5">
                              <div className="flex items-center justify-between gap-1">
                                <b className="text-[20px] leading-tight tabular">{AR(plan.completedDays || 0)}</b>
                                <CalendarCheck className="w-4 h-4 text-[var(--ok)]" />
                              </div>
                              <small className="text-[var(--mut)]">أيام مكتملة</small>
                            </div>
                            <div className="bg-[var(--panel)] border border-[var(--line)] rounded-[11px] p-2.5">
                              <div className="flex items-center justify-between gap-1">
                                <b className="text-[20px] leading-tight tabular">{AR(plan.completedTasks || 0)}</b>
                                <ListChecks className="w-4 h-4 text-[var(--gold)]" />
                              </div>
                              <small className="text-[var(--mut)]">مهام منجزة</small>
                            </div>
                            <div className="bg-[var(--panel)] border border-[var(--line)] rounded-[11px] p-2.5">
                              <div className="flex items-center justify-between gap-1">
                                <b className="text-[20px] leading-tight tabular">{AR(plan.mistakeCount || 0)}</b>
                                <AlertCircle className="w-4 h-4 text-[var(--bad)]" />
                              </div>
                              <small className="text-[var(--mut)]">أخطاء مسجلة</small>
                            </div>
                            <div className="bg-[var(--panel)] border border-[var(--line)] rounded-[11px] p-2.5">
                              <div className="flex items-center justify-between gap-1">
                                <b className="text-[20px] leading-tight tabular">
                                  {plan.averageScore == null ? "—" : `${AR(plan.averageScore)}%`}
                                </b>
                                <Award className="w-4 h-4 text-[var(--gold)]" />
                              </div>
                              <small className="text-[var(--mut)]">
                                متوسط الامتحانات · {AR(plan.examCount || 0)}
                              </small>
                            </div>
                          </div>
                        </div>
                      ))
                    )}

                    <section className="bg-[var(--panel2)] border border-[var(--line)] rounded-[16px] p-4">
                      <h3 className="text-[17px] font-bold mb-2.5 flex items-center gap-2">
                        <CreditCard className="w-4 h-4 text-[var(--gold)]" />
                        <span>الاشتراكات</span>
                      </h3>
                      {child.orders.length === 0 ? (
                        <p className="text-[var(--mut)] text-[14px] m-0">لا توجد اشتراكات.</p>
                      ) : (
                        <div className="grid gap-2.5">
                          {child.orders.map((order) => (
                            <div
                              key={order.id}
                              className="bg-[var(--panel)] border border-[var(--line)] rounded-[13px] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <b className="block break-words">{PLAN_LABELS[order.product] || order.product}</b>
                                <small className="text-[var(--mut)] block break-words">
                                  رقم الطلب: {order.id} ·{" "}
                                  {order.activatedAt
                                    ? `تاريخ التفعيل: ${new Date(order.activatedAt).toLocaleDateString("ar-EG")}`
                                    : `تاريخ الطلب: ${new Date(order.created).toLocaleDateString("ar-EG")}`}
                                </small>
                                <div
                                  className={`text-[13px] font-bold mt-1 inline-flex items-center gap-1 ${
                                    order.status === "approved"
                                      ? "text-[var(--ok)]"
                                      : order.status === "pending"
                                        ? "text-[var(--wait)]"
                                        : "text-[var(--bad)]"
                                  }`}
                                >
                                  <EditStatusIcon status={order.status} />
                                  <span>{STATUS_LABELS[order.status] || "غير معروف"}</span>
                                </div>
                              </div>

                              {canRequestCancellation(order) && (
                                <button
                                  type="button"
                                  disabled={cancelingId === order.id}
                                  onClick={() => handleCancelRequest(child.id, order.id)}
                                  className="rb-btn bg-[#ff8f9d22] text-[var(--bad)] border border-[#ff8f9d66] text-[13px] px-3 py-2"
                                >
                                  <MessageCircle className="w-4 h-4" />
                                  <span>{cancelingId === order.id ? "جارٍ التجهيز..." : "طلب الإلغاء عبر واتساب"}</span>
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </div>
                </article>
              ))
            )}
          </div>

          <p className="text-[var(--mut)] text-[13px] mt-4 flex items-start gap-1.5">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[var(--ok)]" />
            <span>طلب إلغاء الاشتراك لا ينفّذ الإلغاء؛ يُرسل طلبًا عبر واتساب فقط، ويتيحه النظام خلال ٧ أيام من تفعيل الاشتراك.</span>
          </p>
        </section>
      )}
    </main>
  );
};
