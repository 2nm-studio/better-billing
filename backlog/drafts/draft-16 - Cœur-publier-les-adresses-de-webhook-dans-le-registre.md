---
id: DRAFT-16
title: 'Cœur : publier les adresses de webhook dans le registre'
status: Draft
assignee: []
created_date: '2026-12-25T07:51:06Z'
labels:
  - idee-coeur
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Module : openapi (et asyncapi). Besoin : décrire dans la référence d'API les adresses de webhook que le serveur reçoit, une par prestataire qui en déclare un. Limite : le registre ne publie rien sur les webhooks (definePlugin ne prend qu'un handler par plugin, sans la liste des sous-adresses). Proposition : definePlugin déclare les noms reçus (identifiants des prestataires qui ont une clé), le registre publie registry.webhooks [{plugin, name, path}], et openapi les ajoute à paths, avec une réponse sans authentification et la mention de la signature. Notch Pay n'a aucune autre fonction HTTP : c'est sa seule présence possible dans la référence.
<!-- SECTION:DESCRIPTION:END -->
