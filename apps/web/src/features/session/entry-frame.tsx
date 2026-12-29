import type { ReactNode } from "react";
import { Brand } from "@/components/brand";
import { DiamondPattern } from "./diamond-pattern";

/** شكل شاشة الدخول: ما يُكتب، وبجانبه على الحاسوب الهوية وجملتها */
export const EntryFrame = ({
  title,
  text,
  motto,
  children,
}: {
  title: string;
  text: ReactNode;
  motto: ReactNode;
  children: ReactNode;
}) => (
  <main className="grid min-h-dvh lg:grid-cols-2">
    <div className="flex items-center justify-center px-5 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-10 lg:hidden">
          <Brand />
        </div>
        <h1 className="text-[2rem]">{title}</h1>
        <p className="mt-2 mb-7 text-sm text-muted">{text}</p>
        <div className="flex flex-col gap-4">{children}</div>
      </div>
    </div>
    <aside className="relative hidden flex-col justify-between overflow-hidden bg-hero p-13 on-blue lg:order-first lg:flex">
      <DiamondPattern />
      <Brand onBrand className="relative h-15" />
      <p className="relative font-display text-[2.75rem] leading-snug font-bold">{motto}</p>
    </aside>
  </main>
);
