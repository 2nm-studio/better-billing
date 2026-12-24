#import "theme.typ": *
#show: page-setup.with("Facture")

#let state = data.state
#let due = data.at("dueOn", default: none)
#let url = if state == "open" { data.at("paymentUrl", default: none) }
#let shown = if state == "paid" {
  (title: "Facture payée", detail: data.total + " réglés le " + data.at("paidOn", default: ""), meta: ("Payée le", data.at("paidOn", default: none)))
} else if state == "voided" {
  (title: "Facture annulée", detail: "Annulée le " + data.at("voidedOn", default: "") + ". Rien n’est à payer.", meta: ("Annulée le", data.at("voidedOn", default: none)))
} else {
  (title: data.total + " à payer", detail: if due == none { "à réception" } else { "avant le " + due }, meta: ("Échéance", due))
}

#head("Facture", (("Numéro", data.number), ("Émise le", data.issuedOn), shown.meta))
#parties("Facturé à")
#v(22pt)
#block(width: 100%, fill: secondary, radius: 10pt, inset: (x: 18pt, y: 16pt))[
  #grid(columns: (1fr, auto), align: (left + horizon, right + horizon),
    [#text(20pt, weight: 700, tracking: -0.4pt, shown.title) \ #v(2pt) #text(fill: soft, shown.detail)],
    if url != none { link(url, box(fill: primary, radius: 7pt, inset: (x: 18pt, y: 10pt), text(10pt, weight: 600, fill: on-primary)[Payer en ligne])) })
]
#lines(if state == "open" { "Total à payer" } else { "Total" })

#let payment = data.variables.at("payment", default: none)
#if state == "open" and (payment != none or url != none) {
  v(30pt)
  block(breakable: false, width: 290pt)[
    #label[Comment payer] \
    #if payment != none { text(fill: soft, payment) } \
    #if url != none { link(url, text(fill: soft, url)) }
  ]
}
