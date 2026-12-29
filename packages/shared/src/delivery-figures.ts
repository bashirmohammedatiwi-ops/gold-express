/**
 * أرقام قياس التسليم كلها هنا، ولكل منها اسم ثابت في كل شاشة وتقرير.
 * لا يُكتب «نسبة التسليم» وحدها، ولا يُحسب أي منها خارج هذا الملف.
 */

export const TODAY_PROGRESS_LABEL = "إنجاز اليوم";
export const ATTEMPT_SUCCESS_LABEL = "نجاح المحاولات";
export const ORDERS_ARRIVED_LABEL = "وصل من كل 100 طلب";
export const ARRIVED_SHARE_LABEL = "الواصل مما انتهى";

/** null تعني لا شيء يُقاس بعد، وتظهر شرطة لا صفراً */
const share = (part: number, whole: number): number | null => (whole === 0 ? null : part / whole);

/** المسلّم من الشحنات التي خرجت في اليوم ÷ كل ما خرج فيه. لمتابعة العمل أثناء اليوم */
export const todayProgress = (day: { outForDelivery: number; deliveredOfOut: number }) =>
  share(day.deliveredOfOut, day.outForDelivery);

/** المحاولات التي انتهت بتسليم ÷ كل المحاولات التي سُجلت لها نتيجة. للمقارنة بين الفروع والأيام */
export const attemptSuccess = (period: { delivered: number; failed: number }) =>
  share(period.delivered, period.delivered + period.failed);

/** الطلبات التي وصلت من كل 100 طلب انتهى أمره. ما لم ينته لا يُحسب عليه ولا له */
export function arrivedPerHundred(period: { arrived: number; returned: number }): number | null {
  const part = share(period.arrived, period.arrived + period.returned);
  return part === null ? null : Math.round(part * 100);
}
/** الاتصالات التي تكلمنا فيها مع أحد ÷ كلها */
export const reachedShare = (calls: { reached: number; calls: number }) =>
  share(calls.reached, calls.calls);

/** الاستلام من التجار قبل نهاية موعده ÷ كل ما استُلم */
export const onTimeShare = (pickups: { onTime: number; done: number }) =>
  share(pickups.onTime, pickups.done);

/**
 * ما أخذه الزبون كله أو جزءاً منه ÷ ما انتهى أمره بتسليم أو رجوع. ما لم ينته بعد لا يُحسب مع
 * أحد، فلا تنقص النسبة لأن الشحنات جديدة. لأي مجموعة شحنات: تاجر، أو محافظة، أو شهر
 */
export const arrivedShare = (done: { delivered: number; partial: number; returned: number }) =>
  share(done.delivered + done.partial, done.delivered + done.partial + done.returned);
