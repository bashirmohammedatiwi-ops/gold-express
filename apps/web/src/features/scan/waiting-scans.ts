/** متصفح الويب لا يحمّل Zod. نقبل هنا حقول المسح وحدها ويبقى التحقق النهائي في الخادم. */
export function isWaitingScan(value: unknown): value is WaitingScan {
  if (!value || typeof value !== "object") return false;
  const { requestId, code, typedReason, otherTripId } = value as Partial<WaitingScan>;
  return (
    typeof requestId === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId) &&
    typeof code === "string" &&
    !!code.trim() &&
    code.length <= 120 &&
    (typedReason === undefined || (typeof typedReason === "string" && typedReason.length <= 200)) &&
    (otherTripId === undefined || (Number.isSafeInteger(otherTripId) && otherTripId > 0))
  );
}

export interface WaitingScan {
  requestId: string;
  code: string;
  typedReason?: string;
  otherTripId?: number;
}

/** نسخة في الذاكرة حتى إن رفض المتصفح الكتابة. لا نكتب فوق سجل تعذّرت قراءته. */
export class WaitingScans {
  private readonly key: string;
  private cache?: { raw: string | null; entries: Map<string, WaitingScan> };
  private readonly pending = new Map<string, WaitingScan>();
  private readonly done = new Set<string>();

  constructor(userId: string, sessionId: number) {
    this.key = `scans:${userId}:${sessionId}`;
  }

  private read() {
    const raw = localStorage.getItem(this.key);
    if (this.cache && this.cache.raw === raw) return this.cache.entries;
    const rows: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(rows)) throw new Error("سجل مسح غير صالح");
    const stored = new Map<string, WaitingScan>();
    for (const row of rows) {
      if (!isWaitingScan(row)) throw new Error("مسحة غير صالحة");
      const item = row;
      stored.set(item.requestId, {
        requestId: item.requestId,
        code: item.code,
        ...(item.typedReason && { typedReason: item.typedReason }),
        ...(item.otherTripId && { otherTripId: item.otherTripId }),
      });
    }
    this.cache = { raw, entries: stored };
    return stored;
  }

  matches(key: string | null) {
    return key === null || key === this.key;
  }

  restore() {
    try {
      return [...this.read().values()];
    } catch {
      return undefined;
    }
  }
  add(entry: WaitingScan) {
    this.pending.set(entry.requestId, entry);
  }
  finish(id: string) {
    this.pending.delete(id);
    this.done.add(id);
  }

  /** نحتفظ أيضاً بما أضافه تبويب آخر، ونحذف فقط ما اكتمل لدينا. */
  sync() {
    const pending = this.pending.size;
    let unsaved = pending;
    try {
      const stored = new Map(this.read());
      unsaved = 0;
      for (const [id, entry] of this.pending) {
        if (!stored.has(id)) unsaved++;
        stored.set(id, entry);
      }
      for (const id of this.done) stored.delete(id);
      if (unsaved || this.done.size) {
        const raw = stored.size ? JSON.stringify([...stored.values()]) : null;
        if (raw === null) localStorage.removeItem(this.key);
        else localStorage.setItem(this.key, raw);
        this.cache = { raw, entries: stored };
      }
      this.done.clear();
      return { pending, unsaved: 0 };
    } catch {
      // قد يكون جزء من الصف قد حُفظ قبل امتلاء الجهاز.
      return { pending, unsaved };
    }
  }
}
