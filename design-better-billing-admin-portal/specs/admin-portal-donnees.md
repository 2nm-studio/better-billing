# Admin Portal — annexe des données

Annexe de [admin-portal.md](./admin-portal.md). Pour chaque lecture et chaque action du portail : **les champs envoyés et reçus**, tirés des contrats de Better Billing 0.5.0.

- `?` : facultatif. `| null` : peut être vide. `[]` : liste.
- Les champs terminés par `Minor` sont des montants entiers dans la plus petite unité de la devise ; `rateBp` est un taux en points de base (1925 = 19,25 %).
- `{ type, id }` est une référence : son nom vient de l'annuaire.
- Un champ, un état ou une action absent d'ici n'existe pas : le design ne l'invente pas.
- `idempotencyKey`, `operationKey`, `paymentReference` et `dueKey` sont techniques : jamais saisis ni montrés.

## Annuaire et marque (existent) ; disposition (à créer)

```text
Type de référence : { type: string, kind: "user" | "organization", label?: texte par langue }
Fiche             : { name: string, email?, phone?, address?, taxId? (organisation), imageUrl? }
Recherche         : entrée { type, query?, cursor?, limit } ; sortie { items: (référence + Fiche)[], nextCursor? }
Marque            : { name: string, logo?, primary?, secondary (calculée si absente) }
Disposition       : { name, languages: string[], fallbackLocale }
```

## Lectures qui manquent encore (à créer, mêmes formes que l'existant)

| Besoin                            | Forme                                                                                                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Liste des plans, privés compris   | des plans, comme la sortie de `subscriptions.createPlan`                                                                                                     |
| Liste des offres                  | des offres, comme la sortie de `subscriptions.getOffer`                                                                                                      |
| Liste des liens de paiement       | `id`, `payer`, `target`, `amountMinor`, `currency`, `partial`, `createdAt`, `expiresAt`, `cancelledAt`, `returnUrl`                                          |
| Clients ayant une activité        | des références, complétées par l'annuaire                                                                                                                    |
| Vue d'ensemble                    | paiements à vérifier (nombre), sommes dues et en retard par devise, abonnements à renouveler ou impayés (nombre), messages de prestataires en échec (nombre) |
| Champs de démarrage d'un workflow | pour chacun : nom, type, obligatoire ou non                                                                                                                  |

## Lectures et actions existantes

### Catalogue

#### Créer un produit (`catalog.createProduct`, action)

```text
entrée : {
  key: string
  kind: "good" | "service"
  name: string
}
sortie : {
  features: ({
    key: string
    type: "boolean" | "capacity" | "consumable" | "value"
    unit: string | null
    name: Record<langue, string>   (à créer)
  })[]
  id: string
  key: string
  kind: "good" | "service"
  name: string
  status: "draft" | "published" | "archived"
}
```

#### Modifier un produit (`catalog.updateProduct`, action)

```text
entrée : {
  key: string
  name: string
}
sortie : même forme que la sortie de `catalog.createProduct`
```

#### Ajouter une fonctionnalité (`catalog.addFeature`, action)

```text
entrée : {
  key: string
  productKey: string
  type: "boolean" | "capacity" | "consumable" | "value"
  unit?: string
  name: Record<langue, string>   (à créer ; la langue de repli est obligatoire)
}
sortie : même forme que la sortie de `catalog.createProduct`
```

#### Publier un produit (`catalog.publishProduct`, action)

```text
entrée : {
  key: string
}
sortie : même forme que la sortie de `catalog.createProduct`
```

#### Archiver un produit (`catalog.archiveProduct`, action)

```text
entrée : {
  key: string
}
sortie : même forme que la sortie de `catalog.createProduct`
```

#### Lire un produit (`catalog.getProduct`, lecture)

```text
entrée : {
  key: string
}
sortie : {
    features: ({
      key: string
      type: "boolean" | "capacity" | "consumable" | "value"
      unit: string | null
      name: Record<langue, string>   (à créer)
    })[]
    id: string
    key: string
    kind: "good" | "service"
    name: string
    status: "draft" | "published" | "archived"
  } | null
```

#### Lister les produits (`catalog.listProducts`, lecture)

```text
entrée : {
  limit?: integer
  offset?: integer
  sortBy?: "createdAt" | "key" | "name"
  sortDirection?: "asc" | "desc"
  kind?: "good" | "service"
  status?: "draft" | "published" | "archived"
}
sortie : {
  limit: number
  offset: number
  rows: ({
    features: ({
      key: string
      type: "boolean" | "capacity" | "consumable" | "value"
      unit: string | null
      name: Record<langue, string>   (à créer)
    })[]
    id: string
    key: string
    kind: "good" | "service"
    name: string
    status: "draft" | "published" | "archived"
  })[]
  total: number
}
```

### Plans, offres et abonnements

`includes` associe **la clé d'une fonctionnalité du catalogue** à ce que le plan accorde : c'est là que vivent les quantités.

#### Essai gratuit (à créer)

Champ facultatif de `subscriptions.createPlan` et `publishPlanVersion`, renvoyé avec la version :

```text
trial?: {
  every: { count: integer, unit: "day" | "week" | "month" }
  atEnd: "charge" | "end"
  overrides?: Record<clé produit, Record<clé fonctionnalité, { value: boolean | integer | string }>>
}
```
`overrides` ne contient que les différences. `value: false` retire la fonctionnalité pendant l'essai. Une souscription en essai a une période de genre `trial`, au montant 0.

#### Plan de repli (à créer)

Champ facultatif de `subscriptions.createPlan` et `publishPlanVersion`, renvoyé avec la version :

```text
fallbackPlanId?: string   (un plan au prix 0, même monnaie ; absent : l'abonnement expire)
```

#### Créer un plan (`subscriptions.createPlan`, action)

```text
entrée : {
  every: {
    count: integer
    unit: "day" | "week" | "month" | "year"
  }
  price: {
    amountMinor: integer
    currency: string
  }
  products: ({
    includes?: Record<string, {
      allocation?: "per-seat" | "per-seat-pooled" | "per-customer"
      beyond?: {
        amountMinor: integer
        currency: string
      }
      reset?: "day" | "week" | "month" | "year"
      value: boolean | integer | string
    }>
    key: string
  })[]
  name: string
  per?: "seat"
  seats?: {
    assignment?: "manual" | "automatic"
    reassignment?: "free" | "period-end"
  }
  visibility: "public" | "private"
}
sortie : {
  every: {
    count: integer
    unit: "day" | "week" | "month" | "year"
  }
  existingSubscribers: "keep" | "move-at-renewal"
  name: string
  number: number
  per: "seat" | null
  planId: string
  planStatus: "active" | "archived"
  planVersionId: string
  price: {
    amountMinor: integer
    currency: string
  }
  products: ({
    includes: Record<string, {
      allocation: "per-seat" | "per-seat-pooled" | "per-customer"
      beyond: {
          amountMinor: integer
          currency: string
        } | null
      reset: "day" | "week" | "month" | "year" | null
      type: "boolean" | "capacity" | "consumable" | "value"
      value: boolean | integer | string
    }>
    key: string
  })[]
  seats: {
      assignment: "manual" | "automatic"
      reassignment: "free" | "period-end"
    } | null
  visibility: "public" | "private"
}
```

