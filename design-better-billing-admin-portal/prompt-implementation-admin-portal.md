Tu développes le plugin Admin Portal de Better Billing, dans ce dépôt. La maquette est terminée ; je te donne son dossier : <CHEMIN DE LA MAQUETTE>.

Lis d'abord, dans cet ordre : `AGENTS.md` ; `apps/docs/content/docs/architecture/admin-portal.mdx` ; `design-better-billing-admin-portal/specs/` (les deux fichiers) ; le ticket BB-29 (`pnpm exec backlog task 29`) ; la maquette.

Travaille en suivant la méthode de `AGENTS.md` :

1. Mets à jour la page d'architecture d'après la maquette (architecture, choix, Mermaid, modèle de données, vocabulaire), découpe BB-29 en tickets, puis attends ma validation.
2. TDD, puis implémentation, parcours dans le playground (port 6050), manuel.

Contraintes :

- Skill `impeccable` avant toute interface ; la maquette fait foi.
- Le cœur ne change pas sans mon accord (ticket d'idée `idee-coeur`, puis discussion).
- Une autre conversation travaille sur `invoicing` (remboursements, libération d'argent, PDF d'avoir et de note de débit) : travaille dans ton propre worktree et ta branche, ne modifie pas `plugins/invoicing`, reprends `develop` avant de brancher ces écrans.
- Commits au fil de l'eau sur ta branche, sans mention d'IA. Jamais de push. Aucun téléchargement ni nouvelle dépendance sans me demander.
