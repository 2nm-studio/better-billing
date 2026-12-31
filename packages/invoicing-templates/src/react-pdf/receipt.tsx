/** Le reçu : la somme reçue et, s'il y en a une, la facture qu'elle règle. */
import type { DocumentData } from '@2nm-studio/better-billing/invoicing/contract'
import { Document, Page, Text, View } from '@react-pdf/renderer'
import { Foot, Head, ink, line, Parties, styles } from './theme.js'

const Settled = ({ settles }: { settles: NonNullable<DocumentData['settles']> }) => (
  <View style={{ marginTop: 34 }}>
    <Text style={[styles.strong, { fontSize: 11, marginBottom: 6 }]}>Facture réglée</Text>
    {[
      ['Facture', settles.number],
      ['Montant de la facture', settles.total],
      ['Réglé par ce reçu', settles.paid],
      ['Reste à payer', settles.due],
    ].map(([label, value]) => (
      <View
        key={label}
        style={[
          styles.between,
          { borderBottomColor: line, borderBottomWidth: 0.75, paddingVertical: 9 },
        ]}
      >
        <Text style={styles.soft}>{label}</Text>
        <Text style={{ fontWeight: 500 }}>{value}</Text>
      </View>
    ))}
  </View>
)

export const Receipt = ({ data }: { data: DocumentData }) => (
  <Document
    author={data.issuer.name}
    creationDate={new Date(data.issuedAt)}
    title={`Reçu ${data.number}`}
  >
    <Page size="A4" style={styles.page}>
      <Head
        data={data}
        meta={[
          ['Numéro', data.number],
          ['Reçu le', data.issuedOn],
          ['Référence', data.reference],
        ]}
        title="Reçu"
      />
      <Parties data={data} to="Reçu de" />
      <View
        style={{
          borderBottomColor: line,
          borderBottomWidth: 0.75,
          borderTopColor: ink,
          borderTopWidth: 1,
          marginTop: 32,
          paddingVertical: 22,
        }}
      >
        <Text style={styles.label}>Montant reçu</Text>
        <Text
          style={{
            fontSize: 30,
            fontWeight: 700,
            letterSpacing: -0.9,
            lineHeight: 1.2,
            marginTop: 4,
          }}
        >
          {data.amount}
        </Text>
      </View>
      {data.settles ? <Settled settles={data.settles} /> : null}
      <Text style={[styles.soft, { marginTop: 28, width: 300 }]}>
        Merci pour votre règlement. Gardez ce reçu : il prouve le paiement ci-dessus.
      </Text>
      <Foot data={data} />
    </Page>
  </Document>
)
