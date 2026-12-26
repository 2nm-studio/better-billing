# Better Auth : comment l'autorisation est gérée (serveur, client, HTTP)

## Versions et sources lues

- **Better Auth 1.7.5**, copie publiée lue dans `node_modules` : `better-auth/dist/` (`api/`, `plugins/`, `context/`), `@better-auth/core/dist/api/index.mjs`, `better-call@1.3.2` (`router.mjs`, `validator.mjs`).
- **Plugin Stripe** : absent de la copie locale. Lu sur GitHub, branche `main` (pas une version publiée, date de lecture 2026-12-26) : `https://github.com/better-auth/better-auth/tree/main/packages/stripe/src` (fichiers `middleware.ts`, `routes.ts`, `types.ts`, `index.ts`).
- **Documentation** : `https://better-auth.com/docs` et `docs/content/docs/...` du dépôt (`concepts/api.mdx`, `concepts/hooks.mdx`, `concepts/database.mdx`, `plugins/stripe.mdx`, `plugins/chargebee.mdx`, `plugins/polar.mdx`).
- **Context7** (`/better-auth/better-auth`) : utilisé pour confirmer les exemples `authorizeReference`.

Certains blocs de code sont abrégés (`…`) : le texte exact est dans le fichier cité.

Les sections 1 à 5 et 7 à 9 reposent sur la 1.7.5 locale. La section 6 (Stripe) repose sur `main`. Le dépôt de l'application peut utiliser une autre version.

---

## 1. Trois façons d'appeler : `auth.api.*`, client SDK, HTTP brut

**Réponse courte.** Toutes les trois passent par le même endpoint, mais pas par les mêmes contrôles.

- **HTTP (routeur)** : `originCheckMiddleware` (sur `/**`), `disabledPaths`, rate limit, `plugin.onRequest`, puis hooks et handler. La session vient du cookie, lu depuis `ctx.headers`.
- **Client SDK** : envoie une requête HTTP au routeur. Mêmes contrôles que le HTTP brut.
- **`auth.api.*`** (appel serveur) : passe par `toAuthEndpoints` puis `dispatchAuthEndpoint`. Ce chemin **n'exécute pas** les middlewares du routeur (origin/CSRF), ni le rate limit, ni `disabledPaths`. Il exécute `hooks.before/after` et les hooks des plugins. La session n'est lue que dans l'objet `headers` passé à l'appel.

Code, routeur (`api/index.mjs`, fonction `router`) :

```ts
return createRouter(api, {
  routerContext: ctx,
  openapi: { disabled: true },
  basePath,
  routerMiddleware: [{
    path: "/**",
    middleware: originCheckMiddleware
  }, ...middlewares],
  // …
  async onRequest(req) {
    const disabledPaths = ctx.options.disabledPaths || [];
    const normalizedPath = normalizePathname(req.url, basePath);
    if (disabledPaths.includes(normalizedPath)) return new Response("Not Found", { status: 404 });
    // …
    const rateLimitResponse = await onRequestRateLimit(currentRequest, ctx);
    if (rateLimitResponse) return rateLimitResponse;
    // …
```

Code, appel direct (`api/to-auth-endpoints.mjs`) :

```ts
api[key] = async (context) => {
  const operationId = getOperationId(endpoint, key);
  const run = async () => {
    const rawContext = await ctx;
    // …
    return dispatchAuthEndpoint(endpoint, {
      ...context,
      context: authContext,
      operationId,
      asResponse: context?.asResponse ?? isRequestLike(context?.request)
    });
  };
  // …
```

Code, lecture de la session (`api/routes/session.mjs`, `getSessionFromCtx`) :

```ts
const session = await getSession()({
  ...ctx,
  method: 'GET',
  asResponse: false,
  headers: ctx.headers,
  returnHeaders: true,
  returnStatus: false,
  query: {
    /* … */
  },
}).catch(() => {
  return null
})
```

**Quand un appel serveur a besoin de `headers`.** Quand l'endpoint lit la session (cookie) ou exige des en-têtes.

Endpoints qui exigent `headers` (`requireHeaders: true`) :

```ts
// api/routes/session.mjs — getSession
const getSession = () => createAuthEndpoint("/get-session", {
  method: ["GET", "POST"],
  operationId: "getSession",
  query: getSessionQuerySchema,
  requireHeaders: true,
  // …
```

```ts
// api/routes/session.mjs — revokeSession
const revokeSession = createAuthEndpoint("/revoke-session", {
  method: "POST",
  body: z.object({ token: z.string().meta({ description: "The token to revoke" }) }),
  use: [sensitiveSessionMiddleware],
  requireHeaders: true,
  // …
```

Autres endpoints qui exigent `headers` : `signOut` (`requireHeaders: true`, `api/routes/sign-out.mjs`).

**Ce qui se passe sans `headers`** (lecture du code, non testé) :

