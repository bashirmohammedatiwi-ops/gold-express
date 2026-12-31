"use client";

import clsx from "clsx";
import { Camera, CameraOff } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui";
import { wakeSound } from "@/lib/sound";
import { useAwakeScreen } from "@/lib/use-awake-screen";
import { useCameraCodes, useReadsCodes } from "./use-camera-codes";

/**
 * كاميرا الهاتف مكان الماسح: ما تقرؤه يمشي في طريق الماسح نفسه، بصوته وجوابه، وتبقى مفتوحة لما بعده.
 * حيث لا يقرأ المتصفح الرموز لا يظهر زرها.
 */
export function CameraScan({
  paused = false,
  onScan,
  className,
}: {
  /** نافذة مفتوحة فوق الشاشة */
  paused?: boolean;
  onScan: (code: string) => void;
  className?: string;
}) {
  const reads = useReadsCodes();
  const [isOn, setOn] = useState(false);
  const [problem, setProblem] = useState<string>();
  if (!reads) return null;
  return (
    <div className={clsx("grid w-full max-w-lg gap-2.5", className)}>
      {isOn && (
        <Finder
          paused={paused}
          onScan={onScan}
          onProblem={(said) => {
            setProblem(said);
            setOn(false);
          }}
        />
      )}
      {problem && (
        <p role="alert" className="rounded-control bg-gold px-4 py-3 font-semibold text-on-gold">
          {problem}
        </p>
      )}
      <Button
        variant="secondary"
        onClick={() => {
          setProblem(undefined);
          setOn(!isOn);
          // الصوت لا يعمل قبل ضغطة، والمسح بالكاميرا لا يضغط شيئاً
          void wakeSound();
        }}
      >
        {isOn ? (
          <CameraOff aria-hidden className="size-5" />
        ) : (
          <Camera aria-hidden className="size-5" />
        )}
        {isOn ? "أغلق الكاميرا" : "امسح بالكاميرا"}
      </Button>
    </div>
  );
}

function Finder({
  paused,
  onScan,
  onProblem,
}: {
  paused: boolean;
  onScan: (code: string) => void;
  onProblem: (problem: string) => void;
}) {
  useAwakeScreen();
  const video = useCameraCodes({ paused, onCode: onScan, onProblem });
  return (
    <div className="relative overflow-hidden rounded-panel bg-black">
      <video
        ref={video}
        muted
        playsInline
        aria-label="ما تراه الكاميرا"
        className="h-[30dvh] w-full object-cover"
      />
      {/* أين يضع الملصق */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-[12%] inset-y-[28%] rounded-control border-2 border-gold"
      />
    </div>
  );
}
