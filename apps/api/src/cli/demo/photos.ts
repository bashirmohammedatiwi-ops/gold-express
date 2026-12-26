/** صورة وهمية لعلبة مكسورة، مرسومة لا مأخوذة من أحد */
import sharp from "sharp";

const block = (width: number, height: number, background: string) => ({
  create: { width, height, channels: 3 as const, background },
});

export const brokenBox = (tape: string): Promise<Buffer> =>
  sharp(block(1200, 900, "#d9d4c7"))
    .composite([
      { input: block(760, 520, "#b0804f"), left: 220, top: 230 },
      { input: block(760, 70, tape), left: 220, top: 440 },
      { input: block(26, 300, "#2f2318"), left: 610, top: 230 },
      { input: block(170, 24, "#2f2318"), left: 480, top: 360 },
    ])
    .jpeg({ quality: 80 })
    .toBuffer();