#### Publier une version de plan (`subscriptions.publishPlanVersion`, action)

```text
entrée : {
  every: {
    count: integer
    unit: "day" | "week" | "month" | "year"
  }
  price: {
    amountMinor: integer
    currency: string
  }
  products: ({
    includes?: Record<string, {
      allocation?: "per-seat" | "per-seat-pooled" | "per-customer"
      beyond?: {
        amountMinor: integer
        currency: string
      }
      reset?: "day" | "week" | "month" | "year"
      value: boolean | integer | string
    }>
    key: string
  })[]
  existingSubscribers?: "keep" | "move-at-renewal"
  planId: string
}
sortie : même forme que la sortie de `subscriptions.createPlan`
```

#### Archiver un plan (`subscriptions.archivePlan`, action)

```text
entrée : {
  planId: string
}
sortie : même forme que la sortie de `subscriptions.createPlan`
```

#### Lire une version de plan (`subscriptions.getPlanVersion`, lecture)

```text
entrée : {
  planVersionId: string
}
sortie : {
    every: {
      count: integer
      unit: "day" | "week" | "month" | "year"
    }
    existingSubscribers: "keep" | "move-at-renewal"
    name: string
    number: number
    per: "seat" | null
    planId: string
    planStatus: "active" | "archived"
    planVersionId: string
    price: {
      amountMinor: integer
      currency: string
    }
    products: ({
      includes: Record<string, {
        allocation: "per-seat" | "per-seat-pooled" | "per-customer"
        beyond: {
            amountMinor: integer
            currency: string
          } | null
        reset: "day" | "week" | "month" | "year" | null
        type: "boolean" | "capacity" | "consumable" | "value"
        value: boolean | integer | string
      }>
      key: string
    })[]
    seats: {
        assignment: "manual" | "automatic"
        reassignment: "free" | "period-end"
      } | null
    visibility: "public" | "private"
  } | null
```

#### Souscrire (`subscriptions.subscribe`, action)

```text
entrée : {
  planVersionId: string
  quantity?: integer
  subscriber: {
    id: string
    type: string
  }
}
sortie : {
  period: {
    amount: {
      amountMinor: integer
      currency: string
    }
    creditMinor: number
    endsAt: string | null
    id: string
    kind: "first" | "renewal" | "seats" | "change" | "overage"
    paymentReference: string | null
    quantity: number
    startsAt: string | null
    status: "due" | "paid" | "void"
    subscriptionId: string
  }
  subscription: {
    cancelledAt: string | null
    duePeriod: {
        amount: {
          amountMinor: integer
          currency: string
        }
        creditMinor: number
        endsAt: string | null
        id: string
        kind: "first" | "renewal" | "seats" | "change" | "overage"
        paymentReference: string | null
        quantity: number
        startsAt: string | null
        status: "due" | "paid" | "void"
        subscriptionId: string
      } | null
    id: string
    nextQuantity: number | null
    overagesDue: ({
      amount: {
        amountMinor: integer
        currency: string
      }
      creditMinor: number
      endsAt: string | null
      id: string
      kind: "first" | "renewal" | "seats" | "change" | "overage"
      paymentReference: string | null
      quantity: number
      startsAt: string | null
      status: "due" | "paid" | "void"
      subscriptionId: string
    })[]
    paidUntil: string | null
    planVersionId: string
    quantity: number
    status: "pending" | "active" | "expired"
    subscriber: {
      id: string
      type: string
    }
  }
}
```

#### Lire une souscription (`subscriptions.get`, lecture)

```text
entrée : {
  subscriptionId: string
}
sortie : {
    cancelledAt: string | null
    duePeriod: {
        amount: {
          amountMinor: integer
          currency: string
        }
        creditMinor: number
        endsAt: string | null
        id: string
        kind: "first" | "renewal" | "seats" | "change" | "overage"
        paymentReference: string | null
        quantity: number
        startsAt: string | null
        status: "due" | "paid" | "void"
        subscriptionId: string
      } | null
    id: string
    nextQuantity: number | null
    overagesDue: ({
      amount: {
        amountMinor: integer
        currency: string
      }
      creditMinor: number
      endsAt: string | null
      id: string
      kind: "first" | "renewal" | "seats" | "change" | "overage"
      paymentReference: string | null
      quantity: number
      startsAt: string | null
      status: "due" | "paid" | "void"
      subscriptionId: string
    })[]
    paidUntil: string | null
    planVersionId: string
    quantity: number
    status: "pending" | "active" | "expired"
    subscriber: {
      id: string
      type: string
    }
  } | null
```

#### Lister les souscriptions (`subscriptions.list`, lecture)

```text
entrée : {
  limit?: integer
  offset?: integer
  paidBefore?: date-time
  subscriber?: {
    id: string
    type: string
  }
}
sortie : {
  limit: number
  offset: number
  rows: ({
    cancelledAt: string | null
    duePeriod: {
        amount: {
          amountMinor: integer
          currency: string
        }
        creditMinor: number
        endsAt: string | null
        id: string
        kind: "first" | "renewal" | "seats" | "change" | "overage"
        paymentReference: string | null
        quantity: number
        startsAt: string | null
        status: "due" | "paid" | "void"
        subscriptionId: string
      } | null
    id: string
    nextQuantity: number | null
    overagesDue: ({
      amount: {
        amountMinor: integer
        currency: string
      }
      creditMinor: number
      endsAt: string | null
      id: string
      kind: "first" | "renewal" | "seats" | "change" | "overage"
      paymentReference: string | null
      quantity: number
      startsAt: string | null
      status: "due" | "paid" | "void"
      subscriptionId: string
    })[]
    paidUntil: string | null
    planVersionId: string
    quantity: number
    status: "pending" | "active" | "expired"
    subscriber: {
      id: string
      type: string
    }
  })[]
  total: number
}
```

#### Renouveler (`subscriptions.renew`, action)

