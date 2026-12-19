import {
  MN,
  PlanKey,
  planName,
  SC,
  SCH,
  SJN,
  StudentProfile,
  myDaysFor,
  mySubsFor,
  tasksOfDay,
} from "../data/curriculumData.ts";
import { AR } from "./format.ts";

function wrap(x: CanvasRenderingContext2D, t: string, w: number): string[] {
  const out: string[] = [];
  let line = "";
  String(t)
    .split(/\s+/)
    .forEach((wd) => {
      const tt = line ? line + " " + wd : wd;
      if (x.measureText(tt).width <= w) {
        line = tt;
      } else {
        if (line) out.push(line);
        line = wd;
      }
    });
  if (line) out.push(line);
  return out;
}

function rr(x: CanvasRenderingContext2D, X: number, Y: number, w: number, h: number, r: number): void {
  x.beginPath();
  x.moveTo(X + r, Y);
  x.arcTo(X + w, Y, X + w, Y + h, r);
  x.arcTo(X + w, Y + h, X, Y + h, r);
  x.arcTo(X, Y + h, X, Y, r);
  x.arcTo(X, Y, X + w, Y, r);
  x.closePath();
}

const TCACHE: Record<string, string> = {};
const VCACHE: Record<string, string> = {};

export function clearVipCanvasCache(): void {
  for (const k of Object.keys(VCACHE)) {
    delete VCACHE[k];
  }
}

