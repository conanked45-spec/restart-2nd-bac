import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  OrderRecord,
  ParentRelation,
  PR,
  StudentProfile,
} from "../../data/curriculumData.ts";
import { apiGet, apiPost } from "../../utils/api.ts";
import { formatDateAr, phoneKey, profilePhotoData } from "../../utils/format.ts";

export interface ProfileEditRequestItem {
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
  adminDecidedBy?: string;
  parentStatus: "pending" | "approved" | "rejected";
  parentDecidedBy?: string;
  status: "pending" | "approved" | "rejected";
  note?: string;
  createdAt: number;
  appliedAt?: number;
}

const RELATION_LABEL: Record<string, string> = {
  father: "الأب",
  mother: "الأم",
};

const EDIT_STATUS_LABEL: Record<string, string> = {
  pending: "⏳ بانتظار الموافقة",
  approved: "✅ موافقة",
  rejected: "❌ مرفوض",
};

interface OnboardingModalProps {
  initialProfile: StudentProfile | null;
  canClose: boolean;
  onClose: () => void;
  onComplete: (profile: StudentProfile, verifiedOnServer: boolean) => Promise<void>;
  onToast: (msg: string) => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  initialProfile,
  canClose,
  onClose,
  onComplete,
  onToast,
}) => {
  const [name, setName] = useState(initialProfile?.name || "");
  const [phone, setPhone] = useState(initialProfile?.phone || "");
  const [parentName, setParentName] = useState(initialProfile?.parentName || "");
  const [parentRelation, setParentRelation] = useState<ParentRelation | "">(
    initialProfile?.parentRelation || "",
  );
  const [parentPhone, setParentPhone] = useState(initialProfile?.parentPhone || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [serverOffline, setServerOffline] = useState(false);

  useEffect(() => {
    let active = true;
    apiGet("/api/ping")
      .then((res) => {
        if (!active) return;
        if (!res.ok && (res.status === 404 || res.err === "server")) {
          setServerOffline(true);
        }
      })
      .catch(() => {
        if (active) setServerOffline(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const buildProfilePayload = (): StudentProfile => ({
    name: name.trim(),
    phone: phoneKey(phone),
    parentName: parentName.trim(),
    parentRelation: parentRelation as ParentRelation,
    parentPhone: phoneKey(parentPhone),
    joined: initialProfile?.joined || Date.now(),
    ...(initialProfile?.avatar ? { avatar: initialProfile.avatar } : {}),
  });

  const completeDirectLogin = async () => {
    setError("");
    setBusy(true);
    setServerOffline(false);
    try {
      const profilePayload = buildProfilePayload();
      const res = await apiPost<{ profile?: StudentProfile; reason?: string }>(
        "/api/auth/direct-login",
        {
          role: "student",
          profile: profilePayload,
        },
      );
      if (!res.ok || !res.profile) {
        if (res.status === 404 || res.err === "server") {
          setServerOffline(true);
          setError("الوضع السحابي غير متاح حاليًا — يمكنك المتابعة محليًا على هذا الجهاز.");
        } else if (res.err === "banned") {
          setError(
            `تم حظر هذا الحساب من المنصة${res.reason ? `: ${String(res.reason)}` : "."}`,
          );
        } else if (res.err === "profile_locked") {
          setError(
            "بيانات الحساب مقفلة ولا يمكن تعديلها مباشرة. قدم طلب تعديل من ملفك الشخصي لموافقة الإدارة وولي الأمر.",
          );
        } else if (res.err === "profile_mismatch") {
          setError(
            "الرقم ده مسجل قبل كده ببيانات مختلفة (الاسم أو اسم ولي الأمر أو صلة القرابة أو رقم ولي الأمر).",
          );
        } else if (res.err === "phone_exists") {
          setError("رقم الهاتف مستخدم في حساب طالب آخر.");
        } else {
          setError("تعذر حفظ بيانات الحساب، راجع بياناتك وحاول تاني.");
        }
        return;
      }
      await onComplete(
        {
          ...res.profile,
          ...(initialProfile?.avatar && !res.profile.avatar
            ? { avatar: initialProfile.avatar }
            : {}),
        },
        true,
      );
    } catch {
      setServerOffline(true);
      setError("تعذر الاتصال بخادم المنصة حاليًا — يمكنك المتابعة محليًا.");
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitProfile = async () => {
    const trimmed = name.trim();
    const trimmedParent = parentName.trim();
    const pk = phoneKey(phone);
    const gk = phoneKey(parentPhone);
    setError("");
    if (trimmed.length < 2) {
      setError("اكتب اسمك أولًا (حرفان على الأقل).");
      return;
    }
    if (trimmedParent.length < 2) {
      setError("اكتب اسم ولي الأمر (حرفان على الأقل).");
      return;
    }
    if (parentRelation !== "father" && parentRelation !== "mother") {
      setError("اختار صلة قرابة ولي الأمر بالطالب (الأب أو الأم).");
      return;
    }
    if (!pk || !gk || pk.length !== 11 || gk.length !== 11) {
      setError("تأكد من كتابة كل رقم واتساب كاملًا: 11 رقمًا.");
      return;
    }
    if (pk === gk) {
      setError("رقم الطالب ورقم ولي الأمر يجب أن يكونا مختلفين.");
      return;
    }
    if (serverOffline) {
      await handleContinueFreeLocal();
      return;
    }
    await completeDirectLogin();
  };

  const handleContinueFreeLocal = async () => {
    const trimmed = name.trim();
    const trimmedParent = parentName.trim();
    const pk = phoneKey(phone);
    const gk = phoneKey(parentPhone);
    if (
      trimmed.length < 2 ||
      trimmedParent.length < 2 ||
      (parentRelation !== "father" && parentRelation !== "mother") ||
      !pk ||
      !gk ||
      pk.length !== 11 ||
      gk.length !== 11 ||
      pk === gk
    ) {
      setError("تأكد من استكمال الاسم واسم ولي الأمر وصلة القرابة والأرقام أولًا.");
      return;
    }
    const localProfile = buildProfilePayload();
    await onComplete(localProfile, false);
    onToast("تم الحفظ محليًا على هذا الجهاز.");
  };

  return (
    <div
      className="fixed inset-0 z-[100] grid place-items-center p-4 bg-[#0009] backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && canClose) onClose();
      }}
    >
      <div className="rb-pnl w-[min(460px,100%)] max-h-[92vh] overflow-auto p-5 text-center">
        <div>
            <div className="text-[48px] leading-none">📖</div>
            <h3 className="font-kom text-[24px] mt-1.5 mb-1">
              أهلًا بيك في Restart Baccalureate
            </h3>
            <p className="text-[var(--mut)] text-[14px]">
              سجّل بياناتك وبيانات ولي الأمر — تُحفظ البيانات مقفلة بعد الدخول الأول
            </p>

            <div className="grid gap-2.5 mt-3.5 text-start">
              <label className="grid gap-1">
                <span className="text-[13px] font-bold">اسم الطالب</span>
                <input
                  className="rb-input"
                  maxLength={60}
                  placeholder="اكتب اسمك الثلاثي"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setError("");
                  }}
                />
              </label>

              <label className="grid gap-1">
                <span className="text-[13px] font-bold">رقم واتساب الطالب</span>
                <input
                  className="rb-input text-left"
                  type="tel"
                  inputMode="tel"
                  dir="ltr"
                  maxLength={20}
                  autoComplete="tel"
                  placeholder="01xxxxxxxxx"
                  aria-label="رقم واتساب الطالب"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    setError("");
                  }}
                />
              </label>

              <label className="grid gap-1">
                <span className="text-[13px] font-bold">اسم ولي الأمر</span>
                <input
                  className="rb-input"
                  maxLength={60}
                  placeholder="اكتب اسم ولي الأمر"
                  value={parentName}
                  onChange={(e) => {
                    setParentName(e.target.value);
                    setError("");
                  }}
                />
              </label>

              <div className="grid gap-1">
                <span className="text-[13px] font-bold">صلة القرابة بالطالب</span>
                <div className="grid grid-cols-2 gap-2" role="group" aria-label="صلة القرابة">
                  <button
                    type="button"
                    aria-pressed={parentRelation === "father"}
                    onClick={() => {
                      setParentRelation("father");
                      setError("");
                    }}
                    className={`rb-btn ${parentRelation === "father" ? "rb-btn-pri" : "rb-btn-gh"}`}
                  >
                    👨 الأب
                  </button>
                  <button
                    type="button"
                    aria-pressed={parentRelation === "mother"}
                    onClick={() => {
                      setParentRelation("mother");
                      setError("");
                    }}
                    className={`rb-btn ${parentRelation === "mother" ? "rb-btn-pri" : "rb-btn-gh"}`}
                  >
                    👩 الأم
                  </button>
                </div>
              </div>

              <label className="grid gap-1">
                <span className="text-[13px] font-bold">رقم واتساب ولي الأمر</span>
                <input
                  className="rb-input text-left"
                  type="tel"
                  inputMode="tel"
                  dir="ltr"
                  maxLength={20}
                  autoComplete="tel"
                  placeholder="01xxxxxxxxx"
                  aria-label="رقم واتساب ولي الأمر"
                  value={parentPhone}
                  onChange={(e) => {
                    setParentPhone(e.target.value);
                    setError("");
                  }}
                />
              </label>
            </div>

            <p className="text-[var(--mut)] text-[12.5px] mt-2.5">
              🔒 بعد إتمام التسجيل لا يمكن تعديل البيانات إلا بموافقة مدير النظام أو إدارة المنصة وولي الأمر معًا.
            </p>

            {error && (
              <p className="text-[var(--bad)] text-[13.5px] font-bold text-start mt-1.5" role="alert">
                {error}
              </p>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handleSubmitProfile}
              className="rb-btn rb-btn-pri w-full mt-3"
            >
              {busy ? "جارٍ التأكيد…" : "تسجيل الدخول وحفظ البيانات ✓"}
            </button>

            {serverOffline && (
              <button
                type="button"
                onClick={handleContinueFreeLocal}
                className="rb-btn rb-btn-gh w-full mt-2 text-[14px]"
              >
                متابعة محليًا على هذا الجهاز
              </button>
            )}
        </div>
      </div>
    </div>
  );
};

interface ProfileModalProps {
  user: StudentProfile;
  orders: OrderRecord[];
  verifiedSession: boolean;
  onClose: () => void;
  onOpenVerify: () => void;
  onAvatarUpdated: (avatar: string) => void;
  onProfileRefreshed: (profile: StudentProfile) => void;
  onLogout: () => Promise<void>;
  onToast: (msg: string) => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  user,
  orders,
  verifiedSession,
  onClose,
  onOpenVerify,
  onAvatarUpdated,
  onProfileRefreshed,
  onLogout,
  onToast,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const mine = orders.filter((o) => o.status !== "rejected");
  const initial = user.name.trim()[0] || "ط";

  const [editRequests, setEditRequests] = useState<ProfileEditRequestItem[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [showEditForm, setShowEditForm] = useState(false);
  const [reqName, setReqName] = useState(user.name);
  const [reqPhone, setReqPhone] = useState(user.phone);
  const [reqParentName, setReqParentName] = useState(user.parentName || "");
  const [reqParentRelation, setReqParentRelation] = useState<ParentRelation | "">(
    user.parentRelation || "",
  );
  const [reqParentPhone, setReqParentPhone] = useState(user.parentPhone);
  const [reqReason, setReqReason] = useState("");
  const [reqBusy, setReqBusy] = useState(false);
  const [reqError, setReqError] = useState("");

  const loadEditRequests = useCallback(async () => {
    if (!verifiedSession) return;
    setLoadingRequests(true);
    try {
      const [reqs, me] = await Promise.all([
        apiGet<{ requests?: ProfileEditRequestItem[] }>("/api/student/profile-edit-requests"),
        apiGet<{ role?: string; profile?: StudentProfile }>("/api/auth/me"),
      ]);
      if (reqs.ok && Array.isArray(reqs.requests)) {
        setEditRequests(reqs.requests);
      }
      if (me.ok && me.role === "student" && me.profile) {
        onProfileRefreshed(me.profile);
      }
    } catch {
      // ignore transient error
    } finally {
      setLoadingRequests(false);
    }
  }, [verifiedSession, onProfileRefreshed]);

  useEffect(() => {
    loadEditRequests();
  }, [loadEditRequests]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      onToast("اختر صورة بصيغة JPG أو PNG أو WebP");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      onToast("حجم الصورة يجب ألا يتجاوز ٨ ميجابايت");
      return;
    }
    try {
      const avatar = await profilePhotoData(file);
      onAvatarUpdated(avatar);
      if (verifiedSession) {
        const uploaded = await apiPost("/api/student/avatar", { avatar });
        if (!uploaded.ok) {
          onToast("اتحفظت الصورة على الجهاز لكن تعذرت مزامنتها");
          return;
        }
      }
      onToast("تم حفظ صورة الملف الشخصي");
    } catch {
      onToast("تعذر معالجة الصورة، جرّب صورة أخرى");
    }
  };

  const hasPendingEdit = editRequests.some((r) => r.status === "pending");

  const handleSubmitEditRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setReqError("");

    const trimmedName = reqName.trim();
    const trimmedParentName = reqParentName.trim();
    const pk = phoneKey(reqPhone);
    const gk = phoneKey(reqParentPhone);

    const effectiveName = trimmedName || user.name;
    const effectivePhone = reqPhone.trim() ? pk : user.phone;
    const effectiveParentName = trimmedParentName || user.parentName || "";
    const effectiveParentRelation = reqParentRelation || user.parentRelation || "";
    const effectiveParentPhone = (reqParentPhone || "").trim() ? gk : user.parentPhone || "";

    const changedName = effectiveName !== user.name;
    const changedPhone = effectivePhone !== user.phone;
    const changedParentName = effectiveParentName !== (user.parentName || "");
    const changedParentRelation = effectiveParentRelation !== (user.parentRelation || "");
    const changedParentPhone = effectiveParentPhone !== (user.parentPhone || "");

    if (
      !changedName &&
      !changedPhone &&
      !changedParentName &&
      !changedParentRelation &&
      !changedParentPhone
    ) {
      setReqError("لم تقم بتغيير أي خانة. عدّل خانة واحدة على الأقل أو أكثر.");
      return;
    }

    if (changedName && effectiveName.length < 2) {
      setReqError("اسم الطالب الجديد يجب أن يكون حرفين على الأقل.");
      return;
    }
    if (changedParentName && effectiveParentName.length < 2) {
      setReqError("اسم ولي الأمر الجديد يجب أن يكون حرفين على الأقل.");
      return;
    }
    if (changedParentRelation && effectiveParentRelation !== "father" && effectiveParentRelation !== "mother") {
      setReqError("اختار صلة القرابة (الأب أو الأم).");
      return;
    }
    if (changedPhone && (!pk || pk.length !== 11)) {
      setReqError("تأكد من صحة رقم واتساب الطالب (11 رقمًا).");
      return;
    }
    if (changedParentPhone && (!gk || gk.length !== 11)) {
      setReqError("تأكد من صحة رقم واتساب ولي الأمر (11 رقمًا).");
      return;
    }
    if (effectivePhone && effectiveParentPhone && effectivePhone === effectiveParentPhone) {
      setReqError("رقم الطالب ورقم ولي الأمر يجب أن يكونا مختلفين.");
      return;
    }

    const payload: Record<string, string> = { reason: reqReason.trim() };
    if (changedName) payload.name = effectiveName;
    if (changedPhone) payload.phone = effectivePhone;
    if (changedParentName) payload.parentName = effectiveParentName;
    if (changedParentRelation) payload.parentRelation = effectiveParentRelation;
    if (changedParentPhone && effectiveParentPhone) payload.parentPhone = effectiveParentPhone;

    setReqBusy(true);
    try {
      const res = await apiPost<{ request?: ProfileEditRequestItem }>(
        "/api/student/profile-edit-request",
        payload,
      );
      if (!res.ok) {
        if (res.err === "pending_exists") {
          setReqError("يوجد طلب تعديل قيد المراجعة بالفعل.");
        } else if (res.err === "no_changes") {
          setReqError("لم تقم بتغيير أي خانة عن المسجل حاليًا.");
        } else if (res.err === "phone_exists") {
          setReqError("رقم الهاتف الجديد مسجل لطالب آخر.");
        } else {
          setReqError("تعذر إرسال طلب التعديل، راجع البيانات.");
        }
        return;
      }
      setShowEditForm(false);
      setReqReason("");
      onToast("تم إرسال طلب التعديل بانتظار موافقة الإدارة وولي الأمر ✓");
      await loadEditRequests();
    } catch {
      setReqError("تعذر الاتصال بالخادم.");
    } finally {
      setReqBusy(false);
    }
  };

  const missingLegacyParent = !user.parentName || !user.parentRelation;

  return (
    <div
      className="fixed inset-0 z-[100] grid place-items-center p-4 bg-[#0009] backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="rb-pnl w-[min(480px,100%)] max-h-[92vh] overflow-auto p-5 text-center">
        <div className="text-[48px] leading-none">🙋</div>
        <h3 className="font-kom text-[24px] mt-1.5 mb-1">{user.name}</h3>
        <p className="text-[var(--mut)] text-[14px]">
          المواد الأساسية: عربي · إنجليزي · تاريخ
        </p>

        <div className="w-[88px] h-[88px] mx-auto mt-3 mb-1 border-[3px] border-[var(--gold)] rounded-full overflow-hidden bg-[var(--panel2)] grid place-items-center text-[32px] font-bold text-[var(--gold)]">
          {user.avatar ? (
            <img src={user.avatar} alt="صورة الملف الشخصي" className="w-full h-full object-cover" />
          ) : (
            <span>{initial}</span>
          )}
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={handleFile}
        />

        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="rb-btn rb-btn-gh w-full mt-3"
        >
          🖼️ رفع صورة الملف الشخصي
        </button>

        {/* Locked profile info */}
        <div className="mt-3 p-3.5 rounded-[14px] bg-[var(--panel2)] border border-[var(--line)] text-start space-y-1.5 text-[13.5px]">
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--line)]">
            <b className="font-kom text-[15px]">بيانات الحساب</b>
            <span className="text-[12px] font-bold text-[var(--gold)]">🔒 مقفلة</span>
          </div>
          <div>
            <span className="text-[var(--mut)]">رقم الطالب: </span>
            <b dir="ltr">{user.phone}</b>
          </div>
          <div>
            <span className="text-[var(--mut)]">ولي الأمر: </span>
            <b>
              {user.parentName || "غير محدد"}
              {user.parentRelation ? ` (${RELATION_LABEL[user.parentRelation] || user.parentRelation})` : ""}
            </b>
          </div>
          <div>
            <span className="text-[var(--mut)]">رقم ولي الأمر: </span>
            <b dir="ltr">{user.parentPhone}</b>
          </div>
          <p className="text-[12px] text-[var(--mut)] m-0 pt-1">
            لا يمكن تعديل هذه البيانات مباشرة؛ أي تعديل يتطلب موافقة الإدارة (أو مدير النظام) وولي الأمر معًا.
          </p>
        </div>

        {mine.length > 0 && (
          <div className="mt-3 text-start space-y-2">
            {mine.map((o) => (
              <div
                key={o.id}
                className={`flex items-center justify-between p-2.5 rounded-[12px] text-[14px] font-bold border ${
                  o.status === "approved"
                    ? "border-[var(--ok)] text-[var(--ok)] bg-[#24bfd820]"
                    : "border-dashed border-[var(--wait)] text-[var(--wait)] bg-[#f2b63220]"
                }`}
              >
                <span>
                  {PR[o.product].i} {PR[o.product].n}
                </span>
                <span>{o.status === "approved" ? "✅ مفعّل" : "⏳ قيد المراجعة"}</span>
              </div>
            ))}
          </div>
        )}

        {verifiedSession ? (
          <div className="mt-3 text-start space-y-2.5">
            {missingLegacyParent ? (
              <button
                type="button"
                onClick={onOpenVerify}
                className="rb-btn rb-btn-pri w-full text-[14px]"
              >
                استكمال اسم ولي الأمر وصلة القرابة
              </button>
            ) : !hasPendingEdit && !showEditForm ? (
              <button
                type="button"
                onClick={() => {
                  setReqName(user.name);
                  setReqPhone(user.phone);
                  setReqParentName(user.parentName || "");
                  setReqParentRelation(user.parentRelation || "");
                  setReqParentPhone(user.parentPhone);
                  setReqError("");
                  setShowEditForm(true);
                }}
                className="rb-btn rb-btn-gh w-full text-[14px]"
              >
                📝 طلب تعديل البيانات (يتطلب موافقة الإدارة وولي الأمر)
              </button>
            ) : null}

            {showEditForm && (
              <form
                onSubmit={handleSubmitEditRequest}
                className="p-3.5 rounded-[14px] bg-[var(--panel2)] border border-[var(--edge)] space-y-2.5"
              >
                <b className="block font-kom text-[15px]">طلب تعديل البيانات</b>
                <p className="text-[12px] text-[var(--mut)] m-0">
                  يمكنك تعديل خانة واحدة فقط أو أكثر من خانة — اترك باقي الخانات كما هي.
                </p>
                <input
                  className="rb-input"
                  maxLength={60}
                  placeholder="اسم الطالب الجديد"
                  value={reqName}
                  onChange={(e) => setReqName(e.target.value)}
                />
                <input
                  className="rb-input text-left"
                  dir="ltr"
                  type="tel"
                  maxLength={20}
                  placeholder="رقم واتساب الطالب"
                  value={reqPhone}
                  onChange={(e) => setReqPhone(e.target.value)}
                />
                <input
                  className="rb-input"
                  maxLength={60}
                  placeholder="اسم ولي الأمر"
                  value={reqParentName}
                  onChange={(e) => setReqParentName(e.target.value)}
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={reqParentRelation === "father"}
                    onClick={() => setReqParentRelation("father")}
                    className={`rb-btn text-[13px] ${
                      reqParentRelation === "father" ? "rb-btn-pri" : "rb-btn-gh"
                    }`}
                  >
                    👨 الأب
                  </button>
                  <button
                    type="button"
                    aria-pressed={reqParentRelation === "mother"}
                    onClick={() => setReqParentRelation("mother")}
                    className={`rb-btn text-[13px] ${
                      reqParentRelation === "mother" ? "rb-btn-pri" : "rb-btn-gh"
                    }`}
                  >
                    👩 الأم
                  </button>
                </div>
                <input
                  className="rb-input text-left"
                  dir="ltr"
                  type="tel"
                  maxLength={20}
                  placeholder="رقم واتساب ولي الأمر"
                  value={reqParentPhone}
                  onChange={(e) => setReqParentPhone(e.target.value)}
                />
                <input
                  className="rb-input"
                  maxLength={300}
                  placeholder="سبب التعديل (اختياري)"
                  value={reqReason}
                  onChange={(e) => setReqReason(e.target.value)}
                />
                {reqError && (
                  <p className="text-[var(--bad)] text-[13px] m-0" role="alert">
                    {reqError}
                  </p>
                )}
                <div className="flex gap-2">
                  <button type="submit" disabled={reqBusy} className="rb-btn rb-btn-pri flex-1 text-[13px]">
                    {reqBusy ? "جارٍ الإرسال..." : "إرسال الطلب"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowEditForm(false)}
                    className="rb-btn rb-btn-gh text-[13px]"
                  >
                    إلغاء
                  </button>
                </div>
              </form>
            )}

            {loadingRequests ? (
              <p className="text-[var(--mut)] text-[12.5px] text-center m-0">
                جارٍ تحميل طلبات التعديل...
              </p>
            ) : (
              editRequests.length > 0 && (
                <div className="space-y-2">
                  <b className="block text-[13px] text-[var(--mut)]">طلبات تعديل البيانات السابقة</b>
                  {editRequests.slice(0, 3).map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-[12px] bg-[var(--panel2)] border border-[var(--line)] text-[12.5px] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 font-bold">
                        <span>طلب #{item.id}</span>
                        <span>{EDIT_STATUS_LABEL[item.status] || item.status}</span>
                      </div>
                      <div className="text-[var(--mut)]">
                        الإدارة: <b>{EDIT_STATUS_LABEL[item.adminStatus]}</b> · ولي الأمر:{" "}
                        <b>{EDIT_STATUS_LABEL[item.parentStatus]}</b>
                      </div>
                      <div className="text-[var(--mut)]">
                        {item.requestedName} · ولي الأمر: {item.requestedParentName} (
                        {RELATION_LABEL[item.requestedParentRelation]}) ·{" "}
                        {formatDateAr(item.createdAt)}
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}
          </div>
        ) : (
          <button type="button" onClick={onOpenVerify} className="rb-btn rb-btn-gh w-full mt-3 text-[13.5px]">
            ☁️ ربط أو تأكيد الحساب مع خادم المنصة
          </button>
        )}

        {verifiedSession && (
          <button
            type="button"
            onClick={onLogout}
            className="rb-btn rb-btn-gh w-full mt-2 text-[var(--bad)]"
          >
            تسجيل الخروج من الحساب
          </button>
        )}

        <button type="button" onClick={onClose} className="rb-btn rb-btn-pri w-full mt-2">
          تمام
        </button>
      </div>
    </div>
  );
};
