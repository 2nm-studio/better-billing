// Couleurs et morceaux communs aux trois gabarits.
#let data = json(bytes(sys.inputs.data))
#let ink = rgb("#141B18")
#let soft = rgb("#4D5A55")
#let faint = rgb("#626F6A")
#let rule = rgb("#E3E8E6")
#let primary = rgb(data.colors.at("primary", default: "#141B18"))
#let secondary = if "secondary" in data.colors { rgb(data.colors.secondary) } else { color.mix((primary, 6%), (white, 94%), space: rgb) }
#let on-primary = { let p = primary.components(); if p.at(0) * 0.299 + p.at(1) * 0.587 + p.at(2) * 0.114 > 59% { ink } else { white } }

#let page-setup(title, body) = {
  set document(title: title + " " + data.number, author: data.issuer.name)
  set page(paper: "a4", margin: (x: 52pt, top: 52pt, bottom: 84pt), footer: context [
    #line(length: 100%, stroke: 0.75pt + rule)
    #v(2pt)
    #set text(7.5pt, fill: faint)
    #data.issuer.legal #h(1fr) #data.number #h(6pt) · #h(6pt) #counter(page).display() / #counter(page).final().first()
  ])
  set text(font: "Inter", size: 9pt, fill: ink)
  set par(leading: 0.55em, spacing: 0.55em)
  body
}

#let label(body) = text(8pt, weight: 500, fill: faint, body)

#let head(title, meta) = grid(columns: (1fr, auto), align: (left + top, right + top),
  [
    #text(26pt, weight: 700, tracking: -0.6pt, title)
    #v(10pt)
    #grid(columns: (96pt, auto), row-gutter: 6pt,
      ..meta.filter(m => m.at(1) != none).map(m => (text(fill: faint, m.at(0)), text(weight: 500, m.at(1)))).flatten())
  ],
  if "logoBytes" in data { image(bytes(data.logoBytes), height: 36pt) })

#let party(title, p) = [
  #label(title) #v(3pt)
  #text(10pt, weight: 600, p.name) \
  #text(fill: soft, p.lines.join(linebreak()))
]

#let parties(to) = {
  v(24pt)
  grid(columns: (1fr, 1fr), column-gutter: 8%, party("De", data.issuer), party(to, data.recipient))
}

#let lines(total) = {
  v(20pt)
  table(columns: (1fr, 34pt, 82pt, 88pt), stroke: none, inset: (x: 0pt, y: 9pt), column-gutter: 0pt,
    align: (left, right, right, right),
    table.header(label[Description], label[Qté], label[Prix unitaire], label[Montant], table.hline(stroke: 1pt + ink)),
    ..data.lines.map(l => (
      [#text(weight: 500, l.label) #if l.note != "" [\ #text(8pt, fill: faint, l.note)]],
      str(l.quantity), l.unit, l.amount, table.hline(stroke: 0.75pt + rule))).flatten())
  v(10pt)
  align(right, block(width: 232pt, breakable: false)[
    #grid(columns: (1fr, auto), row-gutter: 11pt, align: (left, right),
      ..data.totals.map(t => (text(fill: soft, t.at(0)), t.at(1))).flatten())
    #v(5pt)
    #line(length: 100%, stroke: 1pt + ink)
    #v(5pt)
    #grid(columns: (1fr, auto), align: (left + bottom, right + bottom),
      text(11pt, weight: 600, total), text(13pt, weight: 700, data.total))
  ])
}
