import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";

/** في Chrome على Android. ليس في أنواع TypeScript بعد */
interface FoundCode {
  rawValue: string;
  boundingBox: DOMRectReadOnly;
}
interface Detector {
  detect: (source: HTMLVideoElement) => Promise<FoundCode[]>;
}
interface DetectorClass {
  new (options: { formats: string[] }): Detector;
  getSupportedFormats: () => Promise<string[]>;
}
declare global {
  interface Window {
    BarcodeDetector?: DetectorClass;
  }
}

/** ملصقنا، وما يلصقه التجار والشركات. ما لا يحمل خانة تحقق يُقرأ خطأً من الكاميرا، فليس هنا */
const FORMATS = ["code_128", "qr_code", "ean_13"];
const EVERY_MS = 120;
/** الشحنة أمام الكاميرا تُقرأ عشر مرات في الثانية. تُرسل مرة، ثم حين تغيب وتعود */
const GONE_MS = 1500;

/** الجهاز فيه كاميرا يُسأل عنها، ومتصفحه يقرأ الرموز وحده. يُعرف بعد أن تُفتح الصفحة */
export function useReadsCodes(): boolean {
  const [reads, setReads] = useState(false);
  useEffect(() => {
    // بلا https لا يعطي المتصفح كاميرا
    if (!window.BarcodeDetector || !navigator.mediaDevices) return;
    window.BarcodeDetector.getSupportedFormats().then(
      (formats) => setReads(formats.includes("code_128")),
      () => undefined,
    );
  }, []);
  return reads;
}

const PROBLEMS: Record<string, string> = {
  NotAllowedError:
    "المتصفح منع الكاميرا عن هذه الصفحة. اسمح بها من إعدادات الموقع بجانب العنوان، ثم أعد المحاولة. أو اكتب الرقم.",
  NotFoundError: "لا كاميرا في هذا الجهاز. استعمل الماسح أو اكتب الرقم.",
  NotReadableError: "الكاميرا مشغولة في برنامج آخر. أغلقه ثم أعد المحاولة.",
};
const problemOf = (error: unknown): string =>
  (error instanceof Error && PROBLEMS[error.name]) ||
  "لم تعمل الكاميرا. أعد المحاولة، أو اكتب الرقم.";

/** رمز المتابعة على ملصقنا رابط للزبون، ورقم الشحنة بجانبه هو المطلوب */
const isLink = (code: string) => /^https?:/i.test(code);

/** الأقرب إلى وسط الصورة: ما يوجّه الموظف كاميرته إليه، لا ما ظهر في طرفها */
export function aimedAt(
  codes: readonly FoundCode[],
  { width, height }: { width: number; height: number },
): string | undefined {
  const away = ({ boundingBox: box }: FoundCode) =>
    Math.hypot(box.x + box.width / 2 - width / 2, box.y + box.height / 2 - height / 2);
  return codes
    .filter(({ rawValue }) => rawValue.trim() && !isLink(rawValue.trim()))
    .toSorted((one, other) => away(one) - away(other))[0]
    ?.rawValue.trim();
}

/** الكاميرا مفتوحة ما دامت هذه الشاشة أمامه. تُغلق حين يتركها أو يغيب عنها، وتعود معه */
export function useCameraCodes({
  paused,
  onCode,
  onProblem,
}: {
  paused: boolean;
  onCode: (code: string) => void;
  /** لم تعمل، أو توقفت وهي تعمل */
  onProblem: (problem: string) => void;
}): RefObject<HTMLVideoElement | null> {
  const video = useRef<HTMLVideoElement>(null);
  const [isHidden, setHidden] = useState(false);
  // الشاشة تُرسم من جديد بعد كل مسحة، ولا تُفتح الكاميرا معها كل مرة
  const latest = useRef({ paused, onCode, onProblem });
  useLayoutEffect(() => {
    latest.current = { paused, onCode, onProblem };
  });
  useEffect(() => {
    const look = () => setHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, []);
  useEffect(() => {
    const screen = video.current;
    const Reader = window.BarcodeDetector;
    if (isHidden || !screen || !Reader) return;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let isOver = false;
    const stop = () => {
      isOver = true;
      clearTimeout(timer);
      for (const track of stream?.getTracks() ?? []) track.stop();
      screen.srcObject = null;
    };
    const reader = new Reader({ formats: FORMATS });
    let last = { code: "", at: 0 };
    const look = async () => {
      const codes = await reader.detect(screen).catch(() => []);
      if (isOver) return;
      const code = aimedAt(codes, { width: screen.videoWidth, height: screen.videoHeight });
      const now = Date.now();
      if (latest.current.paused) {
        // ما بقي أمام الكاميرا بعد إغلاق النافذة أُجيب عنه فيها
        last.at = now;
      } else if (code && code === last.code && now - last.at < GONE_MS) {
        last.at = now;
      } else if (code) {
        last = { code, at: now };
        latest.current.onCode(code);
      }
      timer = setTimeout(look, EVERY_MS);
    };
    const open = async () => {
      try {
        const taken = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: "environment", width: { ideal: 1280 } },
        });
        stream = taken;
        // تركها وهو يُسأل عن الإذن
        if (isOver) return stop();
        // سحب الإذن أو نزع الكاميرا وهي تعمل
        for (const track of taken.getTracks()) {
          track.onended = () => latest.current.onProblem(problemOf(null));
        }
        screen.srcObject = taken;
        await screen.play();
        if (!isOver) void look();
      } catch (error) {
        if (isOver) return;
        stop();
        latest.current.onProblem(problemOf(error));
      }
    };
    void open();
    return stop;
  }, [isHidden]);
  return video;
}
