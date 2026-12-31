import type { Page } from "@playwright/test";

/** ما يضعه الموظف أمام الكاميرا. المتصفح على سيرفر الاختبار بلا كاميرا ولا قارئ رموز */
interface Bench {
  codes: string[];
  tracks: MediaStreamTrack[];
}
type BenchWindow = Window & { bench: Bench };

/** كاميرا مرسومة، وقارئ يرى ما نقوله له. أول رمز في وسط الصورة، وما بعده في طرفها */
export async function fakeCamera(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const bench: Bench = { codes: [], tracks: [] };
    (window as unknown as BenchWindow).bench = bench;
    class Reader {
      static getSupportedFormats = async () => ["code_128", "qr_code"];
      detect = async () =>
        bench.codes.map((rawValue, at) => ({
          rawValue,
          boundingBox: new DOMRect(at === 0 ? 260 : 10, at === 0 ? 210 : 10, 120, 60),
        }));
    }
    Object.assign(window, { BarcodeDetector: Reader });
    const draw = (canvas: HTMLCanvasElement) => {
      const pen = canvas.getContext("2d");
      if (!pen) return;
      pen.fillStyle = "#8a7f72";
      pen.fillRect(0, 0, 640, 480);
      const code = bench.codes[0];
      if (!code) return;
      pen.fillStyle = "#fff";
      pen.fillRect(150, 150, 340, 180);
      pen.fillStyle = "#111";
      for (let x = 0; x < 260; x += 6) pen.fillRect(190 + x, 180, (x * 7) % 5 || 2, 90);
      pen.font = "24px monospace";
      pen.fillText(code, 240, 305);
    };
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 640, height: 480 });
      draw(canvas);
      const timer = setInterval(() => draw(canvas), 100);
      const stream = canvas.captureStream(10);
      bench.tracks.push(...stream.getTracks());
      const [track] = stream.getTracks();
      const stop = track?.stop.bind(track);
      if (track && stop) {
        track.stop = () => {
          clearInterval(timer);
          stop();
        };
      }
      return stream;
    };
  });
}

/** أمام الكاميرا الآن. بلا شيء: رُفعت الشحنة من أمامها */
export const hold = (page: Page, ...codes: string[]) =>
  page.evaluate((now) => {
    (window as unknown as BenchWindow).bench.codes = now;
  }, codes);

/** حال كل كاميرا فُتحت في الصفحة: تعمل، أو أُغلقت */
export const camerasOf = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as BenchWindow).bench.tracks.map(({ readyState }) => readyState),
  );
