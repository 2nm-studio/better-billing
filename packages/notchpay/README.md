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

Ajoutez le plugin `webhooks` et remettez-lui le point de réception :

```ts
webhooks({ receives: [notchPayWebhook()] })
```

Avec `webhookHashKey`, déclarez chez Notch Pay `/api/billing/webhooks/payments/notchpay` sur votre
domaine ; `billing.webhooks.listAddresses` donne l'adresse exacte. Sans le plugin, la tâche
`payments.verify` demande l'état.
