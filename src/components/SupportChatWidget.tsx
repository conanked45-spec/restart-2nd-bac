import React, { useCallback, useEffect, useRef, useState } from "react";
import { Bot, MessageCircle, X } from "lucide-react";
import { apiGet, apiPost } from "../utils/api.ts";
import { AR } from "../utils/format.ts";
import {
  buildWsUrl,
  formatAudioDuration,
  formatTimeShortAr,
  SUPPORT_BOT_WELCOME,
  type SupportMessage,
  type SupportThread,
  type SupportWorkingHours,
  useVoiceRecorder,
} from "../utils/supportChat.ts";

interface SupportChatWidgetProps {
  defaultRole?: "student" | "parent";
}

function senderBadge(msg: SupportMessage): { label: string; bubbleClass: string; alignRight: boolean } {
  if (msg.senderRole === "bot") {
    return {
      label: "🤖 بوت الدعم — Restart Baccalaureate",
      bubbleClass: "bg-[var(--panel2)] border border-[var(--gold)]/60 text-[var(--tx)]",
      alignRight: false,
    };
  }
  if (msg.senderRole === "system") {
    return {
      label: "🛡️ مدير النظام",
      bubbleClass: "bg-[var(--panel2)] border border-[var(--ok)] text-[var(--tx)]",
      alignRight: false,
    };
  }
  if (msg.senderRole === "team") {
    return {
      label: `👤 ${msg.senderName} — إدارة المنصة`,
      bubbleClass: "bg-[var(--panel2)] border border-[var(--edge)] text-[var(--tx)]",
      alignRight: false,
    };
  }
  return {
    label: msg.senderRole === "parent" ? `أنت (${msg.senderName} • ولي أمر)` : `أنت (${msg.senderName})`,
    bubbleClass: "bg-[var(--gold)] text-[#08182c] font-medium",
    alignRight: true,
  };
}

