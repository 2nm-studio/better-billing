import { contract } from '../../../core/index.js'

export const subscriptionsApi = contract('subscriptions', 1, {
  title: 'Abonnements',
  description: 'Les plans, les offres, les périodes et les places.',
  tags: {
    plans: { title: 'Plans' },
    contracts: { title: 'Souscriptions' },
    offers: { title: 'Offres' },
  },
})
