import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { WebSocket } from "ws";
import {
  BOT_WELCOME_MESSAGE,
  canRequestCancellation,
  createBackendApp,
  getCairoHour,
  isSupportWorkingHours,
  normalizePhone,
  validPhone,
} from "./server/app.ts";
import {
  EXAM_MAX_SCORE,
  EXAM_PASS_SCORE,
  examScoreOutOf20,
  isExamPassed,
} from "./src/data/curriculumData.ts";

test("phone normalization accepts Egyptian digits and international prefixes", () => {
  assert.equal(normalizePhone("٠١٠٠٦٣١٨٧٦٦"), "01006318766");
  assert.equal(normalizePhone("+20 100 631 8766"), "01006318766");
  assert.equal(validPhone("01006318766"), true);
  assert.equal(validPhone("0100631876"), false);
});

test("cancellation requests are allowed through day seven only", () => {
  const activatedAt = 1_700_000_000_000;
  const sevenDays = 7 * 24 * 60 * 60 * 1000;
  assert.equal(canRequestCancellation(activatedAt, activatedAt), true);
  assert.equal(canRequestCancellation(activatedAt, activatedAt + sevenDays), true);
  assert.equal(canRequestCancellation(activatedAt, activatedAt + sevenDays + 1), false);
  assert.equal(canRequestCancellation(activatedAt, activatedAt - 1), false);
  assert.equal(canRequestCancellation(null, activatedAt), false);
});

