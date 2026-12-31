// الهوامش والمقاسات نفسها للدفعة الجاهزة وللشحنة بعد تسجيلها.
#let sheets(paper, labels, draw) = {
  set page(width: 100mm, height: if paper == "square" { 100mm } else { 150mm }, margin: 4mm)
  set text(font: "IBM Plex Sans Arabic", lang: "ar", dir: rtl, weight: "bold", size: 11pt)
  set par(leading: 0.45em)
  for (index, it) in labels.enumerate() {
    if index > 0 { pagebreak() }
    draw(it)
  }
}
#let latin(value) = box(text(dir: ltr, value))
#let drawing(svg, ..size) = image(bytes(svg), format: "svg", ..size)
// فراغ أبيض من كل جانب لا يقل عن أربع وحدات حتى لرمز الرقم القصير (21×21).
#let qr(svg, side) = box(inset: side / 5, fill: white, drawing(svg, width: side, height: side))

// لا يزاحم النص الطويل رقم الطرد أو رموزه. يصغر نقطتين أولاً، فنهاية العنوان هي ما يوصل المندوب إلى
// الباب، ثم يُقص. تُقاس الأحرف بعد وصلها في الخط نفسه.
#let fit(value, width, height, size) = context {
  let render(s, of: size - 2pt) = text(of, s)
  // قد يبقى اسم المتجر أو رقم الوصل كلمة واحدة أعرض من العمود.
  let fits(s, ..of) = {
    measure(render(s, ..of), width: width).height <= height and s.split().all(word =>
      measure(render(word, ..of)).width <= width)
  }
  for of in (size, size - 1pt, size - 2pt) {
    if fits(value, of: of) { return render(value, of: of) }
  }
  let letters = value.clusters()
  let (low, high) = (0, letters.len())
  while high - low > 1 {
    let middle = calc.quo(low + high, 2)
    if fits(letters.slice(0, middle).join() + "…") { low = middle } else { high = middle }
  }
  render(letters.slice(0, low).join() + "…")
}

// نسخة شعار الشركة نفسها بلون واحد للطابعة الحرارية.
#let mark = read("wordmark.svg").replace("#12163A", "#000000").replace("#F2B01E", "#000000")
#let brand(width) = drawing(mark, width: width)

#let barcode(it, width, height, size, gap) = align(center, stack(
  spacing: gap,
  drawing(it.barcode, width: width, height: height, fit: "stretch"),
  text(size, tracking: if it.number.len() > 12 { 0.25mm } else { 0.75mm }, latin(it.number)),
))
