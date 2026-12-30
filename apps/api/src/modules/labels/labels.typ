#import "label-layout.typ": sheets, latin, qr, drawing, fit
#let (notice, paper, labels) = json(bytes(sys.inputs.data))
#let small = paper == "square"
#set document(title: "ملصقات الشحنات • ذهب إكسبرس")

#let destination(it) = grid(
  columns: (auto, 1fr, auto),
  column-gutter: 2.5mm,
  align: horizon,
  text(if it.code.len() > 4 { if small { 15pt } else { 19pt } } else if small { 22pt } else { 30pt }, latin(it.code)),
  layout(place => stack(
    spacing: 1.6mm,
    text(if small { 12pt } else { 15pt }, it.governorate),
    fit(it.area, place.width, if small { 4mm } else { 8mm }, if small { 10pt } else { 12pt }),
  )),
  if it.parcel != none { box(stroke: 0.4mm, inset: 1.5mm, text(if small { 9pt } else { 11pt }, it.parcel)) },
)

#let details(it) = layout(place => {
  let line = if small { 4mm } else { 6mm }
  let gap = if small { 1.6mm } else { 2.5mm }
  let size = if small { 10pt } else { 12pt }
  let field(title, value, height, font-size: size) = grid(
    columns: (12mm, 1fr),
    text(if small { 8pt } else { 9pt }, weight: "regular", title),
    fit(value, place.width - 12mm, height, font-size),
  )
  let extras = (("ملاحظة", it.notes), ("البضاعة", it.goods)).filter(pair => pair.last() != none)
  let count = 2 + extras.len() + if it.recipient != "" { 1 } else { 0 }
  let bonus = if small { 0mm } else { line }
  let rest = place.height - (count - 1) * (line + gap) - bonus
  stack(
    spacing: gap,
    if it.recipient != "" { field("إلى", it.recipient, line) },
    field("العنوان", it.address, rest * 0.7 + 0.3 * line),
    field("من", it.from, line + bonus),
    ..extras.map(pair => field(pair.first(), pair.last(), line + (rest - line) * 0.3 / extras.len(), font-size: size - 1pt)),
  )
})

#let label(it) = grid(
  rows: (if notice == none { 0mm } else { 7mm }, if small { 13mm } else { 20mm }, if small { 20mm } else { 32mm }, if small { 9mm } else { 14mm }, 1fr, if small { 7mm } else { 9mm }),
  align: horizon,
  if notice != none { block(width: 100%, stroke: 0.35mm, inset: 1mm, align(center, text(11pt, notice))) },
  destination(it),
  block(width: 100%, stroke: (top: 0.45mm), inset: (top: if small { 2mm } else { 3mm }),
    align(center, stack(
      spacing: if small { 1.5mm } else { 2.5mm },
      drawing(it.barcode, width: 74mm, height: if small { 10mm } else { 17mm }, fit: "stretch"),
      text(if small { 12pt } else { 16pt }, tracking: 0.7mm, latin(it.number)),
    )),
  ),
  block(width: 100%, height: 100%, fill: black, align(horizon + center, text(if small { 16pt } else { 22pt }, fill: white, it.amount))),
  grid(
    columns: (1fr, auto), column-gutter: 1mm,
    align: horizon,
    block(width: 100%, height: 100%, inset: (y: if small { 2mm } else { 3mm }), align(horizon, details(it))),
    align(center, stack(
      qr(it.qr, if small { 19mm } else { 25mm }),
      if it.phone2 != none { text(if small { 9pt } else { 11pt }, latin(it.phone2)) }
      else { text(9pt, weight: "regular", "تتبّع الشحنة") },
    )),
  ),
  block(width: 100%, stroke: (top: 0.35mm), inset: (top: 2mm), text(if small { 8pt } else { 9pt })[
    ذهب إكسبرس #h(1fr) #if it.handling != none [#strong(it.handling) #h(1fr)] القطع: #it.pieces #h(1fr) #it.opening
  ]),
)
#sheets(paper, labels, label)