export async function drawFreeA3Table(
  h: 1 | 2,
  _u: StudentProfile | null | undefined,
  opt?: { name: string; subs: string[] },
): Promise<string> {
  const key = "a3" + h + (opt ? "|" + opt.name + opt.subs.join() : "");
  if (TCACHE[key]) return TCACHE[key];
  try {
    await Promise.all([document.fonts.load("40px KOM"), document.fonts.load("30px Hacen")]);
  } catch {
    // fallback fonts available
  }

  const days = SCH.days.none || [];
  const from = h === 1 ? 0 : 16;
  const W = 3508;
  const H = 2480;
  const c = document.createElement("canvas");
  const x = c.getContext("2d")!;
  c.width = W;
  c.height = H;
  x.direction = "rtl";

  const NAVY = "#14213d";
  const PAPER = "#fdf8ee";
  const GOLD = "#ffc93c";

  // Background
  x.fillStyle = PAPER;
  x.fillRect(0, 0, W, H);
  x.fillStyle = "#14213d0d";
  for (let yy = 0; yy < H; yy += 46) {
    for (let xx = ((yy / 46) % 2) * 23; xx < W; xx += 46) {
      x.beginPath();
      x.arc(xx, yy, 2.5, 0, Math.PI * 2);
      x.fill();
    }
  }

  // Header
  x.fillStyle = NAVY;
  rr(x, 70, 60, W - 140, 330, 48);
  x.fill();
  x.fillStyle = GOLD;
  x.beginPath();
  x.moveTo(W - 70, 300);
  x.lineTo(W - 70, 390 - 48);
  x.arcTo(W - 70, 390, W - 118, 390, 48);
  x.lineTo(W - 420, 390);
  x.closePath();
  x.fill();

  x.fillStyle = "#fff";
  x.font = "120px KOM, sans-serif";
  x.save();
  x.direction = "ltr";
  x.textAlign = "right";
  x.fillText("Restart Baccalureate", W - 150, 235);
  x.restore();

  x.fillStyle = "#ffffffb5";
  x.font = "46px KOM, sans-serif";
  x.textAlign = "right";
  x.fillText("جدول المذاكرة · من ١٥ ديسمبر لـ ١٥ يناير", W - 150, 330);

  const sub = opt
    ? "جدول " + opt.name.split(" ").slice(0, 2).join(" ")
    : h === 1
      ? "الجدول الأول"
      : "الجدول التاني";
  const rng = h === 1 ? "من ١٥ ديسمبر لـ ٣٠ ديسمبر" : "من ٣١ ديسمبر لـ ١٥ يناير";

  x.textAlign = "left";
  x.fillStyle = GOLD;
  x.font = "120px KOM, sans-serif";
  x.fillText(sub, 190, 215);
  x.fillStyle = "#ffffffcc";
  x.font = "52px Hacen, sans-serif";
  x.fillText(rng, 190, 310);

  // 4x4 Grid
  const top = 460;
  const gap = 44;
  const cols = 4;
  const rows = 4;
  const L = 110;
  const Rm = 110;
  const bottom = 200;
  const cw = (W - L - Rm - gap * (cols - 1)) / cols;
  const ch = (H - top - bottom - gap * (rows - 1)) / rows;

  for (let n = 0; n < 16; n++) {
    const i = from + n;
    const d0 = days[i];
    const d = d0 && opt ? d0.filter((t) => opt.subs.includes(t[0])) : d0;
    const row = Math.floor(n / cols);
    const col = n % cols;
    const X = W - Rm - (col + 1) * cw - col * gap;
    const Y = top + row * (ch + gap);

    x.fillStyle = "#14213d22";
    rr(x, X - 10, Y + 12, cw, ch, 34);
    x.fill();
    x.fillStyle = d ? "#ffffff" : "#e8f1ff";
    rr(x, X, Y, cw, ch, 34);
    x.fill();
    x.strokeStyle = NAVY;
    x.lineWidth = 5;
    x.stroke();

    const [dd, mm, wd] = SCH.dates[i];
    const bx = X + cw - 30 - 100;
    const by = Y + 24;
    x.fillStyle = d ? NAVY : "#2563eb";
    rr(x, bx, by, 100, 100, 24);
    x.fill();
    x.textAlign = "center";
    x.fillStyle = GOLD;
    x.font = "28px Hacen, sans-serif";
    x.fillText(wd, bx + 50, by + 32);
    x.fillStyle = "#fff";
    x.font = "52px KOM, sans-serif";
    x.fillText(AR(dd), bx + 50, by + 84);

    x.textAlign = "right";
    x.fillStyle = NAVY;
    x.font = "58px KOM, sans-serif";
    x.fillText("اليوم " + AR(i + 1), bx - 24, by + 56);
    x.fillStyle = "#66728f";
    x.font = "34px Hacen, sans-serif";
    x.fillText(AR(dd) + " " + MN[mm], bx - 24, by + 96);

    if (d && !d.length) {
      x.textAlign = "center";
      x.fillStyle = "#66728f";
      x.font = "70px KOM, sans-serif";
      x.fillText("مفيش مهام ليك", X + cw / 2, Y + ch / 2 + 50);
      continue;
    }
    if (!d) {
      x.textAlign = "center";
      x.fillStyle = "#2563eb";
      x.font = "96px KOM, sans-serif";
      x.fillText("يوم راحة", X + cw / 2, Y + ch / 2 + 70);
      x.fillStyle = "#66728f";
      x.font = "38px Hacen, sans-serif";
      x.fillText("افصل شوية وارجع بنشاط", X + cw / 2, Y + ch / 2 + 125);
      continue;
    }

    const mx = X + 26;
    const mw = cw - 52;
    const y0 = Y + 146;
    const avail = Y + ch - 22 - y0;

    const lay = (k: number) => {
      let tot = 0;
      const it = d.map((t) => {
        x.font = 44 * k + "px KOM, Arial, sans-serif";
        const tl = wrap(x, t[1] + (t[2] ? " (" + t[2] + ")" : ""), mw - 50);
        const hh = tl.length * 50 * k + 34 * k;
        tot += hh + 16 * k;
        return { t, tl, hh };
      });
      return { it, tot: tot - 16 * k };
    };

    let k = 1;
    let Lo = lay(1);
    while (Lo.tot > avail && k > 0.5) {
      k -= 0.04;
      Lo = lay(k);
    }

    let yy = y0;
    Lo.it.forEach((o) => {
      const cl = (SC as Record<string, [string, string]>)[o.t[0]]?.[1] || "#24bfd8";
      x.fillStyle = cl + "1c";
      rr(x, mx, yy, mw, o.hh, 22 * k);
      x.fill();
      x.fillStyle = cl;
      rr(x, mx + mw - 18, yy + 10 * k, 12, o.hh - 20 * k, 6);
      x.fill();
      let ty = yy + 62 * k;
      x.textAlign = "right";
      x.fillStyle = NAVY;
      x.font = 44 * k + "px KOM, Arial, sans-serif";
      o.tl.forEach((l) => {
        x.fillText(l, mx + mw - 36, ty);
        ty += 50 * k;
      });
      yy += o.hh + 16 * k;
    });
  }

  // Legend
  const lg: Array<[keyof typeof SC, string]> = [
    ["ar", "عربي"],
    ["en", "إنجليزي"],
    ["hi", "تاريخ"],
  ];
  x.textAlign = "right";
  x.font = "50px KOM, sans-serif";
  let lx = W - 120;
  lg.forEach((l) => {
    x.fillStyle = SC[l[0]][1];
    rr(x, lx - 56, H - 150, 56, 56, 14);
    x.fill();
    x.fillStyle = NAVY;
    x.fillText(l[1], lx - 72, H - 104);
    lx -= 72 + x.measureText(l[1]).width + 64;
  });
  x.textAlign = "left";
  x.fillStyle = NAVY;
  x.font = "54px KOM, sans-serif";
  x.fillText("كمّل للآخر 💪", 130, H - 104);

  return (TCACHE[key] = c.toDataURL("image/png"));
}