test("full authentication, parent identity, profile lock, dual-approval edits, banning, and team RBAC", async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "restart-baccalureate-"));
  const { app, close } = await createBackendApp({
    dataFile: path.join(directory, "store.sqlite"),
    sessionSecret: "test-session-secret",
    adminPassword: "test-admin-password",
  });

  const server = await new Promise<import("node:http").Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  t.after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    close();
    await fs.rm(directory, { recursive: true, force: true });
  });

  const address = server.address() as import("node:net").AddressInfo;
  const base = `http://127.0.0.1:${address.port}`;

  const post = async (
    endpoint: string,
    body: unknown,
    cookie?: string,
    headers: Record<string, string> = {},
  ) => {
    const response = await fetch(base + endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(cookie ? { cookie } : {}),
        ...headers,
      },
      body: JSON.stringify(body),
    });
    const data = (await response.json()) as Record<string, any>;
    const rawCookie = response.headers.get("set-cookie");
    return {
      response,
      data,
      cookie: rawCookie ? rawCookie.split(";")[0] : cookie,
    };
  };

  // Unauthenticated admin access rejected
  const noAdminAccess = await post("/api/admin/people", {});
  assert.equal(noAdminAccess.response.status, 401);
  const legacyAdminHeader = await post("/api/admin/people", {}, undefined, {
    "x-admin": "test-admin-password",
  });
  assert.equal(legacyAdminHeader.response.status, 401);
  const incorrectAdminLogin = await post("/api/admin/login", { password: "wrong-password" });
  assert.equal(incorrectAdminLogin.response.status, 401);

  // Origin check honors x-forwarded-host and blocks cross-origin
  const crossOrigin = await post("/api/admin/login", { password: "wrong" }, undefined, {
    origin: "https://evil.example",
  });
  assert.equal(crossOrigin.response.status, 403);

  // Student direct login missing parentName/parentRelation must fail
  const missingParentMeta = await post("/api/auth/direct-login", {
    role: "student",
    profile: {
      name: "طالب تجريبي",
      phone: "01006318766",
      parentPhone: "01006318767",
    },
  });
  assert.equal(missingParentMeta.response.status, 400);

  // Complete registration with parentName + parentRelation via direct login
  const verified = await post("/api/auth/direct-login", {
    role: "student",
    profile: {
      name: "طالب تجريبي",
      phone: "01006318766",
      parentName: "أحمد إبراهيم",
      parentRelation: "father",
      parentPhone: "01006318767",
    },
  });
  assert.equal(verified.data.ok, true);
  assert.equal(verified.data.profile.parentName, "أحمد إبراهيم");
  assert.equal(verified.data.profile.parentRelation, "father");
  const studentCookie = verified.cookie!;

  // Student snapshot
  const saved = await post(
    "/api/student/snapshot",
    {
      plan: "camp",
      progress: { done: { 1: 4, 2: 3 }, todo: { 1: { 0: [1, 0], 1: [0, 1] } }, seen: [1, 2] },
      mistakes: [{ d: 1 }],
      exams: { 1: { score: 4, tot: 5 } },
    },
    studentCookie,
  );
  assert.equal(saved.data.ok, true);

  // Student cannot edit locked profile directly via direct-login
  const directEditAttempt = await post(
    "/api/auth/direct-login",
    {
      role: "student",
      profile: {
        name: "اسم معدل مباشر",
        phone: "01006318766",
        parentName: "أحمد إبراهيم",
        parentRelation: "father",
        parentPhone: "01006318767",
      },
    },
    studentCookie,
  );
  assert.equal(directEditAttempt.response.status, 403);
  assert.equal(directEditAttempt.data.err, "profile_locked");

  // Parent login rejects mismatched relation or parentName
  const wrongRelationParent = await post("/api/parent/login", {
    phone: "01006318767",
    childName: "طالب تجريبي",
    parentName: "أحمد إبراهيم",
    parentRelation: "mother",
  });
  assert.equal(wrongRelationParent.response.status, 401);

  const wrongNameParent = await post("/api/parent/login", {
    phone: "01006318767",
    childName: "طالب تجريبي",
    parentName: "اسم مختلف",
    parentRelation: "father",
  });
  assert.equal(wrongNameParent.response.status, 401);

  // Parent linked login & dashboard read-only metrics
  const parentReq = await post("/api/parent/login", {
    phone: "01006318767",
    childName: "طالب تجريبي",
    parentName: "أحمد إبراهيم",
    parentRelation: "father",
  });
  assert.equal(parentReq.data.ok, true);
  const parentCookie = parentReq.cookie!;

  const linkedRes = await fetch(base + "/api/parent/dashboard", {
    headers: { cookie: parentCookie },
  });
  const dashboard = (await linkedRes.json()) as Record<string, any>;
  assert.equal(dashboard.parent.name, "أحمد إبراهيم");
  assert.equal(dashboard.parent.relation, "father");
  assert.equal(dashboard.children.length, 1);
  assert.equal(dashboard.children[0].plans[0].completedTasks, 2);
  assert.equal(dashboard.children[0].plans[0].mistakeCount, 1);
  assert.equal(dashboard.children[0].plans[0].averageScore, 80);
  const childId = dashboard.children[0].id as string;

  // Student submits profile edit request (dual-approval required)
  const editReq = await post(
    "/api/student/profile-edit-request",
    {
      name: "طالب معدل رسميًا",
      phone: "01006318766",
      parentName: "سعاد محمود",
      parentRelation: "mother",
      parentPhone: "01006318767",
      reason: "تعديل ولي الأمر إلى الأم",
    },
    studentCookie,
  );
  assert.equal(editReq.response.status, 201);
  const editReqId = editReq.data.request.id as string;

  // Parent approves first -> still pending until admin/team also approves
  const parentApprove = await post(
    "/api/parent/profile-edit-decide",
    { id: editReqId, status: "approved" },
    parentCookie,
  );
  assert.equal(parentApprove.data.ok, true);
  assert.equal(parentApprove.data.request.status, "pending");

  const meBeforeAdmin = await fetch(base + "/api/auth/me", { headers: { cookie: studentCookie } });
  const meBeforeAdminJson = (await meBeforeAdmin.json()) as Record<string, any>;
  assert.equal(meBeforeAdminJson.profile.name, "طالب تجريبي");

  // Removed specialization products must be rejected
  const specOrder = await post(
    "/api/order",
    {
      dev: "test-device",
      sender: "12:30",
      product: "ph",
      img: "data:image/jpeg;base64,dGVzdA==",
    },
    studentCookie,
  );
  assert.equal(specOrder.response.status, 400);

  // Single-subject package order uses price = 10
  const soloOrder = await post(
    "/api/order",
    {
      dev: "test-device",
      sender: "12:25",
      product: "ar",
      img: "data:image/jpeg;base64,dGVzdA==",
    },
    studentCookie,
  );
  assert.equal(soloOrder.data.ok, true);

  // Order submission by verified student
  const order = await post(
    "/api/order",
    {
      dev: "test-device",
      sender: "12:30",
      product: "camp",
      img: "data:image/jpeg;base64,dGVzdA==",
    },
    studentCookie,
  );
  assert.equal(order.data.ok, true);

  // Admin login & team management RBAC
  const adminLogin = await post("/api/admin/login", { password: "test-admin-password" });
  assert.equal(adminLogin.data.ok, true);
  assert.match(adminLogin.cookie || "", /^rb_admin=/);
  assert.match(
    adminLogin.response.headers.get("set-cookie") || "",
    /HttpOnly; SameSite=Strict; Path=\/api\/admin/,
  );

  const adminSession = await fetch(base + "/api/admin/session", {
    headers: { cookie: adminLogin.cookie! },
  });
  assert.equal(adminSession.status, 200);
  assert.equal(((await adminSession.json()) as Record<string, any>).role, "system");

  const teamPassword = "TeamStrongPass123!";
  const missingTeamName = await post(
    "/api/admin/team/add",
    { username: "support.one", password: teamPassword },
    adminLogin.cookie,
  );
  assert.equal(missingTeamName.response.status, 400);
  assert.equal(missingTeamName.data.err, "team_input");

  const addedMember = await post(
    "/api/admin/team/add",
    { name: "أحمد مصطفى", username: "support.one", password: teamPassword },
    adminLogin.cookie,
  );
  assert.equal(addedMember.response.status, 201);
  assert.equal(addedMember.data.member.name, "أحمد مصطفى");
  assert.doesNotMatch(JSON.stringify(addedMember.data), /passwordHash|passwordSalt|TeamStrongPass123!/);

  const teamList = await post("/api/admin/team", {}, adminLogin.cookie);
  assert.equal(teamList.response.status, 200);
  assert.equal(teamList.data.members[0].name, "أحمد مصطفى");

  const teamExportSystem = await fetch(base + "/api/admin/team/export", {
    headers: { cookie: adminLogin.cookie! },
  });
  assert.equal(teamExportSystem.status, 200);
  assert.match(teamExportSystem.headers.get("content-type") || "", /^text\/csv/);
  const teamCsvText = await teamExportSystem.text();
  assert.match(teamCsvText, /أحمد مصطفى/);
  assert.match(teamCsvText, /support\.one/);
  assert.doesNotMatch(teamCsvText, /passwordHash|passwordSalt|TeamStrongPass123!/);

  const duplicateMember = await post(
    "/api/admin/team/add",
    { name: "عضو مكرر", username: "support.one", password: teamPassword },
    adminLogin.cookie,
  );
  assert.equal(duplicateMember.response.status, 409);

  const teamLogin = await post("/api/admin/login", {
    username: "support.one",
    password: teamPassword,
  });
  assert.equal(teamLogin.data.role, "team");
  assert.equal(teamLogin.data.name, "أحمد مصطفى");

  const teamSessionRes = await fetch(base + "/api/admin/session", {
    headers: { cookie: teamLogin.cookie! },
  });
  assert.equal(teamSessionRes.status, 200);
  assert.equal(((await teamSessionRes.json()) as Record<string, any>).name, "أحمد مصطفى");

  const teamPeople = await post("/api/admin/people", {}, teamLogin.cookie);
  assert.equal(teamPeople.data.students.length, 1);
  assert.equal(teamPeople.data.students[0].parentName, "أحمد إبراهيم");
  assert.equal(teamPeople.data.students[0].parentRelation, "father");

  // Team member has full permissions EXCEPT team management & team Excel export
  const forbiddenTeamList = await post("/api/admin/team", {}, teamLogin.cookie);
  assert.equal(forbiddenTeamList.response.status, 403);
  const forbiddenTeamExport = await fetch(base + "/api/admin/team/export", {
    headers: { cookie: teamLogin.cookie! },
  });
  assert.equal(forbiddenTeamExport.status, 403);
  const forbiddenTeamAdd = await post(
    "/api/admin/team/add",
    { name: "شخص آخر", username: "another", password: teamPassword },
    teamLogin.cookie,
  );
  assert.equal(forbiddenTeamAdd.response.status, 403);

  // Team member approves profile edit request -> completes dual-approval and applies changes!
  const teamEditList = await post("/api/admin/profile-edits", { status: "pending" }, teamLogin.cookie);
  assert.equal(teamEditList.data.requests.length, 1);
  const teamApproveEdit = await post(
    "/api/admin/profile-edits/decide",
    { id: editReqId, status: "approved" },
    teamLogin.cookie,
  );
  assert.equal(teamApproveEdit.data.ok, true);
  assert.equal(teamApproveEdit.data.request.status, "approved");

  const meAfterDualApprove = await fetch(base + "/api/auth/me", {
    headers: { cookie: studentCookie },
  });
  const meAfterJson = (await meAfterDualApprove.json()) as Record<string, any>;
  assert.equal(meAfterJson.profile.name, "طالب معدل رسميًا");
  assert.equal(meAfterJson.profile.parentName, "سعاد محمود");
  assert.equal(meAfterJson.profile.parentRelation, "mother");

  const allOrders = await post("/api/admin/list", { status: "all" }, adminLogin.cookie);
  assert.equal(allOrders.data.orders.length, 2);
  assert.equal(allOrders.data.orders[0].phone, "01006318766");
  const arOrder = allOrders.data.orders.find((item: Record<string, any>) => item.product === "ar");
  const campOrder = allOrders.data.orders.find((item: Record<string, any>) => item.product === "camp");
  assert.equal(arOrder?.price, 10);
  assert.equal(campOrder?.price, 20);

  // Team member can approve orders too
  const decided = await post(
    "/api/admin/decide",
    { id: order.data.order.id, status: "approved" },
    teamLogin.cookie,
  );
  assert.equal(decided.data.ok, true);

  // Parent cancellation request within 7 days produces WhatsApp link
  const cancellation = await post(
    "/api/parent/cancel-request",
    { childId, orderId: order.data.order.id },
    parentCookie,
  );
  assert.equal(cancellation.data.ok, true);
  assert.match(cancellation.data.whatsapp, /^https:\/\/wa\.me\/201006318766\?/);

  // Team member can ban & unban student + parent and revokes sessions immediately
  const banStudent = await post(
    "/api/admin/ban",
    { targetType: "student", id: childId, banned: true, reason: "مخالفة القواعد" },
    teamLogin.cookie,
  );
  assert.equal(banStudent.data.ok, true);
  assert.equal(banStudent.data.banned, true);

  const meWhileBanned = await fetch(base + "/api/auth/me", { headers: { cookie: studentCookie } });
  assert.equal(meWhileBanned.status, 401);

  const loginWhileBanned = await post("/api/auth/direct-login", {
    role: "student",
    profile: {
      name: "طالب معدل رسميًا",
      phone: "01006318766",
      parentName: "سعاد محمود",
      parentRelation: "mother",
      parentPhone: "01006318767",
    },
  });
  assert.equal(loginWhileBanned.response.status, 403);
  assert.equal(loginWhileBanned.data.err, "banned");

  const banParent = await post(
    "/api/admin/ban",
    { targetType: "parent", phone: "01006318767", banned: true, reason: "حظر مؤقت" },
    teamLogin.cookie,
  );
  assert.equal(banParent.data.ok, true);

  const parentWhileBanned = await fetch(base + "/api/parent/dashboard", {
    headers: { cookie: parentCookie },
  });
  assert.equal(parentWhileBanned.status, 401);

  const parentLoginWhileBanned = await post("/api/parent/login", {
    phone: "01006318767",
    childName: "طالب معدل رسميًا",
    parentName: "سعاد محمود",
    parentRelation: "mother",
  });
  assert.equal(parentLoginWhileBanned.response.status, 403);
  assert.equal(parentLoginWhileBanned.data.err, "banned");

  // Unban both restores access
  await post("/api/admin/ban", { targetType: "student", id: childId, banned: false }, teamLogin.cookie);
  await post("/api/admin/ban", { targetType: "parent", phone: "01006318767", banned: false }, teamLogin.cookie);
  const parentLoginUnbanned = await post("/api/parent/login", {
    phone: "01006318767",
    childName: "طالب معدل رسميًا",
    parentName: "سعاد محمود",
    parentRelation: "mother",
  });
  assert.equal(parentLoginUnbanned.data.ok, true);

  // Platform team accounts are permanently preserved and cannot be deleted
  const blockedRemove = await post(
    "/api/admin/team/remove",
    { id: addedMember.data.member.id },
    adminLogin.cookie,
  );
  assert.equal(blockedRemove.response.status, 403);
  assert.equal(blockedRemove.data.err, "deletion_disabled");
  const stillActiveTeamSession = await post("/api/admin/people", {}, teamLogin.cookie);
  assert.equal(stillActiveTeamSession.response.status, 200);

  // Unbanned student logs back in and submits a single-field profile edit request
  const studentLoginUnbanned = await post("/api/auth/direct-login", {
    role: "student",
    profile: {
      name: "طالب معدل رسميًا",
      phone: "01006318766",
      parentName: "سعاد محمود",
      parentRelation: "mother",
      parentPhone: "01006318767",
    },
  });
  assert.equal(studentLoginUnbanned.data.ok, true);
  const freshStudentCookie = studentLoginUnbanned.cookie!;

  const singleFieldEdit = await post(
    "/api/student/profile-edit-request",
    { name: "طالب معدل خانة واحدة" },
    freshStudentCookie,
  );
  assert.equal(singleFieldEdit.response.status, 201);
  assert.equal(singleFieldEdit.data.request.requestedName, "طالب معدل خانة واحدة");
  assert.equal(singleFieldEdit.data.request.requestedPhone, "01006318766");

  // Re-opening the backend app on the same SQLite file preserves admin, team, and student sessions
  const restarted = await createBackendApp({
    dataFile: path.join(directory, "store.sqlite"),
    sessionSecret: "test-session-secret",
    adminPassword: "StrongTestPassword!123",
  });
  const restartedServer = await new Promise<import("node:http").Server>((resolve) => {
    const s = restarted.app.listen(0, "127.0.0.1", () => resolve(s));
  });
  try {
    const rAddr = restartedServer.address() as import("node:net").AddressInfo;
    const rBase = `http://127.0.0.1:${rAddr.port}`;
    const rAdmin = await fetch(rBase + "/api/admin/session", { headers: { cookie: adminLogin.cookie! } });
    assert.equal(rAdmin.status, 200);
    const rTeam = await fetch(rBase + "/api/admin/session", { headers: { cookie: teamLogin.cookie! } });
    assert.equal(rTeam.status, 200);
    const rStudent = await fetch(rBase + "/api/auth/me", { headers: { cookie: freshStudentCookie } });
    assert.equal(rStudent.status, 200);
  } finally {
    await new Promise<void>((resolve) => restartedServer.close(() => resolve()));
    restarted.close();
  }

  // Unlinked parent login rejected
  const unrelatedLogin = await post("/api/parent/login", {
    phone: "01006318768",
    childName: "طالب معدل رسميًا",
    parentName: "سعاد محمود",
    parentRelation: "mother",
  });
  assert.equal(unrelatedLogin.response.status, 401);
});

