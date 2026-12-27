# @2nm-studio/better-billing-admin-portal

Le portail d’administration de [Better Billing](https://github.com/2nm-studio/better-billing), servi par votre serveur sous `authorize`.

```ts
import { adminPortal } from '@2nm-studio/better-billing-admin-portal'

createBilling({
  database,
  authorize,
  plugins: [directory(people), branding({ brand }), adminPortal()],
})
```

`directory` et `branding` sont obligatoires. Le portail s’ouvre à `/api/billing/admin`.
