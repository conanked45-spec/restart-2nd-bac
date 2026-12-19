import crypto from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import Database from "better-sqlite3";
import { WebSocket, WebSocketServer } from "ws";

export const PRODUCTS: Record<string, number> = {
  camp: 20,
  ar: 10,
  en: 10,
  hi: 10,
};

export const SESSION_TTL = 100 * 365 * 24 * 60 * 60 * 1000;
export const PERSISTENT_COOKIE_MAX_AGE = 10 * 365 * 24 * 60 * 60;
export const CANCEL_WINDOW = 7 * 24 * 60 * 60 * 1000;
export const MAX_BODY = 1024 * 1024;
export const WA_NUMBER = "201006318766";
export const BOT_WELCOME_MESSAGE = "أهلًا بك في منصة_Restart Baccalaureate _ أنا هنا جاهز لمساعدتك";
export const SUPPORT_HOURS_LABEL = "من الساعة 10 صباحًا حتى الساعة 10 مساءً";

export type ParentRelation = "father" | "mother";

export interface StoredUser {
  id: string;
  role: "student" | "parent";
  name: string;
  phone: string;
  parentName?: string;
  parentRelation?: ParentRelation | "";
  parentPhone?: string;
  track?: string;
  spec?: string;
  joined?: number;
  createdAt: number;
  avatar?: string;
  banned?: boolean;
  bannedReason?: string;
  bannedAt?: number;
  bannedBy?: string;
  reports?: Record<string, StudentReport>;
}

export interface ProfileEditRequest {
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
  adminDecidedAt?: number;
  parentStatus: "pending" | "approved" | "rejected";
  parentDecidedBy?: string;
  parentDecidedAt?: number;
  status: "pending" | "approved" | "rejected";
  note?: string;
  createdAt: number;
  appliedAt?: number;
}

export interface BannedParentRecord {
  phone: string;
  reason: string;
  bannedAt: number;
  bannedBy: string;
}

export interface StudentReport {
  progress?: {
    done?: Record<string, number | null>;
    todo?: Record<string, Record<string, number[]>>;
    seen?: number[];
  };
  mistakes?: unknown[];
  exams?: Record<string, { score?: number; tot?: number; total?: number; [k: string]: unknown }>;
  updatedAt?: number | null;
}

export interface StoredSession {
  tokenHash: string;
  userId: string;
  role: "student" | "parent";
  expiresAt: number;
}

export interface StoredOrder {
  id: string;
  studentId: string;
  dev: string;
  name: string;
  track: string;
  spec: string;
  sender: string;
  product: string;
  wallet: string;
  img: string;
  price: number;
  status: "pending" | "approved" | "rejected";
  note: string;
  created: number;
  decided?: number;
  activatedAt?: number;
}

export interface CancelRequest {
  id: string;
  orderId: string;
  childId: string;
  parentId: string;
  createdAt: number;
}

export interface AdminTeamMember {
  id: string;
  name?: string;
  username: string;
  passwordSalt: string;
  passwordHash: string;
  createdAt: number;
}

export interface AdminSetupRecord {
  passwordSalt: string;
  passwordHash: string;
  createdAt: number;
}

export type SupportSenderRole = "student" | "parent" | "bot" | "team" | "system";

export interface SupportMessage {
  id: string;
  threadId: string;
  senderRole: SupportSenderRole;
  senderName: string;
  senderUsername?: string;
  text: string;
  audioData?: string;
  audioDurationSec?: number;
  createdAt: number;
}

export interface SupportThread {
  id: string;
  ownerType: "student" | "parent" | "guest";
  ownerId: string;
  ownerTokenHash?: string;
  participantRole: "student" | "parent";
  participantName: string;
  participantPhone?: string;
  botWelcomedAt?: number;
  lastOffHoursNoticeAt?: number;
  unreadForAdmin: number;
  unreadForUser: number;
  updatedAt: number;
  createdAt: number;
  messages: SupportMessage[];
}

export interface PersistedAdminSession {
  tokenHash: string;
  role: "system" | "team";
  username: string;
  name: string;
  memberId: string;
  createdAt: number;
  expiresAt: number | null;
}

export interface AppStore {
  users: StoredUser[];
  sessions: StoredSession[];
  adminSessions: PersistedAdminSession[];
  orders: StoredOrder[];
  cancelRequests: CancelRequest[];
  profileEditRequests: ProfileEditRequest[];
  bannedParents: Record<string, BannedParentRecord>;
  adminTeam: AdminTeamMember[];
  adminSetup: AdminSetupRecord | null;
  supportThreads: SupportThread[];
  sessionSecret?: string;
}

export interface CreateAppOptions {
  dataFile?: string;
  sessionSecret?: string;
  adminPassword?: string;
  now?: () => number;
}

export function getCairoHour(now = Date.now()): number {
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone: "Africa/Cairo",
    hour: "numeric",
    hour12: false,
  }).format(new Date(now));
  const hour = Number(formatted);
  return Number.isFinite(hour) ? hour % 24 : new Date(now).getUTCHours();
}

export function isSupportWorkingHours(now = Date.now()): boolean {
  const hour = getCairoHour(now);
  return hour >= 10 && hour < 22;
}

export function canRequestCancellation(activatedAt: unknown, now = Date.now()): boolean {
  const activation = Number(activatedAt);
  return Number.isFinite(activation) && activation > 0 && now >= activation && now - activation <= CANCEL_WINDOW;
}

export function normalizePhone(value: unknown): string {
  const digits = String(value || "")
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/\D/g, "");
  if (digits.startsWith("0020")) return "0" + digits.slice(4);
  if (digits.startsWith("20") && digits.length === 12) return "0" + digits.slice(2);
  return digits;
}

export function validPhone(value: unknown): boolean {
  return /^01[0125]\d{8}$/.test(normalizePhone(value));
}

function makeStore(): AppStore {
  return {
    users: [],
    sessions: [],
    adminSessions: [],
    orders: [],
    cancelRequests: [],
    profileEditRequests: [],
    bannedParents: {},
    adminTeam: [],
    adminSetup: null,
    supportThreads: [],
  };
}

function normalizeName(value: unknown): string {
  return String(value || "").replace(/\s+/g, " ").trim().toLocaleLowerCase("ar-EG");
}

function cleanPersonName(value: unknown): string {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, 60);
}

function cleanSupportText(value: unknown): string {
  return String(value || "")
    .replace(/\r\n/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 1500);
}

function isValidSupportAudio(value: unknown): value is string {
  if (typeof value !== "string" || value.length < 32 || value.length > 780_000) return false;
  return /^data:audio\/(?:webm|ogg|mp4|mpeg|aac|wav)(?:\s*;\s*codecs\s*=\s*[a-zA-Z0-9.,_-]+)?\s*;\s*base64,[A-Za-z0-9+/=]+$/.test(
    value,
  );
}

function parseParentRelation(value: unknown): ParentRelation | "" {
  return value === "father" || value === "mother" ? value : "";
}

function randomId(bytes = 16): string {
  return crypto.randomBytes(bytes).toString("hex");
}

function hmacHash(value: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(value).digest("hex");
}

