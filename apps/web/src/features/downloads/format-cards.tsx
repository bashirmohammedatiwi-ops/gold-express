import { FileSpreadsheet, FileText } from "lucide-react";

const FORMATS = [
  { format: "xlsx", label: "Excel", hint: "كل الأعمدة، للحساب والفرز", icon: FileSpreadsheet },
  { format: "pdf", label: "PDF", hint: "للطباعة والإرسال", icon: FileText },
] as const;

/** نوع الملف، والضغطة نفسها تنزّله */
export const FormatCards = ({
  busy,
  disabled = false,
  onPick,
}: {
  /** ما يُجهّز الآن */
  busy: string | null;
  disabled?: boolean;
  onPick: (format: string) => void;
}) =>
  FORMATS.map(({ format, label, hint, icon: Icon }) => (
    <button
      key={format}
      type="button"
      disabled={busy !== null || disabled}
      onClick={() => onPick(format)}
      className="card flex min-h-20 items-center gap-4 px-4 text-start hover:border-link disabled:opacity-55"
    >
      <span className="grid size-12 shrink-0 place-items-center diamond bg-brand text-white">
        <Icon aria-hidden className="size-5.5" />
      </span>
      <span>
        <span className="block text-lg font-bold">{label}</span>
        <span className="text-muted">{busy === format ? "نجهّز الملف…" : hint}</span>
      </span>
    </button>
  ));
