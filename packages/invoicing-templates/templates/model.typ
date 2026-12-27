// Ce que dit chaque document, sans mise en page.
#let data = json(bytes(sys.inputs.data))
#let get(key) = data.at(key, default: none)
#let settles = get("settles")
#let note(label, text) = if text == none or text == "" { () } else { ((label, text),) }

#let model(kind) = {
  let base = (amount: none, lines: none, notes: (), signatures: (), url: none)
  let number = ("Numéro", data.number)
  if kind == "invoice" {
    let open = data.state == "open"
    let shown = if data.state == "paid" {
      (label: "Facture payée", end: ("Payée le", get("paidOn")))
    } else if data.state == "voided" {
      (label: "Facture annulée, rien n’est à payer", end: ("Annulée le", get("voidedOn")))
    } else {
      (label: if get("dueOn") == none { "À payer à réception" } else { "À payer avant le " + data.dueOn }, end: ("Échéance", get("dueOn")))
    }
    base + (title: "Facture", to: "Facturé à", meta: (number, ("Émise le", data.issuedOn), shown.end),
      amount: (shown.label, data.total), lines: if open { "Total à payer" } else { "Total" },
      notes: note("Comment payer", if open { data.variables.at("payment", default: none) }),
      url: if open { get("paymentUrl") })
  } else if kind == "quote" {
    base + (title: "Devis", to: "Proposé à", meta: (number, ("Établi le", data.issuedOn), ("Valable jusqu’au", get("validUntil"))),
      lines: "Total", notes: note("Conditions", data.variables.at("terms", default: none)),
      signatures: ("Bon pour accord, date et signature",))
  } else if kind == "receipt" {
    base + (title: "Reçu", to: "Reçu de", meta: (number, ("Reçu le", data.issuedOn), ("Référence", get("reference"))),
      amount: ("Montant reçu", get("amount")),
      notes: note("Facture réglée", if settles != none { settles.number + " : " + settles.paid + " sur " + settles.total + ", reste " + settles.due })
        + note("Merci pour votre règlement", "Gardez ce reçu : il prouve ce paiement."))
  } else if kind == "refund" {
    base + (title: "Pièce de caisse", to: "Remis à", meta: (number, ("Remis le", data.issuedOn), ("Référence", get("reference"))),
      amount: ("Montant remis", get("amount")), notes: note("Moyen", get("method")) + note("Motif", get("reason")),
      signatures: ("Signature du bénéficiaire", "Signature de la caisse"))
  } else {
    base + (title: if kind == "credit-note" { "Avoir" } else { "Note de débit" }, to: "Adressé à",
      meta: (number, ("Émis le", data.issuedOn), ("Facture", if settles != none { settles.number })),
      lines: "Total",
      notes: note("Motif", get("reason")) + note("Reste à payer sur la facture", if settles != none { settles.due }))
  }
}
