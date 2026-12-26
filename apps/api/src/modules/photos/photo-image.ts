/** يفحص الصورة من محتواها لا من اسمها، ويعيدها صغيرة بلا الموقع وبيانات الجهاز المخفية فيها */
import { PHOTO_LIMITS } from "@dahab/shared";
import sharp from "sharp";
import { invalidField } from "../../lib/errors.ts";

/** لا نفتح إلا هذه الصيغ، فملف من صيغة أخرى لا يصل إلى قارئها */
sharp.block({ operation: ["VipsForeignLoad"] });
sharp.unblock({
  operation: ["VipsForeignLoadJpegBuffer", "VipsForeignLoadPngBuffer", "VipsForeignLoadWebpBuffer"],
});
/** كل صورة على خيط واحد، فلا تأخذ الصور المعالج من بقية الطلبات */
sharp.concurrency(1);

const QUALITY = 78;
/** صورة صغيرة الحجم قد تنفتح إلى مساحة ضخمة في الذاكرة */
const MOST_PIXELS = 50_000_000;

export interface PreparedPhoto {
  full: Buffer;
  small: Buffer;
  width: number;
  height: number;
}

export async function preparePhoto(sent: Buffer): Promise<PreparedPhoto> {
  const fit = async (from: Buffer, side: number) =>
    sharp(from, { limitInputPixels: MOST_PIXELS })
      .autoOrient()
      .resize({ width: side, height: side, fit: "inside", withoutEnlargement: true })
      .webp({ quality: QUALITY })
      .toBuffer({ resolveWithObject: true });
  try {
    const full = await fit(sent, PHOTO_LIMITS.longestSide);
    const small = await fit(full.data, PHOTO_LIMITS.smallSide);
    const { width, height } = full.info;
    return { full: full.data, small: small.data, width, height };
  } catch {
    throw invalidField("photo", "لم نستطع فتح هذه الصورة. صوّرها من جديد");
  }
}