```text
entrée : {
  subscriptionId: string
}
sortie : {
  amount: {
    amountMinor: integer
    currency: string
  }
  creditMinor: number
  endsAt: string | null
  id: string
  kind: "first" | "renewal" | "seats" | "change" | "overage"
  paymentReference: string | null
  quantity: number
  startsAt: string | null
  status: "due" | "paid" | "void"
  subscriptionId: string
}
```

#### Résilier (`subscriptions.cancel`, action)

```text
entrée : {
  subscriptionId: string
  fallbackPlanId?: string | null   (à créer ; absent : la règle du plan ; null : tout arrêter)
}
sortie : {
  cancelledAt: string | null
  duePeriod: {
      amount: {
        amountMinor: integer
        currency: string
      }
      creditMinor: number
      endsAt: string | null
      id: string
      kind: "first" | "renewal" | "seats" | "change" | "overage"
      paymentReference: string | null
      quantity: number
      startsAt: string | null
      status: "due" | "paid" | "void"
      subscriptionId: string
    } | null
  id: string
  nextQuantity: number | null
  overagesDue: ({
    amount: {
      amountMinor: integer
      currency: string
    }
    creditMinor: number
    endsAt: string | null
    id: string
    kind: "first" | "renewal" | "seats" | "change" | "overage"
    paymentReference: string | null
    quantity: number
    startsAt: string | null
    status: "due" | "paid" | "void"
    subscriptionId: string
  })[]
  paidUntil: string | null
  planVersionId: string
  quantity: number
  status: "pending" | "active" | "expired"
  subscriber: {
    id: string
    type: string
  }
}
```

#### Changer de plan (`subscriptions.changePlan`, action)

```text
entrée : {
  planVersionId: string
  quantity?: integer
  subscriptionId: string
}
sortie : même forme que la sortie de `subscriptions.renew`
```

#### Ajouter des places (`subscriptions.addSeats`, action)

```text
entrée : {
  quantity: integer
  subscriptionId: string
}
sortie : même forme que la sortie de `subscriptions.renew`
```

#### Retirer des places (`subscriptions.removeSeats`, action)

```text
entrée : {
  quantity: integer
  subscriptionId: string
}
sortie : même forme que la sortie de `subscriptions.cancel`
```

#### Activer une période (`subscriptions.activatePeriod`, action)

```text
entrée : {
  periodId: string
  reference?: string
}
sortie : même forme que la sortie de `subscriptions.renew`
```

#### Créer une offre (`subscriptions.createOffer`, action)

```text
entrée : {
  every?: {
    count: integer
    unit: "day" | "week" | "month" | "year"
  }
  from: string
  name?: string
  price?: {
    amountMinor: integer
    currency: string
  }
  products?: ({
    includes?: Record<string, {
      allocation?: "per-seat" | "per-seat-pooled" | "per-customer"
      beyond?: {
        amountMinor: integer
        currency: string
      }
      reset?: "day" | "week" | "month" | "year"
      value: boolean | integer | string
    }>
    key: string
  })[]
  subscriber: {
    id: string
    type: string
  }
  validUntil: date-time | date
}
sortie : {
  id: string
  plan: {
    every: {
      count: integer
      unit: "day" | "week" | "month" | "year"
    }
    existingSubscribers: "keep" | "move-at-renewal"
    name: string
    number: number
    per: "seat" | null
    planId: string
    planStatus: "active" | "archived"
    planVersionId: string
    price: {
      amountMinor: integer
      currency: string
    }
    products: ({
      includes: Record<string, {
        allocation: "per-seat" | "per-seat-pooled" | "per-customer"
        beyond: {
            amountMinor: integer
            currency: string
          } | null
        reset: "day" | "week" | "month" | "year" | null
        type: "boolean" | "capacity" | "consumable" | "value"
        value: boolean | integer | string
      }>
      key: string
    })[]
    seats: {
        assignment: "manual" | "automatic"
        reassignment: "free" | "period-end"
      } | null
    visibility: "public" | "private"
  }
  status: "open" | "accepted" | "replaced" | "withdrawn" | "expired"
  subscriber: {
    id: string
    type: string
  }
  subscriptionId: string | null
  validUntil: string
}
```

#### Lire une offre (`subscriptions.getOffer`, lecture)

```text
entrée : {
  offerId: string
}
sortie : {
    id: string
    plan: {
      every: {
        count: integer
        unit: "day" | "week" | "month" | "year"
      }
      existingSubscribers: "keep" | "move-at-renewal"
      name: string
      number: number
      per: "seat" | null
      planId: string
      planStatus: "active" | "archived"
      planVersionId: string
      price: {
        amountMinor: integer
        currency: string
      }
      products: ({
        includes: Record<string, {
          allocation: "per-seat" | "per-seat-pooled" | "per-customer"
          beyond: {
              amountMinor: integer
              currency: string
            } | null
          reset: "day" | "week" | "month" | "year" | null
          type: "boolean" | "capacity" | "consumable" | "value"
          value: boolean | integer | string
        }>
        key: string
      })[]
      seats: {
          assignment: "manual" | "automatic"
          reassignment: "free" | "period-end"
        } | null
      visibility: "public" | "private"
    }
    status: "open" | "accepted" | "replaced" | "withdrawn" | "expired"
    subscriber: {
      id: string
      type: string
    }
    subscriptionId: string | null
    validUntil: string
  } | null
```

#### Accepter une offre (`subscriptions.acceptOffer`, action)

```text
entrée : {
  offerId: string
  quantity?: integer
}
sortie : même forme que la sortie de `subscriptions.subscribe`
```

#### Retirer une offre (`subscriptions.withdrawOffer`, action)

```text
entrée : {
  offerId: string
}
sortie : même forme que la sortie de `subscriptions.createOffer`
```

### Droits et consommation

#### Vérifier un droit (`entitlements.check`, lecture)

```text
entrée : {
  beneficiary?: {
    id: string
    type: string
  }
  customer: {
    id: string
    type: string
  }
  feature?: string
  product: string
}
sortie : {
  allowed: boolean
  limit: number | null
  remaining: number | null
  used: number | null
  value: boolean | integer | string | null
}
```

#### Lister les droits (`entitlements.list`, lecture)

```text
entrée : {
  beneficiary?: {
    id: string
    type: string
  }
  customer: {
    id: string
    type: string
  }
}
sortie : {
  rows: ({
    allowed: boolean
    limit: number | null
    remaining: number | null
    used: number | null
    value: boolean | integer | string | null
    allocation: "per-seat" | "per-seat-pooled" | "per-customer" | null
    feature: string | null
    product: string
    type: "boolean" | "capacity" | "consumable" | "value" | null
  })[]
}
```

#### Lister les consommations (`entitlements.listConsumptions`, lecture)

