import { useCallback, useEffect, useRef, useState } from "react";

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
  participantRole: "student" | "parent";
  participantName: string;
  participantPhone?: string;
  unreadForAdmin: number;
  unreadForUser: number;
  updatedAt: number;
  createdAt: number;
  messages: SupportMessage[];
}

export interface SupportWorkingHours {
  open: boolean;
  cairoHour: number;
  label: string;
  welcomeMessage: string;
}

export const SUPPORT_BOT_WELCOME =
  "أهلًا بك في منصة_Restart Baccalaureate _ أنا هنا جاهز لمساعدتك";

export function buildWsUrl(pathname: string): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}${pathname}`;
}

export function formatAudioDuration(seconds?: number): string {
  const total = Math.max(0, Math.round(Number(seconds || 0)));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

export function formatTimeShortAr(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleTimeString("ar-EG", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return "";
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/mp4",
  ];
  return candidates.find((mime) => MediaRecorder.isTypeSupported(mime)) || "";
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("read_failed"));
    reader.readAsDataURL(blob);
  });
}

export interface VoiceRecordingPayload {
  audioData: string;
  durationSec: number;
}

export function useVoiceRecorder(onRecorded: (payload: VoiceRecordingPayload) => Promise<void> | void) {
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [recorderError, setRecorderError] = useState("");
  const [processingVoice, setProcessingVoice] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const discardRef = useRef<boolean>(false);
  const callbackRef = useRef(onRecorded);
  callbackRef.current = onRecorded;

  const stopTracks = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
  }, []);

  useEffect(() => () => stopTracks(), [stopTracks]);

  const stopAndSend = useCallback(() => {
    if (!recorderRef.current || recorderRef.current.state === "inactive") return;
    discardRef.current = false;
    setProcessingVoice(true);
    recorderRef.current.stop();
  }, []);

  const cancelRecording = useCallback(() => {
    discardRef.current = true;
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    } else {
      stopTracks();
    }
    setRecording(false);
    setElapsedSec(0);
  }, [stopTracks]);

  const startRecording = useCallback(async () => {
    setRecorderError("");
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function" ||
      typeof MediaRecorder === "undefined"
    ) {
      setRecorderError("المتصفح الحالي لا يدعم تسجيل الرسائل الصوتية.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      discardRef.current = false;

      const mimeType = pickSupportedAudioMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 24_000 })
        : new MediaRecorder(stream, { audioBitsPerSecond: 24_000 });
      recorderRef.current = recorder;
      startedAtRef.current = Date.now();
      setElapsedSec(0);
      setRecording(true);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const shouldDiscard = discardRef.current;
        const durationSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
        const finalMime = (recorder.mimeType || mimeType || "audio/webm").split(";")[0] || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];
        stopTracks();
        setRecording(false);
        setElapsedSec(0);

        if (shouldDiscard || blob.size === 0) {
          setProcessingVoice(false);
          return;
        }
        try {
          const dataUrl = await blobToDataUrl(blob);
          if (dataUrl.length > 760_000) {
            setRecorderError("الرسالة الصوتية طويلة جدًا. اختصر التسجيل لأقل من دقيقة.");
            setProcessingVoice(false);
            return;
          }
          await callbackRef.current({ audioData: dataUrl, durationSec });
        } catch {
          setRecorderError("تعذر تجهيز الرسالة الصوتية للإرسال.");
        } finally {
          setProcessingVoice(false);
        }
      };

      recorder.start(250);
      timerRef.current = window.setInterval(() => {
        const secs = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setElapsedSec(secs);
        if (secs >= 60 && recorderRef.current && recorderRef.current.state !== "inactive") {
          discardRef.current = false;
          setProcessingVoice(true);
          recorderRef.current.stop();
        }
      }, 400);
    } catch {
      stopTracks();
      setRecording(false);
      setRecorderError("لم يتم السماح بالوصول للميكروفون. فعّل إذن الميكروفون ثم حاول مجددًا.");
    }
  }, [stopTracks]);

  return {
    recording,
    elapsedSec,
    processingVoice,
    recorderError,
    setRecorderError,
    startRecording,
    stopAndSend,
    cancelRecording,
  };
}