export const SupportChatWidget: React.FC<SupportChatWidgetProps> = ({ defaultRole = "student" }) => {
  const [open, setOpen] = useState(false);
  const [thread, setThread] = useState<SupportThread | null>(null);
  const [requiresIdentity, setRequiresIdentity] = useState(false);
  const [guestRole, setGuestRole] = useState<"student" | "parent">(defaultRole);
  const [guestName, setGuestName] = useState("");
  const [workingHours, setWorkingHours] = useState<SupportWorkingHours>({
    open: true,
    cairoHour: 12,
    label: "من الساعة 10 صباحًا حتى الساعة 10 مساءً",
    welcomeMessage: SUPPORT_BOT_WELCOME,
  });

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [wsNonce, setWsNonce] = useState(0);

  const listEndRef = useRef<HTMLDivElement>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const threadIdRef = useRef<string | null>(null);
  threadIdRef.current = thread?.id || null;

  useEffect(() => {
    setGuestRole(defaultRole);
  }, [defaultRole]);

  const markRead = useCallback(async () => {
    try {
      await apiPost("/api/support/read", {});
      setThread((prev) => (prev ? { ...prev, unreadForUser: 0 } : prev));
    } catch {
      // ignore read sync error
    }
  }, []);

  const syncThread = useCallback(async () => {
    try {
      const res = await apiGet<{
        thread?: SupportThread | null;
        requiresIdentity?: boolean;
        workingHours?: SupportWorkingHours;
      }>("/api/support/thread");
      if (!res.ok) return;
      if (res.workingHours) setWorkingHours(res.workingHours);
      setRequiresIdentity(Boolean(res.requiresIdentity));
      if (res.thread !== undefined) {
        setThread(res.thread);
        if (openRef.current && res.thread && res.thread.unreadForUser > 0) {
          void markRead();
        }
      }
    } catch {
      // keep existing state on transient hiccup
    }
  }, [markRead]);

  useEffect(() => {
    void syncThread();
  }, [syncThread]);

  // Real-time WebSocket connection with automatic reconnect
  useEffect(() => {
    let active = true;
    let socket: WebSocket | null = null;
    let retryTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (!active) return;
      try {
        socket = new WebSocket(buildWsUrl("/api/support/ws"));
      } catch {
        return;
      }

      socket.onopen = () => {
        attempt = 0;
        void syncThread();
      };

      socket.onmessage = (event) => {
        if (!active) return;
        try {
          const payload = JSON.parse(String(event.data || "{}")) as {
            event?: string;
            thread?: SupportThread | null;
            workingHours?: SupportWorkingHours;
          };
          if (payload.workingHours) setWorkingHours(payload.workingHours);
          if (payload.thread) {
            setThread((prev) => {
              if (!prev) return payload.thread || null;
              // Idempotent message merge by unique message ID
              const existingIds = new Set(prev.messages.map((m) => m.id));
              const mergedMessages = [...prev.messages];
              for (const msg of payload.thread?.messages || []) {
                if (!existingIds.has(msg.id)) {
                  mergedMessages.push(msg);
                  existingIds.add(msg.id);
                }
              }
              return {
                ...payload.thread!,
                messages: mergedMessages,
              };
            });
            setRequiresIdentity(false);
            if (openRef.current && payload.thread.unreadForUser > 0) {
              void markRead();
            }
          }
        } catch {
          // ignore malformed ws frame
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
  }, [wsNonce, syncThread, markRead]);

  useEffect(() => {
    if (open) {
      if (thread && thread.unreadForUser > 0) {
        void markRead();
      }
      setTimeout(() => {
        listEndRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 60);
    }
  }, [open, thread?.messages.length, thread?.unreadForUser, markRead]);

  const sendPayload = useCallback(
    async (payload: { text?: string; audioData?: string; audioDurationSec?: number }) => {
      setError("");
      if (requiresIdentity && !threadIdRef.current && guestName.trim().length < 2) {
        setError("اكتب اسمك أولًا واختر طالب أو ولي أمر لبدء المحادثة.");
        return false;
      }
      setSending(true);
      try {
        const hadThread = Boolean(threadIdRef.current);
        const res = await apiPost<{
          thread?: SupportThread;
          workingHours?: SupportWorkingHours;
        }>("/api/support/send", {
          ...payload,
          ...(requiresIdentity && !hadThread
            ? {
                participantRole: guestRole,
                participantName: guestName.trim(),
              }
            : {}),
        });
        if (!res.ok) {
          setError(
            res.err === "support_identity"
              ? "اكتب اسمك (حرفان على الأقل) واختر طالب أو ولي أمر."
              : res.err === "invalid_audio"
                ? "صيغة الرسالة الصوتية غير مدعومة."
                : res.err === "rate_limit"
                  ? "أرسلت رسائل كثيرة بسرعة. انتظر قليلًا."
                  : "تعذر إرسال الرسالة. حاول مجددًا.",
          );
          return false;
        }
        if (res.workingHours) setWorkingHours(res.workingHours);
        if (res.thread) {
          setThread(res.thread);
          setRequiresIdentity(false);
          if (!hadThread) {
            // Reconnect WS so newly assigned guest/thread cookie binds immediately
            setWsNonce((n) => n + 1);
          }
        }
        return true;
      } catch {
        setError("تعذر الاتصال بخادم المنصة.");
        return false;
      } finally {
        setSending(false);
      }
    },
    [requiresIdentity, guestRole, guestName],
  );

  const voice = useVoiceRecorder(async ({ audioData, durationSec }) => {
    await sendPayload({ audioData, audioDurationSec: durationSec });
  });

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || sending) return;
    const sent = await sendPayload({ text: trimmed });
    if (sent) setDraft("");
  };

  const unreadCount = thread?.unreadForUser || 0;

  return (
    <div
      className="fixed right-3 sm:right-5 bottom-[calc(86px+env(safe-area-inset-bottom))] sm:bottom-[94px] z-[88]"
      dir="rtl"
    >
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="فتح شات الدعم المباشر"
          className="rb-btn rb-btn-pri shadow-[0_10px_28px_#0008] relative px-3.5 py-2 sm:px-4 sm:py-2.5 min-h-[40px] rounded-full text-[13px] sm:text-[14px]"
        >
          <MessageCircle className="w-[18px] h-[18px] sm:w-5 sm:h-5 shrink-0" />
          <span className="font-bold">دعم المنصة</span>
          {unreadCount > 0 && (
            <span className="inline-flex items-center justify-center min-w-[20px] h-[20px] sm:min-w-[22px] sm:h-[22px] px-1.5 rounded-full bg-[#dc2626] text-white text-[11px] sm:text-[12px] font-bold tabular">
              {AR(unreadCount)}
            </span>
          )}
        </button>
      ) : (
        <section
          role="dialog"
          aria-label="شات الدعم المباشر"
          className="rb-pnl w-[min(400px,calc(100vw-24px))] h-[min(560px,calc(100dvh-116px-env(safe-area-inset-bottom)))] flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="p-3.5 bg-[var(--panel2)] border-b border-[var(--edge)] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Bot className="w-5 h-5 text-[var(--gold)] shrink-0" aria-hidden="true" />
                <strong className="text-[15px] truncate">شات الدعم المباشر</strong>
              </div>
              <p className="text-[11.5px] text-[var(--mut)] m-0 mt-0.5 flex items-center gap-1.5">
                <span
                  className={`inline-block w-2 h-2 rounded-full ${
                    workingHours.open ? "bg-[#22c55e]" : "bg-[#f59e0b]"
                  }`}
                />
                <span>
                  {workingHours.open ? "متاح الآن" : "خارج ساعات العمل"} • ١٠ ص – ١٠ م
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (voice.recording) voice.cancelRecording();
                setOpen(false);
              }}
              aria-label="إغلاق شات الدعم"
              className="rb-btn rb-btn-gh px-2.5 min-h-[36px]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-[var(--bg)]/40">
            {/* Automatic Bot Greeting Banner */}
            <div className="rounded-[14px] border border-[var(--gold)]/60 bg-[var(--panel2)] p-3 text-[13px]">
              <div className="text-[var(--gold)] font-bold text-[12px] mb-1">
                🤖 بوت دعم Restart Baccalaureate
              </div>
              <p className="m-0 leading-relaxed whitespace-pre-line">{SUPPORT_BOT_WELCOME}</p>
              <p className="m-0 mt-1 text-[11.5px] text-[var(--mut)]">
                يعمل الدعم يوميًا {workingHours.label}. اكتب رسالتك أو ابعت فويس وسيرد عليك أحد أعضاء إدارة المنصة أو مدير النظام.
              </p>
            </div>

            {thread?.messages.map((msg) => {
              const meta = senderBadge(msg);
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${meta.alignRight ? "items-start" : "items-end"}`}
                >
                  <span className="text-[11px] text-[var(--mut)] mb-1 px-1">{meta.label}</span>
                  <div className={`max-w-[88%] rounded-[14px] px-3 py-2 text-[13.5px] ${meta.bubbleClass}`}>
                    {msg.text && <p className="m-0 whitespace-pre-wrap break-words leading-relaxed">{msg.text}</p>}
                    {msg.audioData && (
                      <div className={msg.text ? "mt-2" : ""}>
                        <audio controls preload="metadata" src={msg.audioData} className="w-[220px] max-w-full h-9" />
                        {msg.audioDurationSec ? (
                          <span className="block text-[11px] opacity-80 mt-0.5 tabular">
                            🎤 رسالة صوتية ({formatAudioDuration(msg.audioDurationSec)})
                          </span>
                        ) : null}
                      </div>
                    )}
                    <span className="block text-[10.5px] opacity-70 mt-1 text-left">
                      {formatTimeShortAr(msg.createdAt)}
                    </span>
                  </div>
                </div>
              );
            })}
            <div ref={listEndRef} />
          </div>

          {/* Identity selector if visitor hasn't signed in yet */}
          {requiresIdentity && !thread && (
            <div className="px-3 pt-2.5 pb-2 border-t border-[var(--line)] bg-[var(--panel2)] space-y-2">
              <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="تحديد الصفة">
                <button
                  type="button"
                  aria-pressed={guestRole === "student"}
                  onClick={() => setGuestRole("student")}
                  className={`rb-btn min-h-[34px] py-1 text-[12.5px] ${
                    guestRole === "student" ? "rb-btn-pri" : "rb-btn-gh"
                  }`}
                >
                  🎓 طالب
                </button>
                <button
                  type="button"
                  aria-pressed={guestRole === "parent"}
                  onClick={() => setGuestRole("parent")}
                  className={`rb-btn min-h-[34px] py-1 text-[12.5px] ${
                    guestRole === "parent" ? "rb-btn-pri" : "rb-btn-gh"
                  }`}
                >
                  👨‍👩‍👦 ولي أمر
                </button>
              </div>
              <input
                type="text"
                className="rb-input py-1.5 text-[13.5px]"
                maxLength={60}
                placeholder={guestRole === "student" ? "اكتب اسمك (طالب)" : "اكتب اسمك (ولي أمر)"}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
              />
            </div>
          )}

          {/* Error Banner */}
          {(error || voice.recorderError) && (
            <div className="px-3 py-1.5 bg-[#5b252b] text-[#ffd9d9] text-[12px]" role="alert">
              {error || voice.recorderError}
            </div>
          )}

          {/* Composer (Text + Voice) */}
          <div className="p-2.5 border-t border-[var(--edge)] bg-[var(--panel2)]">
            {voice.recording ? (
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[13px] font-bold text-[#ff8f9d]">
                  <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#ef4444] animate-pulse" />
                  <span className="tabular">جارٍ التسجيل {formatAudioDuration(voice.elapsedSec)}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={voice.cancelRecording}
                    className="rb-btn rb-btn-gh min-h-[38px] px-3 text-[12.5px]"
                  >
                    إلغاء
                  </button>
                  <button
                    type="button"
                    onClick={voice.stopAndSend}
                    className="rb-btn rb-btn-pri min-h-[38px] px-3 text-[13px]"
                  >
                    إرسال فويس 🎤
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleTextSubmit} className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={sending || voice.processingVoice}
                  onClick={voice.startRecording}
                  aria-label="تسجيل رسالة صوتية"
                  title="تسجيل فويس"
                  className="rb-btn rb-btn-gh px-3 min-h-[42px] text-[16px]"
                >
                  {voice.processingVoice ? "⏳" : "🎤"}
                </button>
                <input
                  type="text"
                  className="rb-input flex-1 py-2 text-[14px]"
                  placeholder="اكتب رسالتك هنا..."
                  maxLength={1500}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || sending || voice.processingVoice}
                  className="rb-btn rb-btn-pri px-3.5 min-h-[42px] text-[14px]"
                >
                  {sending ? "..." : "إرسال"}
                </button>
              </form>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