- `auth.api.getSession({})` sans `headers` : le validateur de better-call renvoie `Headers is required` (`validator.mjs` : `if (options.requireHeaders && !context.headers) return { … message: "Headers is required" }`).
- `auth.api.listSessions({})` (`use: [freshSessionMiddleware]`) sans `headers` : `getSessionFromCtx` appelle `getSession` avec `headers: undefined`, l'erreur est avalée (`.catch(() => null)`), la session est `null`, et le middleware renvoie `UNAUTHORIZED`.
- `auth.api.updateUser({ body })` sans `headers` (`use: [sessionMiddleware]`) : `UNAUTHORIZED`.
- `auth.api.signInEmail({ body })` sans `headers` : pas de session requise, l'appel fonctionne (il ne lit pas de cookie). Mais il passe par `formCsrfMiddleware`, qui ne bloque que si des en-têtes Fetch Metadata sont présents.
- `auth.api.setPassword({ body })` sans `headers` : endpoint serveur seul (`createAuthEndpoint.serverOnly`), `use: [sensitiveSessionMiddleware]`, donc `UNAUTHORIZED`.

Exemple documenté (`docs/content/docs/concepts/api.mdx`) :

```ts
// calling get session on the server
// …
headers: await headers() // some endpoints might require headers
```

---

## 2. Déclarer un endpoint : `createAuthEndpoint`

**Réponse courte.** `createAuthEndpoint` est une fine enveloppe autour de better-call. Forme `(path, options, handler)` ou `(options, handler)`. Les options utiles : `method`, `body`, `query`, `use`, `requireHeaders`, `requireRequest`, `metadata`, `cloneRequest`, `disableBody`.

Code (`@better-auth/core/dist/api/index.mjs`) :

```ts
function createAuthEndpoint(...args) {
  if (args.length === 3) {
    const [path, options, handler] = args
    return createEndpointWithAuthContext(path, options, wrapEndpointHandler(handler, options))
  }
  const [options, handler] = args
  return createEndpointWithAuthContext(options, wrapEndpointHandler(handler, options))
}
```

