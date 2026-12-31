/** La facture : à payer, payée ou annulée. */
import type { DocumentData } from '@2nm-studio/better-billing/invoicing/contract'
import { Document, Link, Page, Text, View } from '@react-pdf/renderer'
import { Lines } from './lines.js'
import { Foot, Head, Parties, palette, styles } from './theme.js'

const headline = (data: DocumentData) => {
  if (data.state === 'paid') {
    return {
      detail: `${data.total} réglés${data.paidOn ? ` le ${data.paidOn}` : ''}`,
      meta: ['Payée le', data.paidOn] as const,
      title: 'Facture payée',
    }
  }
  if (data.state === 'voided') {
    return {
      detail: `Annulée le ${data.voidedOn}. Rien n’est à payer.`,
      meta: ['Annulée le', data.voidedOn] as const,
      title: 'Facture annulée',
    }
  }
  return {
    detail: data.dueOn ? `avant le ${data.dueOn}` : 'à réception',
    meta: ['Échéance', data.dueOn] as const,
    title: `${data.total} à payer`,
  }
}

export const Invoice = ({ data }: { data: DocumentData }) => {
  const colors = palette(data.colors)
  const shown = headline(data)
  const open = data.state === 'open'
  const url = open ? data.paymentUrl : undefined
  const { payment } = data.variables
  return (
    <Document
      author={data.issuer.name}
      creationDate={new Date(data.issuedAt)}
      title={`Facture ${data.number}`}
    >
      <Page size="A4" style={styles.page}>
        <Head
          data={data}
          meta={[['Numéro', data.number], ['Émise le', data.issuedOn], shown.meta]}
          title="Facture"
        />
        <Parties data={data} to="Facturé à" />
        <View
          style={[
            styles.between,
            {
              alignItems: 'center',
              backgroundColor: colors.secondary,
              borderRadius: 10,
              marginTop: 30,
              paddingHorizontal: 18,
              paddingVertical: 16,
            },
          ]}
        >
          <View>
            <Text style={{ fontSize: 20, fontWeight: 700, letterSpacing: -0.4, lineHeight: 1.2 }}>
              {shown.title}
            </Text>
            <Text style={[styles.soft, { marginTop: 3 }]}>{shown.detail}</Text>
          </View>
          {url ? (
            <Link
              src={url}
              style={{
                backgroundColor: colors.primary,
                borderRadius: 7,
                color: colors.onPrimary,
                fontSize: 10,
                fontWeight: 600,
                paddingHorizontal: 18,
                paddingVertical: 10,
                textDecoration: 'none',
              }}
            >
              Payer en ligne
            </Link>
          ) : null}
        </View>
        <Lines data={data} total={open ? 'Total à payer' : 'Total'} />
        {open && (payment || url) ? (
          <View style={{ marginTop: 34, width: 290 }} wrap={false}>
            <Text style={styles.label}>Comment payer</Text>
            {payment ? <Text style={[styles.soft, { marginTop: 4 }]}>{payment}</Text> : null}
            {url ? (
              <Link src={url} style={[styles.soft, { marginTop: 3 }]}>
                {url}
              </Link>
            ) : null}
          </View>
        ) : null}
        <Foot data={data} />
      </Page>
    </Document>
  )
}
