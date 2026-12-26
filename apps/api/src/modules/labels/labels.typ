// ملصق الشحنة 100×150 ملم، ملصق في كل صفحة. البيانات من print-labels.ts
#let labels = json(bytes(sys.inputs.data))

#set document(title: "ملصقات")
#set page(width: 100mm, height: 150mm, margin: 4mm)
#set text(font: "IBM Plex Sans Arabic", lang: "ar", dir: rtl, weight: "bold", size: 11pt)
#set par(leading: 0.5em)

#let ltr(value) = box(text(dir: std.ltr, value))
#let drawing(svg, ..size) = image(bytes(svg), format: "svg", ..size)
#let fact(name, value) = {
  block(above: 3.2mm, below: 1.4mm, text(9pt, weight: "regular", name))
  block(above: 0mm, below: 0mm, text(13pt, value))
}

#let label(it) = grid(
  rows: (auto, auto, auto, 1fr, auto),
  row-gutter: 3mm,
  block(width: 100%, stroke: (bottom: 0.6mm), inset: (bottom: 3mm), grid(
    columns: (auto, 1fr),
    column-gutter: 4mm,
    align: horizon,
    text(38pt, ltr(it.code)),
    stack(spacing: 2.5mm, text(16pt, it.governorate), text(14pt, it.area)),
  )),
  align(center, stack(
    spacing: 2mm,
    drawing(it.barcode, width: 84mm, height: 18mm, fit: "stretch"),
    text(15pt, tracking: 1mm, ltr(it.number)),
  )),
  block(width: 100%, fill: black, inset: 2.5mm, align(center, text(22pt, fill: white, it.amount))),
  block(height: 100%, clip: true, grid(
    columns: (1fr, 28mm),
    column-gutter: 3mm,
    {
      fact("إلى", [#it.recipient #ltr(it.phone)])
      fact("العنوان", it.address)
      fact("من", it.from)
      if it.notes != none { fact("ملاحظة", it.notes) }
    },
    drawing(it.qr, width: 28mm),
  )),
  block(width: 100%, stroke: (top: 0.3mm), inset: (top: 2mm), text(10pt)[
    ذهب اكسبرس #h(1fr) القطع: #it.pieces #h(1fr) #it.opening
  ]),
)

#for (index, it) in labels.enumerate() {
  if index > 0 { pagebreak() }
  label(it)
}
