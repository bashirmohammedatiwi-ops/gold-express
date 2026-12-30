// قبل التسجيل يحمل الرمزان الرقم نفسه فقط. المسح لا ينشئ شحنة.
#import "label-layout.typ": sheets, latin, qr, drawing, fit
#let (notice, paper, labels, shop) = json(bytes(sys.inputs.data))
#let small = paper == "square"
#set document(title: "ملصقات جاهزة • ذهب إكسبرس")

#let label(it) = grid(
  rows: (if small { 11mm } else { 15mm }, 1fr, if small { 28mm } else { 44mm }, auto),
  align: horizon,
  block(width: 100%, stroke: (bottom: 0.65mm), inset: (bottom: 3mm))[
    #text(if small { 16pt } else { 19pt })[ذهب إكسبرس]
    #h(1fr)
    #if notice != none { box(stroke: 0.35mm, inset: (x: 2mm, y: 1.4mm), text(11pt, notice)) }
  ],
  grid(
    columns: (auto, 1fr), align: horizon,
    qr(it.qr, if small { 26mm } else { 38mm }),
    stack(
      spacing: if small { 3mm } else { 5mm },
      box(fill: black, inset: (x: 2.8mm, y: 1.8mm), text(12pt, fill: white, "ملصق جاهز")),
      fit(shop, if small { 55mm } else { 38mm }, if small { 12mm } else { 24mm }, 14pt),
      text(10pt, weight: "regular", "طرد واحد لكل ملصق"),
    ),
  ),
  block(width: 100%, stroke: (top: 0.25mm), inset: (top: if small { 3mm } else { 5mm }),
    align(center, stack(
      spacing: if small { 2mm } else { 3.5mm },
      drawing(it.barcode, width: 75mm, height: if small { 12mm } else { 24mm }, fit: "stretch"),
      text(if small { 17pt } else { 22pt }, tracking: 0.85mm, latin(it.number)),
    )),
  ),
  block(width: 100%, stroke: (top: 0.3mm), inset: (top: 2.5mm), align(center, stack(
    spacing: 2mm,
    text(if small { 10.5pt } else { 12pt }, "من «إنشاء شحنة» اختر «ملصق جاهز»"),
    text(if small { 9.5pt } else { 11pt }, weight: "regular", "امسح أحد الرمزين وسجّل الشحنة قبل تسليم الطرد."),
  ))),
)
#sheets(paper, labels, label)
