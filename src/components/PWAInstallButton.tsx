import React, { useState } from "react";
import { useOnlineStatus, usePWAInstall } from "../hooks/usePWAInstall.ts";

interface PWAInstallButtonProps {
  variant?: "primary" | "ghost";
  compact?: boolean;
  label?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = "ghost",
  compact = false,
  label,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const buttonText = label || (compact ? "تثبيت" : "📲 تثبيت التطبيق");

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`rb-btn ${variant === "primary" ? "rb-btn-pri" : "rb-btn-gh"} ${
          compact ? "text-[13px] px-3 min-h-[38px]" : ""
        }`}
        aria-label="تثبيت التطبيق على الهاتف"
      >
        {compact ? `📲 ${buttonText}` : buttonText}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[120] grid place-items-center p-4 bg-[#000a] backdrop-blur-xs"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="rb-pnl w-[min(420px,100%)] p-5 text-start space-y-3"
            dir="rtl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <img
                  src="/pwa-192x192.png"
                  alt="Restart Baccalureate"
                  className="w-11 h-11 rounded-xl border border-[var(--edge)] object-cover"
                />
                <div>
                  <h3 className="font-kom text-[20px] leading-tight">تثبيت التطبيق على الهاتف</h3>
                  <small className="text-[var(--mut)] text-[12.5px]">Restart Baccalureate</small>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-8 h-8 rounded-lg bg-[var(--panel2)] border border-[var(--line)] grid place-items-center font-bold cursor-pointer"
                aria-label="إغلاق"
              >
                ✕
              </button>
            </div>

            {isIOS ? (
              <div className="p-3.5 rounded-2xl bg-[var(--panel2)] border border-[var(--line)] space-y-2 text-[14px]">
                <p className="m-0 font-bold text-[var(--gold)]">خطوات التثبيت على الآيفون والآيباد (Safari):</p>
                <ol className="m-0 ps-5 space-y-1.5 text-[var(--tx)]">
                  <li>
                    اضغط على زر المشاركة <strong>Share</strong> أسفل الشاشة.
                  </li>
                  <li>
                    اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
                  </li>
                  <li>
                    اضغط <strong>إضافة (Add)</strong> ليظهر التطبيق على شاشة هاتفك فورًا.
                  </li>
                </ol>
              </div>
            ) : (
              <div className="p-3.5 rounded-2xl bg-[var(--panel2)] border border-[var(--line)] space-y-2 text-[14px]">
                <p className="m-0 font-bold text-[var(--gold)]">التثبيت المباشر على أندرويد والكمبيوتر:</p>
                <ol className="m-0 ps-5 space-y-1.5 text-[var(--tx)]">
                  <li>افتح رابط الموقع مباشرة في متصفح Chrome أو Edge خارج نافذة المعاينة.</li>
                  <li>
                    اضغط على زر <strong>تثبيت التطبيق</strong> أو من قائمة المتصفح (⋮) اختر{" "}
                    <strong>تثبيت التطبيق / إضافة إلى الشاشة الرئيسية</strong>.
                  </li>
                </ol>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="rb-btn rb-btn-pri w-full"
            >
              فهمت
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      className="fixed bottom-20 left-4 z-[115] flex items-center gap-2 rounded-xl bg-amber-500 px-3.5 py-2 text-[13px] font-bold text-[#08182c] shadow-lg"
      dir="rtl"
    >
      <span className="h-2 w-2 rounded-full bg-[#08182c] animate-pulse" />
      <span>أنت غير متصل بالإنترنت — يتم عرض البيانات المحفوظة</span>
    </div>
  );
};