```text
entrée : {
  beneficiary?: {
    id: string
    type: string
  }
  customer: {
    id: string
    type: string
  }
  limit?: integer
  offset?: integer
}
sortie : {
  limit: number
  offset: number
  rows: ({
    amount: number
    at: string
    beneficiary: {
        id: string
        type: string
      } | null
    feature: string
    operationKey: string
    product: string
    status: "reserved" | "used" | "released"
  })[]
  total: number
}
```

#### Lister les places (`entitlements.listSeatPools`, lecture)

```text
entrée : {
  customer: {
    id: string
    type: string
  }
}
sortie : ({
  assignment: "manual" | "automatic"
  customer: {
    id: string
    type: string
  }
  holders: {
    assignedAt: string
    beneficiary: {
      id: string
      type: string
    }
    seat: number
  }[]
  id: string
  products: string[]
  reassignment: "free" | "period-end"
  size: number
  used: number
})[]
```

#### Consommer (`entitlements.consume`, action)

```text
entrée : {
  beneficiary?: {
    id: string
    type: string
  }
  customer: {
    id: string
    type: string
  }
  amount: integer
  feature: string
  operationKey: string
  product: string
}
sortie : {
  amount: integer
  operationKey: string
  status: "reserved" | "used" | "released"
}
```

#### Noter une consommation faite (`entitlements.record`, action)

```text
entrée : {
  beneficiary?: {
    id: string
    type: string
  }
  customer: {
    id: string
    type: string
  }
  amount: integer
  feature: string
  operationKey: string
  product: string
}
sortie : {
  amount: number
  operationKey: string
  status: "used"
}
```

#### Réclamer les dépassements (`entitlements.claimOverage`, action)

```text
entrée : {
  subscriptionId: string
}
sortie : {
  amount: {
      amountMinor: number
      currency: string
    } | null
}
```

#### Réserver (`entitlements.reserve`, action)

```text
entrée : {
  beneficiary?: {
    id: string
    type: string
  }
  customer: {
    id: string
    type: string
  }
  amount: integer
  feature: string
  operationKey: string
  product: string
}
sortie : {
  amount: integer
  operationKey: string
  status: "reserved" | "used" | "released"
}
```

#### Confirmer une réservation (`entitlements.confirm`, action)

```text
entrée : {
  amount: integer
  operationKey: string
}
sortie : {
  amount: integer
  operationKey: string
  status: "reserved" | "used" | "released"
}
```

#### Libérer une réservation (`entitlements.release`, action)

```text
entrée : {
  operationKey: string
}
sortie : {
  amount: integer
  operationKey: string
  status: "reserved" | "used" | "released"
}
```

#### Attribuer une place (`entitlements.assignSeat`, action)

```text
entrée : {
  beneficiary: {
    id: string
    type: string
  }
  poolId: string
}
sortie : {
  assignment: "manual" | "automatic"
  customer: {
    id: string
    type: string
  }
  holders: {
    assignedAt: string
    beneficiary: {
      id: string
      type: string
    }
    seat: number
  }[]
  id: string
  products: string[]
  reassignment: "free" | "period-end"
  size: number
  used: number
}
```

#### Libérer une place (`entitlements.releaseSeat`, action)

```text
entrée : {
  beneficiary: {
    id: string
    type: string
  }
  poolId: string
}
sortie : même forme que la sortie de `entitlements.assignSeat`
```

#### Retirer des bénéficiaires (`entitlements.removeBeneficiaries`, action)

```text
entrée : {
  beneficiaries: {
    id: string
    type: string
  }[]
  customer: {
    id: string
    type: string
  }
}
sortie : {
  locked: {
    id: string
    type: string
  }[]
}
```

#### Retirer un bénéficiaire (`entitlements.removeBeneficiary`, action)

```text
entrée : {
  beneficiary: {
    id: string
    type: string
  }
  customer: {
    id: string
    type: string
  }
}
sortie : {
  locked: {
    id: string
    type: string
  }[]
}
```

#### Ajouter des bénéficiaires (`entitlements.setBeneficiaries`, action)

```text
entrée : {
  beneficiaries: {
    id: string
    type: string
  }[]
  customer: {
    id: string
    type: string
  }
}
sortie : {
  seated: {
    id: string
    type: string
  }[]
  waiting: {
    id: string
    type: string
  }[]
}
```

#### Ajouter un bénéficiaire (`entitlements.setBeneficiary`, action)

```text
entrée : {
  beneficiary: {
    id: string
    type: string
  }
  customer: {
    id: string
    type: string
  }
}
sortie : {
  seated: {
    id: string
    type: string
  }[]
  waiting: {
    id: string
    type: string
  }[]
}
```

#### Accorder un droit (`entitlements.grant`, action)

```text
entrée : {
  beneficiary?: {
    id: string
    type: string
  }
  customer: {
    id: string
    type: string
  }
  endsAt?: date-time
  feature?: string
  key: string
  product: string
  value?: boolean | integer | string
}
sortie : {
  grantId: string
}
```

#### Retirer un droit (`entitlements.revoke`, action)

```text
entrée : {
  grantId: string
}
sortie : {
  grantId: string
}
```

### Factures, devis et encaissements

#### Créer un brouillon de facture (`invoicing.createDraft`, action)

```text
entrée : {
  context?: {
    id: string
    type: string
  }
  currency?: string
  discount?: {
      label?: string
      rateBp: integer
    } | {
      amountMinor: integer
      label?: string
    }
  dueOn?: date
  issuer?: {
    details?: {
      address?: string
      email?: string
      name: string
      phone?: string
      taxId?: string
    }
    ref?: {
      id: string
      type: string
    }
  }
  lines: ({
    description: string
    discount?: {
        label?: string
        rateBp: integer
      } | {
        amountMinor: integer
        label?: string
      }
    quantity: integer
    source?: {
      id: string
      type: string
    }
    taxes?: string[]
    unitAmountMinor: integer
  })[]
  recipient: {
    details?: {
      address?: string
      email?: string
      name: string
      phone?: string
      taxId?: string
    }
    ref: {
      id: string
      type: string
    }
  }
  taxes?: string[]
  idempotencyKey: string
}
sortie : {
  context: {
      id: string
      type: string
    } | null
  creditedMinor: integer
  currency: string
  debitedMinor: integer
  discount: {
        label?: string
        rateBp: integer
      } | {
        amountMinor: integer
        label?: string
      } | null
  discountMinor: integer
  dueMinor: integer
  dueOn: string | null
  grossMinor: integer
  invoiceId: string
  issuedAt: string | null
  issuer: {
    details: {
        address?: string
        email?: string
        name: string
        phone?: string
        taxId?: string
      } | null
    ref: {
      id: string
      type: string
    }
  }
  netMinor: integer
  number: string | null
  overpaidMinor: integer
  paidMinor: integer
  recipient: {
    details: {
        address?: string
        email?: string
        name: string
        phone?: string
        taxId?: string
      } | null
    ref: {
      id: string
      type: string
    }
  }
  replacedById: string | null
  status: "discarded" | "draft" | "open" | "replaced" | "settled" | "void"
  taxMinor: integer
  totalMinor: integer
  lines: ({
    description: string
    discount: {
          label?: string
          rateBp: integer
        } | {
          amountMinor: integer
          label?: string
        } | null
    discountMinor: integer
    dueMinor: integer
    grossMinor: integer
    netMinor: integer
    quantity: integer
    sharedDiscountMinor: integer
    source: {
        id: string
        type: string
      } | null
    taxes: ({
      amountMinor: integer
      baseMinor: integer
      code: string
      label: string
      rateBp: integer
      scope: "document" | "line"
    })[]
    taxMinor: integer
    totalMinor: integer
    unitAmountMinor: integer
  })[]
}
```

