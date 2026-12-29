/** الرسالة كما تظهر في هاتف من تصله */
export const PhoneBubble = ({
  title,
  text,
  note,
}: {
  title?: string;
  text: string;
  note: string;
}) => (
  <figure aria-label="كما تصل" className="grid gap-1.5">
    <blockquote className="rounded-panel rounded-ss-none bg-brand-tint px-4 py-3">
      {title && <b className="block">{title}</b>}
      <span className="whitespace-pre-line wrap-anywhere">{text}</span>
    </blockquote>
    <figcaption className="text-xs text-muted">{note}</figcaption>
  </figure>
);
