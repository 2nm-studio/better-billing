---
id: DRAFT-10
title: >-
  Cœur : autorisation par politiques typées (actions découvrables, refus par
  défaut)
status: Draft
assignee: []
created_date: '2026-12-25T00:51:41Z'
labels:
  - idee-coeur
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Limite : l'application reçoit une action en chaîne libre et des concernés {as, ref}. Elle ne peut pas énumérer les actions, ni connaître leur nature (lecture, écriture, argent), ni lire l'objet visé ; une règle unique trop large ouvre des actions sensibles (un client confirme son virement). Proposition : chaque plugin déclare ses actions (nom, titre, nature, ressource) ; l'application écrit des règles par action, typées selon les plugins installés ; sans règle, refus ; les plugins peuvent proposer des règles que l'application active.
<!-- SECTION:DESCRIPTION:END -->
