// ملصق قبل تسجيل الشحنة. لا يحمل رابط تتبع أو مبلغاً أو بيانات مستلم.
#let (notice, paper, labels, shop) = json(bytes(sys.inputs.data))
#let on-a4 = paper == "a4"
#set document(title: "ملصقات جاهزة • ذهب إكسبرس")
#set page(width: 100mm, height: 150mm, margin: 4mm) if not on-a4
#set page(paper: "a4", margin: 0mm) if on-a4
#set text(font: "IBM Plex Sans Arabic", lang: "ar", dir: rtl, weight: "bold", size: 12pt)
#set par(leading: 0.5em)
#let label(it) = block(width:100%, height:135mm, inset: 3mm, radius: 2mm, stroke: 0.6pt)[
  #align(center)[
    #text(size:18pt)[ذهب إكسبرس]
    #v(1mm)
    #text(size:11pt)[ملصق جاهز · طرد واحد]
    #v(2mm)
    #if notice != none {text(size:14pt, notice)}
    #v(2mm)
    #image(bytes(it.barcode), format:"svg",width:76mm, height:22mm,fit:"stretch")
    #v(2mm)
    #text(dir:ltr, size:21pt, it.number)
    #v(1mm)
    #text(size:12pt, if shop.clusters().len() > 32 {shop.clusters().slice(0,32).join("") + "…"} else {shop})
  ]
  #v(3mm)
  #line(length:100%,stroke:0.5pt)
  #text(size:11pt)[قبل تسليم الطرد للمندوب]
  #v(1mm)
  #text(size:10pt,weight:"regular")[من «إنشاء شحنة» اختر «ملصق جاهز». امسح الباركود، وسجّل البيانات وتحقّق أن الرقم على الطرد يطابق رقم الشحنة.]
  #v(3mm)
  #align(center)[#text(size:10pt)[لا تستعمل الملصق لأكثر من طرد]]
]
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
