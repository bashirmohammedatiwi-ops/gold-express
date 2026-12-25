/**
 * رقمان فقط لقياس التسليم، ولكل منهما اسم ثابت في كل شاشة وتقرير.
 * لا يُكتب «نسبة التسليم» وحدها، ولا يُحسب أي منهما خارج هذا الملف.
 */

export const TODAY_PROGRESS_LABEL = "إنجاز اليوم";
export const ATTEMPT_SUCCESS_LABEL = "نجاح المحاولات";

/** null تعني لا شيء يُقاس بعد، وتظهر شرطة لا صفراً */
const share = (part: number, whole: number): number | null => (whole === 0 ? null : part / whole);

/** المسلّم من الشحنات التي خرجت في اليوم ÷ كل ما خرج فيه. لمتابعة العمل أثناء اليوم */
export const todayProgress = (day: { outForDelivery: number; deliveredOfOut: number }) =>
  share(day.deliveredOfOut, day.outForDelivery);

/** المحاولات التي انتهت بتسليم ÷ كل المحاولات التي سُجلت لها نتيجة. للمقارنة بين الفروع والأيام */
export const attemptSuccess = (period: { delivered: number; failed: number }) =>
  share(period.delivered, period.delivered + period.failed);
