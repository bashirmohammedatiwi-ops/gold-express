/** صورة كما يلتقطها الهاتف: كل واحدة مختلفة، وفيها موقع التقاطها واسم الجهاز */
import { randomBytes } from "node:crypto";
import sharp from "sharp";

export const newPhoto = (width = 640, height = 480): Promise<Buffer> =>
  sharp(randomBytes(12 * 9 * 3), { raw: { width: 12, height: 9, channels: 3 } })
    .resize(width, height, { fit: "fill" })
    .withExif({
      IFD0: { Model: "SECRET-PHONE" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "32/1 0/1 0/1" },
    })
    .jpeg()
    .toBuffer();
