# AGENTS.md — Better Billing

Instructions pour les agents (Claude Code, Codex et autres) qui travaillent sur ce dépôt.
Le code, les noms de fichiers et les identifiants sont en anglais ; les échanges avec l'utilisateur sont en français.

## Découverte et chargement

- Avant de toucher au code, lire ce fichier, puis `backlog/config.yml` pour les statuts et les types de tickets.
- Les skills du projet sont dans `.agents/skills/` (OpenSpec, Oracles, e2e, TanStack Router/Start). Les charger quand la tâche correspond à leur description.
- La source de vérité de l'architecture et des décisions est le Business Atlas, fiche `better-billing`. Frameworks à consulter selon le sujet :
  - `bb-technology-choices` : choix techniques.
  - `bb-architecture` : architecture.
  - `bb-pglite` : base locale PGlite.
  - `bb-testing-strategy`, `bb-tdd` : tests et TDD.
  - `bb-browser-policy` : navigateurs E2E.
  - `bb-ci-cd`, `bb-package-distribution` : CI et publication.
  - `bb-backlog-openspec` : Backlog.md et OpenSpec.
  - `bb-playground`, `bb-public-docs` : playground et documentation.
- Les décisions du prompt de bootstrap priment sur l'Atlas quand les deux divergent.

## Commandes

- Node : version épinglée dans `.nvmrc` (26.15.1). Le shell doit charger la version de mise avant `pnpm`.
- Gestionnaire de paquets : pnpm 12.30.1 uniquement. Les commandes npm ou npx de la documentation sont remplacées par leur équivalent pnpm.
- Installation : `pnpm install --frozen-lockfile`.
- Build, lint, typecheck, test : `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (via Turborepo).
- Documentation : `pnpm --filter docs dev` sur le port 6040.
- Playground : `pnpm --filter playground dev` sur le port 6050.
- Base locale : `pnpm db:dev` sur `127.0.0.1:6433`, stockage git-ignoré dans `.pglite/`, `DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:6433/postgres`.
- E2E : `pnpm --filter @2nm-studio/e2e-suite run test:e2e` (tag `browser:fast`, cibles `moli-fast` et `moli-layout`).
- Registre local : pnpr sur `127.0.0.1:7677`, voir `~/Projects/2nm-studio/ventures-apps/pnpr`. Le développement utilise ce registre via `.npmrc` ; la CI force le registre public.

## Ports

- 6040 : apps/docs. 6050 : apps/playground. 6433 : PGlite. 7677 : pnpr.
- Toute nouvelle application utilise la plage 6000 à 6999, avec un numéro facile à lire.

## Règles de travail

- Commits : Conventional Commits, en français ou en anglais selon le scope. Pas d'attribution IA dans les commits, PR ou documents.
- Versions : épingler les versions exactes. Installer les versions les plus récentes ; une version plus ancienne seulement en cas de problème de compatibilité ou de structure non résoluble, à signaler.
- Ne rien installer globalement sans demander.
- Ne jamais pousser sur GitHub, ne jamais publier sur le registre public npm sans accord explicite.
- Aucun secret dans le dépôt : les jetons vont dans `~/.npmrc` (niveau utilisateur).
- Ne pas installer de navigateur Chromium ou Playwright pour le bootstrap.
- Ne jamais contourner un test ou une vérification.
- Ne pas créer de code métier avant qu'un ticket Backlog.md et, si besoin, un changement OpenSpec l'exigent.

<!-- BACKLOG.MD GUIDELINES START -->
<!-- backlog.md-instructions-version: 2.0.0 -->
<h2>Backlog.md</h2>
<p>This project uses Backlog.md for tasks (plans, acceptance criteria, Q&amp;A), drafts, milestones, docs and project decisions.</p>
<ul>
<li><code>backlog agent-instructions</code> — Start here for Backlog work.</li>
<li><code>backlog &lt;command&gt; --help</code> — Commands and options (record changes via CLI only).</li>
</ul>
<!-- BACKLOG.MD GUIDELINES END -->
