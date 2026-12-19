import React, { useEffect, useRef, useState } from "react";
import { Clock, Headphones, MessageSquare, Mic, Send } from "lucide-react";
import { apiPost } from "../../utils/api.ts";
import { AR, formatDateAr } from "../../utils/format.ts";
import {
  formatAudioDuration,
  formatTimeShortAr,
  type SupportMessage,
  type SupportThread,
  type SupportWorkingHours,
  useVoiceRecorder,
} from "../../utils/supportChat.ts";

interface AdminSupportPanelProps {
  threads: SupportThread[];
  workingHours: SupportWorkingHours;
  isSystemAdmin: boolean;
  loggedFullName: string;
  loggedUsername: string;
  onThreadUpdated: (thread: SupportThread) => void;
  onThreadRead: (threadId: string) => void;
  onSessionExpired: () => void;
}

function adminBubbleStyle(msg: SupportMessage): { label: string; bubbleClass: string; isStaff: boolean } {
  if (msg.senderRole === "bot") {
    return {
      label: "🤖 بوت الدعم التلقائي",
      bubbleClass: "bg-[var(--panel2)] border border-[var(--gold)]/60 text-[var(--tx)]",
      isStaff: true,
    };
  }
  if (msg.senderRole === "system") {
    return {
      label: "🛡️ مدير النظام",
      bubbleClass: "bg-[var(--gold)] text-[#08182c] font-medium",
      isStaff: true,
    };
  }
  if (msg.senderRole === "team") {
    return {
      label: `👤 ${msg.senderName}${msg.senderUsername ? ` (${msg.senderUsername})` : ""} — إدارة المنصة`,
      bubbleClass: "bg-[var(--ok)]/20 border border-[var(--ok)] text-[var(--tx)]",
      isStaff: true,
    };
  }
  return {
    label: msg.senderRole === "parent" ? `👨‍👩‍👦 ${msg.senderName} (ولي أمر)` : `🎓 ${msg.senderName} (طالب)`,
    bubbleClass: "bg-[var(--panel2)] border border-[var(--edge)] text-[var(--tx)]",
    isStaff: false,
  };
}

function lastMessagePreview(thread: SupportThread): string {
  const last = thread.messages[thread.messages.length - 1];
  if (!last) return "لا توجد رسائل بعد";
  if (last.audioData && !last.text) return "🎤 رسالة صوتية";
  return last.text.slice(0, 48) + (last.text.length > 48 ? "…" : "");
}

