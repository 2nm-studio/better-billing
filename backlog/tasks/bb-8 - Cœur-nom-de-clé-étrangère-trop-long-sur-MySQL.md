---
id: BB-8
title: 'Cœur : nom de clé étrangère trop long sur MySQL'
status: Done
assignee: []
created_date: '2026-12-24T03:02:37Z'
updated_date: '2026-12-26T20:57:59Z'
field_updated_at:
  status: '2026-12-26T20:57:59.161Z'
  content: '2026-12-26T20:57:59.161Z'
labels:
  - idee-coeur
dependencies: []
workflow_history:
  - at: '2026-12-24T03:08:00Z'
    status: Backlog
  - at: '2026-12-24T03:08:00Z'
    from: Backlog
    status: Verification
  - at: '2026-12-26T20:57:59Z'
    from: Verification
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Module : payments. Besoin : table billing_payment_transitions reliée à billing_payment_attempts. Limite : le schéma Drizzle généré laisse Drizzle nommer la clé étrangère (billing_payment_transitions_attempt_id_billing_payment_attempts_id_fk, 68 caractères) ; MySQL refuse au-delà de 64, PostgreSQL coupe à 63 sans le dire, et la composition ne le signale pas. Proposition : le cœur nomme lui-même la clé, court et stable, quand le nom dépasse la limite. Constat : tests/payments-db avec Drizzle sur MySQL échoue ; Prisma sur MySQL, et les deux ORM sur PostgreSQL, passent.
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
24/12 : accord de Mahmoud. Le cœur nomme la clé quand le nom de Drizzle dépasse 63 caractères. Test generation.test.ts ; PostgreSQL et MySQL verts.

Clos le 2026-12-26 sur décision de Mahmoud (vérification par le playground ; critères non revus un par un).
<!-- SECTION:NOTES:END -->
