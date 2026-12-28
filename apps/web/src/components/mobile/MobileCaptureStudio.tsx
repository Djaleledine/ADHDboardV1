"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { TaskPriority } from "@velocanvas/sync";
import {
  Camera,
  Check,
  Mic,
  MicOff,
  Send,
  StickyNote,
  Trash2,
} from "lucide-react";

export type CaptureMode = "voice" | "camera" | "note";

export interface MobileCapturePayload {
  kind: "voice" | "photo" | "note" | "task";
  title: string;
  text: string;
  priority?: TaskPriority;
  imageDataUrl?: string;
  targetFrame: "📱 Mobile Inbox";
  createdAt: number;
}

export interface MobileCaptureStudioProps {
  initialMode?: CaptureMode;
  initialSharedText?: string;
  onCapture?: (payload: MobileCapturePayload) => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0?: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const MAX_VOICE_SECONDS = 60;
const MAX_IMAGE_DIM = 1600;
const WEBP_QUALITY = 0.82;

async function resizeImageToWebp(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Failed to decode image"));
      el.src = objectUrl;
    });
    const maxSide = Math.max(img.naturalWidth || 1, img.naturalHeight || 1);
    const scale = maxSide > MAX_IMAGE_DIM ? MAX_IMAGE_DIM / maxSide : 1;
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.drawImage(img, 0, 0, width, height);

    const webp = canvas.toDataURL("image/webp", WEBP_QUALITY);
    if (webp.startsWith("data:image/webp")) return webp;
    return canvas.toDataURL("image/jpeg", WEBP_QUALITY);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Pocket Capture Studio targeting the `"📱 Mobile Inbox"` frame:
 * - 60s Voice Brain-Dump (Web Speech API with clean text fallback)
 * - Camera Whiteboard/Doc capture with client-side Canvas WebP resize (max 1600px, q=0.82)
 * - Quick Sticky / Task composer
 */
