#import "theme.typ": *
#show: page-setup.with("Pièce de caisse")

#head("Pièce de caisse", (("Numéro", data.number), ("Remis le", data.issuedOn), ("Référence", data.at("reference", default: none))))
#parties("Remis à")
#v(26pt)
#line(length: 100%, stroke: 1pt + ink)
#v(12pt)
#label[Montant remis] \
#text(30pt, weight: 700, tracking: -0.9pt, data.at("amount", default: data.total))
#v(12pt)
#line(length: 100%, stroke: 0.75pt + rule)
#v(20pt)
Moyen : #data.at("method", default: "") \
Motif : #data.at("reason", default: "")
#v(40pt)
#block(breakable: false)[
  #grid(columns: (1fr, 1fr), column-gutter: 30pt,
    ..("Signature du bénéficiaire", "Signature de la caisse").map(who => block(width: 100%, height: 90pt, radius: 10pt, stroke: 0.75pt + rule, inset: 12pt)[#label(who)]))
]