#### Modifier un brouillon de facture (`invoicing.updateDraft`, action)

```text
entrée : {
  context?: {
    id: string
    type: string
  }
  currency?: string
  discount?: {
      label?: string
      rateBp: integer
    } | {
      amountMinor: integer
      label?: string
    }
  dueOn?: date
  issuer?: {
    details?: {
      address?: string
      email?: string
      name: string
      phone?: string
      taxId?: string
    }
    ref?: {
      id: string
      type: string
    }
  }
  lines: ({
    description: string
    discount?: {
        label?: string
        rateBp: integer
      } | {
        amountMinor: integer
        label?: string
      }
    quantity: integer
    source?: {
      id: string
      type: string
    }
    taxes?: string[]
    unitAmountMinor: integer
  })[]
  recipient: {
    details?: {
      address?: string
      email?: string
      name: string
      phone?: string
      taxId?: string
    }
    ref: {
      id: string
      type: string
    }
  }
  taxes?: string[]
  invoiceId: string
}
sortie : même forme que la sortie de `invoicing.createDraft`
```

#### Abandonner un brouillon de facture (`invoicing.discardDraft`, action)

```text
entrée : {
  invoiceId: string
}
sortie : même forme que la sortie de `invoicing.createDraft`
```

#### Émettre une facture (`invoicing.issue`, action)

```text
entrée : {
    idempotencyKey: string
    invoiceId: string
  } | {
    context?: {
      id: string
      type: string
    }
    currency?: string
    discount?: {
        label?: string
        rateBp: integer
      } | {
        amountMinor: integer
        label?: string
      }
    dueOn?: date
    issuer?: {
      details?: {
        address?: string
        email?: string
        name: string
        phone?: string
        taxId?: string
      }
      ref?: {
        id: string
        type: string
      }
    }
    lines: ({
      description: string
      discount?: {
          label?: string
          rateBp: integer
        } | {
          amountMinor: integer
          label?: string
        }
      quantity: integer
      source?: {
        id: string
        type: string
      }
      taxes?: string[]
      unitAmountMinor: integer
    })[]
    recipient: {
      details?: {
        address?: string
        email?: string
        name: string
        phone?: string
        taxId?: string
      }
      ref: {
        id: string
        type: string
      }
    }
    taxes?: string[]
    idempotencyKey: string
  }
sortie : même forme que la sortie de `invoicing.createDraft`
```

#### Annuler une facture (`invoicing.void`, action)

```text
entrée : {
  invoiceId: string
}
sortie : même forme que la sortie de `invoicing.createDraft`
```

#### Remplacer une facture (`invoicing.replace`, action)

```text
entrée : {
  context?: {
    id: string
    type: string
  }
  currency?: string
  discount?: {
      label?: string
      rateBp: integer
    } | {
      amountMinor: integer
      label?: string
    }
  dueOn?: date
  issuer?: {
    details?: {
      address?: string
      email?: string
      name: string
      phone?: string
      taxId?: string
    }
    ref?: {
      id: string
      type: string
    }
  }
  lines: ({
    description: string
    discount?: {
        label?: string
        rateBp: integer
      } | {
        amountMinor: integer
        label?: string
      }
    quantity: integer
    source?: {
      id: string
      type: string
    }
    taxes?: string[]
    unitAmountMinor: integer
  })[]
  recipient: {
    details?: {
      address?: string
      email?: string
      name: string
      phone?: string
      taxId?: string
    }
    ref: {
      id: string
      type: string
    }
  }
  taxes?: string[]
  idempotencyKey: string
  invoiceId: string
}
sortie : même forme que la sortie de `invoicing.createDraft`
```

#### Émettre un avoir (`invoicing.issueCreditNote`, action)

```text
entrée : {
  idempotencyKey: string
  invoiceId: string
  lines: ({
    description: string
    discount?: {
        label?: string
        rateBp: integer
      } | {
        amountMinor: integer
        label?: string
      }
    quantity: integer
    source?: {
      id: string
      type: string
    }
    taxes?: string[]
    unitAmountMinor: integer
  })[]
  reason: string
}
sortie : {
  adjustmentId: string
  currency: string
  discountMinor: integer
  grossMinor: integer
  invoiceId: string
  issuedAt: string
  kind: "credit" | "debit"
  lines: ({
    description: string
    discount: {
          label?: string
          rateBp: integer
        } | {
          amountMinor: integer
          label?: string
        } | null
    discountMinor: integer
    grossMinor: integer
    netMinor: integer
    quantity: integer
    sharedDiscountMinor: integer
    source: {
        id: string
        type: string
      } | null
    taxes: ({
      amountMinor: integer
      baseMinor: integer
      code: string
      label: string
      rateBp: integer
      scope: "document" | "line"
    })[]
    taxMinor: integer
    totalMinor: integer
    unitAmountMinor: integer
  })[]
  netMinor: integer
  number: string
  reason: string
  taxMinor: integer
  totalMinor: integer
}
```

#### Émettre une note de débit (`invoicing.issueDebitNote`, action)

```text
entrée : même forme que l'entrée de `invoicing.issueCreditNote`
sortie : même forme que la sortie de `invoicing.issueCreditNote`
```

#### Lire une facture (`invoicing.get`, lecture)

```text
entrée : {
  invoiceId: string
}
sortie : même forme que la sortie de `invoicing.createDraft`
```

#### Lister les factures (`invoicing.list`, lecture)