export async function drawVipA3Table(
  h: 1 | 2,
  plan: PlanKey,
  u: StudentProfile | null | undefined,
): Promise<string> {
  const L = myDaysFor(plan);
  const subs = mySubsFor(plan);
  const studentName = u?.name || "طالب Restart";
  const key = plan + "|" + h + "|" + studentName + "|" + subs.join();
  if (VCACHE[key]) return VCACHE[key];

  try {
    await Promise.all([
      document.fonts.load("40px KOM, sans-serif"),
      document.fonts.load("30px Hacen, sans-serif"),
    ]);
  } catch {
    // ignore
  }

  const W = 3508;
  const H = 2480;
  const c = document.createElement("canvas");
  const x = c.getContext("2d")!;
  c.width = W;
  c.height = H;
  x.direction = "rtl";

  const NAVY = "#08182c";
  const GOLD = "#f2b632";
  const PAPER = "#fdf8ee";
  const INK = "#14213d";

  const half = Math.ceil(L.length / 2);
  const part = h === 1 ? L.slice(0, half) : L.slice(half);

  // Paper
  x.fillStyle = PAPER;
  x.fillRect(0, 0, W, H);
  x.fillStyle = "#08182c10";
  for (let yy = 0; yy < H; yy += 46) {
    for (let xx = ((yy / 46) % 2) * 23; xx < W; xx += 46) {
      x.beginPath();
      x.arc(xx, yy, 2.5, 0, Math.PI * 2);
      x.fill();
    }
  }
  x.strokeStyle = GOLD;
  x.lineWidth = 10;
  rr(x, 34, 34, W - 68, H - 68, 60);
  x.stroke();
  x.strokeStyle = NAVY;
  x.lineWidth = 4;
  rr(x, 58, 58, W - 116, H - 116, 48);
  x.stroke();

  // Header
  const g = x.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, "#145786");
  g.addColorStop(1, NAVY);
  x.fillStyle = g;
  rr(x, 90, 90, W - 180, 360, 44);
  x.fill();
  for (let k = 0; k < 26; k++) {
    const sx = 200 + ((k * 733) % (W - 400));
    const sy = 120 + ((k * 271) % 300);
    x.fillStyle = k % 3 ? "#ffffff22" : "#f4b62a55";
    x.font = (24 + (k % 3) * 14) + "px sans-serif";
    x.fillText(k % 2 ? "✦" : "★", sx, sy);
  }

  // VIP badge
  x.fillStyle = GOLD;
  rr(x, W - 560, 130, 380, 120, 60);
  x.fill();
  x.fillStyle = NAVY;
  x.font = "88px KOM, sans-serif";
  x.textAlign = "center";
  x.fillText("VIP ✨", W - 370, 222);

  x.textAlign = "right";
  x.fillStyle = "#fff";
  x.font = "150px KOM, sans-serif";
  const nm = studentName.split(" ").slice(0, 3).join(" ");
  x.fillText("جدول " + nm, W - 600, 265);
  x.fillStyle = "#ffd866";
  x.font = "62px KOM, sans-serif";
  x.fillText(
    `${planName(plan)} · ${h === 1 ? "الجدول الأول" : "الجدول التاني"} (أيام ${AR((h - 1) * half + 1)}–${AR(h === 1 ? half : L.length)})`,
    W - 600,
    375,
  );
  x.textAlign = "left";
  x.fillStyle = "#ffffffd9";
  x.font = "54px Hacen, sans-serif";
  x.fillText(h === 1 ? "البداية هي أصعب خطوة… وإنت بدأتها 💪" : "النهاية الحلوة بتعوض أي تعب 🏆", 180, 375);
  x.font = "70px KOM, sans-serif";
  x.fillStyle = GOLD;
  x.fillText("📚 " + subs.map((s) => SJN[s][0]).join(" · "), 180, 240);

  // Grid
  const top = 500;
  const gap = 40;
  const cols = 4;
  const rows = Math.max(3, Math.ceil(part.length / 4));
  const Lm = 100;
  const Rm = 100;
  const bottom = 230;
  const cw = (W - Lm - Rm - gap * (cols - 1)) / cols;
  const ch = (H - top - bottom - gap * (rows - 1)) / rows;

  for (let n = 0; n < rows * cols; n++) {
    const d = part[n];
    const row = Math.floor(n / cols);
    const col = n % cols;
    const X = W - Rm - (col + 1) * cw - col * gap;
    const Y = top + row * (ch + gap);

    if (!d) {
      x.strokeStyle = "#08182c26";
      x.lineWidth = 4;
      x.setLineDash([16, 12]);
      rr(x, X, Y, cw, ch, 34);
      x.stroke();
      x.setLineDash([]);
      continue;
    }

    x.fillStyle = "#08182c18";
    rr(x, X - 8, Y + 12, cw, ch, 34);
    x.fill();
    x.fillStyle = d.rest ? "#e5f4fa" : "#ffffff";
    rr(x, X, Y, cw, ch, 34);
    x.fill();
    x.strokeStyle = NAVY;
    x.lineWidth = 5;
    x.stroke();

    const bx = X + cw - 150;
    const by = Y - 26;
    x.fillStyle = NAVY;
    rr(x, bx, by, 124, 124, 30);
    x.fill();
    x.strokeStyle = GOLD;
    x.lineWidth = 6;
    rr(x, bx, by, 124, 124, 30);
    x.stroke();

    const dayN = (h === 1 ? 0 : half) + n + 1;
    x.textAlign = "center";
    x.fillStyle = GOLD;
    x.font = "26px Hacen, sans-serif";
    x.fillText("اليوم", bx + 62, by + 38);
    x.fillStyle = "#fff";
    x.font = "68px KOM, sans-serif";
    x.fillText(AR(dayN), bx + 62, by + 104);

    if (d.rest) {
      x.fillStyle = "#16a34a";
      x.font = "90px KOM, sans-serif";
      x.fillText("😴 راحة", X + cw / 2, Y + ch / 2 + 40);
      x.fillStyle = "#4b5d58";
      x.font = "40px Hacen, sans-serif";
      x.fillText("ارتاح عشان تكمّل أقوى", X + cw / 2, Y + ch / 2 + 105);
      continue;
    }

    const T = tasksOfDay(d);
    const mx = X + 28;
    const mw = cw - 56;
    const y0 = Y + 124;
    const avail = Y + ch - 24 - y0;

    const lay = (s: number) => {
      let tot = 0;
      const it = T.map((t) => {
        x.font = 46 * s + "px KOM, sans-serif";
        const tl = wrap(x, t.t, mw - 34 - 180 * s);
        x.font = 29 * s + "px Hacen, sans-serif";
        const dl = t.d ? wrap(x, t.d, mw - 34 - 180 * s) : [];
        const hh = 76 * s + tl.length * 52 * s + dl.length * 34 * s + 18 * s;
        tot += hh + 14 * s;
        return { t, tl, dl, hh };
      });
      return { it, tot: tot - 14 * s };
    };

    let s = 1;
    let Lo = lay(1);
    while (Lo.tot > avail && s > 0.5) {
      s -= 0.04;
      Lo = lay(s);
    }

    let yy = y0 + Math.max(0, (avail - Lo.tot) / 2);
    Lo.it.forEach((o) => {
      const cl = SJN[o.t.s][2];
      x.fillStyle = cl + "18";
      rr(x, mx, yy, mw, o.hh, 22 * s);
      x.fill();
      x.fillStyle = cl;
      rr(x, mx + mw - 14, yy + 10 * s, 10, o.hh - 20 * s, 5);
      x.fill();

      x.font = 30 * s + "px KOM, sans-serif";
      const pw = x.measureText(SJN[o.t.s][0]).width + 40 * s;
      x.fillStyle = cl;
      rr(x, mx + mw - 34 - pw, yy + 16 * s, pw, 42 * s, 14 * s);
      x.fill();
      x.fillStyle = "#fff";
      x.textAlign = "center";
      x.fillText(SJN[o.t.s][0], mx + mw - 34 - pw / 2, yy + 48 * s);

      let ty = yy + 70 * s + 44 * s;
      x.textAlign = "right";
      x.fillStyle = INK;
      x.font = 46 * s + "px KOM, sans-serif";
      o.tl.forEach((l) => {
        x.fillText(l, mx + mw - 34, ty);
        ty += 52 * s;
      });
      x.fillStyle = "#4b5d58";
      x.font = 29 * s + "px Hacen, sans-serif";
      o.dl.forEach((l) => {
        x.fillText(l, mx + mw - 34, ty);
        ty += 34 * s;
      });

      x.strokeStyle = INK;
      x.lineWidth = 4;
      [0, 1].forEach((j) => {
        const bxx = mx + 22 + j * 70 * s;
        const byy = yy + o.hh / 2 - 22 * s;
        rr(x, bxx, byy, 46 * s, 46 * s, 10 * s);
        x.stroke();
      });
      x.font = 20 * s + "px Hacen, sans-serif";
      x.fillStyle = "#4b5d58";
      x.textAlign = "center";
      x.fillText("ذاكرت", mx + 45 * s, yy + o.hh / 2 + 44 * s);
      x.fillText("حليت", mx + 115 * s, yy + o.hh / 2 + 44 * s);
      yy += o.hh + 14 * s;
    });
  }

  // Footer
  x.textAlign = "right";
  x.font = "50px KOM, sans-serif";
  let lx = W - 130;
  subs.forEach((s) => {
    x.fillStyle = SJN[s][2];
    rr(x, lx - 56, H - 170, 56, 56, 14);
    x.fill();
    x.fillStyle = INK;
    x.fillText(SJN[s][0], lx - 72, H - 122);
    lx -= 72 + x.measureText(SJN[s][0]).width + 64;
  });
  x.textAlign = "left";
  x.fillStyle = NAVY;
  x.font = "56px KOM, sans-serif";
  x.fillText("علّم على اللي خلّصته كل يوم… وشوف نفسك وإنت بتكبر ⭐", 130, H - 122);

  return (VCACHE[key] = c.toDataURL("image/png"));
}

