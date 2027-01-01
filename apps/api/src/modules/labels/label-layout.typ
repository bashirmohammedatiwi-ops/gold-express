// خطا القص يعبران ورقة A4 كلها ولو كان عليها ملصق واحد، فيُقص ويبقى الباقي ورقاً أبيض.
#let cuts = {
  let cut = (paint: luma(60%), thickness: 0.2mm, dash: "dashed")
  place(top + left, dx: 105mm, line(angle: 90deg, length: 297mm, stroke: cut))
  place(top + left, dy: 148.5mm, line(length: 210mm, stroke: cut))
}

// الهوامش والمقاسات نفسها للدفعة الجاهزة وللشحنة بعد تسجيلها.
#let sheets(paper, labels, draw) = {
  let on-a4 = paper == "a4"
  set page(width: 100mm, height: if paper == "square" { 100mm } else { 150mm }, margin: 4mm) if not on-a4
  set page(paper: "a4", margin: 0mm, background: cuts) if on-a4
  set text(font: "IBM Plex Sans Arabic", lang: "ar", dir: rtl, weight: "bold", size: 11pt)
  set par(leading: 0.45em)
  // الهامش داخل كل ملصق لا حول الورقة، فما لا تطبعه طابعة البيت عند الحافة أبيض أصلاً.
  let page-of(some) = if on-a4 {
    grid(columns: (105mm, 105mm), rows: 148.5mm, inset: 6mm, ..some.map(draw))
  } else { draw(some.first()) }
  for (index, some) in labels.chunks(if on-a4 { 4 } else { 1 }).enumerate() {
    if index > 0 { pagebreak() }
    page-of(some)
  }
}
#let latin(value) = box(text(dir: ltr, value))
#let drawing(svg, ..size) = image(bytes(svg), format: "svg", ..size)
// فراغ أبيض من كل جانب لا يقل عن أربع وحدات حتى لرمز الرقم القصير (21×21).
#let qr(svg, side) = box(inset: side / 5, fill: white, drawing(svg, width: side, height: side))

// لا يزاحم النص الطويل رقم الطرد أو رموزه. يصغر أولاً إلى أصغر خط في الملصق المربّع، فنهاية العنوان هي
// ما يوصل المندوب إلى الباب، ثم يُقص. تُقاس الأحرف بعد وصلها في الخط نفسه.
#let fit(value, width, height, size) = context {
  let smallest = calc.min(size - 2pt, 8pt)
  let render(s, of: smallest) = text(of, s)
  // قد يبقى اسم المتجر أو رقم الوصل كلمة واحدة أعرض من العمود.
  let fits(s, ..of) = {
    measure(render(s, ..of), width: width).height <= height and s.split().all(word =>
      measure(render(word, ..of)).width <= width)
  }
  let of = size
  while of >= smallest {
    if fits(value, of: of) { return render(value, of: of) }
    of -= 1pt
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