```text
entrée : {
  limit: integer
  offset?: integer
  recipient?: {
    id: string
    type: string
  }
  status?: "discarded" | "draft" | "open" | "replaced" | "settled" | "void"
}
sortie : ({
  context: {
      id: string
      type: string
    } | null
  creditedMinor: integer
  currency: string
  debitedMinor: integer
  discount: {
        label?: string
        rateBp: integer
      } | {
        amountMinor: integer
        label?: string
      } | null
  discountMinor: integer
  dueMinor: integer
  dueOn: string | null
  grossMinor: integer
  invoiceId: string
  issuedAt: string | null
  issuer: {
    details: {
        address?: string
        email?: string
        name: string
        phone?: string
        taxId?: string
      } | null
    ref: {
      id: string
      type: string
    }
  }
  netMinor: integer
  number: string | null
  overpaidMinor: integer
  paidMinor: integer
  recipient: {
    details: {
        address?: string
        email?: string
        name: string
        phone?: string
        taxId?: string
      } | null
    ref: {
      id: string
      type: string
    }
  }
  replacedById: string | null
  status: "discarded" | "draft" | "open" | "replaced" | "settled" | "void"
  taxMinor: integer
  totalMinor: integer
})[]
```

#### Créer un brouillon de devis (`invoicing.createQuoteDraft`, action)

```text
entrée : {
  context?: {
    id: string
    type: string
  }
  currency?: string
  discount?: {
      label?: string
      rateBp: integer
    } | {
      amountMinor: integer
      label?: string
    }
  issuer?: {
    details?: {
      address?: string
      email?: string
      name: string
      phone?: string
      taxId?: string
    }
    ref?: {
      id: string
      type: string
    }
  }
  lines: ({
    description: string
    discount?: {
        label?: string
        rateBp: integer
      } | {
        amountMinor: integer
        label?: string
      }
    quantity: integer
    source?: {
      id: string
      type: string
    }
    taxes?: string[]
    unitAmountMinor: integer
  })[]
  recipient: {
    details?: {
      address?: string
      email?: string
      name: string
      phone?: string
      taxId?: string
    }
    ref: {
      id: string
      type: string
    }
  }
  taxes?: string[]
  validUntil?: date
  idempotencyKey: string
}
sortie : {
  context: {
      id: string
      type: string
    } | null
  currency: string
  discount: {
        label?: string
        rateBp: integer
      } | {
        amountMinor: integer
        label?: string
      } | null
  discountMinor: integer
  grossMinor: integer
  invoiceId: string | null
  issuedAt: string | null
  issuer: {
    details: {
        address?: string
        email?: string
        name: string
        phone?: string
        taxId?: string
      } | null
    ref: {
      id: string
      type: string
    }
  }
  netMinor: integer
  number: string | null
  quoteId: string
  recipient: {
    details: {
        address?: string
        email?: string
        name: string
        phone?: string
        taxId?: string
      } | null
    ref: {
      id: string
      type: string
    }
  }
  status: "cancelled" | "converted" | "discarded" | "draft" | "open"
  taxMinor: integer
  totalMinor: integer
  validUntil: string | null
  lines: ({
    description: string
    discount: {
          label?: string
          rateBp: integer
        } | {
          amountMinor: integer
          label?: string
        } | null
    discountMinor: integer
    grossMinor: integer
    netMinor: integer
    quantity: integer
    sharedDiscountMinor: integer
    source: {
        id: string
        type: string
      } | null
    taxes: ({
      amountMinor: integer
      baseMinor: integer
      code: string
      label: string
      rateBp: integer
      scope: "document" | "line"
    })[]
    taxMinor: integer
    totalMinor: integer
    unitAmountMinor: integer
  })[]
}
```

#### Modifier un brouillon de devis (`invoicing.updateQuoteDraft`, action)

```text
entrée : {
  context?: {
    id: string
    type: string
  }
  currency?: string
  discount?: {
      label?: string
      rateBp: integer
    } | {
      amountMinor: integer
      label?: string
    }
  issuer?: {
    details?: {
      address?: string
      email?: string
      name: string
      phone?: string
      taxId?: string
    }
    ref?: {
      id: string
      type: string
    }
  }
  lines: ({
    description: string
    discount?: {
        label?: string
        rateBp: integer
      } | {
        amountMinor: integer
        label?: string
      }
    quantity: integer
    source?: {
      id: string
      type: string
    }
    taxes?: string[]
    unitAmountMinor: integer
  })[]
  recipient: {
    details?: {
      address?: string
      email?: string
      name: string
      phone?: string
      taxId?: string
    }
    ref: {
      id: string
      type: string
    }
  }
  taxes?: string[]
  validUntil?: date
  quoteId: string
}
sortie : même forme que la sortie de `invoicing.createQuoteDraft`
```

#### Abandonner un brouillon de devis (`invoicing.discardQuote`, action)

```text
entrée : {
  quoteId: string
}
sortie : même forme que la sortie de `invoicing.createQuoteDraft`
```

#### Émettre un devis (`invoicing.issueQuote`, action)

```text
entrée : {
    idempotencyKey: string
    quoteId: string
  } | {
    context?: {
      id: string
      type: string
    }
    currency?: string
    discount?: {
        label?: string
        rateBp: integer
      } | {
        amountMinor: integer
        label?: string
      }
    issuer?: {
      details?: {
        address?: string
        email?: string
        name: string
        phone?: string
        taxId?: string
      }
      ref?: {
        id: string
        type: string
      }
    }
    lines: ({
      description: string
      discount?: {
          label?: string
          rateBp: integer
        } | {
          amountMinor: integer
          label?: string
        }
      quantity: integer
      source?: {
        id: string
        type: string
      }
      taxes?: string[]
      unitAmountMinor: integer
    })[]
    recipient: {
      details?: {
        address?: string
        email?: string
        name: string
        phone?: string
        taxId?: string
      }
      ref: {
        id: string
        type: string
      }
    }
    taxes?: string[]
    validUntil?: date
    idempotencyKey: string
  }
sortie : même forme que la sortie de `invoicing.createQuoteDraft`
```

#### Annuler un devis (`invoicing.cancelQuote`, action)

```text
entrée : {
  quoteId: string
}
sortie : même forme que la sortie de `invoicing.createQuoteDraft`
```

#### Convertir un devis en facture (`invoicing.convertQuote`, action)

```text
entrée : {
  dueOn?: date
  idempotencyKey: string
  quoteId: string
}
sortie : même forme que la sortie de `invoicing.createDraft`
```

#### Lire un devis (`invoicing.getQuote`, lecture)

```text
entrée : {
  quoteId: string
}
sortie : même forme que la sortie de `invoicing.createQuoteDraft`
```

#### Lister les devis (`invoicing.listQuotes`, lecture)

