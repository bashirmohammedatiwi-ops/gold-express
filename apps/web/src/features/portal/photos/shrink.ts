/** أطول ضلع بعد التصغير، وتبقى الكتابة على العلبة مقروءة */
const LONGEST = 1800;

/** صورة هاتف حديث أكبر مما يقبله السيرفر، فتُصغّر هنا قبل أن تُرسل. ما لا يقرؤه المتصفح يُرسل كما هو */
export async function shrinkPhoto(file: File): Promise<Blob> {
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) return file;
  const scale = Math.min(1, LONGEST / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  canvas.getContext("2d")?.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return new Promise((resolve) => {
    canvas.toBlob((smaller) => resolve(smaller ?? file), "image/jpeg", 0.85);
  });
}
