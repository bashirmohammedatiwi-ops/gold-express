// ورقة تفعيل حساب التاجر، يوقّعها في الفرع. البيانات من activation-paper.ts
#let it = json(bytes(sys.inputs.data))
#let muted = rgb("#5a5e78")

#set document(title: "تفعيل حساب التاجر")
#set page(paper: "a5", margin: 14mm)
#set text(font: "IBM Plex Sans Arabic", size: 10.5pt, lang: "ar", dir: rtl, fill: rgb("#12163a"))

#let blank(name) = [#name #box(width: 1fr, repeat(text(fill: muted, ".")))]

#grid(
  columns: (1fr, auto),
  align: (start + horizon, end + horizon),
  text(17pt, weight: "bold")[تفعيل حساب التاجر],
  text(13pt, weight: "bold", fill: rgb("#1f2e9e"))[ذهب اكسبرس],
)
#std.line(length: 100%, stroke: 1.2pt + rgb("#c9962b"))
#for (label, value) in it.about {
  block(above: 8pt, below: 8pt)[#text(fill: muted, label): #text(weight: "bold", value)]
}
#block(above: 16pt, for line in it.terms { block(above: 8pt, below: 8pt, line) })
#block(above: 26pt, grid(
  columns: (1fr, 1fr),
  column-gutter: 8mm,
  row-gutter: 14mm,
  blank("الاسم في الهوية"), blank("رقم الهوية"),
  blank("توقيعه"), blank("التاريخ"),
  blank("موظف الفرع"), blank("توقيعه"),
))
