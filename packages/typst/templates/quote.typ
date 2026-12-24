#import "theme.typ": *
#show: page-setup.with("Devis")

#let until = data.at("validUntil", default: none)
#head("Devis", (("Numéro", data.number), ("Établi le", data.issuedOn), ("Valable jusqu’au", until)))
#parties("Proposé à")
#v(22pt)
#block(width: 100%, fill: secondary, radius: 10pt, inset: (x: 18pt, y: 16pt))[
  #text(20pt, weight: 700, tracking: -0.4pt, data.total) \
  #v(2pt)
  #text(fill: soft, "taxes comprises" + if until == none { "." } else { ", offre valable jusqu’au " + until + "." })
]
#lines("Total")

#let terms = data.variables.at("terms", default: none)
#v(30pt)
#block(breakable: false)[
  #grid(columns: (1fr, 210pt), column-gutter: 30pt,
    if terms != none [#label[Conditions] #v(3pt) #text(fill: soft, terms)],
    block(width: 100%, height: 82pt, radius: 10pt, stroke: 0.75pt + rule, inset: 12pt)[
      #label[Bon pour accord] #v(1fr) #text(8pt, fill: faint)[Date et signature]
    ])
]
