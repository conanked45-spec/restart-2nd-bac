import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Ban,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  FilePenLine,
  GraduationCap,
  Image,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  MessageSquare,
  Moon,
  Phone,
  Shield,
  ShieldCheck,
  Sun,
  Table,
  Trash2,
  User,
  UserCog,
  UserPlus,
  Users,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import { AdminSupportPanel } from "../components/admin/AdminSupportPanel.tsx";
import { PWAInstallButton } from "../components/PWAInstallButton.tsx";
import { WhatsAppFollowButton } from "../components/WhatsAppFollowButton.tsx";
import { useTheme } from "../context/ThemeContext.tsx";
import type { ParentRelation } from "../data/curriculumData.ts";
import { apiGet, apiPost } from "../utils/api.ts";
import { AR, downloadCsv, formatDateAr } from "../utils/format.ts";
import {
  buildWsUrl,
  SUPPORT_BOT_WELCOME,
  type SupportThread,
  type SupportWorkingHours,
} from "../utils/supportChat.ts";

interface AdminOrder {
  id: string;
  studentId: string;
  name: string;
  phone?: string;
  product: string;
  price: number;
  wallet: string;
  sender: string;
  track: string;
  spec: string;
  status: "pending" | "approved" | "rejected";
  note: string;
  created: number;
  activatedAt?: number;
}

interface OrderStats {
  pending: number;
  approved: number;
  rejected: number;
  money: number;
}

interface ParentItem {
  phone: string;
  names: string[];
  relations: string[];
  children: Array<{ id: string; name: string; phone: string }>;
  banned?: boolean;
  bannedReason?: string;
}

interface StudentItem {
  id: string;
  name: string;
  phone: string;
  parentName?: string;
  parentRelation?: ParentRelation | "";
  parentPhone: string;
  track: string;
  spec: string;
  joined: number | null;
  ordersCount: number;
  banned?: boolean;
  bannedReason?: string;
}

interface ProfileEditRequest {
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
  createdAt: number;
  appliedAt?: number;
}

interface TeamMember {
  id: string;
  name: string;
  username: string;
  createdAt: number;
}

const STATUS_TEXT: Record<string, string> = {
  pending: "قيد الانتظار",
  approved: "مقبول",
  rejected: "مرفوض",
};

const PRODUCT_LABELS: Record<string, string> = {
  camp: "المعسكر الكامل (العربي + الإنجليزي + التاريخ)",
  ar: "كورس العربي",
  en: "كورس الإنجليزي",
  hi: "كورس التاريخ",
};

const EDIT_STATUS_TEXT: Record<string, string> = {
  pending: "بانتظار الموافقة",
  approved: "تمت الموافقة",
  rejected: "مرفوض",
};

function StatusGlyph({ status }: { status: string }) {
  if (status === "approved") return <CheckCircle2 className="w-4 h-4 text-[var(--ok)] shrink-0" />;
  if (status === "rejected") return <XCircle className="w-4 h-4 text-[var(--bad)] shrink-0" />;
  return <Clock className="w-4 h-4 text-[var(--wait)] shrink-0" />;
}

const RELATION_LABEL: Record<string, string> = {
  father: "الأب",
  mother: "الأم",
};

const ERROR_MESSAGES: Record<string, string> = {
  auth: "انتهت الجلسة. سجل الدخول مرة أخرى.",
  rate_limit: "تم تجاوز محاولات الدخول. انتظر قليلًا ثم حاول مجددًا.",
  team_input:
    "تأكد من كتابة اسم العضو (حرفان على الأقل)، اسم المستخدم (3 أحرف إنجليزية/أرقام على الأقل)، وكلمة المرور (12 حرفًا على الأقل).",
  team_exists: "اسم المستخدم مستخدم بالفعل.",
  forbidden: "هذه العملية متاحة لمدير النظام فقط.",
  already_setup: "تم إعداد كلمة مرور مدير النظام مسبقًا.",
  phone_exists: "رقم الهاتف الجديد مسجل لطالب آخر.",
  already_decided: "تم اتخاذ قرار الإدارة على هذا الطلب مسبقًا.",
};

interface AdminPageProps {
  onAdminSessionChange?: (authed: boolean) => void;
  onBackHome?: () => void;
}