export function triggerConfetti(canvas: HTMLCanvasElement | null, sc = 1): void {
  if (!canvas || window.matchMedia("(prefers-reduced-motion:reduce)").matches) return;
  const x = canvas.getContext("2d");
  if (!x) return;
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const cols = ["#ffd866", "#3ddc97", "#7cb7ff", "#ffb454", "#ff8fab", "#fff"];
  const ps = Array.from({ length: Math.round(160 * sc) }, (_, k) => ({
    x: canvas.width / 2,
    y: canvas.height * 0.35,
    vx: (Math.random() - 0.5) * 14,
    vy: Math.random() * -14 - 4,
    s: Math.random() * 7 + 4,
    c: cols[k % 6],
    r: Math.random() * 6,
    vr: (Math.random() - 0.5) * 0.3,
  }));

  let t = 0;
  let rafId = Number(canvas.dataset.raf || 0);
  if (rafId) cancelAnimationFrame(rafId);

  const step = () => {
    x.clearRect(0, 0, canvas.width, canvas.height);
    ps.forEach((p) => {
      p.vy += 0.35;
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.99;
      p.r += p.vr;
      x.save();
      x.translate(p.x, p.y);
      x.rotate(p.r);
      x.fillStyle = p.c;
      x.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      x.restore();
    });
    if (++t < 150) {
      rafId = requestAnimationFrame(step);
      canvas.dataset.raf = String(rafId);
    } else {
      x.clearRect(0, 0, canvas.width, canvas.height);
    }
  };
  rafId = requestAnimationFrame(step);
  canvas.dataset.raf = String(rafId);
}
