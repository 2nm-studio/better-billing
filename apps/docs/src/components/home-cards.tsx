import { Card, Cards } from 'fumadocs-ui/components/card'

/** Un tracé par intention, sur la même grille et la même épaisseur. */
const ICONS = {
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0',
  blocks: 'M4 4h7v7H4zM13 13h7v7h-7zM4 13h7v7H4zM14 3l7 7',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2',
  code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16',
  database:
    'M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  file: 'M6 3h9l4 4v14H6zM15 3v4h4M9 13h7M9 17h5',
  link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5',
  send: 'M21 3 3 10.5l7 3 3 7zM10 13.5 21 3',
  steps: 'M4 20h5v-6H4zM9.5 14h5V9h-5zM15 9h5V4h-5z',
  wallet: 'M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l12-3v3M16 13.5h1',
} as const

const Icon = ({ name }: { readonly name: keyof typeof ICONS }) => (
  <svg
    aria-hidden="true"
    fill="none"
    height="16"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth="1.75"
    viewBox="0 0 24 24"
    width="16"
  >
    <path d={ICONS[name]} />
  </svg>
)

const GROUPS = [
  {
    cards: [
      [
        'blocks',
        'Écrire un plugin',
        'L’assembler avec d’autres et appeler ses fonctions.',
        'composition',
      ],
      [
        'database',
        'Garder les données chez vous',
        'Vos tables, dans votre base, avec votre ORM.',
        'data',
      ],
      ['code', 'Voir votre API', 'OpenAPI et AsyncAPI, sur une page.', 'api-reference'],
    ],
    title: 'Démarrer',
  },
  {
    cards: [
      [
        'wallet',
        'Noter un paiement reçu',
        'Espèces, virement, chèque : déclarer puis valider.',
        'payments',
      ],
      ['link', 'Faire payer en ligne', 'Un lien, une page, sans compte.', 'checkout-portal'],
    ],
    title: 'Encaisser',
  },
  {
    cards: [
      [
        'file',
        'Émettre un devis ou une facture',
        'Avoirs, acomptes et reçus compris.',
        'invoicing',
      ],
      [
        'send',
        'Envoyer et relancer',
        'La facture par e-mail, puis des rappels.',
        'invoicing-delivery',
      ],
    ],
    title: 'Facturer',
  },
  {
    cards: [
      [
        'clock',
        'Agir à heure fixe',
        'Une tâche planifiée, avec l’horloge de votre choix.',
        'scheduled-tasks',
      ],
      [
        'steps',
        'Enchaîner des actions',
        'Un workflow qui s’arrête quand c’est réglé.',
        'workflows',
      ],
      [
        'bell',
        'Envoyer vos messages',
        'Une seule fois, par le moteur que vous choisissez.',
        'notifications',
      ],
    ],
    title: 'Automatiser et prévenir',
  },
] as const

/** Les entrées de l'accueil, rangées comme la barre latérale. */
export const HomeCards = () => (
  <>
    {GROUPS.map(({ cards, title }) => (
      <section key={title}>
        <h3>{title}</h3>
        <Cards>
          {cards.map(([icon, name, description, page]) => (
            <Card
              description={description}
              href={`/docs/manual/${page}`}
              icon={<Icon name={icon} />}
              key={page}
              title={name}
            />
          ))}
        </Cards>
      </section>
    ))}
  </>
)