```text
entrée : {
  limit: integer
  offset?: integer
  recipient?: {
    id: string
    type: string
  }
  status?: "cancelled" | "converted" | "discarded" | "draft" | "open"
}
sortie : ({
  context: {
      id: string
      type: string
    } | null
  currency: string
  discount: {
        label?: string
        rateBp: integer
      } | {
        amountMinor: integer
        label?: string
      } | null
  discountMinor: integer
  grossMinor: integer
  invoiceId: string | null
  issuedAt: string | null
  issuer: {
    details: {
        address?: string
        email?: string
        name: string
        phone?: string
        taxId?: string
      } | null
    ref: {
      id: string
      type: string
    }
  }
  netMinor: integer
  number: string | null
  quoteId: string
  recipient: {
    details: {
        address?: string
        email?: string
        name: string
        phone?: string
        taxId?: string
      } | null
    ref: {
      id: string
      type: string
    }
  }
  status: "cancelled" | "converted" | "discarded" | "draft" | "open"
  taxMinor: integer
  totalMinor: integer
  validUntil: string | null
})[]
```

#### Voir ce qui reste dû (`invoicing.receivables`, lecture)

```text
entrée : {
  currency?: string
  limit: integer
  offset?: integer
  recipient?: {
    id: string
    type: string
  }
}
sortie : {
  currency: string
  dueMinor: integer
  invoices: integer
  recipient: {
    id: string
    type: string
  }
}[]
```

#### Imputer un paiement (`invoicing.recordPayment`, action)

```text
entrée : {
  amountMinor?: integer
  currency?: string
  idempotencyKey: string
  paymentId: string
  invoiceId: string
}
sortie : {
  allocations: {
    amountMinor: integer
    invoiceId: string
  }[]
  amountMinor: integer
  availableMinor: integer
  context: {
      id: string
      type: string
    } | null
  currency: string
  kind: "advance" | "payment"
  number: string | null
  paymentId: string
  receivedAt: string
  recipient: {
    id: string
    type: string
  }
  settlementId: string
}
```

#### Enregistrer une avance (`invoicing.recordAdvance`, action)

```text
entrée : {
  amountMinor?: integer
  currency?: string
  idempotencyKey: string
  paymentId: string
  context?: {
    id: string
    type: string
  }
  recipient: {
    id: string
    type: string
  }
}
sortie : même forme que la sortie de `invoicing.recordPayment`
```

#### Lister les règlements (`invoicing.listSettlements`, lecture)

```text
entrée : {
  limit: integer
  offset?: integer
  recipient?: {
    id: string
    type: string
  }
}
sortie : ({
  allocations: {
    amountMinor: integer
    invoiceId: string
  }[]
  amountMinor: integer
  availableMinor: integer
  context: {
      id: string
      type: string
    } | null
  currency: string
  kind: "advance" | "payment"
  number: string | null
  paymentId: string
  receivedAt: string
  recipient: {
    id: string
    type: string
  }
  settlementId: string
})[]
```

#### Retrouver le règlement d’un paiement (`invoicing.settlementOfPayment`, lecture)

```text
entrée : {
  paymentId: string
}
sortie : {
    allocations: {
      amountMinor: integer
      invoiceId: string
    }[]
    amountMinor: integer
    availableMinor: integer
    context: {
        id: string
        type: string
      } | null
    currency: string
    kind: "advance" | "payment"
    number: string | null
    paymentId: string
    receivedAt: string
    recipient: {
      id: string
      type: string
    }
    settlementId: string
  } | null
```

#### Lire un document (`invoicing.getDocument`, lecture)

```text
entrée : {
  id: string
  type: "invoice" | "quote" | "receipt"
  version?: integer
}
sortie : {
  base64?: string
  contentHash: string
  contentType?: string
  fileHash?: string
  fileName?: string
  state: "open" | "paid" | "voided"
  status: "pending" | "ready"
  templateVersion?: string
  version: integer
}
```

#### Produire un document (`invoicing.produceDocument`, action)

```text
entrée : {
  id: string
  type: "invoice" | "quote" | "receipt"
  version?: integer
}
sortie : même forme que la sortie de `invoicing.getDocument`
```

### Paiements

#### Lire un paiement (`payments.get`, lecture)

```text
entrée : {
  paymentId: string
}
sortie : {
    amountMinor: integer
    currency: string
    createdAt: string
    decidedAt: string | null
    id: string
    payer: {
      id: string
      type: string
    }
    status: "initiated" | "processing" | "succeeded" | "failed"
    target: {
      id: string
      type: string
    }
    attempts: ({
      createdAt: string
      decidedAt: string | null
      history: ({
        at: string
        fromStatus: string | null
        note: string | null
        status: "initiated" | "processing" | "succeeded" | "failed"
        toStatus: string
      })[]
      id: string
      method: string | null
      note: string | null
      provider: string
      providerStatus: string
      reference: string | null
      status: "initiated" | "processing" | "succeeded" | "failed"
    })[]
  } | null
```

#### Lister les paiements (`payments.list`, lecture)

```text
entrée : {
  limit?: integer
  offset?: integer
  payer?: {
    id: string
    type: string
  }
  status?: "initiated" | "processing" | "succeeded" | "failed"
  target?: {
    id: string
    type: string
  }
}
sortie : ({
  amountMinor: integer
  currency: string
  createdAt: string
  decidedAt: string | null
  id: string
  payer: {
    id: string
    type: string
  }
  status: "initiated" | "processing" | "succeeded" | "failed"
  target: {
    id: string
    type: string
  }
})[]
```

#### Lister les appels reçus des prestataires (`payments.listWebhooks`, lecture)

```text
entrée : {
  limit?: integer
  offset?: integer
  status?: "received" | "rejected" | "processed" | "failed" | "duplicate"
}
sortie : ({
  error: string | null
  id: string
  provider: string
  receivedAt: string
  reference: string | null
  status: "received" | "rejected" | "processed" | "failed" | "duplicate"
  tries: number
})[]
```

#### Lancer un essai de paiement (`payments.startAttempt`, action)

```text
entrée : {
  amountMinor: integer
  currency: string
  fields?: Record<string, string>
  method: string
  payer: {
    id: string
    type: string
  }
  provider: string
  target: {
    id: string
    type: string
  }
}
sortie : {
  attemptId: string
  paymentId: string
  providerStatus: string
  status: "initiated" | "processing" | "succeeded" | "failed"
  redirectUrl?: string
}
```

#### Confirmer un virement (`payments.manual.confirm`, action)

```text
entrée : {
  attemptId: string
  note?: string
}
sortie : {
  attemptId: string
  paymentId: string
  providerStatus: string
  status: "initiated" | "processing" | "succeeded" | "failed"
}
```

#### Déclarer un virement (`payments.manual.declare`, action)

