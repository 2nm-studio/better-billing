---
id: DRAFT-20
title: 'Cœur : autorisation trop lourde à comprendre et à écrire'
status: Draft
assignee: []
created_date: '2026-12-26T19:40:07Z'
labels:
  - idee-coeur
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Constat de Mahmoud (26/12/2026) : on se perd entre appel serveur, $as, policies et access ; l'application doit décider, Billing fournit les primitives.
Faits : access déclare seulement qu'une fonction est ouverte et quel objet elle vise ; seuls HTTP et $as vérifient les policies ; billing.* ne vérifie rien ; $as sert aussi à noter l'auteur dans les événements ; chaque action demande une policy.
Proposition à discuter : garder le refus par défaut ; ne plus montrer $as dans le code serveur ordinaire ; chaque plugin livre des règles prêtes (comme checkoutPolicies) qui ne demandent à l'application que : qui est de l'équipe, qui cette personne représente. Sans changement du cœur.
Question séparée (cœur) : noter l'auteur d'un appel serveur sans faire vérifier les policies.
Écarté à ce stade : retirer l'autorisation du cœur, car un montage protégé par la seule connexion laisserait lire les factures d'autrui en changeant l'identifiant.
<!-- SECTION:DESCRIPTION:END -->
