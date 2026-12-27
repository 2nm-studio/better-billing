// Onyx : une grille. Colonne d'identité à gauche, contenu à droite, grandes graisses.
#import "model.typ": data, model
#let ink = rgb("#0E0F11")
#let primary = rgb(data.colors.at("primary", default: "#0E0F11"))
#let on-primary = { let p = primary.components(); if p.at(0) * 0.299 + p.at(1) * 0.587 + p.at(2) * 0.114 > 59% { ink } else { white } }
#let cap(body) = text(7.5pt, weight: 700, body)

#let render(kind) = {
  let m = model(kind)
  set document(title: m.title + " " + data.number, author: data.issuer.name)
  set page(paper: "a4", margin: (x: 36pt, top: 36pt, bottom: 60pt),
    footer: text(7.5pt)[#data.issuer.legal #h(1fr) #data.number · #context counter(page).display("1 / 1", both: true)])
  set text(font: "Inter", size: 9pt, fill: ink)
  block(width: 100%, stroke: (bottom: 3pt + primary), inset: (bottom: 12pt), grid(columns: (1fr, auto), align: (left + bottom, right + bottom),
    text(36pt, weight: 700, tracking: -1.2pt, m.title),
    if "logoBytes" in data { image(bytes(data.logoBytes), height: 34pt) }))
  v(16pt)
  let side = {
    for r in m.meta.filter(r => r.at(1) != none) { cap(r.at(0)); linebreak(); r.at(1); v(8pt) }
    for (title, p) in (("De", data.issuer), (m.to, data.recipient)) {
      v(8pt); cap(title); linebreak(); text(weight: 700, p.name); linebreak(); p.lines.join(linebreak())
    }
  }
  let main = {
    if m.amount != none {
      block(width: 100%, fill: primary, inset: 14pt)[#set text(fill: on-primary); #cap(m.amount.at(0)) \ #text(24pt, weight: 700, m.amount.at(1))]
    }
    if m.lines != none {
      table(columns: (1fr, 24pt, 64pt, 72pt), stroke: (x, y) => (bottom: 0.5pt + ink.lighten(70%)), inset: (x: 2pt, y: 7pt), align: (left, right, right, right),
        table.header(cap[Description], cap[Qté], cap[Prix unitaire], cap[Montant]),
        ..data.lines.map(l => ([#text(weight: 600, l.label) #if l.note != "" [\ #text(7.5pt, l.note)]], str(l.quantity), l.unit, l.amount)).flatten())
      block(width: 100%, breakable: false)[
        #grid(columns: (1fr, auto), row-gutter: 8pt, inset: (x: 2pt), align: (left, right), ..data.totals.flatten())
        #v(6pt)
        #block(width: 100%, stroke: 2pt + primary, inset: 10pt, grid(columns: (1fr, auto), text(12pt, weight: 700, m.lines), text(14pt, weight: 700, data.total)))
      ]
    }
    for n in m.notes { block(breakable: false, above: 14pt)[#cap(n.at(0)) \ #n.at(1)] }
    if m.url != none { block(above: 14pt, link(m.url, text(weight: 700, "Payer en ligne : " + m.url))) }
    for w in m.signatures { block(breakable: false, above: 14pt, width: 100%, height: 70pt, stroke: 1pt + ink, inset: 8pt, cap(w)) }
  }
  grid(columns: (118pt, 1fr), column-gutter: 22pt, side, main)
}
