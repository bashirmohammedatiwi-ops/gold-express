import type { ScanRow } from "@dahab/shared";
import { outcomeOf } from "@dahab/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { playResult, wakeSound } from "@/lib/sound";

const KEY = "monitor-sound";
type Sound = "on" | "muted" | "blocked";

/** صوت كل مسحة جديدة. يُكتم ويُحفظ كتمه في هذا الجهاز، ويبقى مكتوماً حتى يسمح به المتصفح */
export function useMonitorSound(scans: ScanRow[] | undefined) {
  const [sound, setSound] = useState<Sound>("blocked");
  const turnOn = useCallback(async () => setSound((await wakeSound()) ? "on" : "blocked"), []);
  useEffect(() => {
    if (localStorage.getItem(KEY) === "muted") setSound("muted");
    else turnOn();
  }, [turnOn]);

  const heard = useRef<Set<number>>(undefined);
  useEffect(() => {
    if (!scans) return;
    const { current: before } = heard;
    heard.current = new Set(scans.map(({ id }) => id));
    // ما كان قبل فتح الشاشة لا يُسمع
    const fresh = before ? scans.filter(({ id }) => !before.has(id)) : [];
    if (sound !== "on" || fresh.length === 0) return;
    // جاءت معاً: صوت واحد، والرفض أهمها
    playResult(fresh.every(({ reason }) => outcomeOf(reason) === "accepted"));
  }, [scans, sound]);

  const toggle = () => {
    const next = sound === "on" ? "muted" : "on";
    localStorage.setItem(KEY, next);
    if (next === "on") turnOn();
    else setSound("muted");
  };
  return { sound, toggle };
}
