// كشف التاجر من النظام القديم على ورق A4، كل تاجر من صفحة جديدة. البيانات من print-papers.ts
#let papers = json(bytes(sys.inputs.data))
#let muted = rgb("#5a5e78")
#let brand = rgb("#1f2e9e")
#let gold = rgb("#c9962b")
#let line = rgb("#e3ded2")

#set document(title: "كشف الرصيد من النظام القديم")
#set page(paper: "a4", margin: (x: 14mm, top: 14mm, bottom: 15mm))
#set text(font: "IBM Plex Sans Arabic", size: 9pt, lang: "ar", dir: rtl, fill: rgb("#12163a"))

#let ltr(value) = box(text(dir: std.ltr, value))
#let part(title, note: none) = block(above: 14pt, below: 7pt, {
  text(12pt, weight: "bold", title)
  if note != none { linebreak() + text(fill: muted, note) }
})
#let rows(widths, head, body) = table(
  columns: widths,
  align: (column, _) => if column == 0 { start } else { end },
  stroke: (rest: none, bottom: 0.4pt + line),
  inset: (x: 4pt, y: 4.5pt),
  fill: (_, row) => if row == 0 { brand },
  table.header(..head.map(label => text(fill: white, weight: "bold", label))),
  ..body.flatten(),
)
#let lines(items) = rows(
  (1fr, 34mm, 24mm, 20mm, 26mm),
  ("الشحنة أو السبب", "التاريخ", "المبلغ", "الأجرة", "لك أو عليك"),
  items.map(it => (it.label, it.day, ltr(it.cash), ltr(it.fee), text(weight: "bold", ltr(it.net)))),
)
#let blank(name) = [#name #box(width: 1fr, repeat(text(fill: muted, ".")))]

#let paper(it) = {
  grid(
    columns: (1fr, auto),
    align: (start + horizon, end + horizon),
    text(17pt, weight: "bold", it.title),
    text(13pt, weight: "bold", fill: brand)[ذهب اكسبرس],
  )
  std.line(length: 100%, stroke: 1.2pt + gold)
  text(fill: muted, it.about.map(((label, value)) => [#label: #text(fill: rgb("#12163a"), value)]).join(h(14pt)))
  block(above: 12pt, width: 100%, fill: rgb("#f6f1e4"), inset: 10pt, radius: 4pt)[
    #it.owed #h(1fr) #text(17pt, weight: "bold", ltr(it.balance)) د.ع
  ]
  if it.lines.len() > 0 {
    part("تفصيل الرصيد")
    lines(it.lines)
  }
  if it.disputes.len() > 0 {
    part("لم نتفق عليه بعد", note: "لا يدخل في رصيدك أعلاه قبل أن توقّع عليه أو تقرره الإدارة العامة.")
    lines(it.disputes)
  }
  if it.shipments.len() > 0 {
    part("شحناتك التي لم تنتهِ", note: "ليست في رصيدك أعلاه. يدخل ثمن كل واحدة بعد تسليمها.")
    rows(
      (32mm, 1fr, 30mm, 26mm),
      ("رقم الشحنة", "الزبون", "المبلغ", "الأجرة"),
      it.shipments.map(it => (ltr(it.number), it.recipient, ltr(it.cash), ltr(it.fee))),
    )
  }
  block(above: 16pt, breakable: false, {
    for text in it.terms { block(above: 5pt, below: 5pt, text) }
    if it.signs {
      block(above: 18pt, grid(
        columns: (1fr, 1fr, 1fr),
        column-gutter: 8mm,
        blank("اسم التاجر"), blank("توقيعه"), blank("التاريخ"),
      ))
    }
  })
}

#for (index, it) in papers.enumerate() {
  if index > 0 { pagebreak() }
  paper(it)
}