export const AdminPage: React.FC<AdminPageProps> = ({ onAdminSessionChange, onBackHome }) => {
  const { light, toggleTheme } = useTheme();
  const [checkingSession, setCheckingSession] = useState(true);
  const [loggedIn, setLoggedIn] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [isSystemAdmin, setIsSystemAdmin] = useState(false);
  const [loggedUsername, setLoggedUsername] = useState("");
  const [loggedFullName, setLoggedFullName] = useState("");
  const [adminUsername, setAdminUsername] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [setupPassword, setSetupPassword] = useState("");
  const [setupConfirm, setSetupConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [dashboardError, setDashboardError] = useState("");

  const [section, setSection] = useState<"orders" | "edits" | "parents" | "students" | "support" | "team">("orders");
  const [orderStatus, setOrderStatus] = useState<"pending" | "approved" | "rejected">("pending");
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [stats, setStats] = useState<OrderStats>({ pending: 0, approved: 0, rejected: 0, money: 0 });
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);

  const [editRequests, setEditRequests] = useState<ProfileEditRequest[]>([]);
  const [pendingEditsCount, setPendingEditsCount] = useState(0);
  const [editStatusFilter, setEditStatusFilter] = useState<"pending" | "approved" | "rejected" | "all">("pending");
  const [editsLoading, setEditsLoading] = useState(false);
  const [decidingEditId, setDecidingEditId] = useState<string | null>(null);

  const [parents, setParents] = useState<ParentItem[] | null>(null);
  const [students, setStudents] = useState<StudentItem[] | null>(null);
  const [peopleLoading, setPeopleLoading] = useState(false);

  const [banTargetKey, setBanTargetKey] = useState<string | null>(null);
  const [banReasonInput, setBanReasonInput] = useState("");
  const [banBusyKey, setBanBusyKey] = useState<string | null>(null);

  const [team, setTeam] = useState<TeamMember[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [teamName, setTeamName] = useState("");
  const [teamUsername, setTeamUsername] = useState("");
  const [teamPassword, setTeamPassword] = useState("");
  const [showTeamPassword, setShowTeamPassword] = useState(false);
  const [addingTeam, setAddingTeam] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const [supportThreads, setSupportThreads] = useState<SupportThread[]>([]);
  const [supportWorkingHours, setSupportWorkingHours] = useState<SupportWorkingHours>({
    open: true,
    cairoHour: 12,
    label: "من الساعة 10 صباحًا حتى الساعة 10 مساءً",
    welcomeMessage: SUPPORT_BOT_WELCOME,
  });

  const [receiptImg, setReceiptImg] = useState<string | null>(null);

  const loadOrders = useCallback(async (targetStatus: "pending" | "approved" | "rejected") => {
    setOrdersLoading(true);
    setDashboardError("");
    try {
      const data = await apiPost<{ orders: AdminOrder[]; stats: OrderStats }>("/api/admin/list", {
        status: targetStatus,
      });
      if (!data.ok) {
        if (data.status === 401) {
          setLoggedIn(false);
          setNeedsSetup(Boolean(data.needsSetup));
          setLoginError(ERROR_MESSAGES.auth);
          return;
        }
        setDashboardError(ERROR_MESSAGES[data.err || ""] || "تعذر تحميل الطلبات.");
        return;
      }
      setOrders(data.orders || []);
      setStats(data.stats || { pending: 0, approved: 0, rejected: 0, money: 0 });
    } catch {
      setDashboardError("تعذر الاتصال بالخادم.");
    } finally {
      setOrdersLoading(false);
    }
  }, []);

  const loadProfileEdits = useCallback(
    async (targetStatus: "pending" | "approved" | "rejected" | "all" = editStatusFilter) => {
      setEditsLoading(true);
      setDashboardError("");
      try {
        const data = await apiPost<{ requests: ProfileEditRequest[]; pendingCount?: number }>(
          "/api/admin/profile-edits",
          { status: targetStatus },
        );
        if (!data.ok) {
          if (data.status === 401) {
            setLoggedIn(false);
            setLoginError(ERROR_MESSAGES.auth);
            return;
          }
          setDashboardError(ERROR_MESSAGES[data.err || ""] || "تعذر تحميل طلبات التعديل.");
          return;
        }
        setEditRequests(data.requests || []);
        setPendingEditsCount(Number(data.pendingCount || 0));
      } catch {
        setDashboardError("تعذر الاتصال بالخادم.");
      } finally {
        setEditsLoading(false);
      }
    },
    [editStatusFilter],
  );

  const loadPeople = useCallback(async () => {
    setPeopleLoading(true);
    setDashboardError("");
    try {
      const data = await apiPost<{ parents: ParentItem[]; students: StudentItem[] }>("/api/admin/people", {});
      if (!data.ok) {
        if (data.status === 401) {
          setLoggedIn(false);
          setLoginError(ERROR_MESSAGES.auth);
          return;
        }
        setDashboardError(ERROR_MESSAGES[data.err || ""] || "تعذر تحميل البيانات.");
        return;
      }
      setParents(data.parents || []);
      setStudents(data.students || []);
    } catch {
      setDashboardError("تعذر الاتصال بالخادم.");
    } finally {
      setPeopleLoading(false);
    }
  }, []);

  const loadTeam = useCallback(async () => {
    setTeamLoading(true);
    setDashboardError("");
    try {
      const data = await apiPost<{ members: TeamMember[] }>("/api/admin/team", {});
      if (!data.ok) {
        if (data.status === 401) {
          setLoggedIn(false);
          setLoginError(ERROR_MESSAGES.auth);
          return;
        }
        setDashboardError(ERROR_MESSAGES[data.err || ""] || "تعذر تحميل أعضاء الفريق.");
        return;
      }
      setTeam(data.members || []);
    } catch {
      setDashboardError("تعذر الاتصال بالخادم.");
    } finally {
      setTeamLoading(false);
    }
  }, []);

  const mergeSupportThread = useCallback((incoming: SupportThread) => {
    setSupportThreads((prev) => {
      const idx = prev.findIndex((t) => t.id === incoming.id);
      if (idx < 0) {
        return [incoming, ...prev].sort((a, b) => b.updatedAt - a.updatedAt);
      }
      const existing = prev[idx];
      const existingIds = new Set(existing.messages.map((m) => m.id));
      const mergedMessages = [...existing.messages];
      for (const msg of incoming.messages) {
        if (!existingIds.has(msg.id)) {
          mergedMessages.push(msg);
          existingIds.add(msg.id);
        }
      }
      const next = [...prev];
      next[idx] = { ...incoming, messages: mergedMessages };
      return next.sort((a, b) => b.updatedAt - a.updatedAt);
    });
  }, []);

  const markSupportThreadReadLocal = useCallback((threadId: string) => {
    setSupportThreads((prev) =>
      prev.map((t) => (t.id === threadId ? { ...t, unreadForAdmin: 0 } : t)),
    );
  }, []);

  const loadSupportThreads = useCallback(async () => {
    try {
      const data = await apiGet<{
        threads?: SupportThread[];
        workingHours?: SupportWorkingHours;
      }>("/api/admin/support/threads");
      if (!data.ok) return;
      if (Array.isArray(data.threads)) setSupportThreads(data.threads);
      if (data.workingHours) setSupportWorkingHours(data.workingHours);
    } catch {
      // ignore transient network error
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const session = await apiGet<{
          role?: "system" | "team";
          username?: string;
          name?: string;
          needsSetup?: boolean;
        }>("/api/admin/session");
        if (session.ok) {
          setLoggedIn(true);
          setNeedsSetup(false);
          setIsSystemAdmin(session.role === "system");
          setLoggedUsername(session.username || "");
          setLoggedFullName(session.name || "");
          await Promise.all([loadOrders("pending"), loadProfileEdits("pending"), loadSupportThreads()]);
        } else {
          setLoggedIn(false);
          setNeedsSetup(Boolean(session.needsSetup));
          if (session.status === 404 || session.err === "server") {
            setLoginError("لوحة الإدارة تتطلب اتصالًا بخادم المنصة ولا تعمل في الاستضافة الثابتة فقط.");
          }
        }
      } catch {
        setLoginError("تعذر الاتصال بالخادم.");
      } finally {
        setCheckingSession(false);
      }
    })();
  }, [loadOrders, loadProfileEdits, loadSupportThreads]);

  useEffect(() => {
    if (checkingSession) return;
    onAdminSessionChange?.(loggedIn);
  }, [checkingSession, loggedIn, onAdminSessionChange]);

  useEffect(() => {
    if (!loggedIn) return;
    let active = true;
    let socket: WebSocket | null = null;
    let retryTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (!active) return;
      try {
        socket = new WebSocket(buildWsUrl("/api/admin/support/ws"));
      } catch {
        return;
      }
      socket.onopen = () => {
        attempt = 0;
        void loadSupportThreads();
      };
      socket.onmessage = (event) => {
        if (!active) return;
        try {
          const payload = JSON.parse(String(event.data || "{}")) as {
            event?: string;
            threads?: SupportThread[];
            thread?: SupportThread;
            workingHours?: SupportWorkingHours;
          };
          if (payload.workingHours) setSupportWorkingHours(payload.workingHours);
          if (Array.isArray(payload.threads)) {
            setSupportThreads(payload.threads);
          } else if (payload.thread) {
            mergeSupportThread(payload.thread);
          }
        } catch {
          // ignore malformed frame
        }
      };
      socket.onclose = () => {
        if (!active) return;
        const delay = Math.min(12_000, 1000 * Math.pow(2, attempt));
        attempt += 1;
        retryTimer = window.setTimeout(connect, delay);
      };
    };

    connect();
    return () => {
      active = false;
      if (retryTimer) window.clearTimeout(retryTimer);
      if (socket) socket.close();
    };
  }, [loggedIn, loadSupportThreads, mergeSupportThread]);

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    if (setupPassword.length < 12) {
      setLoginError("كلمة المرور يجب أن تكون 12 حرفًا على الأقل.");
      return;
    }
    if (setupPassword !== setupConfirm) {
      setLoginError("كلمتا المرور غير متطابقتين.");
      return;
    }
    setLoginBusy(true);
    try {
      const res = await apiPost<{ role?: "system" | "team"; username?: string; name?: string }>("/api/admin/setup", {
        password: setupPassword,
      });
      if (!res.ok) {
        setLoginError(ERROR_MESSAGES[res.err || ""] || "تعذر حفظ كلمة المرور.");
        return;
      }
      setSetupPassword("");
      setSetupConfirm("");
      setNeedsSetup(false);
      setIsSystemAdmin(res.role === "system");
      setLoggedUsername(res.username || "");
      setLoggedFullName(res.name || "");
      setLoggedIn(true);
      await Promise.all([loadOrders("pending"), loadProfileEdits("pending"), loadSupportThreads()]);
    } catch {
      setLoginError("تعذر الاتصال بالخادم.");
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setLoginBusy(true);
    try {
      const res = await apiPost<{
        role?: "system" | "team";
        username?: string;
        name?: string;
        needsSetup?: boolean;
      }>("/api/admin/login", {
        username: adminUsername,
        password: adminPassword,
      });
      if (!res.ok) {
        if (res.status === 404 || res.err === "server") {
          setLoginError("لوحة الإدارة تتطلب اتصالًا بخادم المنصة ولا تعمل في الاستضافة الثابتة فقط.");
          return;
        }
        if (res.needsSetup) setNeedsSetup(true);
        setLoginError(
          res.status === 401 ? "بيانات الدخول غير صحيحة." : ERROR_MESSAGES[res.err || ""] || "تعذر تسجيل الدخول.",
        );
        return;
      }
      setAdminPassword("");
      setAdminUsername("");
      setIsSystemAdmin(res.role === "system");
      setLoggedUsername(res.username || "");
      setLoggedFullName(res.name || "");
      setLoggedIn(true);
      await Promise.all([loadOrders(orderStatus), loadProfileEdits(editStatusFilter), loadSupportThreads()]);
    } catch {
      setLoginError("تعذر الاتصال بالخادم.");
    } finally {
      setLoginBusy(false);
    }
  };

  const handleSectionChange = async (next: "orders" | "edits" | "parents" | "students" | "support" | "team") => {
    if (next === "team" && !isSystemAdmin) return;
    setSection(next);
    setDashboardError("");
    setBanTargetKey(null);
    setBanReasonInput("");
    if (next === "orders") {
      await loadOrders(orderStatus);
    } else if (next === "edits") {
      await loadProfileEdits(editStatusFilter);
    } else if (next === "parents" || next === "students") {
      await loadPeople();
    } else if (next === "support") {
      await loadSupportThreads();
    } else if (next === "team") {
      await loadTeam();
    }
  };

  const handleStatusChange = async (st: "pending" | "approved" | "rejected") => {
    setOrderStatus(st);
    await loadOrders(st);
  };

  const handleDecision = async (id: string, decision: "approved" | "rejected") => {
    setDecidingId(id);
    setDashboardError("");
    try {
      const res = await apiPost("/api/admin/decide", { id, status: decision });
      if (!res.ok) {
        if (res.status === 401) {
          setLoggedIn(false);
          setLoginError(ERROR_MESSAGES.auth);
          return;
        }
        setDashboardError("تعذر تحديث حالة الاشتراك.");
        return;
      }
      await loadOrders(orderStatus);
    } catch {
      setDashboardError("تعذر الاتصال بالخادم.");
    } finally {
      setDecidingId(null);
    }
  };

  const handleEditRequestDecision = async (id: string, decision: "approved" | "rejected") => {
    setDecidingEditId(id);
    setDashboardError("");
    try {
      const res = await apiPost("/api/admin/profile-edits/decide", { id, status: decision });
      if (!res.ok) {
        if (res.status === 401) {
          setLoggedIn(false);
          setLoginError(ERROR_MESSAGES.auth);
          return;
        }
        setDashboardError(ERROR_MESSAGES[res.err || ""] || "تعذر تحديث حالة طلب التعديل.");
        return;
      }
      await Promise.all([loadProfileEdits(editStatusFilter), loadPeople()]);
    } catch {
      setDashboardError("تعذر الاتصال بالخادم.");
    } finally {
      setDecidingEditId(null);
    }
  };

  const handleBanToggle = async (
    targetType: "student" | "parent",
    identifier: { id?: string; phone?: string },
    banned: boolean,
    key: string,
  ) => {
    setBanBusyKey(key);
    setDashboardError("");
    try {
      const res = await apiPost("/api/admin/ban", {
        targetType,
        ...identifier,
        banned,
        reason: banned ? banReasonInput.trim() : "",
      });
      if (!res.ok) {
        if (res.status === 401) {
          setLoggedIn(false);
          setLoginError(ERROR_MESSAGES.auth);
          return;
        }
        setDashboardError("تعذر تحديث حالة الحظر.");
        return;
      }
      setBanTargetKey(null);
      setBanReasonInput("");
      await loadPeople();
    } catch {
      setDashboardError("تعذر الاتصال بالخادم.");
    } finally {
      setBanBusyKey(null);
    }
  };

  const handleViewReceipt = async (id: string) => {
    setDashboardError("");
    try {
      const res = await apiPost<{ img?: string }>("/api/admin/img", { id });
      if (!res.ok || !res.img) {
        setDashboardError("لا توجد صورة إيصال لهذا الطلب.");
        return;
      }
      setReceiptImg(res.img);
    } catch {
      setDashboardError("تعذر تحميل صورة الإيصال.");
    }
  };

  const handleExportOrders = async () => {
    setDashboardError("");
    try {
      const data = await apiPost<{ orders: AdminOrder[] }>("/api/admin/list", { status: "all" });
      if (!data.ok) {
        setDashboardError(ERROR_MESSAGES[data.err || ""] || "تعذر التصدير.");
        return;
      }
      const rows = (data.orders || []).map((order) => [
        order.id,
        order.name,
        order.phone || "",
        PRODUCT_LABELS[order.product] || order.product,
        order.price,
        order.wallet,
        order.sender,
        STATUS_TEXT[order.status] || order.status,
        formatDateAr(order.created),
        formatDateAr(order.activatedAt),
        order.note,
      ]);
      downloadCsv(
        "restart-subscriptions.csv",
        [
          "رقم الطلب",
          "اسم الطالب",
          "رقم الطالب",
          "الباقة",
          "المبلغ",
          "وسيلة الدفع",
          "بيانات التحويل",
          "الحالة",
          "تاريخ الطلب",
          "تاريخ التفعيل",
          "ملاحظة",
        ],
        rows,
      );
    } catch {
      setDashboardError("تعذر الاتصال بالخادم.");
    }
  };

  const handleExportPeople = async () => {
    setDashboardError("");
    let pList = parents;
    let sList = students;
    if (pList === null || sList === null) {
      const data = await apiPost<{ parents: ParentItem[]; students: StudentItem[] }>("/api/admin/people", {});
      if (!data.ok) {
        setDashboardError("تعذر تحميل البيانات للتصدير.");
        return;
      }
      pList = data.parents || [];
      sList = data.students || [];
      setParents(pList);
      setStudents(sList);
    }
    if (section === "parents") {
      const rows = pList.flatMap((parent) =>
        parent.children.length
          ? parent.children.map((child) => [
              parent.names.join(" / ") || "غير محدد",
              parent.relations.map((r) => RELATION_LABEL[r] || r).join(" / ") || "—",
              parent.phone,
              child.name,
              child.phone,
              parent.banned ? "محظور" : "نشط",
            ])
          : [
              [
                parent.names.join(" / ") || "غير محدد",
                parent.relations.map((r) => RELATION_LABEL[r] || r).join(" / ") || "—",
                parent.phone,
                "",
                "",
                parent.banned ? "محظور" : "نشط",
              ],
            ],
      );
      downloadCsv(
        "restart-parents.csv",
        ["اسم ولي الأمر", "صلة القرابة", "رقم ولي الأمر", "اسم الطالب المرتبط", "رقم الطالب", "الحالة"],
        rows,
      );
    } else {
      const rows = sList.map((student) => [
        student.name,
        student.phone,
        student.parentName || "",
        RELATION_LABEL[student.parentRelation || ""] || "",
        student.parentPhone,
        formatDateAr(student.joined),
        student.ordersCount,
        student.banned ? "محظور" : "نشط",
      ]);
      downloadCsv(
        "restart-students.csv",
        [
          "اسم الطالب",
          "رقم الطالب",
          "اسم ولي الأمر",
          "صلة القرابة",
          "رقم ولي الأمر",
          "تاريخ التسجيل",
          "عدد الاشتراكات",
          "الحالة",
        ],
        rows,
      );
    }
  };

  const handleAddTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSystemAdmin) return;
    setAddingTeam(true);
    setDashboardError("");
    try {
      const res = await apiPost("/api/admin/team/add", {
        name: teamName.trim(),
        username: teamUsername.trim(),
        password: teamPassword,
      });
      if (!res.ok) {
        setDashboardError(ERROR_MESSAGES[res.err || ""] || "تعذر إضافة العضو.");
        return;
      }
      setTeamName("");
      setTeamUsername("");
      setTeamPassword("");
      setShowTeamPassword(false);
      await loadTeam();
    } catch {
      setDashboardError("تعذر الاتصال بالخادم.");
    } finally {
      setAddingTeam(false);
    }
  };

  const handleExportTeam = async () => {
    if (!isSystemAdmin) return;
    setDashboardError("");
    try {
      const data = await apiPost<{ members: TeamMember[] }>("/api/admin/team", {});
      if (!data.ok) {
        setDashboardError(ERROR_MESSAGES[data.err || ""] || "تعذر تصدير شيت تيم المنصة.");
        return;
      }
      const members = data.members || [];
      setTeam(members);
      const rows = members.map((member, index) => [
        index + 1,
        member.name || member.username,
        member.username,
        "عضو إدارة المنصة",
        formatDateAr(member.createdAt),
      ]);
      downloadCsv(
        "restart-team.csv",
        ["م", "الاسم", "اسم المستخدم", "الصلاحية", "تاريخ الإضافة"],
        rows,
      );
    } catch {
      setDashboardError("تعذر الاتصال بالخادم.");
    }
  };

  const handleRemoveTeam = async (id: string) => {
    if (!isSystemAdmin) return;
    setDashboardError("");
    try {
      const res = await apiPost("/api/admin/team/remove", { id });
      if (!res.ok) {
        setDashboardError(ERROR_MESSAGES[res.err || ""] || "تعذر حذف العضو.");
        return;
      }
      setConfirmRemoveId(null);
      await loadTeam();
    } catch {
      setDashboardError("تعذر الاتصال بالخادم.");
    }
  };

  const handleLogout = async () => {
    try {
      await apiPost("/api/admin/logout", {});
    } finally {
      setParents(null);
      setStudents(null);
      setTeam([]);
      setSupportThreads([]);
      setIsSystemAdmin(false);
      setLoggedUsername("");
      setLoggedFullName("");
      setSection("orders");
      setLoggedIn(false);
    }
  };

  const unreadSupportCount = supportThreads.reduce((s, t) => s + Number(t.unreadForAdmin || 0), 0);

  return (
    <main className={loggedIn ? "w-full pb-16" : "w-[min(1160px,calc(100%-clamp(20px,4vw,48px)))] mx-auto pt-5 sm:pt-7 pb-12"}>
      <header
        className={
          loggedIn
            ? "sticky top-0 z-40 w-full max-w-full bg-[var(--panel)]/95 backdrop-blur-md border-b border-[var(--edge)] shadow-[0_8px_24px_#0004] px-3 sm:px-5 lg:px-6 pt-2.5 pb-2 mb-4 sm:mb-5"
            : "flex flex-wrap items-center justify-between gap-3 mb-6 sm:mb-7 w-full min-w-0"
        }
      >
        <div className={loggedIn ? "w-[min(1240px,100%)] max-w-full mx-auto space-y-2" : "contents"}>
          <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 w-full min-w-0">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 sm:flex-none">
              <img
                src="/assets/restart-logo.jpeg"
                alt="Restart Baccalureate"
                className={`${loggedIn ? "w-10 h-10 sm:w-11 sm:h-11" : "w-12 h-12 sm:w-14 sm:h-14"} rounded-xl sm:rounded-2xl object-cover border border-[var(--edge)] shrink-0`}
              />
              <div className="min-w-0">
                <h1 className={`${loggedIn ? "text-[16px] sm:text-[21px]" : "text-[clamp(18px,4vw,27px)]"} font-bold m-0 leading-tight truncate`}>
                  Restart Baccalureate
                </h1>
                <p className="mt-0.5 mb-0 text-[var(--mut)] text-[12.5px] flex items-center gap-1.5 truncate">
                  {loggedIn ? (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5 text-[var(--gold)] shrink-0" />
                      <span className="truncate">
                        {isSystemAdmin
                          ? "مدير النظام (صلاحيات كاملة)"
                          : `إدارة المنصة · ${loggedFullName || loggedUsername}`}
                      </span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5 text-[var(--gold)] shrink-0" />
                      <span>بوابة الدخول المخصصة للإدارة</span>
                    </>
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap max-w-full">
              {loggedIn && <WhatsAppFollowButton compact />}
              {loggedIn && <PWAInstallButton compact />}
              {!loggedIn && onBackHome && (
                <button
                  type="button"
                  onClick={onBackHome}
                  className="rb-btn rb-btn-gh text-[13.5px]"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>العودة للرئيسية</span>
                </button>
              )}
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="تغيير المظهر"
                className="rb-btn rb-btn-gh px-3 min-h-[40px]"
              >
                {light ? <Moon className="w-[18px] h-[18px]" /> : <Sun className="w-[18px] h-[18px]" />}
              </button>
              {loggedIn && (
                <button type="button" onClick={handleLogout} className="rb-btn rb-btn-gh text-[13px] min-h-[40px] px-3">
                  <LogOut className="w-4 h-4" />
                  <span className="hidden sm:inline">تسجيل الخروج</span>
                </button>
              )}
            </div>
          </div>

          {loggedIn && (
            <div
              className="w-full max-w-full flex gap-1.5 overflow-x-auto pb-0.5 pt-1 border-t border-[var(--line)]"
              role="group"
              aria-label="أقسام لوحة التحكم"
            >
              <button
                type="button"
                onClick={() => handleSectionChange("orders")}
                aria-pressed={section === "orders"}
                className={`rb-btn min-h-[40px] px-3 text-[13.5px] shrink-0 ${
                  section === "orders" ? "rb-btn-pri" : "rb-btn-gh"
                }`}
              >
                <CreditCard className="w-4 h-4" />
                <span>الدفع والاشتراكات</span>
              </button>
              <button
                type="button"
                onClick={() => handleSectionChange("edits")}
                aria-pressed={section === "edits"}
                className={`rb-btn min-h-[40px] px-3 text-[13.5px] shrink-0 ${
                  section === "edits" ? "rb-btn-pri" : "rb-btn-gh"
                }`}
              >
                <FilePenLine className="w-4 h-4" />
                <span>طلبات التعديل</span>
                {pendingEditsCount > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[20px] h-[20px] px-1 rounded-full bg-[#dc2626] text-white text-[11px] font-bold tabular">
                    {AR(pendingEditsCount)}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => handleSectionChange("parents")}
                aria-pressed={section === "parents"}
                className={`rb-btn min-h-[40px] px-3 text-[13.5px] shrink-0 ${
                  section === "parents" ? "rb-btn-pri" : "rb-btn-gh"
                }`}
              >
                <Users className="w-4 h-4" />
                <span>أولياء الأمور</span>
              </button>
              <button
                type="button"
                onClick={() => handleSectionChange("students")}
                aria-pressed={section === "students"}
                className={`rb-btn min-h-[40px] px-3 text-[13.5px] shrink-0 ${
                  section === "students" ? "rb-btn-pri" : "rb-btn-gh"
                }`}
              >
                <GraduationCap className="w-4 h-4" />
                <span>الطلاب</span>
              </button>
              <button
                type="button"
                onClick={() => handleSectionChange("support")}
                aria-pressed={section === "support"}
                className={`rb-btn min-h-[40px] px-3 text-[13.5px] shrink-0 ${
                  section === "support" ? "rb-btn-pri" : "rb-btn-gh"
                }`}
              >
                <MessageSquare className="w-4 h-4" />
                <span>شات الدعم</span>
                {unreadSupportCount > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[20px] h-[20px] px-1 rounded-full bg-[#dc2626] text-white text-[11px] font-bold tabular">
                    {AR(unreadSupportCount)}
                  </span>
                )}
              </button>
              {isSystemAdmin && (
                <button
                  type="button"
                  onClick={() => handleSectionChange("team")}
                  aria-pressed={section === "team"}
                  className={`rb-btn min-h-[40px] px-3 text-[13.5px] shrink-0 ${
                    section === "team" ? "rb-btn-pri" : "rb-btn-gh"
                  }`}
                >
                  <UserCog className="w-4 h-4" />
                  <span>Team المنصة</span>
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      <div className={loggedIn ? "w-[min(1240px,calc(100%-clamp(20px,4vw,48px)))] mx-auto" : ""}>
      {checkingSession ? (
        <div className="rb-pnl p-8 text-center text-[var(--mut)] flex flex-col items-center gap-2">
          <Clock className="w-7 h-7 text-[var(--gold)]" />
          <span>جارٍ التحقق من الصلاحيات...</span>
        </div>
      ) : !loggedIn ? (
        needsSetup ? (
          <section className="rb-pnl max-w-[460px] mx-auto my-8 p-6 sm:p-7">
            <div className="w-12 h-12 rounded-[14px] bg-[#f2b6321f] border border-[#f2b63255] grid place-items-center text-[var(--gold)] mb-3">
              <KeyRound className="w-6 h-6" />
            </div>
            <h2 className="text-[22px] font-bold mb-2">إعداد حساب مدير النظام</h2>
            <p className="text-[var(--mut)] text-[14px] mb-5">
              لم يتم تعيين <bdi dir="ltr">ADMIN_PASSWORD</bdi> في متغيرات البيئة بعد. أنشئ كلمة مرور مدير النظام مرة واحدة (12 حرفًا على الأقل).
            </p>
            <form onSubmit={handleSetupSubmit} className="space-y-4">
              <div>
                <label htmlFor="setup-pass" className="text-[14px] font-bold mb-1.5 flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-[var(--gold)]" />
                  <span>كلمة مرور مدير النظام (12 حرفًا على الأقل)</span>
                </label>
                <div className="flex gap-2">
                  <input
                    id="setup-pass"
                    type={showPassword ? "text" : "password"}
                    className="rb-input flex-1"
                    minLength={12}
                    maxLength={128}
                    required
                    value={setupPassword}
                    onChange={(e) => setSetupPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    className="rb-btn rb-btn-gh px-3"
                    aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                  >
                    {showPassword ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="setup-confirm" className="text-[14px] font-bold mb-1.5 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[var(--gold)]" />
                  <span>تأكيد كلمة المرور</span>
                </label>
                <input
                  id="setup-confirm"
                  type={showPassword ? "text" : "password"}
                  className="rb-input"
                  minLength={12}
                  maxLength={128}
                  required
                  value={setupConfirm}
                  onChange={(e) => setSetupConfirm(e.target.value)}
                />
              </div>
              <button type="submit" disabled={loginBusy} className="rb-btn rb-btn-pri w-full">
                <ShieldCheck className="w-[18px] h-[18px]" />
                <span>{loginBusy ? "جارٍ الحفظ..." : "حفظ كلمة المرور والدخول"}</span>
              </button>
              {loginError && (
                <p className="text-[var(--bad)] text-[14px] m-0 flex items-center gap-1.5" role="alert">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{loginError}</span>
                </p>
              )}
            </form>
          </section>
        ) : (
          <section className="rb-pnl max-w-[440px] mx-auto my-8 p-6 sm:p-7">
            <div className="w-12 h-12 rounded-[14px] bg-[#f2b6321f] border border-[#f2b63255] grid place-items-center text-[var(--gold)] mb-3">
              <Shield className="w-6 h-6" />
            </div>
            <h2 className="text-[22px] font-bold mb-2">دخول مصرح له فقط</h2>
            <p className="text-[var(--mut)] text-[14px] mb-4">
              هذه الصفحة مخصصة لمدير النظام وأعضاء إدارة المنصة فقط.
            </p>
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label htmlFor="adminUsername" className="text-[14px] mb-1.5 flex items-center gap-1.5">
                  <User className="w-4 h-4 text-[var(--gold)]" />
                  <span>اسم المستخدم <span className="text-[var(--mut)]">(اتركه فارغًا لمدير النظام)</span></span>
                </label>
                <input
                  id="adminUsername"
                  type="text"
                  autoComplete="username"
                  className="rb-input"
                  value={adminUsername}
                  onChange={(e) => setAdminUsername(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="adminPassword" className="text-[14px] mb-1.5 flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-[var(--gold)]" />
                  <span>كلمة المرور</span>
                </label>
                <div className="flex gap-2">
                  <input
                    id="adminPassword"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    className="rb-input flex-1"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                    aria-pressed={showPassword}
                    className="rb-btn rb-btn-gh px-3"
                  >
                    {showPassword ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
                  </button>
                </div>
              </div>

              <button type="submit" disabled={loginBusy} className="rb-btn rb-btn-pri w-full">
                <LogIn className="w-[18px] h-[18px]" />
                <span>{loginBusy ? "جارٍ الدخول..." : "دخول"}</span>
              </button>

              {loginError && (
                <p className="text-[var(--bad)] text-[14px] m-0 flex items-center gap-1.5" role="alert">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{loginError}</span>
                </p>
              )}
            </form>
          </section>
        )
      ) : (
        <section>
          {dashboardError && (
            <p className="text-[var(--bad)] text-[14px] my-3 flex items-center gap-1.5" role="alert">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{dashboardError}</span>
            </p>
          )}

          {section === "orders" && (
            <section>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-4">
                {[
                  { label: "قيد الانتظار", value: AR(stats.pending), Icon: Clock, color: "text-[var(--wait)]" },
                  { label: "مقبولة", value: AR(stats.approved), Icon: CheckCircle2, color: "text-[var(--ok)]" },
                  { label: "مرفوضة", value: AR(stats.rejected), Icon: XCircle, color: "text-[var(--bad)]" },
                  {
                    label: "إجمالي المقبول",
                    value: `${Number(stats.money || 0).toLocaleString("ar-EG")} ج.م`,
                    Icon: Wallet,
                    color: "text-[var(--gold)]",
                  },
                ].map(({ label, value, Icon, color }) => (
                  <div
                    key={label}
                    className="bg-[var(--panel2)] border border-[var(--edge)] rounded-[14px] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--mut)] text-[12px]">{label}</span>
                      <Icon className={`w-4 h-4 ${color}`} />
                    </div>
                    <strong className="block mt-1 text-[19px] tabular">{value}</strong>
                  </div>
                ))}
              </div>

              <div className="flex justify-start my-3">
                <button type="button" onClick={handleExportOrders} className="rb-btn rb-btn-gh">
                  <Download className="w-4 h-4" />
                  <span>تنزيل اشتراكات Excel (CSV)</span>
                </button>
              </div>

              <div className="flex gap-2 flex-wrap my-4" role="group" aria-label="حالة الاشتراك">
                {(["pending", "approved", "rejected"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    aria-pressed={orderStatus === st}
                    onClick={() => handleStatusChange(st)}
                    className={`rb-btn ${orderStatus === st ? "rb-btn-pri" : "rb-btn-gh"}`}
                  >
                    {st === "pending" ? "قيد الانتظار" : st === "approved" ? "مقبولة" : "مرفوضة"}
                  </button>
                ))}
              </div>

              <div className="grid gap-3" aria-live="polite">
                {ordersLoading ? (
                  <div className="text-[var(--mut)] text-center py-8 border border-dashed border-[var(--edge)] rounded-[15px]">
                    جارٍ تحميل الاشتراكات...
                  </div>
                ) : orders.length === 0 ? (
                  <div className="text-[var(--mut)] text-center py-8 border border-dashed border-[var(--edge)] rounded-[15px]">
                    لا توجد اشتراكات في هذه الحالة.
                  </div>
                ) : (
                  orders.map((order) => (
                    <article
                      key={order.id}
                      className="border border-[var(--edge)] bg-[var(--panel2)] rounded-[15px] p-4"
                    >
                      <div className="flex flex-col sm:flex-row sm:justify-between gap-2 items-start">
                        <div>
                          <h3 className="text-[17px] font-bold m-0 mb-1.5 flex items-center gap-1.5">
                            <GraduationCap className="w-4 h-4 text-[var(--gold)]" />
                            <span>{order.name || "طالب"}</span>
                          </h3>
                          <p className="text-[var(--mut)] text-[14px] my-1 flex items-center gap-1.5">
                            <Phone className="w-3.5 h-3.5" />
                            <span>رقم الطالب: {order.phone || "غير متوفر"}</span>
                          </p>
                          <p className="text-[var(--mut)] text-[14px] my-1 flex items-center gap-1.5 flex-wrap">
                            <BookOpen className="w-3.5 h-3.5" />
                            <span>رقم الطلب: {order.id} · الكورس / الباقة:</span>
                            <b className="text-[var(--tx)]">{PRODUCT_LABELS[order.product] || order.product || "غير محددة"}</b>
                          </p>
                        </div>
                        <span className="text-[var(--gold)] text-[13px] font-bold inline-flex items-center gap-1">
                          <StatusGlyph status={order.status} />
                          <span>{STATUS_TEXT[order.status] || order.status}</span>
                        </span>
                      </div>
                      <p className="text-[var(--mut)] text-[14px] my-1 flex items-center gap-1.5 flex-wrap">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>
                          تاريخ الطلب: {formatDateAr(order.created)} · القيمة:{" "}
                          {Number(order.price || 0).toLocaleString("ar-EG")} ج.م
                        </span>
                      </p>
                      {order.sender && (
                        <p className="text-[var(--mut)] text-[14px] my-1">بيانات التحويل: {order.sender}</p>
                      )}
                      {order.note && (
                        <p className="text-[var(--mut)] text-[14px] my-1">ملاحظة: {order.note}</p>
                      )}
                      <div className="flex gap-2 flex-wrap mt-3.5">
                        <button
                          type="button"
                          onClick={() => handleViewReceipt(order.id)}
                          className="rb-btn rb-btn-gh"
                        >
                          <Image className="w-4 h-4" />
                          <span>عرض إيصال الدفع</span>
                        </button>
                        {order.status === "pending" && (
                          <>
                            <button
                              type="button"
                              disabled={decidingId === order.id}
                              onClick={() => handleDecision(order.id, "approved")}
                              className="rb-btn bg-[#174d3e] text-[#d7ffec] border-0"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>قبول الاشتراك</span>
                            </button>
                            <button
                              type="button"
                              disabled={decidingId === order.id}
                              onClick={() => handleDecision(order.id, "rejected")}
                              className="rb-btn bg-[#5b252b] text-[#ffd9d9] border-0"
                            >
                              <XCircle className="w-4 h-4" />
                              <span>رفض</span>
                            </button>
                          </>
                        )}
                      </div>
                    </article>
                  ))
                )}
              </div>
            </section>
          )}

          {section === "edits" && (
            <section>
              <p className="text-[var(--mut)] text-[13px] mb-3">
                طلبات تعديل بيانات الطلاب. لا تُطبَّق التغييرات إلا بموافقة مدير النظام أو أحد أعضاء إدارة المنصة وولي الأمر معًا.
              </p>

              <div className="flex gap-2 flex-wrap my-4" role="group" aria-label="حالة طلبات التعديل">
                {(["pending", "approved", "rejected", "all"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    aria-pressed={editStatusFilter === st}
                    onClick={() => {
                      setEditStatusFilter(st);
                      loadProfileEdits(st);
                    }}
                    className={`rb-btn ${editStatusFilter === st ? "rb-btn-pri" : "rb-btn-gh"}`}
                  >
                    {st === "pending"
                      ? "قيد المراجعة"
                      : st === "approved"
                        ? "معتمدة"
                        : st === "rejected"
                          ? "مرفوضة"
                          : "الكل"}
                  </button>
                ))}
              </div>

              <div className="grid gap-3" aria-live="polite">
                {editsLoading ? (
                  <div className="text-[var(--mut)] text-center py-8 border border-dashed border-[var(--edge)] rounded-[15px]">
                    جارٍ تحميل طلبات التعديل...
                  </div>
                ) : editRequests.length === 0 ? (
                  <div className="text-[var(--mut)] text-center py-8 border border-dashed border-[var(--edge)] rounded-[15px]">
                    لا توجد طلبات تعديل في هذه الحالة.
                  </div>
                ) : (
                  editRequests.map((reqItem) => (
                    <article
                      key={reqItem.id}
                      className="border border-[var(--edge)] bg-[var(--panel2)] rounded-[15px] p-4 space-y-2"
                    >
                      <div className="flex flex-wrap justify-between items-center gap-2">
                        <h3 className="text-[17px] font-bold m-0 flex items-center gap-1.5">
                          <FilePenLine className="w-4 h-4 text-[var(--gold)]" />
                          <span>طلب تعديل #{reqItem.id}</span>
                        </h3>
                        <span className="text-[13px] font-bold inline-flex items-center gap-1">
                          <StatusGlyph status={reqItem.status} />
                          <span>{EDIT_STATUS_TEXT[reqItem.status] || reqItem.status}</span>
                        </span>
                      </div>

                      <div className="text-[13.5px] text-[var(--mut)] space-y-1">
                        <div>
                          الحالي: <b>{reqItem.currentName}</b> (<span dir="ltr">{reqItem.currentPhone}</span>) · ولي الأمر:{" "}
                          <b>{reqItem.currentParentName || "—"}</b> (
                          {RELATION_LABEL[reqItem.currentParentRelation] || "—"}) · هاتف:{" "}
                          <span dir="ltr">{reqItem.currentParentPhone}</span>
                        </div>
                        <div className="text-[var(--tx)]">
                          المطلوب: <b>{reqItem.requestedName}</b> (<span dir="ltr">{reqItem.requestedPhone}</span>) · ولي
                          الأمر: <b>{reqItem.requestedParentName}</b> (
                          {RELATION_LABEL[reqItem.requestedParentRelation]}) · هاتف:{" "}
                          <span dir="ltr">{reqItem.requestedParentPhone}</span>
                        </div>
                        {reqItem.reason && <div>السبب: {reqItem.reason}</div>}
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="inline-flex items-center gap-1">
                            موافقة الإدارة: <StatusGlyph status={reqItem.adminStatus} />
                            <b>{EDIT_STATUS_TEXT[reqItem.adminStatus]}</b>
                            {reqItem.adminDecidedBy ? ` (${reqItem.adminDecidedBy})` : ""}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            موافقة ولي الأمر: <StatusGlyph status={reqItem.parentStatus} />
                            <b>{EDIT_STATUS_TEXT[reqItem.parentStatus]}</b>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{formatDateAr(reqItem.createdAt)}</span>
                        </div>
                      </div>

                      {reqItem.status === "pending" && reqItem.adminStatus === "pending" && (
                        <div className="flex gap-2 flex-wrap pt-1">
                          <button
                            type="button"
                            disabled={decidingEditId === reqItem.id}
                            onClick={() => handleEditRequestDecision(reqItem.id, "approved")}
                            className="rb-btn bg-[#174d3e] text-[#d7ffec] border-0 text-[13px]"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>موافقة الإدارة</span>
                          </button>
                          <button
                            type="button"
                            disabled={decidingEditId === reqItem.id}
                            onClick={() => handleEditRequestDecision(reqItem.id, "rejected")}
                            className="rb-btn bg-[#5b252b] text-[#ffd9d9] border-0 text-[13px]"
                          >
                            <XCircle className="w-4 h-4" />
                            <span>رفض التعديل</span>
                          </button>
                        </div>
                      )}
                    </article>
                  ))
                )}
              </div>
            </section>
          )}

          {(section === "parents" || section === "students") && (
            <section>
              <div className="flex justify-between items-center flex-wrap gap-3 my-3">
                <p className="text-[var(--mut)] text-[13px] m-0">
                  {section === "parents"
                    ? "تُعرض بيانات أولياء الأمور المسجلة مع إمكانية الحظر أو فك الحظر."
                    : "بيانات الطلاب المسجلة في المنصة مع إمكانية الحظر أو فك الحظر."}
                </p>
                <button type="button" onClick={handleExportPeople} className="rb-btn rb-btn-gh">
                  <Download className="w-4 h-4" />
                  <span>{section === "parents" ? "تنزيل أولياء الأمور Excel (CSV)" : "تنزيل الطلاب Excel (CSV)"}</span>
                </button>
              </div>

              <div className="grid gap-3" aria-live="polite">
                {peopleLoading ? (
                  <div className="text-[var(--mut)] text-center py-8 border border-dashed border-[var(--edge)] rounded-[15px]">
                    جارٍ التحميل...
                  </div>
                ) : section === "parents" ? (
                  !parents || parents.length === 0 ? (
                    <div className="text-[var(--mut)] text-center py-8 border border-dashed border-[var(--edge)] rounded-[15px]">
                      لا توجد بيانات لعرضها حتى الآن.
                    </div>
                  ) : (
                    parents.map((record) => {
                      const key = `parent:${record.phone}`;
                      const isConfirming = banTargetKey === key;
                      return (
                        <article
                          key={record.phone}
                          className="border border-[var(--edge)] bg-[var(--panel2)] rounded-[15px] p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                            <h3 className="text-[17px] font-bold m-0 flex items-center gap-1.5 flex-wrap">
                              <Users className="w-4 h-4 text-[var(--gold)] shrink-0" />
                              <span>
                                {record.names.length > 0 ? record.names.join(" / ") : "ولي أمر"} ·{" "}
                                {record.relations.length > 0
                                  ? record.relations.map((r) => RELATION_LABEL[r] || r).join(" / ")
                                  : "غير محدد"}{" "}
                                · <span dir="ltr">{record.phone}</span>
                              </span>
                            </h3>
                            {record.banned && (
                              <span className="text-[12.5px] font-bold text-[var(--bad)] bg-[#5b252b44] px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
                                <Ban className="w-3.5 h-3.5" />
                                <span>محظور</span>
                              </span>
                            )}
                          </div>
                          <p className="text-[var(--mut)] text-[14px] my-1">
                            عدد الأبناء المسجلين: {record.children.length}
                          </p>
                          <p className="text-[var(--mut)] text-[14px] my-1">
                            الأبناء: {record.children.map((c) => `${c.name} (${c.phone})`).join("، ") || "—"}
                          </p>
                          {record.banned && record.bannedReason && (
                            <p className="text-[var(--bad)] text-[13px] my-1">سبب الحظر: {record.bannedReason}</p>
                          )}

                          <div className="mt-3 flex flex-wrap gap-2 items-center">
                            {record.banned ? (
                              <button
                                type="button"
                                disabled={banBusyKey === key}
                                onClick={() => handleBanToggle("parent", { phone: record.phone }, false, key)}
                                className="rb-btn bg-[#174d3e] text-[#d7ffec] border-0 text-[13px]"
                              >
                                <ShieldCheck className="w-4 h-4" />
                                <span>فك حظر ولي الأمر</span>
                              </button>
                            ) : isConfirming ? (
                              <div className="flex flex-wrap gap-2 items-center w-full">
                                <input
                                  className="rb-input flex-1 min-w-[200px]"
                                  maxLength={200}
                                  placeholder="سبب الحظر (اختياري)"
                                  value={banReasonInput}
                                  onChange={(e) => setBanReasonInput(e.target.value)}
                                />
                                <button
                                  type="button"
                                  disabled={banBusyKey === key}
                                  onClick={() => handleBanToggle("parent", { phone: record.phone }, true, key)}
                                  className="rb-btn bg-[#5b252b] text-[#ffd9d9] border-0 text-[13px]"
                                >
                                  <Ban className="w-4 h-4" />
                                  <span>تأكيد الحظر</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setBanTargetKey(null);
                                    setBanReasonInput("");
                                  }}
                                  className="rb-btn rb-btn-gh text-[13px]"
                                >
                                  إلغاء
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setBanTargetKey(key);
                                  setBanReasonInput("");
                                }}
                                className="rb-btn bg-[#5b252b] text-[#ffd9d9] border-0 text-[13px]"
                              >
                                <Ban className="w-4 h-4" />
                                <span>حظر من المنصة</span>
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })
                  )
                ) : !students || students.length === 0 ? (
                  <div className="text-[var(--mut)] text-center py-8 border border-dashed border-[var(--edge)] rounded-[15px]">
                    لا توجد بيانات لعرضها حتى الآن.
                  </div>
                ) : (
                  students.map((record) => {
                    const key = `student:${record.id}`;
                    const isConfirming = banTargetKey === key;
                    return (
                      <article
                        key={record.id}
                        className="border border-[var(--edge)] bg-[var(--panel2)] rounded-[15px] p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                          <h3 className="text-[17px] font-bold m-0 flex items-center gap-1.5">
                            <GraduationCap className="w-4 h-4 text-[var(--gold)]" />
                            <span>{record.name}</span>
                          </h3>
                          {record.banned && (
                            <span className="text-[12.5px] font-bold text-[var(--bad)] bg-[#5b252b44] px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
                              <Ban className="w-3.5 h-3.5" />
                              <span>محظور</span>
                            </span>
                          )}
                        </div>
                        <p className="text-[var(--mut)] text-[14px] my-1">
                          رقم الطالب: <span dir="ltr">{record.phone}</span> · ولي الأمر:{" "}
                          {record.parentName || "غير مسجل"}
                          {record.parentRelation
                            ? ` (${RELATION_LABEL[record.parentRelation] || record.parentRelation})`
                            : ""}{" "}
                          · هاتف ولي الأمر: <span dir="ltr">{record.parentPhone || "غير مسجل"}</span>
                        </p>
                        <p className="text-[var(--mut)] text-[14px] my-1">
                          تاريخ التسجيل: {formatDateAr(record.joined)} · عدد الاشتراكات: {record.ordersCount}
                        </p>
                        {record.banned && record.bannedReason && (
                          <p className="text-[var(--bad)] text-[13px] my-1">سبب الحظر: {record.bannedReason}</p>
                        )}

                        <div className="mt-3 flex flex-wrap gap-2 items-center">
                          {record.banned ? (
                            <button
                              type="button"
                              disabled={banBusyKey === key}
                              onClick={() => handleBanToggle("student", { id: record.id }, false, key)}
                              className="rb-btn bg-[#174d3e] text-[#d7ffec] border-0 text-[13px]"
                            >
                              <ShieldCheck className="w-4 h-4" />
                              <span>فك حظر الطالب</span>
                            </button>
                          ) : isConfirming ? (
                            <div className="flex flex-wrap gap-2 items-center w-full">
                              <input
                                className="rb-input flex-1 min-w-[200px]"
                                maxLength={200}
                                placeholder="سبب الحظر (اختياري)"
                                value={banReasonInput}
                                onChange={(e) => setBanReasonInput(e.target.value)}
                              />
                              <button
                                type="button"
                                disabled={banBusyKey === key}
                                onClick={() => handleBanToggle("student", { id: record.id }, true, key)}
                                className="rb-btn bg-[#5b252b] text-[#ffd9d9] border-0 text-[13px]"
                              >
                                <Ban className="w-4 h-4" />
                                <span>تأكيد الحظر</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setBanTargetKey(null);
                                  setBanReasonInput("");
                                }}
                                className="rb-btn rb-btn-gh text-[13px]"
                              >
                                إلغاء
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setBanTargetKey(key);
                                setBanReasonInput("");
                              }}
                              className="rb-btn bg-[#5b252b] text-[#ffd9d9] border-0 text-[13px]"
                            >
                              <Ban className="w-4 h-4" />
                              <span>حظر من المنصة</span>
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </section>
          )}

          {section === "team" && isSystemAdmin && (
            <section>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
                <div>
                  <h2 className="text-[20px] font-bold m-0 flex items-center gap-2">
                    <UserCog className="w-5 h-5 text-[var(--gold)]" />
                    <span>Team المنصة</span>
                  </h2>
                  <p className="text-[var(--mut)] text-[13px] mt-1 mb-0">
                    خاص بمدير النظام فقط. أضف حسابات أعضاء إدارة المنصة بالاسم واسم المستخدم وكلمة المرور مع ربط القائمة بشيت Excel.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExportTeam}
                  className="rb-btn rb-btn-pri text-[13.5px]"
                >
                  <Download className="w-4 h-4" />
                  <span>تنزيل شيت تيم المنصة Excel (CSV)</span>
                </button>
              </div>

              <form onSubmit={handleAddTeam} className="rb-pnl max-w-[560px] p-5 my-5 space-y-3.5">
                <div>
                  <label htmlFor="teamName" className="text-[14px] mb-1.5 flex items-center gap-1.5">
                    <User className="w-4 h-4 text-[var(--gold)]" />
                    <span>اسم عضو المنصة</span>
                  </label>
                  <input
                    id="teamName"
                    type="text"
                    className="rb-input"
                    autoComplete="name"
                    minLength={2}
                    maxLength={60}
                    required
                    placeholder="مثال: أحمد محمود"
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="teamUsername" className="text-[14px] mb-1.5 flex items-center gap-1.5">
                    <Shield className="w-4 h-4 text-[var(--gold)]" />
                    <span>اسم المستخدم (لتسجيل الدخول)</span>
                  </label>
                  <input
                    id="teamUsername"
                    type="text"
                    dir="ltr"
                    className="rb-input text-left"
                    autoComplete="off"
                    minLength={3}
                    maxLength={30}
                    pattern="[A-Za-z0-9._-]{3,30}"
                    required
                    placeholder="مثال: ahmed.support"
                    value={teamUsername}
                    onChange={(e) => setTeamUsername(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="teamPassword" className="text-[14px] mb-1.5 flex items-center gap-1.5">
                    <Lock className="w-4 h-4 text-[var(--gold)]" />
                    <span>كلمة مرور عضو المنصة (12 حرفًا على الأقل)</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="teamPassword"
                      type={showTeamPassword ? "text" : "password"}
                      className="rb-input flex-1"
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={128}
                      required
                      value={teamPassword}
                      onChange={(e) => setTeamPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => setShowTeamPassword((prev) => !prev)}
                      aria-label={showTeamPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                      className="rb-btn rb-btn-gh px-3"
                    >
                      {showTeamPassword ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
                    </button>
                  </div>
                </div>
                <button type="submit" disabled={addingTeam} className="rb-btn rb-btn-pri w-full">
                  <UserPlus className="w-4 h-4" />
                  <span>{addingTeam ? "جارٍ الإضافة..." : "إضافة عضو"}</span>
                </button>
              </form>

              <div className="rb-pnl p-4 sm:p-5" aria-live="polite">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-[17px] font-bold m-0 flex items-center gap-2">
                      <Table className="w-4 h-4 text-[var(--gold)]" />
                      <span>شيت إكسل — أعضاء تيم المنصة</span>
                    </h3>
                    <p className="text-[var(--mut)] text-[12.5px] m-0 mt-0.5">
                      مرتبط مباشرة بقاعدة البيانات وظاهر لمدير النظام فقط ({team.length.toLocaleString("ar-EG")} عضو)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportTeam}
                    className="rb-btn rb-btn-gh text-[13px]"
                  >
                    <Download className="w-4 h-4" />
                    <span>تنزيل Excel (CSV)</span>
                  </button>
                </div>

                {teamLoading ? (
                  <div className="text-[var(--mut)] text-center py-8 border border-dashed border-[var(--edge)] rounded-[15px]">
                    جارٍ تحميل أعضاء الفريق...
                  </div>
                ) : team.length === 0 ? (
                  <div className="text-[var(--mut)] text-center py-8 border border-dashed border-[var(--edge)] rounded-[15px]">
                    لم تتم إضافة أعضاء بعد.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-[12px] border border-[var(--edge)]">
                    <table className="w-full border-collapse text-right text-[14px]">
                      <thead>
                        <tr className="bg-[var(--panel2)] text-[var(--gold)] border-b border-[var(--edge)]">
                          <th className="py-2.5 px-3 font-bold border-l border-[var(--edge)] w-12">م</th>
                          <th className="py-2.5 px-3 font-bold border-l border-[var(--edge)]">اسم العضو</th>
                          <th className="py-2.5 px-3 font-bold border-l border-[var(--edge)]">اسم المستخدم</th>
                          <th className="py-2.5 px-3 font-bold border-l border-[var(--edge)]">الصلاحية</th>
                          <th className="py-2.5 px-3 font-bold border-l border-[var(--edge)]">تاريخ الإضافة</th>
                          <th className="py-2.5 px-3 font-bold">إجراء</th>
                        </tr>
                      </thead>
                      <tbody>
                        {team.map((member, index) => (
                          <tr
                            key={member.id}
                            className="border-b last:border-b-0 border-[var(--edge)] hover:bg-[var(--panel2)]/70"
                          >
                            <td className="py-2.5 px-3 border-l border-[var(--edge)] tabular">
                              {(index + 1).toLocaleString("ar-EG")}
                            </td>
                            <td className="py-2.5 px-3 border-l border-[var(--edge)] font-bold">
                              {member.name || member.username}
                            </td>
                            <td className="py-2.5 px-3 border-l border-[var(--edge)]" dir="ltr">
                              <span className="inline-block text-left">{member.username}</span>
                            </td>
                            <td className="py-2.5 px-3 border-l border-[var(--edge)] text-[var(--gold)] font-bold">
                              عضو إدارة المنصة
                            </td>
                            <td className="py-2.5 px-3 border-l border-[var(--edge)] text-[var(--mut)] text-[13px]">
                              {formatDateAr(member.createdAt)}
                            </td>
                            <td className="py-2.5 px-3">
                              {confirmRemoveId === member.id ? (
                                <div className="flex gap-1.5 flex-wrap">
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveTeam(member.id)}
                                    className="rb-btn bg-[#5b252b] text-[#ffd9d9] border-0 text-[12.5px] py-1.5 px-2.5"
                                  >
                                    تأكيد الحذف
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmRemoveId(null)}
                                    className="rb-btn rb-btn-gh text-[12.5px] py-1.5 px-2.5"
                                  >
                                    إلغاء
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmRemoveId(member.id)}
                                  className="rb-btn bg-[#5b252b] text-[#ffd9d9] border-0 text-[12.5px] py-1.5 px-2.5"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>حذف العضو</span>
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          )}

          {section === "support" && (
            <AdminSupportPanel
              threads={supportThreads}
              workingHours={supportWorkingHours}
              isSystemAdmin={isSystemAdmin}
              loggedFullName={loggedFullName}
              loggedUsername={loggedUsername}
              onThreadUpdated={mergeSupportThread}
              onThreadRead={markSupportThreadReadLocal}
              onSessionExpired={() => {
                setLoggedIn(false);
                setLoginError(ERROR_MESSAGES.auth);
              }}
            />
          )}
        </section>
      )}

      </div>

      {receiptImg && (
        <div
          className="fixed inset-0 z-[110] bg-[#000b] grid place-items-center p-5"
          role="dialog"
          aria-modal="true"
          aria-label="صورة إيصال الدفع"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReceiptImg(null);
          }}
        >
          <button
            type="button"
            onClick={() => setReceiptImg(null)}
            className="rb-btn rb-btn-gh absolute top-4 left-4"
          >
            <X className="w-4 h-4" />
            <span>إغلاق</span>
          </button>
          <img
            src={receiptImg}
            alt="إيصال الدفع"
            className="max-w-[min(900px,100%)] max-h-[80vh] object-contain rounded-[12px]"
          />
        </div>
      )}
    </main>
  );
};