test("first-run admin setup works once when ADMIN_PASSWORD env is unset", async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "restart-setup-"));
  const { app, close } = await createBackendApp({
    dataFile: path.join(directory, "store.sqlite"),
    sessionSecret: "test-session-secret",
    adminPassword: "",
  });

  const server = await new Promise<import("node:http").Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  t.after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    close();
    await fs.rm(directory, { recursive: true, force: true });
  });

  const address = server.address() as import("node:net").AddressInfo;
  const base = `http://127.0.0.1:${address.port}`;

  const sessionBefore = await fetch(base + "/api/admin/session");
  assert.equal(sessionBefore.status, 401);
  assert.equal(((await sessionBefore.json()) as Record<string, any>).needsSetup, true);

  const setupRes = await fetch(base + "/api/admin/setup", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-proto": "https" },
    body: JSON.stringify({ password: "InitialAdminPassword123!" }),
  });
  assert.equal(setupRes.status, 201);
  const setupCookieHeader = setupRes.headers.get("set-cookie") || "";
  assert.match(setupCookieHeader, /SameSite=None; Partitioned/);

  const secondSetup = await fetch(base + "/api/admin/setup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: "AnotherPassword123!" }),
  });
  assert.equal(secondSetup.status, 409);

  const pingRes = await fetch(base + "/api/ping");
  const pingJson = (await pingRes.json()) as Record<string, any>;
  assert.equal(pingJson.ok, true);
  assert.equal(pingJson.db, true);

  // Direct login succeeds and requires parentName + parentRelation
  const directRes = await fetch(base + "/api/auth/direct-login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      role: "student",
      profile: {
        name: "أحمد محمد",
        phone: "01006318711",
        parentName: "محمد حسن",
        parentRelation: "father",
        parentPhone: "01006318712",
      },
    }),
  });
  assert.equal(directRes.status, 200);
  const directJson = (await directRes.json()) as Record<string, any>;
  assert.equal(directJson.ok, true);
  assert.equal(directJson.mode, "direct");
  const directCookie = (directRes.headers.get("set-cookie") || "").split(";")[0];
  assert.match(directCookie, /^rb_session=/);

  const meRes = await fetch(base + "/api/auth/me", {
    headers: { cookie: directCookie },
  });
  assert.equal(meRes.status, 200);
  const meJson = (await meRes.json()) as Record<string, any>;
  assert.equal(meJson.profile.phone, "01006318711");
  assert.equal(meJson.profile.parentName, "محمد حسن");
  assert.equal(meJson.profile.parentRelation, "father");

  // Authenticated direct login cannot overwrite locked profile
  const lockedDirectRes = await fetch(base + "/api/auth/direct-login", {
    method: "POST",
    headers: { "content-type": "application/json", cookie: directCookie },
    body: JSON.stringify({
      role: "student",
      profile: {
        name: "اسم جديد",
        phone: "01006318711",
        parentName: "محمد حسن",
        parentRelation: "father",
        parentPhone: "01006318712",
      },
    }),
  });
  assert.equal(lockedDirectRes.status, 403);
  assert.equal(((await lockedDirectRes.json()) as Record<string, any>).err, "profile_locked");

  // Existing phone cannot be claimed with mismatched parentPhone/name/parentName/relation
  const hijackRes = await fetch(base + "/api/auth/direct-login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      role: "student",
      profile: {
        name: "شخص مختلف",
        phone: "01006318711",
        parentName: "محمد حسن",
        parentRelation: "father",
        parentPhone: "01006318799",
      },
    }),
  });
  assert.equal(hijackRes.status, 401);
  assert.equal(((await hijackRes.json()) as Record<string, any>).err, "profile_mismatch");

  // Matching fields re-authenticate the student cleanly
  const reloginRes = await fetch(base + "/api/auth/direct-login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      role: "student",
      profile: {
        name: "أحمد محمد",
        phone: "01006318711",
        parentName: "محمد حسن",
        parentRelation: "father",
        parentPhone: "01006318712",
      },
    }),
  });
  assert.equal(reloginRes.status, 200);
  assert.equal(((await reloginRes.json()) as Record<string, any>).profile.name, "أحمد محمد");
});

