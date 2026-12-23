/** Un événement : l'enveloppe CloudEvents 1.0, commune à tous, et ses `data`. */
export interface CloudEvent<Data = unknown> {
  /** Au nom de qui le fait a eu lieu : la référence de l'appelant. */
  readonly authid?: string
  readonly authtype?: string
  /** L'événement qui a provoqué celui-ci. */
  readonly causationid?: string
  readonly data: Data
  readonly datacontenttype: 'application/json'
  /** Unique : sert à ne pas traiter deux fois le même fait. */
  readonly id: string
  /** Le plugin qui annonce. */
  readonly source: string
  /** Version de la norme CloudEvents, pas de l'événement. */
  readonly specversion: '1.0'
  /** Ce que le fait concerne. */
  readonly subject?: string
  readonly time: string
  /** Genre et version. */
  readonly type: string
}
