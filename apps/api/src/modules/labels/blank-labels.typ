// لا تفاصيل ولا تعليمات على الملصق، إلا كلمة التدريب: ملصق من نسخة التدريب قد يُلصق على طرد حقيقي.
// التحقق من المتجر يسبق تنزيل الملف.
#import "label-layout.typ": sheets, brand, qr, barcode
#let (isTraining, paper, labels) = json(bytes(sys.inputs.data))
#let small = paper == "square"
#set document(title: if isTraining { "تدريب • ملصقات جاهزة" } else { "ملصقات جاهزة • ذهب إكسبرس" })

#let label(it) = grid(
  columns: (100%,),
  rows: if small { (14mm, 1fr, 26mm) } else { (20mm, 1fr, 40mm) },
  align: center + horizon,
  if isTraining {
    grid(columns: (auto, auto), column-gutter: 4mm, align: horizon,
      brand(if small { 40mm } else { 52mm }),
      box(stroke: 0.3mm, inset: (x: 1.5mm, y: 1.2mm), text(if small { 10pt } else { 12pt })[تدريب]))
  } else { brand(if small { 48mm } else { 59mm }) },
  qr(it.qr, if small { 36mm } else { 56mm }),
  barcode(it, 75mm, if small { 13mm } else { 22mm },
    if small { 20pt } else { 24pt }, if small { 2mm } else { 4mm }),
)
#sheets(paper, labels, label)
