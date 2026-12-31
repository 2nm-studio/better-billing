// Citrine : une lettre. En-tête centré, titres à empattements, filets fins, ocre.
#import "model.typ": data, model
#let ink = rgb("#1F1A10")
#let primary = rgb(data.colors.at("primary", default: "#7A5200"))
#let serif = "Libertinus Serif"
#let rule = line(length: 100%, stroke: 0.6pt + primary)

#let render(kind) = {
  let m = model(kind)
  set document(title: m.title + " " + data.number, author: data.issuer.name)
  set page(paper: "a4", margin: (x: 62pt, top: 48pt, bottom: 70pt),
    footer: align(center, text(7.5pt)[#data.issuer.legal · #data.number · #context counter(page).display("1 / 1", both: true)]))
  set text(font: "Inter", size: 9pt, fill: ink)
  align(center)[
    #if "logoBytes" in data [#image(bytes(data.logoBytes), height: 34pt) #v(4pt)]
    #text(font: serif, 13pt, data.issuer.name) \
    #text(8pt, data.issuer.lines.join(" · "))
    #v(8pt) #rule #v(14pt)
    #text(font: serif, 30pt, fill: primary, style: "italic", m.title) \
    #v(2pt) #text(8.5pt, m.meta.filter(r => r.at(1) != none).map(r => r.at(0) + " " + r.at(1)).join("   ·   "))
  ]
  v(22pt)
  text(font: serif, 10pt, style: "italic", m.to)
  linebreak()
  text(11pt, weight: 600, data.recipient.name)
  linebreak()
  data.recipient.lines.join(linebreak())
  if m.amount != none {
    v(18pt)
    align(center)[#text(font: serif, 11pt, style: "italic", m.amount.at(0)) \ #text(font: serif, 28pt, fill: primary, m.amount.at(1))]
  }
  if m.lines != none {
    v(18pt)
    table(columns: (1fr, 34pt, 82pt, 88pt), stroke: none, inset: (x: 0pt, y: 8pt), align: (left, right, right, right),
      table.header(..("Description", "Qté", "Prix unitaire", "Montant").map(h => text(font: serif, style: "italic", fill: primary, h)), table.hline(stroke: 0.6pt + primary)),
      ..data.lines.map(l => ([#l.label #if l.note != "" [\ #text(7.5pt, l.note)]], str(l.quantity), l.unit, l.amount, table.hline(stroke: 0.4pt + primary.lighten(60%)))).flatten())
    align(right, block(width: 240pt, breakable: false)[
      #grid(columns: (1fr, auto), row-gutter: 9pt, align: (left, right), ..data.totals.flatten())
      #v(3pt) #rule #v(3pt)
      #grid(columns: (1fr, auto), align: (left, right), text(font: serif, 14pt, m.lines), text(font: serif, 17pt, fill: primary, data.total))
    ])
  }
  for n in m.notes {
    v(14pt)
    block(breakable: false, width: 340pt)[#text(font: serif, style: "italic", fill: primary, n.at(0)) \ #n.at(1)]
  }
  if m.url != none { v(12pt); link(m.url, text(fill: primary, weight: 600, "Payer en ligne : " + m.url)) }
  if m.signatures.len() > 0 {
    v(56pt)
    grid(columns: (1fr, 1fr), column-gutter: 40pt, ..m.signatures.map(w => [#rule #text(8pt, w)]))
  }
}
