import { WA_INTL } from "../data/curriculumData.ts";

export function AR(n: string | number): string {
  return String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
}

export function phoneKey(v: unknown): string {
  let n = String(v || "")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/\D/g, "");
  if (n.startsWith("0020")) n = "0" + n.slice(4);
  else if (n.startsWith("20") && n.length === 12) n = "0" + n.slice(2);
  return n;
}

export function phOk(v: unknown): boolean {
  return /^01[0125]\d{8}$/.test(phoneKey(v));
}

export function waLink(text?: string): string {
  return `https://wa.me/${WA_INTL}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

export function formatDateAr(value: number | string | null | undefined): string {
  return value ? new Date(value).toLocaleString("ar-EG") : "غير متوفر";
}

function csvCell(value: unknown): string {
  let text = String(value ?? "");
  if (/^\s*[=+\-@\t\r]|^[\t\r]/.test(text)) text = "'" + text;
  return `"${text.replace(/"/g, '""')}"`;
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<unknown>>): void {
  const csv = "\uFEFF" + [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function compressPaymentImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const u = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      const m = 1100;
      const s = Math.min(1, m / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(im.naturalWidth * s);
      c.height = Math.round(im.naturalHeight * s);
      const x = c.getContext("2d");
      if (!x) {
        URL.revokeObjectURL(u);
        reject(new Error("Canvas not available"));
        return;
      }
      x.fillStyle = "#fff";
      x.fillRect(0, 0, c.width, c.height);
      x.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(u);
      let q = 0.78;
      let d = c.toDataURL("image/jpeg", q);
      while (d.length > 450000 && q > 0.3) {
        q -= 0.1;
        d = c.toDataURL("image/jpeg", q);
      }
      resolve(d);
    };
    im.onerror = () => {
      URL.revokeObjectURL(u);
      reject(new Error("Invalid image"));
    };
    im.src = u;
  });
}

export function profilePhotoData(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("تعذرت قراءة الصورة"));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("ملف الصورة غير صالح"));
      image.onload = () => {
        const size = 256;
        const side = Math.min(image.naturalWidth, image.naturalHeight);
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        canvas.width = size;
        canvas.height = size;
        if (!ctx) {
          reject(new Error("تعذرت معالجة الصورة"));
          return;
        }
        ctx.drawImage(
          image,
          (image.naturalWidth - side) / 2,
          (image.naturalHeight - side) / 2,
          side,
          side,
          0,
          0,
          size,
          size,
        );
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const storage = {
  get<T>(key: string, fallback: T): T {
    try {
      const v = localStorage.getItem(key);
      return v == null ? fallback : (JSON.parse(v) as T);
    } catch {
      return fallback;
    }
  },
  set(key: string, val: unknown): void {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      // Ignore quota errors cleanly
    }
  },
};
