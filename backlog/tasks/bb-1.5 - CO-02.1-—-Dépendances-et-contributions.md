---
id: BB-1.5
title: CO-02.1 — Dépendances et contributions
status: In Progress
assignee: []
created_date: '2026-12-23T01:44:06Z'
updated_date: '2026-12-23T22:30:49Z'
field_updated_at:
  status: '2026-12-23T02:38:44.665Z'
  content: '2026-12-23T22:30:49.837Z'
labels:
  - phase-0
dependencies:
  - BB-1.4
  - BB-1.1
parent_task_id: BB-1
type: feature
ordinal: 6000
workflow_history:
  - at: '2026-12-23T01:44:06Z'
    status: Backlog
  - at: '2026-12-23T02:13:45Z'
    from: Backlog
    status: Shaping
  - at: '2026-12-23T02:38:44Z'
    from: Shaping
    status: In Progress
    checked: {ac: [3, 4, 5]}
  - at: '2026-12-23T22:30:49Z'
    checked: {ac: [2]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Les plugins se parlent par des contrats versionnés, jamais par leur intérieur. Un seul système de plugins : un plugin ouvre un emplacement, un autre le remplit avec une signature propre à l'emplacement. Capacité CO-02.1 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Commands, queries et events déclarés avec schémas validés à l'exécution et types inférés
- [x] #2 Contrats importables sans les handlers
- [x] #3 Dépendances absentes, conflits et cycles refusés au démarrage
- [x] #4 Les schémas des contrats sont tout schéma conforme à Standard Schema
- [x] #5 Un plugin ouvre un emplacement ; son constructeur exige à la compilation les obligations du contrat
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-23 : AC1 reste (données d'événement non validées tant qu'il n'y a pas de publication) ; AC2 reste à prouver avec un vrai paquet de plugin.

2026-12-23, relecture docs/code (étape 7) : page composition alignée sur le code. Restent à décider avec Mahmoud, côté cœur : (1) signature des écouteurs, aujourd'hui (data) seul, DevX v3.8 prévoit (event, ctx) ; (2) provider = plugin (DevX, domaine A.10), le cœur n'a qu'un remplissage sans dépendances, événements ni schéma ; (3) règle d'import 'contract' seul, à ajouter avec le premier paquet de plugin.

Section 'Les événements' proposée dans la page composition (CloudEvent<Data>, EventOf, écouteur (ctx, event), version en suffixe de type) : en attente de validation avant tests et code.

Correction demandée par Mahmoud : événement = CloudEvent (PaymentConfirmedEvent), data = contenu (PaymentConfirmedData), noms en majuscule ; EventOf retiré de la proposition. Toujours en attente de validation.

Section événements validée par Mahmoud (nom sans suffixe Event). Codé en TDD : CloudEvent<Data>, écouteur (ctx, event), nom d'événement en majuscule (type), Context en 'in' (corrige : un traitement exigeant une dépendance non déclarée compilait). Livraison et version dans type : avec la page de livraison.

2026-12-23 : AC2 prouvé avec les paquets témoins (packages/installation).
<!-- SECTION:NOTES:END -->
