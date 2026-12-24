---
id: DRAFT-3
title: 'Cœur : nom de clé étrangère trop long sur MySQL'
status: Draft
assignee: []
created_date: '2026-12-24T03:02:37Z'
labels:
  - idee-coeur
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Module : payments. Besoin : table billing_payment_transitions reliée à billing_payment_attempts. Limite : le schéma Drizzle généré laisse Drizzle nommer la clé étrangère (billing_payment_transitions_attempt_id_billing_payment_attempts_id_fk, 68 caractères) ; MySQL refuse au-delà de 64, PostgreSQL coupe à 63 sans le dire, et la composition ne le signale pas. Proposition : le cœur nomme lui-même la clé, court et stable, quand le nom dépasse la limite. Constat : tests/payments-db avec Drizzle sur MySQL échoue ; Prisma sur MySQL, et les deux ORM sur PostgreSQL, passent.
<!-- SECTION:DESCRIPTION:END -->
