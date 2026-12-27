# @2nm-studio/better-billing-notchpay

Le prestataire [Notch Pay](https://notchpay.co) de [Better Billing](https://github.com/2nm-studio/better-billing) : paiements **Orange Money** et **MTN MoMo** au Cameroun, en paiement direct.

## Ce qu’il fait

- Le payeur saisit son numéro et confirme sur son téléphone, sans page de redirection à construire.
- Deux moyens : `orange_money_cm` et `mtn_momo_cm`, avec leurs logos ; vous pouvez n’en garder qu’un.
- Devise `XAF`, de 100 à 5 000 000.
- L’état revient par le webhook signé de Notch Pay, ou par la tâche `payments.verify` qui le demande.
- Une demande restée sans réponse expire (30 minutes par défaut).
- Plusieurs comptes Notch Pay côte à côte, avec une pastille pour les distinguer (« Démo »).
- Deux clés de signature acceptées à la fois, le temps d’en changer.
- Un refus de Notch Pay devient une erreur Billing : `PAYMENT_REFUSED`, `PROVIDER_BUSY`, `PROVIDER_MISCONFIGURED` ; sans numéro, `PHONE_REQUIRED`.

## Installer

```sh
pnpm add @2nm-studio/better-billing @2nm-studio/better-billing-notchpay zod
```

## Brancher

Gardez les clés dans l’environnement du serveur.

```ts
import { payments } from '@2nm-studio/better-billing/payments'
import { webhooks } from '@2nm-studio/better-billing/webhooks'
import { notchPayProvider, notchPayWebhook } from '@2nm-studio/better-billing-notchpay'

plugins: [
  payments({
    providers: [
      notchPayProvider({
        publicKey: process.env.NOTCHPAY_PUBLIC_KEY!,
        webhookHashKey: process.env.NOTCHPAY_HASH_KEY,
      }),
    ],
  }),
  webhooks({ receives: [notchPayWebhook()] }),
]
```

Déclarez chez Notch Pay `/api/billing/webhooks/payments/notchpay` sur votre domaine ; `billing.webhooks.listAddresses` donne l’adresse exacte.

## Options de `notchPayProvider`

| Option                              | Effet                                                                                                                                                |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `publicKey`                         | obligatoire : `pk_test_…` en bac à sable, `pk_live_…` ensuite                                                                                        |
| `privateKey`                        | la clé privée (`sk_…`), inutile pour encaisser : Notch Pay ne l’exige que pour le solde, les virements, les bénéficiaires et la gestion des webhooks |
| `webhookHashKey`                    | vérifie les appels de Notch Pay ; une clé, ou deux pendant une rotation                                                                              |
| `methods`                           | les moyens proposés                                                                                                                                  |
| `callbackUrl`                       | où Notch Pay renvoie le payeur                                                                                                                       |
| `customer`                          | ce que vous savez du payeur (nom, adresse e-mail)                                                                                                    |
| `expiresAfterMinutes`               | délai d’expiration : 30 par défaut, 5 au moins                                                                                                       |
| `badge`                             | la pastille de ses boutons                                                                                                                           |
| `currencyPolicy`, `apiUrl`, `fetch` | politique de devise, adresse de l’API, fonction d’appel                                                                                              |

`notchPayWebhook({ id, path })` sert à un second compte : `id` est celui du prestataire dans `payments`.

[Manuel des paiements](https://github.com/2nm-studio/better-billing/blob/develop/apps/docs/content/docs/manual/payments.mdx) · MIT © 2NM Studio