**Middlewares `use`** (ceux que j'ai vus dans le code 1.7.5) :

| Middleware                                                        | Source                                     | Effet                                                                                                                              |
| ----------------------------------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `sessionMiddleware`                                               | `api/routes/session.mjs`                   | Exige une session valide (cookie via `headers`), sinon `UNAUTHORIZED`.                                                             |
| `sensitiveSessionMiddleware`                                      | idem                                       | Exige une session « authoritative » (`getAuthoritativeSessionFromCtx`).                                                            |
| `freshSessionMiddleware`                                          | idem                                       | Session valide et récente : `FORBIDDEN` / `SESSION_NOT_FRESH` si `now - createdAt >= freshAge` (sauf `freshAge === 0`).            |
| `requestOnlySessionMiddleware`                                    | idem                                       | Session exigée seulement si l'appel porte une requête ou des en-têtes. Appel serveur sans en-têtes : passe, session `null`. |
| `originCheck(getter)`                                             | `api/middlewares/origin-check.mjs`         | Valide l'URL retournée par `getter` contre `trustedOrigins`.                                                                       |
| `formCsrfMiddleware`                                              | idem                                       | Protection CSRF par Fetch Metadata (utilisée par `signInEmail`, `signUpEmail`).                                                    |
| `requireResourceOwnership(config)`                                | `api/middlewares/authorization.mjs`        | Charge la ressource par id, exige `resource[ownerField] === session.user.id`. Exporté, **non utilisé** par les endpoints built-in. |
| `requireOrgRole(config)`                                          | idem                                       | Exige un membre d'organisation avec un rôle autorisé. Exporté, **non utilisé** par les endpoints built-in.                         |
| `adminMiddleware`                                                 | `plugins/admin/routes.mjs`                 | Exige seulement une session authoritative (pas de rôle). Le rôle est vérifié dans le handler.                                      |
| `orgMiddleware`, `requestOnlySessionMiddleware`                   | `plugins/organization/routes/crud-org.mjs` | Utilisés par `/organization/check-slug`.                                                                                           |
| `stripeSessionMiddleware`, `referenceMiddleware(options, action)` | plugin Stripe, `middleware.ts`             | Voir section 6.                                                                                                                    |

Exemples de `use` réels :

```ts
// api/routes/session.mjs — listSessions
use: [freshSessionMiddleware],
// api/routes/account.mjs — unlinkAccount
use: [freshSessionMiddleware],
// api/routes/update-user.mjs — updateUser
use: [sessionMiddleware],
// api/routes/sign-in.mjs — signInEmail
use: [formCsrfMiddleware],
// api/routes/password.mjs — requestPasswordReset
use: [originCheck((ctx) => ctx.body.redirectTo)]
```

**Endpoints publics (sans session).** `signInEmail`, `signUpEmail` (`formCsrfMiddleware` seulement), `requestPasswordReset` (`originCheck` seulement), `callbackOAuth`, `ok`, `error`. Ils n'ont pas de `use` de session. `getSession` lit le cookie lui-même dans le handler.

**Endpoint serveur seul.** `createAuthEndpoint.serverOnly` pose `metadata.SERVER_ONLY = true` :

```ts
// @better-auth/core/dist/api/index.mjs
createAuthEndpoint.serverOnly = (options, handler) =>
  createAuthEndpoint(withServerOnly(options), handler)
```

Le routeur ignore ces endpoints (better-call, `router.mjs`) :

```ts
for (const endpoint of Object.values(endpoints)) {
  if (!endpoint.options || !endpoint.path) continue;
  if (endpoint.options?.metadata?.SERVER_ONLY) continue;
  const methods = /* … */;
  for (const method of methods) addRoute(router, method, endpoint.path, endpoint);
}
```

Exemple réel (`api/routes/update-user.mjs`) :

```ts
const setPassword = createAuthEndpoint.serverOnly(
  {
    method: 'POST',
    body: z.object({
      /* newPassword */
    }),
    use: [sensitiveSessionMiddleware],
  },
  async (ctx) => {
    /* … */
  },
)
```

Précision : un endpoint serveur seul **reste appelable** par `auth.api.setPassword(...)`. Il n'est retiré que du routeur HTTP. Il exige quand même une session (`sensitiveSessionMiddleware`).

Autre mécanisme, `metadata.scope: "server"` (`HIDE_METADATA` dans le core de `main`) : il masque l'endpoint de l'OpenAPI, **pas** du routeur. Voir section 6 (webhook Stripe).

---

## 3. Protections HTTP globales

**Origin / CSRF.** Appliquées au routeur seulement (`originCheckMiddleware`, `routerMiddleware` sur `/**`). Les requêtes GET, OPTIONS et HEAD sont exclues. La validation de l'origine n'a lieu que si la requête porte un cookie, ou si la validation est forcée.

```ts
// api/middlewares/origin-check.mjs
async function validateOrigin(ctx, forceValidate = false) {
  const headers = ctx.request?.headers
  if (!headers || !ctx.request) return
  const origin = headers.get('origin')
  const originHeader = origin || headers.get('referer') || ''
  const useCookies = headers.has('cookie')
  if (ctx.context.skipCSRFCheck) return
  // …
  if (!(forceValidate || useCookies)) return
  // …
  const trustedOrigins = Array.isArray(ctx.context.options.trustedOrigins)
    ? ctx.context.trustedOrigins
    : [
        /* … */
      ]
  if (!trustedOrigins.some((origin) => matchesOriginPattern(originToValidate, origin))) {
    // …
    throw APIError.from('FORBIDDEN', BASE_ERROR_CODES.INVALID_ORIGIN)
  }
}
```

**trustedOrigins.** Calculé par `getTrustedOrigins` (`context/helpers.mjs`) : l'origine de `baseURL` (ou les `allowedHosts` en baseURL dynamique), plus la liste de la config. `options.trustedOrigins` peut aussi être une fonction (`await ctx.context.options.trustedOrigins?.(ctx.request)`).

**Désactivations.** `advanced.disableCSRFCheck` (CSRF seul), `advanced.disableOriginCheck` (valeur héritée : désactive aussi le CSRF tant que `disableCSRFCheck` n'est pas posé, avec avertissement de dépréciation), `skipOriginCheck` (true par défaut en test).

**`disabledPaths`.** Liste de chemins normalisés ; le routeur répond `404` pour un chemin listé. Ce contrôle n'existe **que** sur le routeur HTTP : `auth.api.<endpoint>` n'est pas bloqué.

**Rate limiting.** Dans `onRequest` du routeur, donc HTTP seulement. Activé par défaut en production (`enabled: options.rateLimit?.enabled ?? isProduction`), `window` 10 s, `max` 100 (`context/create-context.mjs`). Règles spéciales par défaut :

```ts
// api/rate-limiter/index.mjs — getDefaultSpecialRules
pathMatcher(path) {
  return path.startsWith("/sign-in") || path.startsWith("/sign-up") || path.startsWith("/change-password") || path.startsWith("/change-email");
},
window: 10,
max: 3
// …
pathMatcher(path) {
  return path === "/request-password-reset" || path === "/send-verification-email" || path.startsWith("/forget-password") || /* … */;
},
window: 60,
max: 3
```

Les plugins peuvent ajouter des règles (`plugin.rateLimit`, `pathMatcher`, `window`, `max`), et l'app peut définir `rateLimit.customRules` (fonction ou valeur, `false` = pas de limite). Stockage par défaut : mémoire, ou `secondaryStorage` si configuré.

---

## 4. Contrôles de propriété (ownership) des endpoints built-in

**Réponse courte.** Ils sont **écrits dans chaque endpoint**, par comparaison de l'id de l'utilisateur de la session. L'app n'a rien à fournir pour les ressources de base. Le helper générique `requireResourceOwnership` existe mais n'est pas utilisé par les endpoints built-in.

Exemples :

```ts
// api/routes/session.mjs — revokeSession (handler)
const token = ctx.body.token
if (
  (await ctx.context.internalAdapter.findSession(token))?.session.userId ===
  ctx.context.session.user.id
)
  try {
    await ctx.context.internalAdapter.deleteSession(token)
  } catch (error) {
    /* … */
  }
```

```ts
// api/routes/session.mjs — listSessions: filtered on the current user
const activeSessions = (
  await ctx.context.internalAdapter.listSessions(ctx.context.session.user.id, {
    onlyActiveSessions: true,
  })
).filter(/* … */)
```

```ts
// api/routes/account.mjs — list accounts
const accounts = await c.context.internalAdapter.findAccounts(session.user.id)
```

```ts
// api/routes/update-user.mjs — the id comes from the session, not from the body
const updatedUser = await ctx.context.internalAdapter.updateUser(session.user.id, {
  /* … */
})
```

Le helper générique, à la disposition de l'app et des plugins, est dans `api/middlewares/authorization.mjs` :

```ts
if (resource[ownerField] !== session.user.id) {
  if (config.forbiddenError) throw APIError.from(forbiddenStatus, config.forbiddenError);
  throw new APIError(forbiddenStatus);
}
return { verifiedResource: resource };
```

Pour les organisations, la vérification est aussi inline (endpoint `organization/…`, `findMemberByOrgId({ userId, organizationId })`, puis `hasPermission`).

---

## 5. Contrôle d'accès : `createAccessControl`, statements, rôles, admin, organisation

### 5.1 Noyau : `createAccessControl` et `role`

```ts
// plugins/access/access.mjs
function createAccessControl(s) {
  return {
    newRole(statements) {
      return role(statements)
    },
    statements: s,
  }
}
```

`role(statements).authorize(request, connector)` accepte `{ resource: ["action", …] }` (ET par défaut) ou `{ resource: { actions, connector: "OR" } }`. Une ressource absente des statements est refusée en mode `AND`.

### 5.2 Plugin admin

Statements et rôles par défaut (`plugins/admin/access/statement.mjs`) : `defaultRoles = { admin: adminAc, user: userAc }`. `adminAc` a `user` (create, list, set-role, ban, impersonate, delete, set-password, set-email, get, update) et `session` (list, revoke, delete). `userAc` n'a aucun droit.

`hasPermission` (`plugins/admin/has-permission.mjs`) :

```ts
const hasPermission = (input) => {
  if (input.userId && input.options?.adminUserIds?.includes(input.userId)) return true
  if (!input.permissions) return false
  const roles = (input.role || input.options?.defaultRole || 'user').split(',')
  const acRoles = input.options?.roles || defaultRoles
  for (const role of roles) if (acRoles[role]?.authorize(input.permissions)?.success) return true
  return false
}
```

Options vérifiées : `adminRoles` (défaut `["admin"]`, doit exister dans `roles`), `adminUserIds`, `defaultRole` (défaut `"user"`), `roles`, `ac` (`plugins/admin/admin.mjs`).

Les routes admin vérifient le rôle **dans le handler** (`adminMiddleware` ne vérifie que la session). Exemple `setRole` :

```ts
// plugins/admin/routes.mjs
if (
  !hasPermission({
    userId: ctx.context.session.user.id,
    role: ctx.context.session.user.role,
    options: opts,
    permissions: { user: ['set-role'] },
  })
)
  throw APIError.from('FORBIDDEN', ADMIN_ERROR_CODES.YOU_ARE_NOT_ALLOWED_TO_CHANGE_USERS_ROLE)
```

Endpoint de vérification : `POST /admin/has-permission` (`userHasPermission`). Il exige une session quand la requête vient du HTTP, mais accepte `userId` ou `role` sans session côté serveur :

```ts
const session = await getAuthoritativeSessionFromCtx(ctx)
if (!session && (ctx.request || ctx.headers)) throw new APIError('UNAUTHORIZED')
if (!session && !ctx.body.userId && !ctx.body.role)
  throw new APIError('BAD_REQUEST', { message: 'user id or role is required' })
```

### 5.3 Plugin organisation

Statements et rôles par défaut (`plugins/organization/access/statement.mjs`) : ressources `organization` (update, delete), `member` (create, update, delete), `invitation` (create, cancel), `team` (create, update, delete), `ac` (create, read, update, delete). Rôles : `ownerAc` (tout), `adminAc` (sans `organization.delete`), `memberAc` (`ac: ["read"]` seulement).

Vérification inline dans chaque route, par exemple `createOrgRole` :

```ts
// plugins/organization/routes/crud-access-control.mjs
permissions: { ac: ["create"] },
role: member.role
```

Équipes : `permissions: { team: ["create"] }` (`routes/crud-team.mjs`).

**Dynamic access control.** Si `dynamicAccessControl.enabled` est vrai, `hasPermission` lit la table `organizationRole` de l'organisation, puis fusionne ses permissions dans les rôles (`plugins/organization/has-permission.mjs`). Le nombre de rôles est limité par `maximumRolesPerOrganization`.

Endpoint de vérification : `createHasPermission` → `/organization/has-permission` (`plugins/organization/organization.mjs`). Il charge le membre de l'organisation active, sinon `USER_IS_NOT_A_MEMBER_OF_THE_ORGANIZATION` (`UNAUTHORIZED`).

### 5.4 Vérifications côté client

Elles sont calculées **dans le navigateur** avec les rôles passés au client. Ce n'est pas une garantie de sécurité :

```ts
// plugins/admin/client.mjs
getActions: () => ({ admin: { checkRolePermission: (data) => {
  return hasPermission({
    role: data.role,
    options: { ac: options?.ac, roles },
    permissions: data.permissions
  });
} } }),
```

```ts
// plugins/organization/client.mjs
organization: {
  checkRolePermission: (data) => {
    return clientSideHasPermission({
      role: data.role,
      options: { ac: options?.ac, roles },
      permissions: data.permissions,
    })
  }
}
```

Pour une décision réelle, passer par l'endpoint serveur (`admin/has-permission`, `organization/has-permission`).

### 5.5 Comment l'app définit ou surcharge

- Admin : `admin({ ac, roles, adminRoles, adminUserIds, defaultRole })`. Le rôle est stocké dans `user.role` (chaîne séparée par des virgules).
- Organisation : `organization({ ac, roles, dynamicAccessControl: { enabled: true, … }, teams: { enabled: true } })`.
- Ces options sont lues dans `hasPermission` et dans `hasPermission` des routes (`options.roles`, `options.ac`).

Ce que j'ai vérifié : les noms de ces options dans le code. Non confirmé : la signature TypeScript exacte de `roles` et `ac` dans l'option `organization` (je n'ai pas relu `organization.mjs` en entier).

---

## 6. Plugins de paiement : `authorizeReference` (Stripe)

Source : `packages/stripe/src/types.ts` et `middleware.ts` (branche `main`, lecture 2026-12-26). Non trouvé dans la copie locale.

### 6.1 Signature complète (`types.ts`)

```ts
export type AuthorizeReferenceAction =
  | "upgrade-subscription"
  | "list-subscription"
  | "cancel-subscription"
  | "restore-subscription"
  | "billing-portal";

// … in SubscriptionOptions:
authorizeReference?:
  | ((
      data: {
        user: User & Record<string, any>;
        session: Session & Record<string, any>;
        referenceId: string;
        action: AuthorizeReferenceAction;
      },
      ctx: GenericEndpointContext,
    ) => Promise<boolean>)
  | undefined;
```

La valeur de retour est un booléen. `false` → `UNAUTHORIZED`. Il n'y a **pas** de paramètre `resource` ni de type de ressource.

### 6.2 Quand il est appelé

`referenceMiddleware(options, action)` est placé dans `use` de cinq endpoints (`routes.ts`), toujours après `stripeSessionMiddleware` :

```ts
// routes.ts — /subscription/upgrade
use: [
  stripeSessionMiddleware,
  referenceMiddleware(options, "upgrade-subscription"),
  originCheck((c) => { /* … */ }),
// …
// routes.ts — /subscription/cancel         → referenceMiddleware(options, "cancel-subscription")
// routes.ts — /subscription/restore        → referenceMiddleware(options, "restore-subscription")
// routes.ts — /subscription/list           → referenceMiddleware(options, "list-subscription")
// routes.ts — /subscription/billing-portal → referenceMiddleware(options, "billing-portal")
```

Logique (`middleware.ts`, `referenceMiddleware`) :

```ts
const customerType: CustomerType = ctx.body?.customerType || ctx.query?.customerType;
const explicitReferenceId: string | undefined = ctx.body?.referenceId || ctx.query?.referenceId;

if (customerType === "organization") {
  // requires options.organization.enabled and authorizeReference (else BAD_REQUEST AUTHORIZE_REFERENCE_REQUIRED)
  const referenceId = explicitReferenceId || ctxSession.session.activeOrganizationId;
  // … (BAD_REQUEST ORGANIZATION_REFERENCE_ID_REQUIRED when missing)
  const isAuthorized = await subscriptionOptions.authorizeReference({
    user: ctxSession.user,
    session: ctxSession.session,
    referenceId,
    action,
  }, ctx);
  if (!isAuthorized) throw APIError.from("UNAUTHORIZED", STRIPE_ERROR_CODES.UNAUTHORIZED);
  return { referenceId, customerType };
}

const referenceId = explicitReferenceId || ctxSession.user.id;

// not called: personal subscription, no explicit referenceId or the caller's own id
if (!explicitReferenceId || explicitReferenceId === ctxSession.user.id) {
  return { referenceId, customerType: "user" as CustomerType };
}

if (!subscriptionOptions.authorizeReference) {
  throw APIError.from("BAD_REQUEST", STRIPE_ERROR_CODES.REFERENCE_ID_NOT_ALLOWED);
}
const isAuthorized = await subscriptionOptions.authorizeReference({ /* … */ }, ctx);
if (!isAuthorized) throw APIError.from("UNAUTHORIZED", STRIPE_ERROR_CODES.UNAUTHORIZED);
```

Résumé :

- **Appelé** : pour `customerType: "organization"` (toujours, y compris si `referenceId` vient de `activeOrganizationId`) ; pour un `customerType` utilisateur avec un `referenceId` différent de `user.id`.
- **Non appelé** : pour un abonnement utilisateur sans `referenceId`, ou avec `referenceId === user.id`.
- **Non appelé du tout** : `POST /stripe/webhook`, `GET /subscription/success`. Ils n'ont pas de `referenceMiddleware` (voir 6.4).
- **Valeur par défaut si non fourni** : pas de callback = refus. Pour une organisation, `BAD_REQUEST AUTHORIZE_REFERENCE_REQUIRED` ; pour un `referenceId` explicite d'un autre utilisateur, `BAD_REQUEST REFERENCE_ID_NOT_ALLOWED`. Le cas « soi-même » passe sans callback.

### 6.3 Exemples de la documentation (copiés)

Documentation Stripe (`docs/content/docs/plugins/stripe.mdx`), section « Advanced Usage > Using with Organizations > Authorization » :

```ts
subscription: {
  // ... other subscription options
  authorizeReference: async ({ user, referenceId, action }) => {
    const member = await db.members.findFirst({
      where: {
        userId: user.id,
        organizationId: referenceId,
      },
    })

    return member?.role === 'owner' || member?.role === 'admin'
  }
}
```

Documentation Stripe, liste des abonnements :

```ts
authorizeReference: async ({ user, session, referenceId, action }) => {
  if (action === 'list-subscription') {
    const org = await db.member.findFirst({
      where: { organizationId: referenceId, userId: user.id },
    })
    return org?.role === 'owner'
  }
  // Check if the user has permission to list subscriptions for this reference
  return true
}
```

Remarque : l'exemple Chargebee (`docs/content/docs/plugins/chargebee.mdx`) utilise les actions `"create-subscription"`, `"update-subscription"`, `"cancel-subscription"`, `"billing-portal"`. Ces noms ne sont **pas** ceux du type Stripe (`upgrade-subscription`, etc.). Je ne peux pas confirmer les valeurs de Chargebee : son code n'est pas dans le dépôt.

### 6.4 Webhook et succès : pas d'autorisation par `referenceId`

Webhook Stripe (`routes.ts`, `stripeWebhook`) : pas de session, pas de `referenceMiddleware`. L'authentification est la signature Stripe (`stripe-signature`), vérifiée avant traitement. Le `referenceId` vient des métadonnées créées côté serveur.

```ts
const sig = ctx.request.headers.get('stripe-signature')
if (!sig) {
  throw APIError.from('BAD_REQUEST', STRIPE_ERROR_CODES.STRIPE_SIGNATURE_NOT_FOUND)
}
```

Succès (`/subscription/success`) : vérifie seulement la session, puis lit `subscriptionId` dans les métadonnées de la session Checkout. Commentaire du code : « The metadata is set server-side when creating the checkout session, so it cannot be tampered with — no ownership check needed. »

### 6.5 Polar et autres

- **Polar** (`docs/content/docs/plugins/polar.mdx`) : aucun mot `authoriz` dans la doc. Le `referenceId` est transmis au checkout et aux métadonnées (`referenceId: organizationId`). Je n'ai pas trouvé de callback d'autorisation. Le code du plugin Polar n'est pas dans le dépôt (seul le fournisseur social Polar est dans `packages/core`). **Non confirmé** : absence totale de callback côté code Polar.
- **Chargebee** : callback `authorizeReference` documenté (voir 6.3). Code absent du dépôt.
- **Dodo Payments** (`docs/content/docs/plugins/dodopayments.mdx`) : rien trouvé sur l'autorisation.

---

## 7. Règles de l'app sur les endpoints built-in ou des plugins

### 7.1 `hooks.before` / `hooks.after` (config)

Un seul handler `createAuthMiddleware` par hook (doc `concepts/hooks.mdx` : « Each hook (before / after) takes a single middleware function, not an array »). Le handler reçoit `ctx.path`, `ctx.body`, `ctx.headers`, `ctx.context`. Il branche sur `ctx.path`.

Refuser un appel : lever une `APIError`. Exemple de la doc :

```ts
import { createAuthMiddleware, APIError } from 'better-auth/api'

export const auth = betterAuth({
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== '/sign-up/email') {
        return
      }
      if (!ctx.body?.email.endsWith('@example.com')) {
        throw new APIError('BAD_REQUEST', {
          message: 'Email must end with @example.com',
        })
      }
    }),
  },
})
```

Modifier le contexte : le handler peut retourner `{ context: { … } }` (`runBeforeHooks` fusionne `body` et `headers`).

Pipeline (`api/dispatch.mjs`) : `getHooks` collecte `authContext.options.hooks.before`, puis les `plugin.hooks.before` de chaque plugin. Chaque hook a un `matcher`. Un hook dont le `matcher` lève une erreur fait échouer l'appel (`INTERNAL_SERVER_ERROR`). Les hooks `after` reçoivent la réponse et peuvent la remplacer (`ctx.json(...)`).

Ordre : HTTP = origin check du routeur → handler dispatch → hooks. `auth.api` = hooks seulement (pas de check d'origine ni de rate limit). Doc : « Calling an endpoint as a plain function deliberately skips hooks; `dispatchAuthEndpoint` is the supported way to opt back in. »

### 7.2 Hooks de plugin avec `matcher`

Exemple réel, plugin `phone-number` (`plugins/phone-number/index.mjs`) : refuse la modification du téléphone via `/update-user` :

```ts
hooks: { before: [{
  matcher: (ctx) => ctx.path === "/update-user" && "phoneNumber" in ctx.body && ctx.body.phoneNumber !== null,
  handler: createAuthMiddleware(async (_ctx) => {
    throw APIError.from("BAD_REQUEST", PHONE_NUMBER_ERROR_CODES.PHONE_NUMBER_CANNOT_BE_UPDATED);
  })
}] },
```

Exemple réel, plugin `admin` (`plugins/admin/admin.mjs`), hook `after` sur `/list-sessions` qui filtre les sessions `impersonatedBy` :

```ts
hooks: { after: [{
  matcher(context) {
    return context.path === "/list-sessions";
  },
  handler: createAuthMiddleware(async (ctx) => {
    const response = await getEndpointResponse(ctx);
    if (!response) return;
    const newJson = response.filter((session) => !session.impersonatedBy);
    return ctx.json(newJson);
  })
}] },
```

Le plugin Stripe n'a pas de `hooks` (vérifié dans `index.ts`). Sa logique webhook est dans les fonctions internes de `hooks.ts`, sans passer par `hooks.before`.

### 7.3 `databaseHooks`

Déclarés par les plugins dans `init()` ou par l'app dans la config. Exemple réel, plugin admin :

```ts
init() {
  return { options: { databaseHooks: {
    user: { create: { async before(user) {
      return { data: { role: options?.defaultRole ?? "user", ...user } };
    } } }
  } } };
},
```

Refus : la doc (`docs/content/docs/concepts/database.mdx`, exemple ligne ~968) lève une `APIError` dans `before` :

```ts
before: async (user, ctx) => {
  if (user.isAgreedToTerms === false) {
    throw new APIError('BAD_REQUEST', {
      message: 'User must agree to the TOS before signing up.',
    })
  }
  return { data: user }
}
```

**Non confirmé** : sur quelles voies d'écriture ces `databaseHooks` s'exécutent (routes HTTP, `auth.api`, appels internes). Je ne les ai pas tracés jusqu'à l'adaptateur.

---

## 8. Déclarer des endpoints dans un plugin, et typage côté client

**Forme d'un plugin** (exemple `phone-number`, `plugins/phone-number/index.mjs`) : un objet avec `id`, `version`, `init`, `hooks`, `endpoints`, `schema`, `rateLimit`. Les `endpoints` sont fusionnés dans `auth.api` (`toAuthEndpoints`) et dans le routeur.

Exemple réel (Stripe, `index.ts`) : endpoints conditionnels, typés selon l'option :

```ts
return {
  id: "stripe",
  version: PACKAGE_VERSION,
  endpoints: {
    stripeWebhook: stripeWebhook(options),
    ...((options.subscription?.enabled
      ? subscriptionEndpoints
      : {}) as O["subscription"] extends { enabled: true }
        ? typeof subscriptionEndpoints
        : {}),
  },
  // …
```

Protection d'un endpoint de plugin : mêmes outils que le core. `use: [stripeSessionMiddleware, referenceMiddleware(…)]`, `originCheck(…)`, `SERVER_ONLY` via `createAuthEndpoint.serverOnly`.

**Typage côté client.** Le plugin client déclare `$InferServerPlugin`, qui reprend le type du plugin serveur. Exemple Stripe (`packages/stripe/src/client.ts`) :

```ts
return {
  id: "stripe-client",
  version: PACKAGE_VERSION,
  $InferServerPlugin: {} as ReturnType<typeof stripe<
    O["subscription"] extends true
      ? { stripeClient: any; stripeWebhookSecret: string; subscription: { enabled: true; plans: StripePlan[] } }
      : { stripeClient: any; stripeWebhookSecret: string }
  >>,
  // …
```

Le plugin client admin ajoute `pathMethods` (`"/admin/list-users": "GET"`, etc.) et `getActions` (`checkRolePermission`, voir 5.4).

**Non confirmé** : le mécanisme de type-inférence complet côté `createAuthClient` (je n'ai pas lu les types d'inférence du client). Je ne peux affirmer que la liaison `$InferServerPlugin` → méthodes typées, sans l'avoir tracée.

---

## 9. Appels sans utilisateur (jobs, webhooks, serveur à serveur)

- **La règle dépend de l'endpoint.** `auth.api.*` sans `headers` est refusé sur les endpoints qui exigent une session par middleware (`sessionMiddleware`, `freshSessionMiddleware`, `sensitiveSessionMiddleware`).
- **Appel serveur de confiance.** D'autres endpoints vérifient la session dans leur handler, seulement si l'appel porte une requête ou des en-têtes. Sans l'un ni l'autre, l'appel passe sans contrôle de droits et le serveur désigne l'utilisateur concerné dans `body` :

```ts
// plugins/organization/routes/crud-org.mjs — createOrganization
const session = await getSessionFromCtx(ctx);
if (!session && (ctx.request || ctx.headers)) throw APIError.fromStatus("UNAUTHORIZED");
let user = session?.user || null;
if (!user) {
  if (!ctx.body.userId) throw APIError.fromStatus("UNAUTHORIZED");
  user = await ctx.context.internalAdapter.findUserById(ctx.body.userId);
}
// …
const isSystemAction = !session && ctx.body.userId;
if (!canCreateOrg && !isSystemAction) throw APIError.from("FORBIDDEN", /* … */);
```

  Même forme dans `plugins/admin/routes.mjs` (`createUser`, `userHasPermission`).
- **Endpoints qui passent sans session côté serveur.** `requestOnlySessionMiddleware` (sans `request` ni `headers`, passe avec session `null`) ; `userHasPermission` (`/admin/has-permission`, accepte `userId` ou `role` sans session côté serveur). Ce sont des capacités réservées au code serveur de l'app : elles ne doivent pas être exposées.
- **Endpoint serveur seul.** `auth.api.setPassword` (`createAuthEndpoint.serverOnly`) est retiré du routeur, mais exige quand même une session (`sensitiveSessionMiddleware`).
- **Webhook Stripe.** Non HTTP-protégé par session : c'est un endpoint public (`POST /stripe/webhook`, `metadata: { ...HIDE_METADATA }`). Il est authentifié par la signature `stripe-signature`. `authorizeReference` n'est jamais appelé pour lui. Le `referenceId` vient des métadonnées écrites par le serveur.
- **`HIDE_METADATA`.** Dans le core de `main`, `HIDE_METADATA = { scope: "server" }` (`packages/core/src/api/index.ts`). Ce drapeau masque l'endpoint de l'OpenAPI, **pas** du routeur HTTP. Non trouvé dans le core 1.7.5 local.

---

## Ce que l'application écrit

Setup typique, avec billing : l'app écrit la configuration, pas de logique d'autorisation par ressource.

1. **Rôles** (si admin ou organisation) : `admin({ ac, roles, adminRoles, adminUserIds })` ou `organization({ ac, roles })`, avec les statements de `createAccessControl`.
2. **Callback Stripe** (si abonnements d'organisation ou d'autres `referenceId`) : `authorizeReference` (copie de la doc, voir 6.3). Il renvoie `true`/`false` pour l'action reçue.
3. **Règles globales** (optionnel) : `hooks.before` avec `throw new APIError(...)` (voir 7.1).
4. **Logique métier** (ce que Better Auth ne couvre pas) : écrite dans l'app, dans les endpoints ou services qui touchent les ressources de facturation.

Forme minimale de la configuration (les noms d'options sont ceux des sources lues ; les valeurs sont à remplir) :

```ts
betterAuth({
  plugins: [
    stripe({
      subscription: {
        enabled: true,
        plans: /* … */,
        authorizeReference: /* voir 6.3 */,
      },
    }),
  ],
  hooks: { before: /* voir 7.1 */ },
});
```

## Ce que Better Auth ne fait pas

- **Pas de moteur de politiques générique** (action + appelant + ressource). Chaque endpoint a sa propre logique, et `authorizeReference` est un callback booléen qui ne reçoit ni la ressource ni son type, seulement un `referenceId: string`.
- **Pas de propriété automatique pour les endpoints de plugin.** Le plugin doit l'écrire (Stripe le fait avec `referenceMiddleware`, mais seulement pour les 5 actions listées).
- **Pas d'autorisation sur le webhook Stripe** (il est authentifié par signature, pas par `authorizeReference`).
- **Les contrôles du routeur HTTP ne s'appliquent pas à `auth.api`** : ni `originCheck`, ni rate limit, ni `disabledPaths`.
- **Les vérifications de rôle côté client (`checkRolePermission`) ne sont pas une garantie.** Seul l'endpoint serveur (`/admin/has-permission`, `/organization/has-permission`) est une décision.
- **Pas de règle unique pour les appels serveur** : selon l'endpoint, un appel sans `headers` est refusé ou considéré comme fiable (section 9).
- **`requireResourceOwnership` et `requireOrgRole` existent mais ne sont pas appliqués par les endpoints built-in** : chaque endpoint built-in écrit sa propre comparaison.

## Points non confirmés

1. **Version du plugin Stripe** : lu sur `main`, pas sur une version publiée. La version utilisée par l'app peut différer.
2. **Chargebee** : valeurs d'action et code du plugin non vérifiés (code absent du dépôt).
3. **Polar** : absence de callback d'autorisation confirmée seulement par la doc, pas par le code du plugin (absent du dépôt).
4. **`HIDE_METADATA`** : présent dans le core de `main`, non trouvé dans le core 1.7.5 local.
5. **Exécution des `databaseHooks`** : quelles voies d'écriture les déclenchent (non tracé jusqu'à l'adaptateur).
6. **Inférence des types client** : mécanisme complet non tracé (seulement `$InferServerPlugin`).
7. **`organization({ roles, ac })`** : signature TypeScript exacte non relue ; contenu complet de `ownerAc`/`adminAc` non relu en entier.
8. **Comportements sans `headers` (section 1)** : déduits du code (validateur, `.catch(() => null)`), non exécutés.