export function MobileCaptureStudio({
  initialMode = "voice",
  initialSharedText = "",
  onCapture,
}: MobileCaptureStudioProps) {
  const [mode, setMode] = useState<CaptureMode>(initialMode);
  const [title, setTitle] = useState("");
  const [text, setText] = useState(initialSharedText);
  const [isTask, setIsTask] = useState(false);
  const [priority, setPriority] = useState<TaskPriority>("medium");

  const [recording, setRecording] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(MAX_VOICE_SECONDS);
  const [speechSupported, setSpeechSupported] = useState(false);

  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [recentCaptures, setRecentCaptures] = useState<MobileCapturePayload[]>([]);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    setSpeechSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      recognitionRef.current?.stop();
    };
  }, []);

  const stopRecording = useCallback(() => {
    setRecording(false);
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore already-stopped recognition
    }
    recognitionRef.current = null;
  }, []);

  const toggleRecording = useCallback(() => {
    if (recording) {
      stopRecording();
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!Ctor) return;

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = typeof navigator !== "undefined" ? navigator.language || "en-US" : "en-US";
    rec.onresult = (event) => {
      const chunks: string[] = [];
      for (let i = 0; i < event.results.length; i += 1) {
        const transcript = event.results[i]?.[0]?.transcript;
        if (transcript) chunks.push(transcript);
      }
      if (chunks.length > 0) {
        setText(chunks.join(" ").trim());
      }
    };
    rec.onerror = () => stopRecording();
    rec.onend = () => stopRecording();

    recognitionRef.current = rec;
    setSecondsLeft(MAX_VOICE_SECONDS);
    setRecording(true);

    timerRef.current = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          stopRecording();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    try {
      rec.start();
    } catch {
      stopRecording();
    }
  }, [recording, stopRecording]);

  const handlePhotoSelect = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setPhotoBusy(true);
    try {
      const webpDataUrl = await resizeImageToWebp(file);
      setPhotoPreview(webpDataUrl);
      if (!title) {
        setTitle(file.name.replace(/\.[^.]+$/, "").slice(0, 60));
      }
    } finally {
      setPhotoBusy(false);
    }
  }, [title]);

  const handleSubmit = useCallback(
    (event: React.FormEvent) => {
      event.preventDefault();
      if (recording) stopRecording();
      const trimmedText = text.trim();
      const trimmedTitle = title.trim();
      if (!trimmedText && !trimmedTitle && !photoPreview) return;

      const payload: MobileCapturePayload = {
        kind: mode === "camera" && photoPreview ? "photo" : mode === "voice" ? "voice" : isTask ? "task" : "note",
        title: trimmedTitle || (mode === "camera" ? "Whiteboard Scan" : mode === "voice" ? "Voice Note" : isTask ? "Quick Task" : "Quick Note"),
        text: trimmedText,
        priority: isTask ? priority : undefined,
        imageDataUrl: photoPreview ?? undefined,
        targetFrame: "📱 Mobile Inbox",
        createdAt: Date.now(),
      };

      onCapture?.(payload);
      setRecentCaptures((prev) => [payload, ...prev].slice(0, 8));
      setTitle("");
      setText("");
      setPhotoPreview(null);
      setSavedBanner("Saved to 📱 Mobile Inbox");
      window.setTimeout(() => setSavedBanner(null), 2200);
    },
    [isTask, mode, onCapture, photoPreview, priority, recording, stopRecording, text, title],
  );

  return (
    <div className="flex flex-col h-full w-full overflow-y-auto p-3 space-y-4 bg-[var(--vc-bg)] text-[var(--vc-text)]">
      {/* Mode Switcher */}
      <div className="grid grid-cols-3 gap-2" role="tablist" aria-label="Capture mode">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "voice"}
          onClick={() => setMode("voice")}
          className={`min-h-[48px] rounded-[var(--vc-radius-lg)] border flex items-center justify-center gap-1.5 text-xs font-semibold ${
            mode === "voice"
              ? "border-[var(--vc-accent)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
              : "border-[var(--vc-border)] bg-[var(--vc-surface)] text-[var(--vc-text-muted)]"
          }`}
        >
          <Mic className="w-4 h-4" />
          <span>Voice</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "camera"}
          onClick={() => setMode("camera")}
          className={`min-h-[48px] rounded-[var(--vc-radius-lg)] border flex items-center justify-center gap-1.5 text-xs font-semibold ${
            mode === "camera"
              ? "border-[var(--vc-accent)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
              : "border-[var(--vc-border)] bg-[var(--vc-surface)] text-[var(--vc-text-muted)]"
          }`}
        >
          <Camera className="w-4 h-4" />
          <span>Camera</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "note"}
          onClick={() => setMode("note")}
          className={`min-h-[48px] rounded-[var(--vc-radius-lg)] border flex items-center justify-center gap-1.5 text-xs font-semibold ${
            mode === "note"
              ? "border-[var(--vc-accent)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
              : "border-[var(--vc-border)] bg-[var(--vc-surface)] text-[var(--vc-text-muted)]"
          }`}
        >
          <StickyNote className="w-4 h-4" />
          <span>Note</span>
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3 rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] p-3.5">
        {mode === "voice" && (
          <div className="flex items-center justify-between gap-3 rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold">
                {recording ? `Recording… ${secondsLeft}s` : "60s Voice Brain-Dump"}
              </div>
              <div className="text-xs text-[var(--vc-text-muted)]">
                {speechSupported
                  ? "Local speech recognition • zero cloud audio upload"
                  : "Dictation unavailable here — type or use keyboard mic below"}
              </div>
            </div>
            <button
              type="button"
              disabled={!speechSupported}
              onClick={toggleRecording}
              aria-label={recording ? "Stop recording" : "Start voice recording"}
              className={`min-w-[52px] min-h-[52px] rounded-full inline-flex items-center justify-center shrink-0 disabled:opacity-40 ${
                recording
                  ? "bg-[var(--vc-danger)] text-white"
                  : "bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
              }`}
            >
              {recording ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>
          </div>
        )}

        {mode === "camera" && (
          <div className="space-y-2">
            <label className="min-h-[56px] w-full rounded-[var(--vc-radius-lg)] border border-dashed border-[var(--vc-accent)] bg-[var(--vc-surface-elevated)] px-3 py-3 flex items-center justify-center gap-2 text-sm font-semibold text-[var(--vc-accent)] cursor-pointer">
              <Camera className="w-5 h-5" />
              <span>{photoBusy ? "Optimizing WebP…" : "Snap Whiteboard or Document"}</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(e) => void handlePhotoSelect(e)}
              />
            </label>
            {photoPreview && (
              <div className="relative overflow-hidden rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photoPreview}
                  alt="Captured whiteboard preview"
                  className="w-full max-h-56 object-contain bg-black/40"
                />
                <button
                  type="button"
                  onClick={() => setPhotoPreview(null)}
                  aria-label="Remove photo"
                  className="absolute top-2 right-2 min-w-[44px] min-h-[44px] rounded-full bg-black/70 text-white inline-flex items-center justify-center"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        )}

        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Title (optional)"
          aria-label="Capture title"
          className="w-full min-h-[44px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 text-sm"
        />

        <textarea
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Capture idea, action item, or transcript…"
          aria-label="Capture content"
          className="w-full rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3 text-sm"
        />

        {mode === "note" && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setIsTask((prev) => !prev)}
              className={`min-h-[44px] px-3 rounded-[var(--vc-radius-md)] border text-xs font-semibold inline-flex items-center gap-1.5 ${
                isTask
                  ? "border-[var(--vc-success)] text-[var(--vc-success)] bg-[var(--vc-surface-elevated)]"
                  : "border-[var(--vc-border)] text-[var(--vc-text-muted)]"
              }`}
            >
              <Check className="w-4 h-4" />
              <span>{isTask ? "Save as Task" : "Save as Sticky"}</span>
            </button>
            {isTask && (
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                aria-label="Task priority"
                className="min-h-[44px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 text-xs"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            )}
          </div>
        )}

        <button
          type="submit"
          className="w-full min-h-[48px] rounded-[var(--vc-radius-lg)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] font-semibold text-sm inline-flex items-center justify-center gap-2"
        >
          <Send className="w-4 h-4" />
          <span>Send to Mobile Inbox</span>
        </button>

        {savedBanner && (
          <div
            role="status"
            className="rounded-[var(--vc-radius-md)] border border-[var(--vc-success)] bg-[var(--vc-surface-elevated)] px-3 py-2 text-xs font-medium text-[var(--vc-success)] text-center"
          >
            {savedBanner}
          </div>
        )}
      </form>

      {recentCaptures.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--vc-text-muted)] px-1">
            Recent Captures
          </h2>
          {recentCaptures.map((item) => (
            <div
              key={item.createdAt}
              className="rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface)] px-3 py-2.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold truncate">{item.title}</span>
                <span className="rounded-full bg-[var(--vc-surface-elevated)] px-2 py-0.5 text-[10px] uppercase text-[var(--vc-accent)]">
                  {item.kind}
                </span>
              </div>
              {item.text && <p className="text-[var(--vc-text-muted)] mt-1 line-clamp-2">{item.text}</p>}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
