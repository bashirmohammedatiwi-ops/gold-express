// ملصق الشحنة 100×150 ملم: واحد في كل صفحة، أو أربعة على ورقة A4 تُقص. البيانات من print-labels.ts
#let (notice, paper, labels) = json(bytes(sys.inputs.data))
#let on-a4 = paper == "a4"

#set document(title: "ملصقات")
#set page(width: 100mm, height: 150mm, margin: 4mm) if not on-a4
#set page(paper: "a4", margin: 0mm) if on-a4
#set text(font: "IBM Plex Sans Arabic", lang: "ar", dir: rtl, weight: "bold", size: 11pt)
#set par(leading: 0.5em)

#let ltr(value) = box(text(dir: std.ltr, value))
#let drawing(svg, ..size) = image(bytes(svg), format: "svg", ..size)
#let fact(name, value) = {
  block(above: 3.2mm, below: 1.4mm, text(9pt, weight: "regular", name))
  block(above: 0mm, below: 0mm, text(13pt, value))
}

/// النص كله إذا وسعه المكان، وإلا ما يسعه منه وبعده نقاط
#let fitting(name, value, width, height) = {
  let fits(text) = measure(fact(name, text), width: width).height <= height
  if fits(value) { return fact(name, value) }
  let letters = value.clusters()
  let (low, high) = (0, letters.len())
  while high - low > 1 {
    let middle = calc.quo(low + high, 2)
    if fits(letters.slice(0, middle).join() + "…") { low = middle } else { high = middle }
  }
  if low > 0 { fact(name, letters.slice(0, low).join() + "…") }
}

#let label(it) = grid(
  rows: (auto, auto, auto, auto, 1fr, auto),
  row-gutter: 3mm,
  if notice != none {
    block(width: 100%, stroke: 0.6mm, inset: 2mm, align(center, text(20pt, notice)))
  },
  block(width: 100%, stroke: (bottom: 0.6mm), inset: (bottom: 3mm), grid(
    columns: (auto, 1fr, auto),
    column-gutter: 4mm,
    align: horizon,
    text(38pt, ltr(it.code)),
    stack(spacing: 2.5mm, text(16pt, it.governorate), text(14pt, it.area)),
    // من يفرز يعرف أن للطلب بقية
    if it.parcel != none { box(stroke: 0.6mm, inset: 2mm, text(14pt, it.parcel)) },
  )),
  align(center, stack(
    spacing: 2mm,
    drawing(it.barcode, width: 84mm, height: 18mm, fit: "stretch"),
    text(15pt, tracking: 1mm, ltr(it.number)),
  )),
  // ذيل العين في «د.ع» أنزل من الأرقام
  block(width: 100%, fill: black, inset: (x: 2.5mm, top: 2mm, bottom: 3.2mm), align(center, text(22pt, fill: white, it.amount))),
  block(height: 100%, clip: true, grid(
    columns: (1fr, 28mm),
    column-gutter: 3mm,
    layout(place => {
      let known = {
        fact("إلى", [#it.recipient])
        fitting("العنوان", it.address, place.width, 30mm)
        fact("من", it.from)
      }
      known
      let left = place.height - measure(known, width: place.width).height - 4mm
      // ما يفعله المندوب عند الباب قبل ما في الطرد، إذا ضاق المكان عنهما
      let last = {
        if it.notes != none { fitting("ملاحظة", it.notes, place.width, left) }
      }
      last
      if it.goods != none {
        fitting("البضاعة", it.goods, place.width, left - measure(last, width: place.width).height)
      }
    }),
    stack(
      spacing: 2mm,
      drawing(it.qr, width: 28mm),
      if it.phone2 != none { align(center, text(9pt, weight: "regular", "هاتف ثانٍ")) },
      if it.phone2 != none { align(center, text(12pt, ltr(it.phone2))) },
    ),
  )),
  block(width: 100%, stroke: (top: 0.3mm), inset: (top: 2mm), text(if it.handling == none { 10pt } else { 9pt })[
    ذهب اكسبرس #h(1fr) #if it.handling != none [#strong(it.handling) #h(1fr)] القطع: #it.pieces #h(1fr) #it.opening
  ]),
)

#if on-a4 {
  // خط القص وحده بين الملصقات، والهامش داخل كل ملصق فلا تأكله طابعة البيت
  let cut = (paint: luma(60%), thickness: 0.2mm, dash: "dashed")
  for (index, four) in labels.chunks(4).enumerate() {
    if index > 0 { pagebreak() }
    grid(
      columns: (105mm, 105mm),
      rows: (148.5mm, 148.5mm),
      inset: 6mm,
      stroke: (x, y) => (
        left: if x > 0 { cut },
        top: if y > 0 { cut },
      ),
      ..four.map(label),
    )
  }
} else {
  for (index, it) in labels.enumerate() {
    if index > 0 { pagebreak() }
    label(it)
  }
}
