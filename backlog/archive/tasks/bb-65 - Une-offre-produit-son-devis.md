---
id: BB-65
title: Une offre produit son devis
status: Backlog
assignee: []
created_date: '2026-12-29T03:12:32Z'
updated_date: '2026-12-29T05:18:11Z'
field_updated_at:
  content: '2026-12-29T05:18:11.928Z'
labels: []
dependencies: []
ordinal: 87000
workflow_history:
  - at: '2026-12-29T03:12:32Z'
    status: Backlog
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Une entreprise qui reçoit une offre sur mesure doit pouvoir télécharger un devis pour sa hiérarchie avant de payer (besoin Malea RH / PayFlow). Aujourd'hui createOffer ne produit ni numéro ni PDF ; les devis de invoicing sont indépendants et rien ne relie les deux. Contournement actuel : l'application émet un devis à côté de l'offre, puis l'annule à l'acceptation (ne pas le convertir : double facture).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Une offre peut donner un devis téléchargeable avec les mêmes lignes, montant et validité
- [ ] #2 Accepter l'offre donne une seule facture, reliée au devis
- [ ] #3 Retirer ou laisser expirer l'offre annule le devis
- [ ] #4 Page de documentation validée avant les tests et le code ; les offres fonctionnent sans invoicing installé (sans devis)
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Décision de Mahmoud : non retenu. Comme la facture, le devis d'une offre est créé et partagé par l'application, selon son workflow.
<!-- SECTION:NOTES:END -->
