// شكل كل ملف PDF ينزل من النظام. البيانات من pdf.ts
#let data = json(bytes(sys.inputs.data))
#let ink = rgb("#132341")
#let muted = rgb("#4b5f7c")
#let brand = rgb("#16458d")
#let gold = rgb("#c9962b")
#let line = rgb("#dce3ef")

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

// البيان وقيمته متجاوران، وفي السطر أكثر من واحد: رأس الورقة لا يأخذ نصفها
#let pairs(facts) = {
  let across = if data.landscape { 3 } else { 2 }
  grid(
    columns: (auto, 1fr) * across,
    stroke: (bottom: 0.4pt + line),
    inset: (x: 4pt, y: 5pt),
    ..facts.map(it => (text(fill: muted, it.label), text(weight: "bold", cell(it.text, it.ltr)))).flatten(),
    // ما نقص من آخر سطر، ليكتمل خطه
    ..range(calc.rem-euclid(-facts.len(), across) * 2).map(_ => []),
  )
}

#for (index, sheet) in data.sheets.enumerate() {
  // عنوان الورقة فوق بياناتها يكفي أول أقسامها
  if data.sheets.len() > 1 and not (index == 0 and sheet.facts != none) {
    block(above: 14pt, below: 7pt, sticky: true, text(12pt, weight: "bold", sheet.title))
  }
  if sheet.facts != none {
    pairs(sheet.facts)
    continue
  }
  table(
    columns: sheet.widths.map(width => if width == none { auto } else { width * 1fr }),
    align: start,
    stroke: (rest: none, bottom: 0.4pt + line),
    inset: (x: 4pt, y: 4.5pt),
    fill: (_, row) => if row == 0 { brand },
    table.header(..sheet.head.map(label => text(fill: white, weight: "bold", label))),
    ..sheet.rows.flatten().enumerate().map(((i, value)) => cell(value, sheet.ltr.at(calc.rem(i, sheet.ltr.len())))),
    ..if sheet.totals != none {
      sheet.totals.enumerate().map(((i, value)) => table.cell(
        fill: rgb("#eff3fa"),
        text(weight: "bold", if i == 0 and value == "" { "المجموع" } else { cell(value, sheet.ltr.at(i)) }),
      ))
    },
  )
  if sheet.rows.len() == 0 { text(fill: muted)[لا شيء هنا.] }
}

// في آخر الورقة لا بين بياناتها، ولا يفترق التوقيع عن أخيه بين صفحتين
#if data.signatures.len() > 0 {
  block(above: 34pt, breakable: false, grid(
    columns: (1fr,) * calc.min(data.signatures.len(), 3),
    column-gutter: 10mm,
    row-gutter: 14mm,
    ..data.signatures.map(name => [#text(10pt, name) #box(width: 1fr, repeat(text(fill: muted, ".")))]),
  ))
}