export const AdminSupportPanel: React.FC<AdminSupportPanelProps> = ({
  threads,
  workingHours,
  isSystemAdmin,
  loggedFullName,
  loggedUsername,
  onThreadUpdated,
  onThreadRead,
  onSessionExpired,
}) => {
  const [selectedId, setSelectedId] = useState<string>(() => threads[0]?.id || "");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const listEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!threads.length) {
      setSelectedId("");
      return;
    }
    if (!selectedId || !threads.some((t) => t.id === selectedId)) {
      setSelectedId(threads[0].id);
    }
  }, [threads, selectedId]);

  const activeThread = threads.find((t) => t.id === selectedId) || null;

  useEffect(() => {
    if (activeThread && activeThread.unreadForAdmin > 0) {
      onThreadRead(activeThread.id);
      void apiPost("/api/admin/support/read", { threadId: activeThread.id });
    }
  }, [activeThread?.id, activeThread?.unreadForAdmin, onThreadRead]);

  useEffect(() => {
    if (activeThread) {
      setTimeout(() => listEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    }
  }, [activeThread?.id, activeThread?.messages.length]);

  const sendReply = async (payload: { text?: string; audioData?: string; audioDurationSec?: number }) => {
    if (!activeThread) return false;
    setError("");
    setSending(true);
    try {
      const res = await apiPost<{ thread?: SupportThread }>("/api/admin/support/send", {
        threadId: activeThread.id,
        ...payload,
      });
      if (!res.ok) {
        if (res.status === 401) {
          onSessionExpired();
          return false;
        }
        setError(
          res.err === "invalid_audio"
            ? "صيغة الرسالة الصوتية غير صالحة."
            : "تعذر إرسال الرد. حاول مرة أخرى.",
        );
        return false;
      }
      if (res.thread) onThreadUpdated(res.thread);
      return true;
    } catch {
      setError("تعذر الاتصال بالخادم.");
      return false;
    } finally {
      setSending(false);
    }
  };

  const voice = useVoiceRecorder(async ({ audioData, durationSec }) => {
    await sendReply({ audioData, audioDurationSec: durationSec });
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || sending || !activeThread) return;
    const ok = await sendReply({ text: trimmed });
    if (ok) setDraft("");
  };

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="text-[20px] font-bold m-0 flex items-center gap-2">
            <Headphones className="w-5 h-5 text-[var(--gold)]" />
            <span>شات الدعم المباشر (الطلاب وأولياء الأمور)</span>
          </h2>
          <p className="text-[var(--mut)] text-[13px] mt-1 mb-0">
            يرد البوت تلقائيًا، ويمكن لمدير النظام وأي عضو من إدارة المنصة الرد كتابةً أو برسالة صوتية. أنت ترد بصفتك:{" "}
            <strong className="text-[var(--gold)]">
              {isSystemAdmin ? "مدير النظام" : loggedFullName || loggedUsername}
            </strong>
          </p>
        </div>
        <span className="rb-btn rb-btn-gh cursor-default text-[12.5px]">
          <span
            className={`inline-block w-2 h-2 rounded-full ${
              workingHours.open ? "bg-[#22c55e]" : "bg-[#f59e0b]"
            }`}
          />
          <span>
            {workingHours.open ? "ساعات العمل مفتوحة الآن" : "خارج ساعات العمل"} ({workingHours.label})
          </span>
        </span>
      </div>

      {threads.length === 0 ? (
        <div className="text-[var(--mut)] text-center py-12 border border-dashed border-[var(--edge)] rounded-[15px] flex flex-col items-center gap-2">
          <MessageSquare className="w-8 h-8 text-[var(--gold)]" />
          <span>لا توجد محادثات دعم بعد. ستظهر أي رسالة جديدة من الطلاب أو أولياء الأمور هنا فورًا.</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(260px,310px)_1fr] gap-4">
          {/* Threads List */}
          <aside className="rb-pnl p-2.5 max-h-[clamp(240px,40dvh,600px)] lg:max-h-[clamp(440px,68dvh,680px)] overflow-y-auto space-y-2">
            {threads.map((thread) => {
              const selected = thread.id === activeThread?.id;
              return (
                <button
                  key={thread.id}
                  type="button"
                  onClick={() => setSelectedId(thread.id)}
                  className={`w-full text-right p-3 rounded-[12px] border transition-colors cursor-pointer ${
                    selected
                      ? "bg-[var(--panel2)] border-[var(--gold)]"
                      : "bg-transparent border-[var(--line)] hover:bg-[var(--panel2)]/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-bold text-[14.5px] truncate">{thread.participantName}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--bg)] text-[var(--gold)]">
                        {thread.participantRole === "parent" ? "ولي أمر" : "طالب"}
                      </span>
                      {thread.unreadForAdmin > 0 && (
                        <span className="inline-flex items-center justify-center min-w-[20px] h-[20px] px-1 rounded-full bg-[#dc2626] text-white text-[11px] font-bold tabular">
                          {AR(thread.unreadForAdmin)}
                        </span>
                      )}
                    </div>
                  </div>
                  {thread.participantPhone && (
                    <div className="text-[11.5px] text-[var(--mut)] mb-1" dir="ltr">
                      <span className="inline-block text-left">{thread.participantPhone}</span>
                    </div>
                  )}
                  <p className="m-0 text-[12px] text-[var(--mut)] truncate">{lastMessagePreview(thread)}</p>
                </button>
              );
            })}
          </aside>

          {/* Active Conversation */}
          {activeThread && (
            <div className="rb-pnl flex flex-col h-[clamp(420px,66dvh,680px)] overflow-hidden">
              <div className="p-3.5 bg-[var(--panel2)] border-b border-[var(--edge)] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong className="text-[16px] block">
                    {activeThread.participantName}{" "}
                    <span className="text-[12.5px] text-[var(--gold)] font-normal">
                      ({activeThread.participantRole === "parent" ? "ولي أمر" : "طالب"}
                      {activeThread.ownerType === "guest" ? " • قبل تسجيل الدخول" : ""})
                    </span>
                  </strong>
                  <span className="text-[12px] text-[var(--mut)]">
                    {activeThread.participantPhone ? `هاتف: ${activeThread.participantPhone} • ` : ""}
                    آخر تحديث: {formatDateAr(activeThread.updatedAt)}
                  </span>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[var(--bg)]/35">
                {activeThread.messages.map((msg) => {
                  const meta = adminBubbleStyle(msg);
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${meta.isStaff ? "items-start" : "items-end"}`}
                    >
                      <span className="text-[11px] text-[var(--mut)] mb-1 px-1">{meta.label}</span>
                      <div className={`max-w-[85%] rounded-[14px] px-3.5 py-2.5 text-[14px] ${meta.bubbleClass}`}>
                        {msg.text && <p className="m-0 whitespace-pre-wrap break-words leading-relaxed">{msg.text}</p>}
                        {msg.audioData && (
                          <div className={msg.text ? "mt-2" : ""}>
                            <audio controls preload="metadata" src={msg.audioData} className="w-[240px] max-w-full h-9" />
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

              {(error || voice.recorderError) && (
                <div className="px-3 py-1.5 bg-[#5b252b] text-[#ffd9d9] text-[12.5px]" role="alert">
                  {error || voice.recorderError}
                </div>
              )}

              <div className="p-3 border-t border-[var(--edge)] bg-[var(--panel2)]">
                {voice.recording ? (
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[13.5px] font-bold text-[#ff8f9d]">
                      <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#ef4444] animate-pulse" />
                      <span className="tabular">جارٍ تسجيل الفويس {formatAudioDuration(voice.elapsedSec)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={voice.cancelRecording}
                        className="rb-btn rb-btn-gh min-h-[40px] px-3 text-[13px]"
                      >
                        إلغاء
                      </button>
                      <button
                        type="button"
                        onClick={voice.stopAndSend}
                        className="rb-btn rb-btn-pri min-h-[40px] px-4 text-[13.5px]"
                      >
                        <Mic className="w-4 h-4" />
                        <span>إرسال فويس</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={sending || voice.processingVoice}
                      onClick={voice.startRecording}
                      aria-label="تسجيل رد صوتي"
                      title="تسجيل فويس"
                      className="rb-btn rb-btn-gh px-3.5 min-h-[44px]"
                    >
                      {voice.processingVoice ? (
                        <Clock className="w-[18px] h-[18px]" />
                      ) : (
                        <Mic className="w-[18px] h-[18px]" />
                      )}
                    </button>
                    <input
                      type="text"
                      className="rb-input flex-1 py-2.5 text-[14.5px]"
                      placeholder="اكتب ردك للطالب أو ولي الأمر..."
                      maxLength={1500}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                    />
                    <button
                      type="submit"
                      disabled={!draft.trim() || sending || voice.processingVoice}
                      className="rb-btn rb-btn-pri px-4 min-h-[44px] text-[14.5px]"
                    >
                      <Send className="w-4 h-4" />
                      <span>{sending ? "جارٍ الإرسال..." : "إرسال الرد"}</span>
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
