/** الموظف ينظر إلى الشحنة لا إلى الشاشة، فالنتيجة تُسمع: نغمة عالية للقبول، ونغمتان منخفضتان للرفض */
let context: AudioContext | undefined;

function tone(frequency: number, start: number, seconds: number): void {
  context ??= new AudioContext();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.frequency.value = frequency;
  gain.gain.value = 0.2;
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(context.currentTime + start);
  oscillator.stop(context.currentTime + start + seconds);
}

export function playResult(ok: boolean): void {
  if (ok) {
    tone(1200, 0, 0.09);
    return;
  }
  tone(260, 0, 0.16);
  tone(200, 0.2, 0.24);
  // iPhone لا يدعمها
  navigator.vibrate?.(300);
}
