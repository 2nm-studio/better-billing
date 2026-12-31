/** L'avoir et la note de débit : ce qui corrige une facture, et pourquoi. */
import type { DocumentData } from '@2nm-studio/better-billing/invoicing/contract'
import { Document, Page, Text, View } from '@react-pdf/renderer'
import { Lines } from './lines.js'
import { Foot, Head, Parties, styles } from './theme.js'

const Adjustment = ({ data, title }: { data: DocumentData; title: string }) => (
  <Document
    author={data.issuer.name}
    creationDate={new Date(data.issuedAt)}
    title={`${title} ${data.number}`}
  >
    <Page size="A4" style={styles.page}>
      <Head
        data={data}
        meta={[
          ['Numéro', data.number],
          ['Émis le', data.issuedOn],
          ['Facture', data.settles?.number],
        ]}
        title={title}
      />
      <Parties data={data} to="Adressé à" />
      <View style={{ marginTop: 28 }}>
        <Text style={styles.label}>Motif</Text>
        <Text style={[styles.soft, { marginTop: 4 }]}>{data.reason}</Text>
      </View>
      <Lines data={data} total="Total" />
      {data.settles ? (
        <Text style={[styles.soft, { marginTop: 24 }]}>
          Reste à payer sur la facture {data.settles.number} : {data.settles.due}
        </Text>
      ) : null}
      <Foot data={data} />
    </Page>
  </Document>
)

export const CreditNote = ({ data }: { data: DocumentData }) => (
  <Adjustment data={data} title="Avoir" />
)

export const DebitNote = ({ data }: { data: DocumentData }) => (
  <Adjustment data={data} title="Note de débit" />
)
