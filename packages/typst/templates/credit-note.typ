#import "theme.typ": *
#show: page-setup.with("Avoir")

#let settles = data.at("settles", default: none)
#head("Avoir", (("Numéro", data.number), ("Émis le", data.issuedOn), ("Facture", if settles == none { none } else { settles.number })))
#parties("Adressé à")
#v(22pt)
#label[Motif] \
#text(fill: soft, data.at("reason", default: ""))
#lines("Total")
#if settles != none {
  v(24pt)
  text(fill: soft)[Reste à payer sur la facture #settles.number : #settles.due]
}