```text
entrée : {
  amountMinor: integer
  currency: string
  payer: {
    id: string
    type: string
  }
  target: {
    id: string
    type: string
  }
  reference: string
}
sortie : {
  attemptId: string
  paymentId: string
  providerStatus: string
  status: "initiated" | "processing" | "succeeded" | "failed"
}
```

#### Noter un paiement reçu (`payments.manual.record`, action)

```text
entrée : {
  amountMinor: integer
  currency: string
  payer: {
    id: string
    type: string
  }
  target: {
    id: string
    type: string
  }
  note?: string
  reference?: string
}
sortie : {
  attemptId: string
  paymentId: string
  providerStatus: string
  status: "initiated" | "processing" | "succeeded" | "failed"
}
```

#### Rejeter un virement (`payments.manual.reject`, action)

```text
entrée : {
  attemptId: string
  note: string
}
sortie : {
  attemptId: string
  paymentId: string
  providerStatus: string
  status: "initiated" | "processing" | "succeeded" | "failed"
}
```

### Liens de paiement

#### Créer un lien de paiement (`checkout.createSession`, action)

```text
entrée : {
  amountMinor?: integer
  currency?: string
  expiresInDays?: integer
  partial?: {
      minimumMinor?: integer
      mode: "free"
    } | {
      amountsMinor: integer[]
      mode: "installments"
    }
  payer?: {
    id: string
    type: string
  }
  returnUrl?: string
  target: {
    id: string
    type: string
  }
}
sortie : {
  sessionId: string
  token: string
  url: string
}
```

#### Annuler un lien (`checkout.cancelSession`, action)

```text
entrée : {
  sessionId: string
}
sortie : {
  sessionId: string
}
```

### Journal

#### Lire une entrée du journal (`auditor.get`, lecture)

```text
entrée : {
  id: string
}
sortie : {
    actionId: string
    actorId: string | null
    actorType: string | null
    effect: "read" | "write" | "money"
    errorCode: string | null
    id: string
    kind: "command" | "query" | "task" | "listener" | "page" | "webhook"
    metadata: Record<string, unknown> | null
    operation: string
    origin: "application" | "caller" | "plugin" | "event" | "task" | "provider"
    outcome: "done" | "refused" | "failed"
    targetId: string | null
    targetType: string | null
    time: string
  } | null
```

#### Lister le journal (`auditor.list`, lecture)

```text
entrée : {
  actionId?: string
  actorId?: string
  actorType?: string
  from?: date-time
  limit?: integer
  offset?: integer
  operation?: string
  outcome?: "done" | "refused" | "failed"
  targetId?: string
  targetType?: string
  to?: date-time
}
sortie : ({
  actionId: string
  actorId: string | null
  actorType: string | null
  effect: "read" | "write" | "money"
  errorCode: string | null
  id: string
  kind: "command" | "query" | "task" | "listener" | "page" | "webhook"
  metadata: Record<string, unknown> | null
  operation: string
  origin: "application" | "caller" | "plugin" | "event" | "task" | "provider"
  outcome: "done" | "refused" | "failed"
  targetId: string | null
  targetType: string | null
  time: string
})[]
```

### Workflows

#### Démarrer un workflow (`workflows.start`, action)

```text
entrée : {
  anchorOn?: date
  input: Record<string, unknown>
  key: string
  workflow: string
}
sortie : {
  created: boolean
  runId: string
}
```

#### Arrêter un workflow (`workflows.stop`, action)

```text
entrée : {
  key: string
  workflow: string
}
sortie : {
  stopped: boolean
}
```

#### Exécuter l’étape suivante (`workflows.runStep`, action)

```text
entrée : {
  stepId: string
}
sortie : {
  message?: string
  outcome: "done" | "skipped" | "ignored" | "failed"
}
```

#### Lire une exécution (`workflows.getRun`, lecture)

```text
entrée : {
  key: string
  workflow: string
}
sortie : {
    anchorOn: string | null
    createdAt: string
    id: string
    key: string
    status: "running" | "done" | "stopped"
    version: number
    workflow: string
    steps: ({
      attempts: number
      doneAt: string | null
      dueAt: string
      error: string | null
      id: string
      status: "pending" | "done" | "skipped" | "failed"
      step: string
    })[]
  } | null
```

#### Lister les exécutions (`workflows.listRuns`, lecture)

```text
entrée : {
  limit: integer
  offset?: integer
  status?: "running" | "done" | "stopped"
}
sortie : ({
  anchorOn: string | null
  createdAt: string
  id: string
  key: string
  status: "running" | "done" | "stopped"
  version: number
  workflow: string
})[]
```

#### Les deux workflows de la maquette

```text
id: "invoice-reminders"
input: { invoiceId: string }
key: invoiceId
steps: day-3, day+1, day+7
start: billing.invoice.issued
stop: billing.invoice.settled, billing.invoice.voided, billing.invoice.replaced

id: "trial-reminders"
input: { subscriptionId: string, endsOn: string }
key: subscriptionId
steps: day-7, day-3, day+0
start: billing.subscription.period-activated (genre trial)
stop: billing.subscription.period-activated (autre genre), billing.subscription.cancelled
```

#### Décrire les workflows (`workflows.describe`, lecture)

```text
entrée : {}
sortie : {
  id: string
  start: string[]
  steps: {
    description?: string
    id: string
    offsetDays: number
    title?: string
  }[]
  stop: string[]
  version: number
}[]
```

## Fiche, remboursements et documents (ajouts)

```ts
// directory.get / getMany / search
{ id, type, kind: 'user' | 'organization', fullName /* calculé */,
  firstName?, lastName?, name?, legalForm?, taxId?, imageUrl?,
  emails: [{ address, label? }],
  phones: [{ countryCode, areaCode?, number, extension?, label? }],
  address?: { line1, line2?, city, region?, postalCode?, country } }

// factures : `recipient.details` et `issuer.details` ont cette forme ;
// refus RECIPIENT_DETAILS_INCOMPLETE (le message liste les champs)

invoicing.void({ invoiceId, releaseMoney?: true })
invoicing.replace({ invoiceId, releaseMoney?: true, ...facture })

invoicing.recordRefund({ idempotencyKey, source: { invoiceId } | { settlementId },
  amountMinor, currency, method: 'cash' | 'mobile_money' | 'bank' | 'other',
  reason, reference? })
invoicing.listRefunds({ limit, offset?, recipient? })
// document : type 'invoice' | 'quote' | 'receipt' | 'credit-note' | 'debit-note' | 'refund'
```

Refus : `INVOICE_HAS_SETTLEMENT` (annuler sans `releaseMoney`), `REFUND_TOO_LARGE`, `NOTHING_TO_REFUND`.