test("support working hours enforce 10 AM to 10 PM Cairo time", () => {
  // Cairo in December is UTC+2: 08:00 UTC = 10:00 Cairo (open), 19:59 UTC = 21:59 Cairo (open)
  // 07:59 UTC = 09:59 Cairo (closed), 20:00 UTC = 22:00 Cairo (closed)
  const at10AmCairo = Date.UTC(2026, 11, 17, 8, 0, 0);
  const at959PmCairo = Date.UTC(2026, 11, 17, 19, 59, 0);
  const at959AmCairo = Date.UTC(2026, 11, 17, 7, 59, 0);
  const at10PmCairo = Date.UTC(2026, 11, 17, 20, 0, 0);

  assert.equal(getCairoHour(at10AmCairo), 10);
  assert.equal(isSupportWorkingHours(at10AmCairo), true);
  assert.equal(isSupportWorkingHours(at959PmCairo), true);
  assert.equal(isSupportWorkingHours(at959AmCairo), false);
  assert.equal(isSupportWorkingHours(at10PmCairo), false);
});

test("support chatbot auto-reply, working hours, text/voice messages, and live WebSockets", async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "restart-support-"));
  let fakeNow = Date.UTC(2026, 11, 17, 10, 0, 0); // 12:00 PM Cairo time (open)
  const { app, attachWebSocketServer, close } = await createBackendApp({
    dataFile: path.join(directory, "store.sqlite"),
    sessionSecret: "test-session-secret",
    adminPassword: "test-admin-password",
    now: () => fakeNow,
  });

  const server = await new Promise<import("node:http").Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  attachWebSocketServer(server);

  const openSockets = new Set<WebSocket>();
  t.after(async () => {
    for (const ws of openSockets) ws.close();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    close();
    await fs.rm(directory, { recursive: true, force: true });
  });

  const address = server.address() as import("node:net").AddressInfo;
  const base = `http://127.0.0.1:${address.port}`;
  const wsBase = `ws://127.0.0.1:${address.port}`;

  const post = async (endpoint: string, body: unknown, cookie?: string) => {
    const response = await fetch(base + endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    });
    const data = (await response.json()) as Record<string, any>;
    const rawCookie = response.headers.get("set-cookie");
    return {
      response,
      data,
      cookie: rawCookie ? rawCookie.split(";")[0] : cookie,
    };
  };

  // Unauthenticated admin support API & WS rejected
  const unauthAdminThreads = await fetch(base + "/api/admin/support/threads");
  assert.equal(unauthAdminThreads.status, 401);

  // Student & parent register & log in
  const studentLogin = await post("/api/auth/direct-login", {
    role: "student",
    profile: {
      name: "يوسف خالد",
      phone: "01012345678",
      parentName: "خالد سعيد",
      parentRelation: "father",
      parentPhone: "01012345679",
    },
  });
  assert.equal(studentLogin.response.status, 200);
  const studentCookie = studentLogin.cookie!;

  const parentLogin = await post("/api/parent/login", {
    phone: "01012345679",
    childName: "يوسف خالد",
    parentName: "خالد سعيد",
    parentRelation: "father",
  });
  assert.equal(parentLogin.response.status, 200);
  const parentCookie = parentLogin.cookie!;

  // System admin logs in and adds a team member
  const adminLogin = await post("/api/admin/login", { password: "test-admin-password" });
  assert.equal(adminLogin.response.status, 200);
  const adminCookie = adminLogin.cookie!;

  const teamPass = "TeamSupportPass123!";
  const addTeam = await post(
    "/api/admin/team/add",
    { name: "سارة عادل", username: "sara.support", password: teamPass },
    adminCookie,
  );
  assert.equal(addTeam.response.status, 201);

  const teamLogin = await post("/api/admin/login", {
    username: "sara.support",
    password: teamPass,
  });
  assert.equal(teamLogin.response.status, 200);
  const teamCookie = teamLogin.cookie!;

  // Connect live WebSockets for Admin/Team & Student
  const adminEvents: Array<Record<string, any>> = [];
  const studentEvents: Array<Record<string, any>> = [];

  const adminWs = new WebSocket(`${wsBase}/api/admin/support/ws`, {
    headers: { cookie: teamCookie },
  });
  openSockets.add(adminWs);
  await new Promise<void>((resolve, reject) => {
    adminWs.once("open", () => resolve());
    adminWs.once("error", reject);
  });
  adminWs.on("message", (buf) => {
    adminEvents.push(JSON.parse(String(buf)));
  });

  const studentWs = new WebSocket(`${wsBase}/api/support/ws`, {
    headers: { cookie: studentCookie },
  });
  openSockets.add(studentWs);
  await new Promise<void>((resolve, reject) => {
    studentWs.once("open", () => resolve());
    studentWs.once("error", reject);
  });
  studentWs.on("message", (buf) => {
    studentEvents.push(JSON.parse(String(buf)));
  });

  // Invalid non-audio data URL must be blocked
  const badAudio = await post(
    "/api/support/send",
    { audioData: "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==" },
    studentCookie,
  );
  assert.equal(badAudio.response.status, 400);
  assert.equal(badAudio.data.err, "invalid_audio");

  // Student sends first message -> Bot auto-replies with exact greeting + working hours!
  const firstMsg = await post(
    "/api/support/send",
    { text: "أحتاج مساعدة في تفعيل المعسكر" },
    studentCookie,
  );
  assert.equal(firstMsg.response.status, 201);
  assert.equal(firstMsg.data.thread.messages.length, 2);
  assert.equal(firstMsg.data.thread.messages[0].senderRole, "student");
  assert.equal(firstMsg.data.thread.messages[1].senderRole, "bot");
  assert.ok(firstMsg.data.thread.messages[1].text.includes(BOT_WELCOME_MESSAGE));
  const studentThreadId = firstMsg.data.thread.id as string;

  // Wait briefly for WebSocket broadcast to team member socket
  await new Promise((r) => setTimeout(r, 80));
  assert.ok(adminEvents.some((e) => e.event === "support:thread_updated" && e.thread?.id === studentThreadId));

  // Team member replies with a voice note
  const teamVoice = await post(
    "/api/admin/support/send",
    {
      threadId: studentThreadId,
      audioData: "data:audio/webm;codecs=opus;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwEAAAAAAA==",
      audioDurationSec: 5,
    },
    teamCookie,
  );
  assert.equal(teamVoice.response.status, 201);
  assert.equal(teamVoice.data.message.senderRole, "team");
  assert.equal(teamVoice.data.message.senderName, "سارة عادل");
  assert.equal(teamVoice.data.message.audioDurationSec, 5);

  // System admin replies with text
  const adminText = await post(
    "/api/admin/support/send",
    {
      threadId: studentThreadId,
      text: "تمت مراجعة حسابك وتفعيله بنجاح",
    },
    adminCookie,
  );
  assert.equal(adminText.response.status, 201);
  assert.equal(adminText.data.message.senderRole, "system");
  assert.equal(adminText.data.message.senderName, "مدير النظام");

  // Student WebSocket receives live updates from Team & System Admin
  await new Promise((r) => setTimeout(r, 80));
  const latestStudentWsThread = [...studentEvents]
    .reverse()
    .find((e) => e.thread && e.thread.id === studentThreadId)?.thread;
  assert.ok(latestStudentWsThread);
  assert.equal(latestStudentWsThread.messages.length, 4);

  // Parent sends voice note outside working hours (23:00 Cairo time) -> Bot includes off-hours notice
  fakeNow = Date.UTC(2026, 11, 17, 21, 0, 0); // 23:00 Cairo time
  const parentVoice = await post(
    "/api/support/send",
    {
      audioData: "data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwEAAAAAAA==",
      audioDurationSec: 8,
    },
    parentCookie,
  );
  assert.equal(parentVoice.response.status, 201);
  assert.equal(parentVoice.data.workingHours.open, false);
  assert.equal(parentVoice.data.thread.participantRole, "parent");
  assert.equal(parentVoice.data.thread.messages[0].senderRole, "parent");
  assert.equal(parentVoice.data.thread.messages[1].senderRole, "bot");
  assert.ok(parentVoice.data.thread.messages[1].text.includes("10 صباحًا"));
  assert.ok(parentVoice.data.thread.messages[1].text.includes("10 مساءً"));
});

test("exam passing grade is 17 out of 20 across all question counts", () => {
  assert.equal(EXAM_MAX_SCORE, 20);
  assert.equal(EXAM_PASS_SCORE, 17);
  assert.equal(examScoreOutOf20(17, 20), 17);
  assert.equal(isExamPassed(17, 20), true);
  assert.equal(isExamPassed(16, 20), false);
  assert.equal(isExamPassed(9, 10), true);
  assert.equal(isExamPassed(8, 10), false);
  assert.equal(isExamPassed(5, 5), true);
  assert.equal(isExamPassed(4, 5), false);
  assert.equal(isExamPassed(16, 18), true);
  assert.equal(isExamPassed(15, 18), false);
  assert.equal(isExamPassed(12, 14), true);
  assert.equal(isExamPassed(11, 14), false);
  assert.equal(isExamPassed(7, 8), true);
  assert.equal(isExamPassed(6, 8), false);
  assert.equal(isExamPassed(0, 0), false);
});

