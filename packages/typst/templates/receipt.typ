#import "theme.typ": *
#show: page-setup.with("Reçu")

#head("Reçu", (("Numéro", data.number), ("Reçu le", data.issuedOn), ("Référence", data.at("reference", default: none))))
#parties("Reçu de")
#v(26pt)
#line(length: 100%, stroke: 1pt + ink)
#v(12pt)
#label[Montant reçu] \
#text(30pt, weight: 700, tracking: -0.9pt, data.at("amount", default: data.total))
#v(12pt)
#line(length: 100%, stroke: 0.75pt + rule)

#let settles = data.at("settles", default: none)
#if settles != none {
  v(24pt)
  text(11pt, weight: 600)[Facture réglée]
  table(columns: (1fr, auto), stroke: none, inset: (x: 0pt, y: 9pt), align: (left, right),
    ..(("Facture", settles.number), ("Montant de la facture", settles.total), ("Réglé par ce reçu", settles.paid), ("Reste à payer", settles.due))
      .map(r => (text(fill: soft, r.at(0)), text(weight: 500, r.at(1)), table.hline(stroke: 0.75pt + rule))).flatten())
}
#v(20pt)
#block(width: 300pt, text(fill: soft)[Merci pour votre règlement. Gardez ce reçu : il prouve le paiement ci-dessus.])
