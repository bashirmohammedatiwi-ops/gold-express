/**
 * مسحات لم يستلمها السيرفر بعد. تُحفظ في الجهاز، فلا تضيع إذا أُغلقت الصفحة أو انطفأ.
 * رقم كل مسحة ثابت، فإرسالها مرتين لا يسجلها مرتين.
 */
export interface WaitingScan {
  requestId: string;
  code: string;
  typedReason?: string;
  /** قال نعم: يستلمها من رحلتها هذه */
  otherTripId?: number;
}

const keyOf = (userId: string, sessionId: number) => `scans:${userId}:${sessionId}`;

export function readWaiting(userId: string, sessionId: number): WaitingScan[] {
  try {
    return JSON.parse(localStorage.getItem(keyOf(userId, sessionId)) ?? "[]") as WaitingScan[];
  } catch {
    // متصفح يمنع التخزين: تبقى المسحات في الذاكرة وحدها
    return [];
  }
}

function write(userId: string, sessionId: number, scans: WaitingScan[]): void {
  try {
    const key = keyOf(userId, sessionId);
    if (scans.length === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(scans));
  } catch {
    // لا مكان في الجهاز: لا نوقف المسح لأجله
  }
}

export const keepWaiting = (userId: string, sessionId: number, scan: WaitingScan): void =>
  write(userId, sessionId, [...readWaiting(userId, sessionId), scan]);

export const forgetWaiting = (userId: string, sessionId: number, requestId: string): void =>
  write(
    userId,
    sessionId,
    readWaiting(userId, sessionId).filter((scan) => scan.requestId !== requestId),
  );
