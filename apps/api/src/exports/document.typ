// شكل كل ملف PDF ينزل من النظام. البيانات من pdf.ts
#let data = json(bytes(sys.inputs.data))
#let ink = rgb("#12163a")
#let muted = rgb("#5a5e78")
#let brand = rgb("#1f2e9e")
#let gold = rgb("#c9962b")
#let line = rgb("#e3ded2")

#set document(title: data.title)
#set page(
  paper: "a4",
  flipped: data.landscape,
  margin: (x: 12mm, top: 14mm, bottom: 15mm),
  footer: context {
    set text(8pt, fill: muted)
    [ذهب اكسبرس، #data.title #h(1fr) صفحة #counter(page).display() من #counter(page).final().first()]
  },
)
#set text(font: "IBM Plex Sans Arabic", size: 8.5pt, lang: "ar", dir: rtl, fill: ink)

// الأرقام والهواتف والأوقات تُقرأ من اليسار، ولو كانت داخل سطر عربي
#let cell(value, ltr) = if ltr { box(text(dir: std.ltr, value)) } else { text(value) }

#grid(
  columns: (1fr, auto),
  align: (start + horizon, end + horizon),
  text(17pt, weight: "bold", data.title),
  text(13pt, weight: "bold", fill: brand)[ذهب اكسبرس],
)
#std.line(length: 100%, stroke: 1.2pt + gold)
#text(fill: muted, data.about.map(((label, value)) => [#label: #text(fill: ink, value)]).join(h(14pt)))

#for sheet in data.sheets {
  if data.sheets.len() > 1 { block(above: 14pt, below: 7pt, text(12pt, weight: "bold", sheet.title)) }
  table(
    columns: sheet.widths.map(width => width * 1fr),
    align: start,
    stroke: (rest: none, bottom: 0.4pt + line),
    inset: (x: 4pt, y: 4.5pt),
    fill: (_, row) => if row == 0 { brand },
    table.header(..sheet.head.map(label => text(fill: white, weight: "bold", label))),
    ..sheet.rows.flatten().enumerate().map(((i, value)) => cell(value, sheet.ltr.at(calc.rem(i, sheet.ltr.len())))),
    ..if sheet.totals != none {
      sheet.totals.enumerate().map(((i, value)) => table.cell(
        fill: rgb("#f6f1e4"),
        text(weight: "bold", if i == 0 and value == "" { "المجموع" } else { cell(value, sheet.ltr.at(i)) }),
      ))
    },
  )
  if sheet.rows.len() == 0 { text(fill: muted)[لا شيء هنا.] }
}