function safeEqual(left: unknown, right: unknown): boolean {
  const a = Buffer.from(String(left || ""));
  const b = Buffer.from(String(right || ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function hashAdminPassword(password: string, salt = crypto.randomBytes(16).toString("hex")) {
  return { salt, passwordHash: crypto.scryptSync(String(password), salt, 64).toString("hex") };
}

function escapeCsvCell(value: unknown): string {
  let text = String(value ?? "");
  if (/^\s*[=+\-@\t\r]|^[\t\r]/.test(text)) text = "'" + text;
  return `"${text.replace(/"/g, '""')}"`;
}

function buildCsvPayload(headers: string[], rows: Array<Array<unknown>>): string {
  return "\uFEFF" + [headers, ...rows].map((row) => row.map(escapeCsvCell).join(",")).join("\r\n");
}

function readCookie(request: http.IncomingMessage, name: string): string {
  const cookies = String(request.headers.cookie || "").split(";");
  for (const cookie of cookies) {
    const [key, ...value] = cookie.trim().split("=");
    if (key === name) {
      try {
        return decodeURIComponent(value.join("="));
      } catch {
        return "";
      }
    }
  }
  return "";
}

function isHttpsRequest(request: http.IncomingMessage): boolean {
  const forwarded = String(request.headers["x-forwarded-proto"] || "").split(",")[0]?.trim().toLowerCase();
  return Boolean((request as { secure?: boolean }).secure) || forwarded === "https";
}

function publicSupportThread(thread: SupportThread) {
  return {
    id: thread.id,
    ownerType: thread.ownerType,
    participantRole: thread.participantRole,
    participantName: thread.participantName,
    participantPhone: thread.participantPhone || "",
    unreadForAdmin: thread.unreadForAdmin,
    unreadForUser: thread.unreadForUser,
    updatedAt: thread.updatedAt,
    createdAt: thread.createdAt,
    messages: thread.messages,
  };
}

function publicOrder(order: StoredOrder) {
  return {
    id: order.id,
    product: order.product,
    status: order.status,
    note: order.note || "",
    created: order.created,
    activatedAt: order.activatedAt || null,
  };
}

function publicStudent(user: StoredUser, orders: StoredOrder[]) {
  const plans = Object.entries(user.reports || {}).map(([plan, report]) => {
    const done =
      report.progress && report.progress.done
        ? Object.values(report.progress.done).filter((value) => value !== null && value !== undefined).length
        : 0;
    const todo = report.progress && report.progress.todo;
    const tasks =
      todo && typeof todo === "object"
        ? Object.values(todo).reduce(
            (sum, day) =>
              sum +
              (day && typeof day === "object"
                ? Object.values(day).reduce(
                    (daySum, checks) =>
                      daySum +
                      (Array.isArray(checks) ? checks.filter(Boolean).length : checks ? 1 : 0),
                    0,
                  )
                : 0),
            0,
          )
        : 0;
    const exams = report.exams && typeof report.exams === "object" ? Object.values(report.exams) : [];
    const totalQuestions = exams.reduce((sum, exam) => sum + (Number(exam.total || exam.tot) || 0), 0);
    const correctAnswers = exams.reduce((sum, exam) => sum + (Number(exam.score) || 0), 0);
    return {
      plan,
      completedDays: done,
      completedTasks: tasks,
      mistakeCount: Array.isArray(report.mistakes) ? report.mistakes.length : 0,
      examCount: exams.length,
      averageScore: totalQuestions ? Math.round((correctAnswers / totalQuestions) * 100) : null,
      updatedAt: report.updatedAt || null,
    };
  });
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    parentName: user.parentName || "",
    parentRelation: user.parentRelation || "",
    track: user.track || "",
    spec: user.spec || "",
    joined: user.joined || user.createdAt,
    banned: Boolean(user.banned),
    bannedReason: user.bannedReason || "",
    plans,
    orders: orders.map(publicOrder),
  };
}

function publicStudentProfile(user: StoredUser) {
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    parentName: user.parentName || "",
    parentRelation: user.parentRelation || "",
    parentPhone: user.parentPhone || "",
    track: user.track || "",
    spec: user.spec || "",
    joined: user.joined,
    avatar: user.avatar || "",
    profileLocked: Boolean(user.parentName && user.parentRelation),
  };
}

type AdminSessionRecord = PersistedAdminSession;

export async function createBackendApp(options: CreateAppOptions = {}) {
  const rootDir = process.cwd();
  const dataFile = options.dataFile || process.env.DATABASE_FILE || path.join(rootDir, "data", "restart.sqlite");
  const configuredSessionSecret = options.sessionSecret ?? (process.env.SESSION_SECRET || "");
  const envAdminPassword = options.adminPassword !== undefined ? options.adminPassword : (process.env.ADMIN_PASSWORD || "");
  const nowFn = options.now || (() => Date.now());

  const requestLimits = new Map<string, number[]>();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024 });
  const adminSockets = new Set<WebSocket>();
  const threadSockets = new Map<string, Set<WebSocket>>();
  const userSockets = new Map<string, Set<WebSocket>>();

  let state: AppStore = makeStore();
  let database: Database.Database | undefined;
  let saveState: (payload: string) => void;
  let queue: Promise<unknown> = Promise.resolve();

  await fs.mkdir(path.dirname(dataFile), { recursive: true });
  database = new Database(dataFile);
  database.pragma("journal_mode = WAL");
  database.pragma("synchronous = FULL");
  database.pragma("busy_timeout = 5000");
  database.exec("CREATE TABLE IF NOT EXISTS app_state (key TEXT PRIMARY KEY, payload TEXT NOT NULL)");

  const upsertStmt = database.prepare(
    "INSERT INTO app_state (key, payload) VALUES ('main', ?) ON CONFLICT(key) DO UPDATE SET payload = excluded.payload",
  );
  saveState = database.transaction((payload: string) => {
    upsertStmt.run(payload);
  });

  const row = database.prepare("SELECT payload FROM app_state WHERE key = 'main'").get() as
    | { payload: string }
    | undefined;
  if (row) {
    const parsed = JSON.parse(row.payload);
    state = {
      ...makeStore(),
      ...parsed,
      users: Array.isArray(parsed.users) ? parsed.users.filter((u: unknown) => Boolean(u && typeof u === "object")) : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions.filter((s: unknown) => Boolean(s && typeof s === "object")) : [],
      adminSessions: Array.isArray(parsed.adminSessions)
        ? parsed.adminSessions.filter((s: unknown) => Boolean(s && typeof s === "object"))
        : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders.filter((o: unknown) => Boolean(o && typeof o === "object")) : [],
      cancelRequests: Array.isArray(parsed.cancelRequests)
        ? parsed.cancelRequests.filter((c: unknown) => Boolean(c && typeof c === "object"))
        : [],
      profileEditRequests: Array.isArray(parsed.profileEditRequests)
        ? parsed.profileEditRequests.filter((r: unknown) => Boolean(r && typeof r === "object"))
        : [],
      bannedParents:
        parsed.bannedParents && typeof parsed.bannedParents === "object" && !Array.isArray(parsed.bannedParents)
          ? parsed.bannedParents
          : {},
      adminTeam: Array.isArray(parsed.adminTeam)
        ? parsed.adminTeam.filter((m: unknown) => Boolean(m && typeof m === "object"))
        : [],
      supportThreads: Array.isArray(parsed.supportThreads)
        ? parsed.supportThreads.filter((t: unknown) => Boolean(t && typeof t === "object"))
        : [],
    };
  }

  let sessionSecret = configuredSessionSecret;
  if (!sessionSecret) {
    if (typeof state.sessionSecret === "string" && state.sessionSecret.length >= 32) {
      sessionSecret = state.sessionSecret;
    } else {
      sessionSecret = crypto.randomBytes(32).toString("hex");
      state.sessionSecret = sessionSecret;
    }
  }

  saveState(JSON.stringify(state));

  function persist() {
    saveState(JSON.stringify(state));
  }

  function ensureParentUserRecord(
    store: AppStore,
    phone: string,
    parentName: string,
    parentRelation: ParentRelation | "",
  ): StoredUser | null {
    const normalized = normalizePhone(phone);
    if (!validPhone(normalized)) return null;
    const existing = store.users.find((u) => u.role === "parent" && u.phone === normalized);
    if (existing) {
      if (parentName && !existing.name) existing.name = parentName;
      if (parentRelation && !existing.parentRelation) existing.parentRelation = parentRelation;
      return existing;
    }
    const created: StoredUser = {
      id: randomId(),
      role: "parent",
      name: parentName || "ولي أمر",
      parentRelation: parentRelation || "",
      phone: normalized,
      createdAt: Date.now(),
    };
    store.users.push(created);
    return created;
  }

  function mutate<T>(callback: (store: AppStore) => T | Promise<T>): Promise<T> {
    const operation = queue.then(async () => {
      const result = await callback(state);
      persist();
      return result;
    });
    queue = operation.catch(() => {});
    return operation;
  }

  function checkRateLimit(key: string, max: number, windowMs: number): boolean {
    const now = Date.now();
    const recent = (requestLimits.get(key) || []).filter((time) => now - time < windowMs);
    if (recent.length >= max) return false;
    recent.push(now);
    requestLimits.set(key, recent);
    return true;
  }

  function isParentBanned(phone: string): { banned: boolean; reason: string } {
    const normalized = normalizePhone(phone);
    if (!normalized) return { banned: false, reason: "" };
    const record = state.bannedParents[normalized];
    if (record) return { banned: true, reason: record.reason || "" };
    const parentUser = state.users.find((u) => u.role === "parent" && u.phone === normalized);
    if (parentUser?.banned) return { banned: true, reason: parentUser.bannedReason || "" };
    return { banned: false, reason: "" };
  }

  function sessionFor(request: http.IncomingMessage, role?: "student" | "parent") {
    const token = readCookie(request, "rb_session");
    if (!token) return null;
    const tokenHash = hmacHash(token, sessionSecret);
    const session = state.sessions.find((item) => item.tokenHash === tokenHash && item.expiresAt > Date.now());
    if (!session || (role && session.role !== role)) return null;
    const user = state.users.find((item) => item.id === session.userId && item.role === session.role);
    if (!user || user.banned) return null;
    if (user.role === "parent" && isParentBanned(user.phone).banned) return null;
    return { session, user };
  }

  function requireSession(request: Request, response: Response, role: "student" | "parent") {
    const auth = sessionFor(request, role);
    if (!auth) {
      response.status(401).json({ ok: false, err: "auth" });
      return null;
    }
    return auth;
  }

  function sessionCookie(request: Request, token: string, clear = false): string {
    const maxAge = clear ? 0 : PERSISTENT_COOKIE_MAX_AGE;
    const val = clear ? "" : encodeURIComponent(token);
    if (isHttpsRequest(request)) {
      return `rb_session=${val}; HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=${maxAge}`;
    }
    return `rb_session=${val}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
  }

  function supportGuestCookie(request: Request, token: string, clear = false): string {
    const maxAge = clear ? 0 : PERSISTENT_COOKIE_MAX_AGE;
    const val = clear ? "" : encodeURIComponent(token);
    if (isHttpsRequest(request)) {
      return `rb_support=${val}; HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=${maxAge}`;
    }
    return `rb_support=${val}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
  }

  function adminSessionCookie(request: Request, token: string, clear = false): string {
    const maxAge = clear ? 0 : PERSISTENT_COOKIE_MAX_AGE;
    const val = clear ? "" : encodeURIComponent(token);
    if (isHttpsRequest(request)) {
      return `rb_admin=${val}; HttpOnly; Secure; SameSite=None; Partitioned; Path=/api/admin; Max-Age=${maxAge}`;
    }
    return `rb_admin=${val}; HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=${maxAge}`;
  }

  function supportWorkingHoursInfo() {
    const current = nowFn();
    return {
      open: isSupportWorkingHours(current),
      cairoHour: getCairoHour(current),
      label: SUPPORT_HOURS_LABEL,
      welcomeMessage: BOT_WELCOME_MESSAGE,
    };
  }

  function computeAdminUnread(): number {
    return state.supportThreads.reduce((sum, thread) => sum + Number(thread.unreadForAdmin || 0), 0);
  }

  function sortedPublicSupportThreads() {
    return [...state.supportThreads]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map(publicSupportThread);
  }

  function sendWs(ws: WebSocket, event: string, payload: Record<string, unknown>) {
    if (ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify({ event, ...payload }));
    } catch {
      // ignore closed socket send errors
    }
  }

  function addSocketToMap(map: Map<string, Set<WebSocket>>, key: string, ws: WebSocket) {
    let set = map.get(key);
    if (!set) {
      set = new Set();
      map.set(key, set);
    }
    set.add(ws);
  }

  function removeSocketFromMap(map: Map<string, Set<WebSocket>>, key: string, ws: WebSocket) {
    const set = map.get(key);
    if (!set) return;
    set.delete(ws);
    if (set.size === 0) map.delete(key);
  }

  function resolveSupportActor(req: http.IncomingMessage) {
    const auth = sessionFor(req);
    if (auth) {
      const existing = state.supportThreads.find(
        (thread) => thread.ownerType === auth.user.role && thread.ownerId === auth.user.id,
      );
      return {
        kind: "user" as const,
        user: auth.user,
        thread: existing || null,
      };
    }
    const guestToken = readCookie(req, "rb_support");
    if (guestToken) {
      const tokenHash = hmacHash(guestToken, sessionSecret);
      const guestThread = state.supportThreads.find(
        (thread) => thread.ownerType === "guest" && thread.ownerTokenHash === tokenHash,
      );
      if (guestThread) {
        return {
          kind: "guest" as const,
          thread: guestThread,
        };
      }
    }
    return null;
  }

  function broadcastSupportThreadUpdate(thread: SupportThread, event = "support:thread_updated") {
    const publicThread = publicSupportThread(thread);
    const workingHours = supportWorkingHoursInfo();
    const unreadTotal = computeAdminUnread();
    for (const ws of adminSockets) {
      sendWs(ws, event, { thread: publicThread, unreadTotal, workingHours });
    }
    if (thread.ownerType !== "guest" && thread.ownerId) {
      const waitingUserSockets = userSockets.get(thread.ownerId);
      if (waitingUserSockets) {
        for (const ws of waitingUserSockets) {
          addSocketToMap(threadSockets, thread.id, ws);
        }
      }
    }
    const targets = threadSockets.get(thread.id);
    if (targets) {
      for (const ws of targets) {
        sendWs(ws, event, { thread: publicThread, workingHours });
      }
    }
  }

  function verifySystemAdminPassword(password: string): boolean {
    if (envAdminPassword) {
      return safeEqual(password, envAdminPassword);
    }
    if (state.adminSetup) {
      const candidate = hashAdminPassword(password, state.adminSetup.passwordSalt).passwordHash;
      return safeEqual(candidate, state.adminSetup.passwordHash);
    }
    return false;
  }

  function needsAdminSetup(): boolean {
    return !envAdminPassword && !state.adminSetup;
  }

  const app: Express = express();
  app.set("trust proxy", 1);

  // Strict no-store & nosniff + origin check on all API routes
  app.use("/api", (req: Request, res: Response, next: NextFunction) => {
    res.setHeader("cache-control", "no-store");
    res.setHeader("x-content-type-options", "nosniff");
    const origin = req.headers.origin;
    if (origin) {
      try {
        const originHost = new URL(origin).host;
        const expectedHost =
          String(req.headers["x-forwarded-host"] || "").split(",")[0]?.trim() || req.headers.host;
        if (originHost !== expectedHost) {
          res.status(403).json({ ok: false, err: "origin" });
          return;
        }
      } catch {
        res.status(403).json({ ok: false, err: "origin" });
        return;
      }
    }
    next();
  });

  app.use("/api", express.json({ limit: MAX_BODY }));

  // Handle JSON parse & payload limit errors cleanly
  app.use("/api", (err: { status?: number; type?: string }, _req: Request, res: Response, next: NextFunction) => {
    if (err) {
      const status = err.status || (err.type === "entity.too.large" ? 413 : 400);
      res.status(status).json({ ok: false, err: "request" });
      return;
    }
    next();
  });

  app.get("/api/ping", (_req, res) => {
    res.json({ ok: true, db: true });
  });

  app.post("/api/parent/login", async (req, res) => {
    const body = req.body || {};
    const phone = normalizePhone(body.phone);
    const childName = cleanPersonName(body.childName);
    const parentName = cleanPersonName(body.parentName);
    const parentRelation = parseParentRelation(body.parentRelation);
    if (!validPhone(phone) || childName.length < 2 || parentName.length < 2 || !parentRelation) {
      res.status(400).json({ ok: false, err: "login" });
      return;
    }

    const parentBan = isParentBanned(phone);
    if (parentBan.banned) {
      res.status(403).json({ ok: false, err: "banned", reason: parentBan.reason });
      return;
    }

    const child = state.users.find((user) => {
      if (user.role !== "student" || user.parentPhone !== phone) return false;
      if (normalizeName(user.name) !== normalizeName(childName)) return false;
      if (user.parentName && normalizeName(user.parentName) !== normalizeName(parentName)) return false;
      if (user.parentRelation && user.parentRelation !== parentRelation) return false;
      return true;
    });

    if (!child) {
      res.status(401).json({ ok: false, err: "not_linked" });
      return;
    }

    const profile = await mutate((store) => {
      // Backfill legacy student records missing parentName/parentRelation once matched
      const targetChild = store.users.find((u) => u.id === child.id);
      if (targetChild) {
        if (!targetChild.parentName) targetChild.parentName = parentName;
        if (!targetChild.parentRelation) targetChild.parentRelation = parentRelation;
      }
      const existing = store.users.find((user) => user.role === "parent" && user.phone === phone);
      if (existing) {
        existing.name = parentName;
        existing.parentRelation = parentRelation;
        return existing;
      }
      const parent: StoredUser = {
        id: randomId(),
        role: "parent",
        name: parentName,
        parentRelation,
        phone,
        createdAt: Date.now(),
      };
      store.users.push(parent);
      return parent;
    });

    const token = randomId(32);
    await mutate((store) => {
      store.sessions = store.sessions.filter((item) => item.expiresAt > Date.now());
      store.sessions.push({
        tokenHash: hmacHash(token, sessionSecret),
        userId: profile.id,
        role: "parent",
        expiresAt: Date.now() + SESSION_TTL,
      });
    });
    res.setHeader("set-cookie", sessionCookie(req, token));
    res.json({
      ok: true,
      profile: {
        id: profile.id,
        name: profile.name,
        relation: profile.parentRelation || parentRelation,
        phone,
      },
    });
  });

  app.post("/api/auth/direct-login", async (req, res) => {
    const body = req.body || {};
    const role = body.role ?? "student";
    const input = body.profile && typeof body.profile === "object" ? body.profile : body;
    const name = cleanPersonName(input.name);
    const phone = normalizePhone(input.phone);
    const parentName = cleanPersonName(input.parentName);
    const parentRelation = parseParentRelation(input.parentRelation);
    const parentPhone = normalizePhone(input.parentPhone);
    const track = String(input.track || "").trim();
    const spec = String(input.spec || "").trim();

    if (
      role !== "student" ||
      name.length < 2 ||
      parentName.length < 2 ||
      !parentRelation ||
      !validPhone(phone) ||
      !validPhone(parentPhone) ||
      parentPhone === phone
    ) {
      res.status(400).json({ ok: false, err: "profile" });
      return;
    }

    const currentSession = sessionFor(req, "student");
    let profile = state.users.find((item) => item.role === "student" && item.phone === phone) || null;

    if (profile) {
      if (profile.banned) {
        res.status(403).json({ ok: false, err: "banned", reason: profile.bannedReason || "" });
        return;
      }
      const sameSession = Boolean(currentSession && currentSession.user.id === profile.id);
      const isLocked = Boolean(profile.parentName && profile.parentRelation);
      const matchesExisting =
        profile.parentPhone === parentPhone &&
        normalizeName(profile.name) === normalizeName(name) &&
        (!profile.parentName || normalizeName(profile.parentName) === normalizeName(parentName)) &&
        (!profile.parentRelation || profile.parentRelation === parentRelation);

      if (sameSession && isLocked && !matchesExisting) {
        res.status(403).json({ ok: false, err: "profile_locked" });
        return;
      }
      if (!matchesExisting) {
        res.status(401).json({ ok: false, err: "profile_mismatch" });
        return;
      }
      if (!isLocked) {
        // Legacy student filling missing parentName & parentRelation once
        profile = await mutate((store) => {
          const user = store.users.find((item) => item.id === profile!.id)!;
          Object.assign(user, {
            parentName,
            parentRelation,
          });
          return user;
        });
      }
    } else if (currentSession) {
      if (currentSession.user.parentName && currentSession.user.parentRelation) {
        res.status(403).json({ ok: false, err: "profile_locked" });
        return;
      }
      profile = await mutate((store) => {
        const user = store.users.find(
          (item) => item.id === currentSession.user.id && item.role === "student",
        );
        if (
          !user ||
          store.users.some(
            (item) => item.role === "student" && item.phone === phone && item.id !== user.id,
          )
        ) {
          return null;
        }
        Object.assign(user, {
          name,
          phone,
          parentName,
          parentRelation,
          parentPhone,
          track,
          spec,
        });
        ensureParentUserRecord(store, parentPhone, parentName, parentRelation);
        return user;
      });
      if (!profile) {
        res.status(409).json({ ok: false, err: "phone_exists" });
        return;
      }
    } else {
      profile = await mutate((store) => {
        const existing = store.users.find(
          (item) => item.role === "student" && item.phone === phone,
        );
        if (existing) {
          ensureParentUserRecord(store, existing.parentPhone || parentPhone, existing.parentName || parentName, existing.parentRelation || parentRelation);
          return existing;
        }
        const user: StoredUser = {
          id: randomId(),
          role: "student",
          name,
          phone,
          parentName,
          parentRelation,
          parentPhone,
          track,
          spec,
          joined: Date.now(),
          createdAt: Date.now(),
          reports: {},
        };
        store.users.push(user);
        ensureParentUserRecord(store, parentPhone, parentName, parentRelation);
        return user;
      });
    }

    const token = randomId(32);
    await mutate((store) => {
      store.sessions = store.sessions.filter((item) => item.expiresAt > Date.now());
      store.sessions.push({
        tokenHash: hmacHash(token, sessionSecret),
        userId: profile!.id,
        role: "student",
        expiresAt: Date.now() + SESSION_TTL,
      });
    });

    res.setHeader("set-cookie", sessionCookie(req, token));
    res.json({
      ok: true,
      mode: "direct",
      profile: publicStudentProfile(profile!),
    });
  });

  app.post("/api/auth/logout", async (req, res) => {
    const token = readCookie(req, "rb_session");
    if (token) {
      const tokenHash = hmacHash(token, sessionSecret);
      await mutate((store) => {
        store.sessions = store.sessions.filter((item) => item.tokenHash !== tokenHash);
      });
    }
    res.setHeader("set-cookie", sessionCookie(req, "", true));
    res.json({ ok: true });
  });

  app.get("/api/auth/me", (req, res) => {
    const auth = sessionFor(req);
    if (!auth) {
      res.status(401).json({ ok: false, err: "auth" });
      return;
    }
    const user = auth.user;
    res.json({
      ok: true,
      role: user.role,
      profile:
        user.role === "student"
          ? publicStudentProfile(user)
          : {
              id: user.id,
              name: user.name,
              relation: user.parentRelation || "",
              phone: user.phone,
            },
    });
  });

  app.post("/api/order", async (req, res) => {
    const auth = requireSession(req, res, "student");
    if (!auth) return;
    const body = req.body || {};
    if (
      !Object.prototype.hasOwnProperty.call(PRODUCTS, body.product) ||
      !String(body.img || "").startsWith("data:image/") ||
      String(body.img).length > 500000 ||
      !String(body.sender || "").trim()
    ) {
      res.status(400).json({ ok: false, err: "order" });
      return;
    }
    const existing = state.orders.find(
      (order) => order.studentId === auth.user.id && order.product === body.product && order.status !== "rejected",
    );
    if (existing) {
      res.json({ ok: true, order: publicOrder(existing) });
      return;
    }
    const order = await mutate((store) => {
      const item: StoredOrder = {
        id: randomId(4).toUpperCase(),
        studentId: auth.user.id,
        dev: String(body.dev || "").slice(0, 100),
        name: auth.user.name,
        track: auth.user.track || "",
        spec: auth.user.spec || "",
        sender: String(body.sender).trim().slice(0, 100),
        product: body.product,
        wallet: "ip",
        img: body.img,
        price: PRODUCTS[body.product],
        status: "pending",
        note: "",
        created: Date.now(),
      };
      store.orders.unshift(item);
      return item;
    });
    res.status(201).json({ ok: true, order: publicOrder(order) });
  });

  app.post("/api/status", (req, res) => {
    const auth = requireSession(req, res, "student");
    if (!auth) return;
    res.json({
      ok: true,
      orders: state.orders.filter((order) => order.studentId === auth.user.id).map(publicOrder),
    });
  });

  app.post("/api/student/avatar", async (req, res) => {
    const auth = requireSession(req, res, "student");
    if (!auth) return;
    const avatar = String((req.body && req.body.avatar) || "");
    if (avatar.length > 180000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(avatar)) {
      res.status(400).json({ ok: false, err: "avatar" });
      return;
    }
    await mutate((store) => {
      const user = store.users.find((item) => item.id === auth.user.id);
      if (user) user.avatar = avatar;
    });
    res.json({ ok: true });
  });

  app.get("/api/student/snapshot", (req, res) => {
    const auth = requireSession(req, res, "student");
    if (!auth) return;
    res.json({ ok: true, snapshots: auth.user.reports || {} });
  });

  app.post("/api/student/snapshot", async (req, res) => {
    const auth = requireSession(req, res, "student");
    if (!auth) return;
    const body = req.body || {};
    const plan = String(body.plan || "");
    if (!/^(camp|ar|en|hi|ph|ch|pr)$/.test(plan)) {
      res.status(400).json({ ok: false, err: "plan" });
      return;
    }
    const progress = body.progress && typeof body.progress === "object" ? body.progress : {};
    const exams = body.exams && typeof body.exams === "object" ? body.exams : {};
    const mistakes = Array.isArray(body.mistakes) ? body.mistakes.slice(0, 1000) : [];
    if (JSON.stringify({ progress, mistakes, exams }).length > 700000) {
      res.status(413).json({ ok: false, err: "snapshot" });
      return;
    }
    await mutate((store) => {
      const user = store.users.find((item) => item.id === auth.user.id);
      if (!user) return;
      user.reports = user.reports || {};
      user.reports[plan] = {
        progress: {
          done: progress.done && typeof progress.done === "object" ? progress.done : {},
          todo: progress.todo && typeof progress.todo === "object" ? progress.todo : {},
          seen: Array.isArray(progress.seen) ? progress.seen.slice(0, 1000) : [],
        },
        mistakes,
        exams: Object.fromEntries(
          Object.entries(exams)
            .slice(0, 500)
            .map(([day, rawExam]) => {
              const ex = rawExam && typeof rawExam === "object" ? (rawExam as Record<string, unknown>) : {};
              const sanitizedAttempts =
                typeof ex.attempts === "number" && Number.isFinite(ex.attempts)
                  ? Math.min(3, Math.max(1, Math.floor(ex.attempts)))
                  : 1;
              const sanitizedBest =
                typeof ex.bestScore === "number" && Number.isFinite(ex.bestScore)
                  ? ex.bestScore
                  : typeof ex.score === "number"
                    ? ex.score
                    : undefined;
              return [
                String(day).slice(0, 10),
                {
                  ...ex,
                  attempts: sanitizedAttempts,
                  ...(sanitizedBest != null ? { bestScore: sanitizedBest } : {}),
                } as StudentReport["exams"] extends Record<string, infer V> ? V : never,
              ];
            }),
        ),
        updatedAt: Date.now(),
      };
    });
    res.json({ ok: true });
  });

  function applyProfileEditIfReady(store: AppStore, item: ProfileEditRequest): "applied" | "rejected" | "pending" | "phone_conflict" {
    if (item.adminStatus === "rejected" || item.parentStatus === "rejected") {
      item.status = "rejected";
      return "rejected";
    }
    if (item.adminStatus === "approved" && item.parentStatus === "approved") {
      const student = store.users.find((u) => u.id === item.studentId && u.role === "student");
      if (!student) {
        item.status = "rejected";
        return "rejected";
      }
      if (
        item.requestedPhone !== student.phone &&
        store.users.some((u) => u.role === "student" && u.phone === item.requestedPhone && u.id !== student.id)
      ) {
        return "phone_conflict";
      }
      const oldParentPhone = student.parentPhone || "";
      student.name = item.requestedName;
      student.phone = item.requestedPhone;
      student.parentName = item.requestedParentName;
      student.parentRelation = item.requestedParentRelation;
      student.parentPhone = item.requestedParentPhone;
      for (const order of store.orders) {
        if (order.studentId === student.id) {
          order.name = item.requestedName;
        }
      }
      if (oldParentPhone === item.requestedParentPhone) {
        const parentUser = store.users.find((u) => u.role === "parent" && u.phone === oldParentPhone);
        if (parentUser) {
          parentUser.name = item.requestedParentName;
          parentUser.parentRelation = item.requestedParentRelation;
        } else {
          ensureParentUserRecord(store, item.requestedParentPhone, item.requestedParentName, item.requestedParentRelation);
        }
      } else {
        // Keep the old parent record permanently saved and also ensure the newly linked parent record exists
        ensureParentUserRecord(store, item.requestedParentPhone, item.requestedParentName, item.requestedParentRelation);
      }
      item.status = "approved";
      item.appliedAt = Date.now();
      return "applied";
    }
    return "pending";
  }

  app.get("/api/student/profile-edit-requests", (req, res) => {
    const auth = requireSession(req, res, "student");
    if (!auth) return;
    const requests = state.profileEditRequests
      .filter((item) => item.studentId === auth.user.id)
      .sort((a, b) => b.createdAt - a.createdAt);
    res.json({ ok: true, requests });
  });

  app.post("/api/student/profile-edit-request", async (req, res) => {
    const auth = requireSession(req, res, "student");
    if (!auth) return;
    const student = auth.user;

    const hasPending = state.profileEditRequests.some(
      (item) => item.studentId === student.id && item.status === "pending",
    );
    if (hasPending) {
      res.status(409).json({ ok: false, err: "pending_exists" });
      return;
    }

    const body = req.body || {};
    const hasInput = (val: unknown) => val !== undefined && val !== null && String(val).trim() !== "";
    const requestedName = hasInput(body.name) ? cleanPersonName(body.name) : student.name;
    const requestedPhone = hasInput(body.phone) ? normalizePhone(body.phone) : student.phone;
    const requestedParentName = hasInput(body.parentName)
      ? cleanPersonName(body.parentName)
      : student.parentName || "";
    const requestedParentRelation: ParentRelation | "" = hasInput(body.parentRelation)
      ? parseParentRelation(body.parentRelation)
      : student.parentRelation || "";
    const requestedParentPhone = hasInput(body.parentPhone)
      ? normalizePhone(body.parentPhone)
      : student.parentPhone || "";
    const reason = String(body.reason || "").replace(/\s+/g, " ").trim().slice(0, 300);

    const changedName = requestedName !== student.name;
    const changedPhone = requestedPhone !== student.phone;
    const changedParentName = requestedParentName !== (student.parentName || "");
    const changedParentRelation = requestedParentRelation !== (student.parentRelation || "");
    const changedParentPhone = requestedParentPhone !== (student.parentPhone || "");

    const hasAnyChange =
      changedName || changedPhone || changedParentName || changedParentRelation || changedParentPhone;
    if (!hasAnyChange) {
      res.status(400).json({ ok: false, err: "no_changes" });
      return;
    }

    if (
      (changedName && requestedName.length < 2) ||
      (changedParentName && requestedParentName.length < 2) ||
      (changedParentRelation && !requestedParentRelation) ||
      (changedPhone && !validPhone(requestedPhone)) ||
      (changedParentPhone && !validPhone(requestedParentPhone)) ||
      (requestedPhone && requestedParentPhone && requestedPhone === requestedParentPhone)
    ) {
      res.status(400).json({ ok: false, err: "profile" });
      return;
    }

    if (
      changedPhone &&
      state.users.some((u) => u.role === "student" && u.phone === requestedPhone && u.id !== student.id)
    ) {
      res.status(409).json({ ok: false, err: "phone_exists" });
      return;
    }

    const created = await mutate((store) => {
      const record: ProfileEditRequest = {
        id: randomId(6).toUpperCase(),
        studentId: student.id,
        currentName: student.name,
        currentPhone: student.phone,
        currentParentName: student.parentName || "",
        currentParentRelation: student.parentRelation || "",
        currentParentPhone: student.parentPhone || "",
        requestedName,
        requestedPhone,
        requestedParentName,
        requestedParentRelation: (requestedParentRelation || "father") as ParentRelation,
        requestedParentPhone,
        reason,
        adminStatus: "pending",
        parentStatus: "pending",
        status: "pending",
        createdAt: Date.now(),
      };
      store.profileEditRequests.unshift(record);
      return record;
    });

    res.status(201).json({ ok: true, request: created });
  });

  app.get("/api/parent/dashboard", (req, res) => {
    const auth = requireSession(req, res, "parent");
    if (!auth) return;
    const children = state.users
      .filter((user) => user.role === "student" && user.parentPhone === auth.user.phone)
      .map((user) => publicStudent(user, state.orders.filter((order) => order.studentId === user.id)));
    const childIds = new Set(children.map((c) => c.id));
    const editRequests = state.profileEditRequests
      .filter((reqItem) => childIds.has(reqItem.studentId) || reqItem.currentParentPhone === auth.user.phone)
      .sort((a, b) => b.createdAt - a.createdAt);
    res.json({
      ok: true,
      parent: {
        name: auth.user.name,
        relation: auth.user.parentRelation || "",
        phone: auth.user.phone,
      },
      children,
      editRequests,
    });
  });

  app.post("/api/parent/profile-edit-decide", async (req, res) => {
    const auth = requireSession(req, res, "parent");
    if (!auth) return;
    const body = req.body || {};
    const decision = body.status;
    if (decision !== "approved" && decision !== "rejected") {
      res.status(400).json({ ok: false, err: "status" });
      return;
    }
    const reqItem = state.profileEditRequests.find((item) => item.id === body.id);
    if (!reqItem) {
      res.status(404).json({ ok: false, err: "not_found" });
      return;
    }
    const child = state.users.find(
      (u) => u.id === reqItem.studentId && u.role === "student" && u.parentPhone === auth.user.phone,
    );
    if (!child || reqItem.status !== "pending" || reqItem.parentStatus !== "pending") {
      res.status(403).json({ ok: false, err: "forbidden" });
      return;
    }

    const result = await mutate((store) => {
      const target = store.profileEditRequests.find((item) => item.id === reqItem.id);
      if (!target || target.status !== "pending") return { code: "forbidden" as const };
      const prevStatus = target.parentStatus;
      const prevBy = target.parentDecidedBy;
      const prevAt = target.parentDecidedAt;
      target.parentStatus = decision;
      target.parentDecidedBy = auth.user.name;
      target.parentDecidedAt = Date.now();
      if (body.note) {
        target.note = String(body.note).slice(0, 300);
      }
      const outcome = applyProfileEditIfReady(store, target);
      if (outcome === "phone_conflict") {
        target.parentStatus = prevStatus;
        target.parentDecidedBy = prevBy;
        target.parentDecidedAt = prevAt;
        return { code: "phone_conflict" as const };
      }
      return { code: "ok" as const, request: target };
    });

    if (result.code === "phone_conflict") {
      res.status(409).json({ ok: false, err: "phone_exists" });
      return;
    }
    if (result.code === "forbidden") {
      res.status(403).json({ ok: false, err: "forbidden" });
      return;
    }
    res.json({ ok: true, request: result.request });
  });

  app.post("/api/parent/cancel-request", async (req, res) => {
    const auth = requireSession(req, res, "parent");
    if (!auth) return;
    const body = req.body || {};
    const child = state.users.find(
      (user) => user.id === body.childId && user.role === "student" && user.parentPhone === auth.user.phone,
    );
    const order = state.orders.find((item) => item.id === body.orderId && item.studentId === (child && child.id));
    if (!child || !order || order.status !== "approved" || !canRequestCancellation(order.activatedAt)) {
      res.status(403).json({ ok: false, err: "window" });
      return;
    }
    await mutate((store) => {
      store.cancelRequests.push({
        id: randomId(8),
        orderId: order.id,
        childId: child.id,
        parentId: auth.user.id,
        createdAt: Date.now(),
      });
    });
    const message = `طلب ولي أمر لإلغاء الاشتراك\nاسم الطالب: ${child.name}\nالباقة: ${order.product}\nرقم الطلب: ${order.id}`;
    res.json({
      ok: true,
      whatsapp: `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(message)}`,
    });
  });

  // First-run admin setup endpoint (only allowed when ADMIN_PASSWORD is unset and not yet claimed)
  app.post("/api/admin/setup", async (req, res) => {
    if (envAdminPassword) {
      res.status(403).json({ ok: false, err: "forbidden" });
      return;
    }
    const body = req.body || {};
    const password = String(body.password || "");
    if (password.length < 12 || password.length > 128) {
      res.status(400).json({ ok: false, err: "team_input" });
      return;
    }
    const created = await mutate((store) => {
      if (store.adminSetup) return false;
      const creds = hashAdminPassword(password);
      store.adminSetup = {
        passwordSalt: creds.salt,
        passwordHash: creds.passwordHash,
        createdAt: Date.now(),
      };
      return true;
    });
    if (!created) {
      res.status(409).json({ ok: false, err: "already_setup" });
      return;
    }
    const token = randomId(32);
    const adminSession: AdminSessionRecord = {
      tokenHash: hmacHash(token, sessionSecret),
      role: "system",
      username: "",
      name: "",
      memberId: "",
      createdAt: Date.now(),
      expiresAt: null,
    };
    await mutate((store) => {
      store.adminSessions.push(adminSession);
    });
    res.setHeader("set-cookie", adminSessionCookie(req, token));
    res.status(201).json({
      ok: true,
      role: adminSession.role,
      username: adminSession.username,
      name: adminSession.name,
    });
  });

  app.post("/api/admin/login", async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    if (!checkRateLimit("admin-login:" + ip, 5, 15 * 60 * 1000)) {
      res.status(429).json({ ok: false, err: "rate_limit" });
      return;
    }
    const body = req.body || {};
    const username = String(body.username || "").trim().toLowerCase();
    const teamMember = username ? state.adminTeam.find((member) => member.username === username) : undefined;
    const password = String(body.password || "");
    const authenticated = teamMember
      ? safeEqual(hashAdminPassword(password, teamMember.passwordSalt).passwordHash, teamMember.passwordHash)
      : !username && verifySystemAdminPassword(password);
    if (!authenticated) {
      res.status(401).json({ ok: false, err: "auth", needsSetup: needsAdminSetup() });
      return;
    }
    const token = randomId(32);
    const adminSession: AdminSessionRecord = {
      tokenHash: hmacHash(token, sessionSecret),
      role: teamMember ? "team" : "system",
      username: teamMember ? teamMember.username : "",
      name: teamMember ? teamMember.name || teamMember.username : "",
      memberId: teamMember ? teamMember.id : "",
      createdAt: Date.now(),
      expiresAt: null,
    };
    await mutate((store) => {
      store.adminSessions.push(adminSession);
    });
    res.setHeader("set-cookie", adminSessionCookie(req, token));
    res.json({
      ok: true,
      role: adminSession.role,
      username: adminSession.username,
      name: adminSession.name,
    });
  });

  function getValidAdminSession(req: http.IncomingMessage): { tokenHash: string; session: AdminSessionRecord } | null {
    const token = readCookie(req, "rb_admin");
    const tokenHash = token ? hmacHash(token, sessionSecret) : "";
    const adminSession = tokenHash
      ? state.adminSessions.find((item) => item.tokenHash === tokenHash)
      : undefined;
    const matchedMember =
      adminSession?.role === "team"
        ? state.adminTeam.find((member) => member.id === adminSession.memberId)
        : undefined;
    const expired = Boolean(adminSession && adminSession.expiresAt !== null && adminSession.expiresAt <= Date.now());
    if (!adminSession || expired || (adminSession.role === "team" && !matchedMember)) {
      return null;
    }
    if (matchedMember) {
      adminSession.name = matchedMember.name || matchedMember.username;
    }
    return { tokenHash, session: adminSession };
  }

  app.get("/api/admin/session", (req, res) => {
    const valid = getValidAdminSession(req);
    if (!valid) {
      res.status(401).json({ ok: false, err: "auth", needsSetup: needsAdminSetup() });
      return;
    }
    res.json({
      ok: true,
      role: valid.session.role,
      username: valid.session.username,
      name: valid.session.name,
    });
  });

  function requireAdminSession(req: Request, res: Response): { tokenHash: string; session: AdminSessionRecord } | null {
    const valid = getValidAdminSession(req);
    if (!valid) {
      res.status(401).json({ ok: false, err: "auth", needsSetup: needsAdminSetup() });
      return null;
    }
    return valid;
  }

  app.post("/api/admin/logout", async (req, res) => {
    const auth = requireAdminSession(req, res);
    if (!auth) return;
    await mutate((store) => {
      store.adminSessions = store.adminSessions.filter((item) => item.tokenHash !== auth.tokenHash);
    });
    res.setHeader("set-cookie", adminSessionCookie(req, "", true));
    res.json({ ok: true });
  });

  app.post("/api/admin/team", (req, res) => {
    const auth = requireAdminSession(req, res);
    if (!auth) return;
    if (auth.session.role !== "system") {
      res.status(403).json({ ok: false, err: "forbidden" });
      return;
    }
    res.json({
      ok: true,
      members: state.adminTeam.map(({ id, name, username, createdAt }) => ({
        id,
        name: name || username,
        username,
        createdAt,
      })),
    });
  });

  app.get("/api/admin/team/export", (req, res) => {
    const auth = requireAdminSession(req, res);
    if (!auth) return;
    if (auth.session.role !== "system") {
      res.status(403).json({ ok: false, err: "forbidden" });
      return;
    }
    const rows = state.adminTeam.map((member, index) => [
      index + 1,
      member.name || member.username,
      member.username,
      "عضو إدارة المنصة",
      new Date(member.createdAt).toLocaleString("ar-EG"),
    ]);
    const csv = buildCsvPayload(
      ["م", "الاسم", "اسم المستخدم", "الصلاحية", "تاريخ الإضافة"],
      rows,
    );
    res.setHeader("content-type", "text/csv; charset=utf-8");
    res.setHeader("content-disposition", 'attachment; filename="restart-team.csv"');
    res.send(csv);
  });

  app.post("/api/admin/team/add", async (req, res) => {
    const auth = requireAdminSession(req, res);
    if (!auth) return;
    if (auth.session.role !== "system") {
      res.status(403).json({ ok: false, err: "forbidden" });
      return;
    }
    const body = req.body || {};
    const name = cleanPersonName(body.name);
    const username = String(body.username || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (
      name.length < 2 ||
      name.length > 60 ||
      !/^[a-z0-9._-]{3,30}$/.test(username) ||
      password.length < 12 ||
      password.length > 128
    ) {
      res.status(400).json({ ok: false, err: "team_input" });
      return;
    }
    if (state.adminTeam.some((member) => member.username === username)) {
      res.status(409).json({ ok: false, err: "team_exists" });
      return;
    }
    const credentials = hashAdminPassword(password);
    const member: AdminTeamMember = {
      id: randomId(),
      name,
      username,
      passwordSalt: credentials.salt,
      passwordHash: credentials.passwordHash,
      createdAt: Date.now(),
    };
    await mutate((store) => {
      store.adminTeam.push(member);
    });
    res.status(201).json({
      ok: true,
      member: {
        id: member.id,
        name: member.name || member.username,
        username: member.username,
        createdAt: member.createdAt,
      },
    });
  });

  // Platform team accounts are preserved permanently and cannot be deleted
  app.post("/api/admin/team/remove", (req, res) => {
    const auth = requireAdminSession(req, res);
    if (!auth) return;
    res.status(403).json({ ok: false, err: "deletion_disabled" });
  });

  app.post("/api/admin/people", (req, res) => {
    const auth = requireAdminSession(req, res);
    if (!auth) return;
    const students = state.users
      .filter((user) => user.role === "student")
      .map((user) => ({
        id: user.id,
        name: user.name,
        phone: user.phone,
        parentName: user.parentName || "",
        parentRelation: user.parentRelation || "",
        parentPhone: user.parentPhone || "",
        track: user.track || "",
        spec: user.spec || "",
        joined: user.joined || user.createdAt || null,
        ordersCount: state.orders.filter((order) => order.studentId === user.id).length,
        banned: Boolean(user.banned),
        bannedReason: user.bannedReason || "",
      }));

    const parentMap = new Map<
      string,
      {
        phone: string;
        names: Set<string>;
        relations: Set<string>;
        children: Array<{ id: string; name: string; phone: string }>;
      }
    >();

    const ensureParent = (phone: string) => {
      if (!parentMap.has(phone)) {
        parentMap.set(phone, { phone, names: new Set(), relations: new Set(), children: [] });
      }
      return parentMap.get(phone)!;
    };

    for (const student of students) {
      if (!student.parentPhone) continue;
      const entry = ensureParent(student.parentPhone);
      if (student.parentName) entry.names.add(student.parentName);
      if (student.parentRelation) entry.relations.add(student.parentRelation);
      entry.children.push({ id: student.id, name: student.name, phone: student.phone });
    }
    for (const user of state.users) {
      if (user.role === "parent" && user.phone) {
        const entry = ensureParent(user.phone);
        if (user.name) entry.names.add(user.name);
        if (user.parentRelation) entry.relations.add(user.parentRelation);
      }
    }

    const parents = [...parentMap.values()].map((entry) => {
      const ban = isParentBanned(entry.phone);
      return {
        phone: entry.phone,
        names: [...entry.names],
        relations: [...entry.relations],
        children: entry.children,
        banned: ban.banned,
        bannedReason: ban.reason,
      };
    });
    res.json({ ok: true, parents, students });
  });

  app.post("/api/admin/profile-edits", (req, res) => {
    const auth = requireAdminSession(req, res);
    if (!auth) return;
    const status = String((req.body && req.body.status) || "all");
    if (status !== "all" && !["pending", "approved", "rejected"].includes(status)) {
      res.status(400).json({ ok: false, err: "status" });
      return;
    }
    const requests = state.profileEditRequests
      .filter((item) => status === "all" || item.status === status)
      .sort((a, b) => b.createdAt - a.createdAt);
    res.json({
      ok: true,
      requests,
      pendingCount: state.profileEditRequests.filter((r) => r.status === "pending").length,
    });
  });

  app.post("/api/admin/profile-edits/decide", async (req, res) => {
    const auth = requireAdminSession(req, res);
    if (!auth) return;
    const body = req.body || {};
    const decision = body.status;
    if (decision !== "approved" && decision !== "rejected") {
      res.status(400).json({ ok: false, err: "status" });
      return;
    }
    const actor =
      auth.session.role === "system"
        ? "مدير النظام"
        : auth.session.name
          ? `${auth.session.name} (${auth.session.username})`
          : auth.session.username;
    const result = await mutate((store) => {
      const target = store.profileEditRequests.find((item) => item.id === body.id);
      if (!target) return { code: "not_found" as const };
      if (target.status !== "pending" || target.adminStatus !== "pending") return { code: "already_decided" as const };
      const prevStatus = target.adminStatus;
      const prevBy = target.adminDecidedBy;
      const prevAt = target.adminDecidedAt;
      target.adminStatus = decision;
      target.adminDecidedBy = actor;
      target.adminDecidedAt = Date.now();
      if (body.note) {
        target.note = String(body.note).slice(0, 300);
      }
      const outcome = applyProfileEditIfReady(store, target);
      if (outcome === "phone_conflict") {
        target.adminStatus = prevStatus;
        target.adminDecidedBy = prevBy;
        target.adminDecidedAt = prevAt;
        return { code: "phone_conflict" as const };
      }
      return { code: "ok" as const, request: target };
    });

    if (result.code === "not_found") {
      res.status(404).json({ ok: false, err: "not_found" });
      return;
    }
    if (result.code === "already_decided") {
      res.status(409).json({ ok: false, err: "already_decided" });
      return;
    }
    if (result.code === "phone_conflict") {
      res.status(409).json({ ok: false, err: "phone_exists" });
      return;
    }
    res.json({ ok: true, request: result.request });
  });

  app.post("/api/admin/ban", async (req, res) => {
    const auth = requireAdminSession(req, res);
    if (!auth) return;
    const body = req.body || {};
    const targetType = body.targetType;
    const banned = Boolean(body.banned);
    const reason = String(body.reason || "").replace(/\s+/g, " ").trim().slice(0, 200);
    const actor =
      auth.session.role === "system"
        ? "مدير النظام"
        : auth.session.name
          ? `${auth.session.name} (${auth.session.username})`
          : auth.session.username;

    if (targetType !== "student" && targetType !== "parent") {
      res.status(400).json({ ok: false, err: "target" });
      return;
    }

    if (targetType === "student") {
      const targetPhone = body.phone ? normalizePhone(body.phone) : "";
      const result = await mutate((store) => {
        const student = store.users.find(
          (u) => u.role === "student" && (body.id ? u.id === body.id : targetPhone ? u.phone === targetPhone : false),
        );
        if (!student) return null;
        student.banned = banned;
        if (banned) {
          student.bannedReason = reason;
          student.bannedAt = Date.now();
          student.bannedBy = actor;
          store.sessions = store.sessions.filter((s) => s.userId !== student.id);
        } else {
          student.bannedReason = "";
          student.bannedAt = undefined;
          student.bannedBy = undefined;
        }
        return student;
      });
      if (!result) {
        res.status(404).json({ ok: false, err: "not_found" });
        return;
      }
      res.json({ ok: true, banned: Boolean(result.banned), reason: result.bannedReason || "" });
      return;
    }

    const parentPhone = normalizePhone(body.phone);
    if (!validPhone(parentPhone)) {
      res.status(400).json({ ok: false, err: "phone" });
      return;
    }
    await mutate((store) => {
      if (banned) {
        store.bannedParents[parentPhone] = {
          phone: parentPhone,
          reason,
          bannedAt: Date.now(),
          bannedBy: actor,
        };
      } else {
        delete store.bannedParents[parentPhone];
      }
      const affectedIds = new Set<string>();
      for (const user of store.users) {
        if (user.role === "parent" && user.phone === parentPhone) {
          user.banned = banned;
          if (banned) {
            user.bannedReason = reason;
            user.bannedAt = Date.now();
            user.bannedBy = actor;
            affectedIds.add(user.id);
          } else {
            user.bannedReason = "";
            user.bannedAt = undefined;
            user.bannedBy = undefined;
          }
        }
      }
      if (banned && affectedIds.size > 0) {
        store.sessions = store.sessions.filter((s) => !affectedIds.has(s.userId));
      }
    });
    res.json({ ok: true, banned, reason: banned ? reason : "" });
  });

  app.post("/api/admin/list", (req, res) => {
    const auth = requireAdminSession(req, res);
    if (!auth) return;
    const status = String((req.body && req.body.status) || "");
    if (status !== "all" && !["pending", "approved", "rejected"].includes(status)) {
      res.status(400).json({ ok: false, err: "status" });
      return;
    }
    const studentPhoneMap = new Map(
      state.users.filter((u) => u.role === "student").map((u) => [u.id, u.phone]),
    );
    const orders = state.orders.filter((order) => status === "all" || order.status === status);
    res.json({
      ok: true,
      orders: orders.map(({ img: _img, ...order }) => ({
        ...order,
        phone: studentPhoneMap.get(order.studentId) || "",
      })),
      stats: {
        pending: state.orders.filter((order) => order.status === "pending").length,
        approved: state.orders.filter((order) => order.status === "approved").length,
        rejected: state.orders.filter((order) => order.status === "rejected").length,
        money: state.orders.filter((order) => order.status === "approved").reduce((sum, order) => sum + order.price, 0),
      },
    });
  });

  app.post("/api/admin/img", (req, res) => {
    const auth = requireAdminSession(req, res);
    if (!auth) return;
    const order = state.orders.find((item) => item.id === (req.body && req.body.id));
    res.status(order ? 200 : 404).json({ ok: Boolean(order), img: order && order.img });
  });

  app.post("/api/admin/decide", async (req, res) => {
    const auth = requireAdminSession(req, res);
    if (!auth) return;
    const body = req.body || {};
    if (!["approved", "rejected"].includes(body.status)) {
      res.status(400).json({ ok: false, err: "status" });
      return;
    }
    const updated = await mutate((store) => {
      const order = store.orders.find((item) => item.id === body.id);
      if (!order) return false;
      order.status = body.status;
      order.note = String(body.note || "").slice(0, 300);
      order.decided = Date.now();
      if (body.status === "approved" && !order.activatedAt) order.activatedAt = order.decided;
      return true;
    });
    res.status(updated ? 200 : 404).json({ ok: updated });
  });

  // Support Chatbot & Live Admin/Team Messaging (Text & Voice)
  app.get("/api/support/thread", (req, res) => {
    const resolved = resolveSupportActor(req);
    const workingHours = supportWorkingHoursInfo();
    if (!resolved) {
      res.json({
        ok: true,
        thread: null,
        requiresIdentity: true,
        workingHours,
      });
      return;
    }
    if (resolved.kind === "user") {
      res.json({
        ok: true,
        thread: resolved.thread ? publicSupportThread(resolved.thread) : null,
        requiresIdentity: false,
        participant: {
          role: resolved.user.role,
          name: resolved.user.name,
          phone: resolved.user.phone,
        },
        workingHours,
      });
      return;
    }
    res.json({
      ok: true,
      thread: publicSupportThread(resolved.thread),
      requiresIdentity: false,
      participant: {
        role: resolved.thread.participantRole,
        name: resolved.thread.participantName,
        phone: "",
      },
      workingHours,
    });
  });

  app.post("/api/support/send", async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    if (!checkRateLimit("support-send:" + ip, 30, 60 * 1000)) {
      res.status(429).json({ ok: false, err: "rate_limit" });
      return;
    }
    const body = req.body || {};
    const text = cleanSupportText(body.text);
    const audioData = body.audioData ? String(body.audioData) : "";
    const audioDurationSec =
      body.audioDurationSec !== undefined
        ? Math.max(0, Math.min(120, Math.round(Number(body.audioDurationSec) || 0)))
        : undefined;

    if (audioData && !isValidSupportAudio(audioData)) {
      res.status(400).json({ ok: false, err: "invalid_audio" });
      return;
    }
    if (!text && !audioData) {
      res.status(400).json({ ok: false, err: "empty_message" });
      return;
    }

    const resolved = resolveSupportActor(req);
    let newGuestToken = "";
    let guestRole: "student" | "parent" = "student";
    let guestName = "";

    if (!resolved) {
      const requestedRole = body.participantRole;
      const requestedName = cleanPersonName(body.participantName);
      if ((requestedRole !== "student" && requestedRole !== "parent") || requestedName.length < 2) {
        res.status(400).json({ ok: false, err: "support_identity" });
        return;
      }
      newGuestToken = randomId(32);
      guestRole = requestedRole;
      guestName = requestedName;
    }

    const currentNow = nowFn();
    const openNow = isSupportWorkingHours(currentNow);
    const guestTokenHash = newGuestToken ? hmacHash(newGuestToken, sessionSecret) : "";

    const updatedThread = await mutate((store) => {
      let thread: SupportThread | undefined;
      if (resolved?.kind === "user") {
        thread = store.supportThreads.find(
          (item) => item.ownerType === resolved.user.role && item.ownerId === resolved.user.id,
        );
        if (!thread) {
          thread = {
            id: randomId(),
            ownerType: resolved.user.role,
            ownerId: resolved.user.id,
            participantRole: resolved.user.role,
            participantName: resolved.user.name,
            participantPhone: resolved.user.phone,
            unreadForAdmin: 0,
            unreadForUser: 0,
            updatedAt: currentNow,
            createdAt: currentNow,
            messages: [],
          };
          store.supportThreads.push(thread);
        } else {
          thread.participantName = resolved.user.name;
          thread.participantPhone = resolved.user.phone;
        }
      } else if (resolved?.kind === "guest") {
        thread = store.supportThreads.find((item) => item.id === resolved.thread.id);
      }

      if (!thread) {
        thread = {
          id: randomId(),
          ownerType: "guest",
          ownerId: randomId(12),
          ownerTokenHash: guestTokenHash,
          participantRole: guestRole,
          participantName: guestName,
          unreadForAdmin: 0,
          unreadForUser: 0,
          updatedAt: currentNow,
          createdAt: currentNow,
          messages: [],
        };
        store.supportThreads.push(thread);
      }

      const userMessage: SupportMessage = {
        id: randomId(),
        threadId: thread.id,
        senderRole: thread.participantRole,
        senderName: thread.participantName,
        text,
        ...(audioData ? { audioData, audioDurationSec } : {}),
        createdAt: currentNow,
      };
      thread.messages.push(userMessage);

      if (!thread.botWelcomedAt) {
        const botText = openNow
          ? `${BOT_WELCOME_MESSAGE}\nيعمل الدعم المباشر ${SUPPORT_HOURS_LABEL} — تم تحويل رسالتك لإدارة المنصة وسيرد عليك أحد الأعضاء قريبًا.`
          : `${BOT_WELCOME_MESSAGE}\n⏰ ساعات عمل الدعم المباشر يوميًا ${SUPPORT_HOURS_LABEL}. رسالتك محفوظة وسيرد عليك أحد أعضاء إدارة المنصة أو مدير النظام فور بدء العمل.`;
        thread.botWelcomedAt = currentNow;
        if (!openNow) thread.lastOffHoursNoticeAt = currentNow;
        thread.messages.push({
          id: randomId(),
          threadId: thread.id,
          senderRole: "bot",
          senderName: "بوت الدعم — Restart Baccalaureate",
          text: botText,
          createdAt: currentNow + 1,
        });
      } else if (!openNow && (!thread.lastOffHoursNoticeAt || currentNow - thread.lastOffHoursNoticeAt > 30 * 60 * 1000)) {
        thread.lastOffHoursNoticeAt = currentNow;
        thread.messages.push({
          id: randomId(),
          threadId: thread.id,
          senderRole: "bot",
          senderName: "بوت الدعم — Restart Baccalaureate",
          text: `⏰ ساعات عمل الدعم المباشر ${SUPPORT_HOURS_LABEL}. تم استلام رسالتك وسيتم الرد عليك خلال ساعات العمل.`,
          createdAt: currentNow + 1,
        });
      }

      if (thread.messages.length > 250) {
        thread.messages = thread.messages.slice(-250);
      }
      thread.unreadForAdmin += 1;
      thread.unreadForUser = 0;
      thread.updatedAt = currentNow + 1;
      return thread;
    });

    if (newGuestToken) {
      res.setHeader("set-cookie", supportGuestCookie(req, newGuestToken));
    }
    broadcastSupportThreadUpdate(updatedThread);
    res.status(201).json({
      ok: true,
      thread: publicSupportThread(updatedThread),
      workingHours: supportWorkingHoursInfo(),
    });
  });

  app.post("/api/support/read", async (req, res) => {
    const resolved = resolveSupportActor(req);
    if (!resolved || !resolved.thread) {
      res.json({ ok: true });
      return;
    }
    const threadId = resolved.thread.id;
    const updated = await mutate((store) => {
      const target = store.supportThreads.find((t) => t.id === threadId);
      if (!target) return null;
      target.unreadForUser = 0;
      return target;
    });
    if (updated) broadcastSupportThreadUpdate(updated, "support:read");
    res.json({ ok: true });
  });

  app.get("/api/admin/support/threads", (req, res) => {
    const auth = requireAdminSession(req, res);
    if (!auth) return;
    res.json({
      ok: true,
      threads: sortedPublicSupportThreads(),
      unreadTotal: computeAdminUnread(),
      workingHours: supportWorkingHoursInfo(),
    });
  });

  app.post("/api/admin/support/send", async (req, res) => {
    const auth = requireAdminSession(req, res);
    if (!auth) return;
    const body = req.body || {};
    const threadId = String(body.threadId || "");
    const text = cleanSupportText(body.text);
    const audioData = body.audioData ? String(body.audioData) : "";
    const audioDurationSec =
      body.audioDurationSec !== undefined
        ? Math.max(0, Math.min(120, Math.round(Number(body.audioDurationSec) || 0)))
        : undefined;

    if (!threadId) {
      res.status(400).json({ ok: false, err: "thread" });
      return;
    }
    if (audioData && !isValidSupportAudio(audioData)) {
      res.status(400).json({ ok: false, err: "invalid_audio" });
      return;
    }
    if (!text && !audioData) {
      res.status(400).json({ ok: false, err: "empty_message" });
      return;
    }

    const currentNow = nowFn();
    const senderRole: SupportSenderRole = auth.session.role === "system" ? "system" : "team";
    const senderName =
      auth.session.role === "system"
        ? "مدير النظام"
        : auth.session.name || auth.session.username || "عضو إدارة المنصة";
    const senderUsername = auth.session.role === "team" ? auth.session.username : "";

    const updatedThread = await mutate((store) => {
      const target = store.supportThreads.find((t) => t.id === threadId);
      if (!target) return null;
      const msg: SupportMessage = {
        id: randomId(),
        threadId: target.id,
        senderRole,
        senderName,
        ...(senderUsername ? { senderUsername } : {}),
        text,
        ...(audioData ? { audioData, audioDurationSec } : {}),
        createdAt: currentNow,
      };
      target.messages.push(msg);
      if (target.messages.length > 250) {
        target.messages = target.messages.slice(-250);
      }
      target.unreadForAdmin = 0;
      target.unreadForUser += 1;
      target.updatedAt = currentNow;
      return { target, msg };
    });

    if (!updatedThread) {
      res.status(404).json({ ok: false, err: "not_found" });
      return;
    }
    broadcastSupportThreadUpdate(updatedThread.target);
    res.status(201).json({
      ok: true,
      thread: publicSupportThread(updatedThread.target),
      message: updatedThread.msg,
      workingHours: supportWorkingHoursInfo(),
    });
  });

  app.post("/api/admin/support/read", async (req, res) => {
    const auth = requireAdminSession(req, res);
    if (!auth) return;
    const threadId = String((req.body && req.body.threadId) || "");
    const updated = await mutate((store) => {
      const target = store.supportThreads.find((t) => t.id === threadId);
      if (!target) return null;
      target.unreadForAdmin = 0;
      return target;
    });
    if (!updated) {
      res.status(404).json({ ok: false, err: "not_found" });
      return;
    }
    broadcastSupportThreadUpdate(updated, "support:read");
    res.json({ ok: true, unreadTotal: computeAdminUnread() });
  });

  app.use("/api", (_req, res) => {
    res.status(404).json({ ok: false, err: "not_found" });
  });

  const heartbeatInterval = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.ping();
      }
    }
  }, 30_000);
  heartbeatInterval.unref();

  function verifyWsOrigin(req: http.IncomingMessage): boolean {
    const origin = req.headers.origin;
    if (!origin) return true;
    try {
      const originHost = new URL(origin).host;
      const expectedHost =
        String(req.headers["x-forwarded-host"] || "").split(",")[0]?.trim() || req.headers.host;
      return originHost === expectedHost;
    } catch {
      return false;
    }
  }

  function attachWebSocketServer(httpServer: http.Server) {
    httpServer.on("upgrade", (req, socket, head) => {
      let pathname = "";
      try {
        pathname = new URL(req.url || "/", "http://localhost").pathname;
      } catch {
        socket.destroy();
        return;
      }
      if (pathname !== "/api/support/ws" && pathname !== "/api/admin/support/ws") {
        return;
      }
      if (!verifyWsOrigin(req)) {
        socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
        socket.destroy();
        return;
      }

      if (pathname === "/api/admin/support/ws") {
        const adminAuth = getValidAdminSession(req);
        if (!adminAuth) {
          socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
          socket.destroy();
          return;
        }
        wss.handleUpgrade(req, socket, head, (ws) => {
          adminSockets.add(ws);
          sendWs(ws, "support:init", {
            threads: sortedPublicSupportThreads(),
            unreadTotal: computeAdminUnread(),
            workingHours: supportWorkingHoursInfo(),
          });
          ws.on("close", () => {
            adminSockets.delete(ws);
          });
        });
        return;
      }

      const resolved = resolveSupportActor(req);
      wss.handleUpgrade(req, socket, head, (ws) => {
        const boundThreadId = resolved?.thread?.id || "";
        const boundUserId = resolved?.kind === "user" ? resolved.user.id : "";
        if (boundThreadId) {
          addSocketToMap(threadSockets, boundThreadId, ws);
        }
        if (boundUserId) {
          addSocketToMap(userSockets, boundUserId, ws);
        }
        sendWs(ws, "support:init", {
          thread: resolved?.thread ? publicSupportThread(resolved.thread) : null,
          workingHours: supportWorkingHoursInfo(),
        });
        ws.on("close", () => {
          if (boundThreadId) {
            removeSocketFromMap(threadSockets, boundThreadId, ws);
          }
          if (boundUserId) {
            removeSocketFromMap(userSockets, boundUserId, ws);
          }
        });
      });
    });
  }

  return {
    app,
    attachWebSocketServer,
    close() {
      clearInterval(heartbeatInterval);
      wss.close();
      if (database && database.open) database.close();
    },
  };
}
