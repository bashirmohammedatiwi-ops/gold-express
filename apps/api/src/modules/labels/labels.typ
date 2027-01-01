#import "label-layout.typ": sheets, latin, brand, qr, barcode, fit
#let (notice, paper, labels) = json(bytes(sys.inputs.data))
#let small = paper == "square"
#let variant(a, b) = if small { a } else { b }
#let body-size = variant(10pt, 12pt)
#let caption(value) = text(variant(8pt, 9.5pt), weight: "regular", value)
#set document(title: "ملصقات الشحنات • ذهب إكسبرس")

#let header(it) = grid(
  columns: (auto, 1fr, auto), align: horizon,
  brand(variant(31mm, 38mm)),
  align(center, if notice != none {
    box(stroke: 0.3mm, inset: (x: 1mm, y: 1.2mm), text(variant(8.5pt, 9pt), notice))
  }),
  if it.day != none { text(variant(9pt, 10pt), latin(it.day)) },
)

#let route(it) = block(width: 100%, height: 100%, stroke: (top: 0.5mm, bottom: 0.3mm),
  grid(
    columns: (1fr, auto, auto), rows: (100%,), align: horizon, column-gutter: 2mm,
    layout(place => stack(
      spacing: variant(1.3mm, 2mm),
      text(variant(14pt, 17pt), it.governorate),
      fit(it.area, place.width, variant(4mm, 5mm), body-size),
    )),
    if it.parcel != none { box(stroke: 0.3mm, inset: 1.5mm, text(variant(9pt, 11pt), it.parcel)) },
    block(height: 100%, width: if it.code.len() > 3 { 32mm } else { 24mm },
      fill: black, align(center + horizon, text(
        if it.code.len() > 3 { 13pt } else { variant(20pt, 23pt) }, fill: white, latin(it.code),
      ))),
  ),
)

#let field(title, value, height, size: body-size) = grid(
  columns: (variant(13mm, 16mm), 1fr), align: horizon,
  caption(title),
  layout(place => fit(value, place.width, height, size)),
)

// الوجهة والتاجر والمرجع بجانب التتبع. يبقى للوصل سطره حتى مع اسم تاجر طويل.
#let consignee(it) = layout(place => {
  let gap = variant(1.6mm, 2.6mm)
  let line = variant(4mm, 5mm)
  let sender = if it.store == none { it.sender } else { it.sender + " · " + it.store }
  // ورقة A4 أقصر بخمسة ملم من الملصق الطولي. يؤخذ الفرق من المرسل، لا من عنوان من تصله الشحنة.
  let sender-height = if small { line } else if paper == "a4" { 1.5 * line } else { 2 * line }
  // اسم من خمس كلمات يأخذ سطرين صغيرين بدل أن يُقص.
  let name-height = if small { line } else { 1.3 * line }
  let count = (it.recipient, it.reference).filter(value => value != none).len()
  let address-height = (place.height - sender-height - (count + 1) * gap
    - if it.recipient != none { name-height } else { 0mm } - if it.reference != none { line } else { 0mm })
  stack(
    spacing: gap,
    if it.recipient != none { field("المستلم", it.recipient, name-height, size: body-size + 1pt) },
    field("العنوان", it.address, address-height),
    field("المرسل", sender, sender-height, size: body-size - 1pt),
    if it.reference != none { field("الوصل", it.reference, line) },
  )
})

#let destination(it) = grid(
  columns: (1fr, auto), column-gutter: 1mm, align: horizon,
  block(width: 100%, height: 100%, inset: (y: variant(1.5mm, 3mm)), align(horizon, consignee(it))),
  align(center, stack(
    qr(it.qr, variant(18mm, 26mm)),
    if it.phone2 == none { caption("تتبّع الشحنة") }
    else { text(body-size, latin(it.phone2)) },
  )),
)

#let contents(it) = block(
  width: 100%, height: 100%, stroke: (top: 0.25mm),
  align(horizon, {
    let rows = (("البضاعة", it.goods), ("ملاحظة", it.notes)).filter(row => row.last() != none)
    let height = variant(10mm, 16mm) / calc.max(1, rows.len())
    stack(spacing: variant(1.4mm, 2.5mm),
      ..rows.map(row => field(row.first(), row.last(), height)))
  }),
)

#let collection(it) = grid(
  columns: (1fr, 41mm), rows: (100%,), align: horizon,
  stroke: 0.35mm,
  align(center, stack(
    spacing: variant(1.6mm, 2mm),
    text(body-size)[القطع #it.pieces #h(1mm) · #h(1mm) #it.opening],
    if it.handling != none { text(body-size, it.handling) },
  )),
  align(center, stack(
    spacing: variant(1.6mm, 2mm),
    caption(if it.amount == none { "مدفوع مسبقاً" } else { "المطلوب عند التسليم" }),
    if it.amount == none { text(variant(14pt, 17pt), "لا تقبض") }
    else {
      text(if it.amount.len() > 11 { 11pt } else if it.amount.len() > 9 { 13pt } else { variant(15pt, 17pt) })[#latin(it.amount) #text(body-size, "د.ع")]
    },
  )),
)

#let label(it) = {
  let more = it.goods != none or it.notes != none
  grid(
    rows: (
      variant(9mm, 11mm), variant(13mm, 17mm), 1fr,
      if more { variant(12mm, 21mm) } else { 0mm },
      variant(11mm, 16mm), variant(16mm, 27mm),
    ),
    align: horizon,
    header(it),
    route(it),
    destination(it),
    if more { contents(it) },
    collection(it),
    barcode(it, 74mm, variant(8.5mm, 15mm), variant(12pt, 16pt), variant(1.5mm, 2.5mm)),
  )
}
#sheets(paper, labels, label)
