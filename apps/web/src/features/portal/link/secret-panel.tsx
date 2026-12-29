import { KeyRound } from "lucide-react";
import type { ReactNode } from "react";
import { Button, CopyButton, IconTile, Panel } from "@/components/ui";

/**
 * ما يظهر مرة واحدة: المفتاح، أو سر التوقيع، أو رابط الاستقبال. لا نحفظه كاملاً فلا نعرضه ثانية،
 * لذلك هو بطاقة في الصفحة لا نافذة تُغلق بضغطة خارجها.
 */
export function SecretPanel({
  title,
  secret,
  use,
  onDone,
  children,
}: {
  title: string;
  secret: string;
  /** أين يوضع */
  use: string;
  onDone: () => void;
  children?: ReactNode;
}) {
  return (
    <Panel waiting className="grid gap-4 p-5">
      <div className="flex items-center gap-4">
        <IconTile icon={KeyRound} tone="warn" />
        <div>
          <h2 className="text-lg">{title}</h2>
          <p>انسخه الآن، فلا نعرضه مرة ثانية.</p>
        </div>
      </div>
      <p
        dir="ltr"
        className="rounded-control border border-line bg-sand px-4 py-3 font-mono wrap-anywhere select-all"
      >
        {secret}
      </p>
      <p>{use}</p>
      <p className="text-muted">من يعرفه يعمل باسمك، فلا ترسله في مجموعة ولا تضعه في صفحة متجرك.</p>
      {children}
      <div className="flex flex-wrap gap-2.5">
        <CopyButton text={secret} />
        <Button onClick={onDone}>حفظته</Button>
      </div>
    </Panel>
  );
}
