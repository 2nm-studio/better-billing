# @2nm-studio/better-billing-notchpay

Prestataire Notch Pay : Orange Money et MTN MoMo au Cameroun.

## Installer

```sh
pnpm add @2nm-studio/better-billing @2nm-studio/better-billing-notchpay zod
```

## Brancher

La clé publique ouvre les paiements ; la clé de hachage sert à vérifier les appels de Notch Pay. Gardez-les dans l’environnement du serveur.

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

[Manuel des paiements](https://github.com/2nm-studio/better-billing/blob/develop/apps/docs/content/docs/manual/payments.mdx) · MIT © 2NM Studio
