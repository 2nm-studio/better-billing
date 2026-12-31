---
id: BB-53
title: 'Publication : README affiché sur la page npm de chaque paquet'
status: In Progress
assignee: []
created_date: '2026-12-27T19:07:08Z'
updated_date: '2026-12-27T22:23:37Z'
field_updated_at:
  status: '2026-12-27T21:15:08.518Z'
  content: '2026-12-27T22:23:37.849Z'
labels: []
dependencies: []
type: bug
ordinal: 76000
workflow_history:
  - at: '2026-12-27T19:07:08Z'
    status: In Progress
  - at: '2026-12-27T19:07:12Z'
    from: In Progress
    status: Verification
    checked: {ac: [1]}
  - at: '2026-12-27T21:15:08Z'
    from: Verification
    status: In Progress
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
npm affiche « This package does not have a README » pour les quatre paquets publiés en 0.7.0 : le README est dans l'archive mais pas dans le manifeste de la version. Réglage pnpm embedReadme. Visible à la prochaine version publiée.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 L'archive de chaque paquet publié porte le champ readme dans son package.json
- [ ] #2 La page npm de la prochaine version affiche le README
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
0.8.1 publiée en direct : pas de README visible non plus sur la page de better-billing juste après, fiche vide. La publication directe n'est pas un contournement. npmjs.com affiche certains README avec retard (notchpay 0.7.0). Recontrôler le 2026-12-28, puis écrire au support npm.
<!-- SECTION:NOTES:END -->
