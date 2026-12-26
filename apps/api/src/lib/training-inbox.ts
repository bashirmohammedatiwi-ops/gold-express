/** صندوق نسخة التدريب: آخر ما كان سيُرسل إلى الهواتف وأنظمة التجار. في ذاكرة السيرفر، فنسخة التدريب سيرفر واحد */
import type { TrainingMessage } from "@dahab/shared";

const MOST = 30;
const messages: TrainingMessage[] = [];

export const trainingInbox = {
  /** الأحدث أولاً */
  read: (): readonly TrainingMessage[] => messages,
  async send(to: string, text: string): Promise<void> {
    messages.unshift({ to, text, at: new Date().toISOString() });
    messages.length = Math.min(messages.length, MOST);
  },
};
