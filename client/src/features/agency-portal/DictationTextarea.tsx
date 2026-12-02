import clsx from "clsx";
import { Mic, Square } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type TextareaHTMLAttributes } from "react";
import { toast } from "../../app/toast.tsx";

// Minimal ambient shape for the Web Speech API (not in the default DOM lib); dictation is best-effort only.
interface DictationResultEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}
interface DictationErrorEvent {
  error: string;
}
interface DictationRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: DictationResultEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: DictationErrorEvent) => void) | null;
  start(): void;
  stop(): void;
}
type DictationCtor = new () => DictationRecognition;

function getDictationCtor(): DictationCtor | null {
  const w = window as unknown as { SpeechRecognition?: DictationCtor; webkitSpeechRecognition?: DictationCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Web Speech API error codes → a Hebrew explanation people can act on. */
const DICTATION_ERROR_HE: Record<string, string> = {
  "not-allowed": "הגישה למיקרופון נחסמה. אשרו הרשאת מיקרופון בהגדרות הדפדפן לאתר הזה ונסו שוב.",
  "service-not-allowed": "הגישה למיקרופון נחסמה. אשרו הרשאת מיקרופון בהגדרות הדפדפן לאתר הזה ונסו שוב.",
  "no-speech": "לא זוהה דיבור. נסו שוב ודברו מיד אחרי הלחיצה.",
  "audio-capture": "לא נמצא מיקרופון במכשיר.",
  network: "אין חיבור רשת לשירות התמלול. בדקו את החיבור לאינטרנט ונסו שוב.",
  "language-not-supported": "השפה העברית אינה נתמכת בדפדפן הזה.",
};

/**
 * Textarea with a mic button that dictates Hebrew speech into it (Web Speech API; the button is hidden
 * where unsupported). `className` styles the textarea; room is kept on the left for the button.
 */
export function DictationTextarea({
  value,
  onChange,
  className,
  ...rest
}: { value: string; onChange: (v: string) => void } & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange">) {
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<DictationRecognition | null>(null);
  const supportsDictation = useMemo(() => getDictationCtor() !== null, []);

  function toggle() {
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }
    const Ctor = getDictationCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = "he-IL";
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (e) => {
      const text = Array.from(e.results)
        .map((r) => r[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (text) onChange(value ? `${value} ${text}` : text);
    };
    rec.onend = () => setListening(false);
    rec.onerror = (e) => {
      setListening(false);
      toast(DICTATION_ERROR_HE[e.error] ?? `התמלול נכשל (${e.error})`, { tone: "error" });
    };
    recognitionRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      // start() throws if a recognition is already running (e.g. a leftover instance); surface it instead of failing silently.
      toast("לא ניתן להפעיל תמלול קולי כרגע. נסו שוב.", { tone: "error" });
    }
  }

  useEffect(() => () => recognitionRef.current?.stop(), []);

  return (
    <div className="relative">
      <textarea {...rest} value={value} onChange={(e) => onChange(e.target.value)} className={clsx(className, supportsDictation && "pl-11")} />
      {supportsDictation && (
        <button
          type="button"
          onClick={toggle}
          title={listening ? "עצירת הקלטה" : "תמלול קולי"}
          aria-label={listening ? "עצירת הקלטה" : "תמלול קולי"}
          aria-pressed={listening}
          className={clsx(
            "absolute left-2 top-2 inline-grid size-8 shrink-0 place-items-center rounded-full transition-colors",
            listening ? "bg-status-down text-paper" : "bg-sunken text-ink-2 hover:bg-line-strong",
          )}
        >
          {listening ? <Square aria-hidden className="size-3.5" /> : <Mic aria-hidden className="size-4" />}
        </button>
      )}
      {listening && (
        <span aria-live="polite" className="absolute bottom-1.5 left-11 text-xs text-status-down">
          מאזין…
        </span>
      )}
    </div>
  );
}
