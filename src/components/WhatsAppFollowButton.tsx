import React from "react";

export const WHATSAPP_CHANNEL_URL = "https://whatsapp.com/channel/0029Vb9XKOb3gvWd8GbtSU46";

interface WhatsAppFollowButtonProps {
  compact?: boolean;
  className?: string;
}

export const WhatsAppFollowButton: React.FC<WhatsAppFollowButtonProps> = ({
  compact = true,
  className = "",
}) => {
  return (
    <a
      href={WHATSAPP_CHANNEL_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="تابعونا على قناة واتساب"
      title="تابعونا على قناة واتساب"
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#16a34a] hover:bg-[#15803d] text-white border border-[#22c55e]/60 font-bold whitespace-nowrap no-underline shadow-xs transition-all hover:scale-[1.02] active:scale-[0.98] shrink-0 ${
        compact ? "text-[13px] px-2.5 sm:px-3 min-h-[38px]" : "text-[14.5px] px-4 min-h-[44px]"
      } ${className}`}
    >
      <svg
        viewBox="0 0 32 32"
        className={compact ? "w-4 h-4 shrink-0" : "w-5 h-5 shrink-0"}
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M16.004 2.667C8.65 2.667 2.667 8.649 2.667 16.004c0 2.348.613 4.642 1.776 6.664L2.56 29.55l7.043-1.847a13.28 13.28 0 0 0 6.401 1.637h.005c7.352 0 13.334-5.983 13.334-13.336 0-3.562-1.387-6.912-3.905-9.431a13.247 13.247 0 0 0-9.434-3.906Zm0 24.427h-.004a11.06 11.06 0 0 1-5.637-1.545l-.405-.24-4.18 1.096 1.116-4.076-.263-.419a11.045 11.045 0 0 1-1.694-5.906c0-6.113 4.974-11.088 11.09-11.088a11.02 11.02 0 0 1 7.841 3.249 11.015 11.015 0 0 1 3.246 7.84c0 6.114-4.975 11.089-11.087 11.089Zm6.082-8.307c-.333-.167-1.972-.973-2.277-1.084-.306-.111-.528-.167-.75.167-.223.333-.861 1.084-1.056 1.306-.194.223-.389.25-.722.083-.333-.167-1.407-.519-2.681-1.655-.991-.884-1.66-1.976-1.855-2.309-.194-.334-.021-.514.146-.68.15-.149.333-.389.5-.584.167-.194.222-.333.333-.556.111-.222.056-.417-.028-.583-.083-.167-.75-1.806-1.028-2.473-.27-.65-.546-.562-.75-.572a12.8 12.8 0 0 0-.639-.012c-.222 0-.583.083-.889.417-.306.333-1.167 1.14-1.167 2.779s1.195 3.224 1.361 3.446c.167.223 2.351 3.59 5.696 5.034.796.344 1.417.549 1.901.703.799.254 1.526.218 2.101.132.641-.096 1.972-.806 2.25-1.584.278-.778.278-1.445.194-1.584-.083-.139-.305-.222-.638-.389Z" />
      </svg>
      <span>تابعونا</span>
    </a>
  );
};
