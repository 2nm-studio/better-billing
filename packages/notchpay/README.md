# @2nm-studio/better-billing-notchpay

Prestataire Notch Pay : Orange Money et MTN MoMo au Cameroun.

```ts
import { payments } from '@2nm-studio/better-billing/payments'
import { notchPayProvider } from '@2nm-studio/better-billing-notchpay'

payments({
  providers: [
    notchPayProvider({
      publicKey: process.env.NOTCHPAY_PUBLIC_KEY!,
      webhookHashKey: process.env.NOTCHPAY_HASH_KEY,
    }),
  ],
})
```

## Webhook

Avec `webhookHashKey`, déclarez chez Notch Pay `<basePath>/webhooks/payments/<identifiant>` sur votre
domaine. `basePath` est celui de `createBilling` (`/api/billing` par défaut), `identifiant` celui du
prestataire (`notchpay` par défaut). Le `basePath` d'un plugin ne déplace pas les webhooks.
