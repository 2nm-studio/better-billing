import { digestRepository } from '../../contract/index.js'

/** Ce que ce code demande au client Prisma : aucun client généré n'est nécessaire ici. */
export interface DigestClient {
  readonly digest_entries: {
    readonly groupBy: (query: {
      readonly _count: true
      readonly by: ['note']
      readonly orderBy: { readonly note: 'asc' }
    }) => PromiseLike<readonly { readonly _count: number; readonly note: string }[]>
  }
}

export const prismaDigest = digestRepository.prisma<DigestClient>(({ db }) => ({
  mostNoted: async () => {
    const groups = await db.digest_entries.groupBy({
      _count: true,
      by: ['note'],
      orderBy: { note: 'asc' },
    })
    const [top] = groups.toSorted((left, right) => right._count - left._count)
    return top ? { note: top.note, times: top._count } : null
  },
}))
