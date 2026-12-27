/** La pièce de caisse : l'argent rendu, signé par qui le reçoit. */
import type { DocumentData } from '@2nm-studio/better-billing/invoicing/contract'
import { Document, Page, Text, View } from '@react-pdf/renderer'
import { Foot, Head, ink, line, Parties, styles } from './theme.js'

const Signature = ({ who }: { who: string }) => (
  <View
    style={{
      borderColor: line,
      borderRadius: 10,
      borderWidth: 0.75,
      height: 90,
      padding: 12,
      width: 220,
    }}
  >
    <Text style={styles.label}>{who}</Text>
  </View>
)

export const Refund = ({ data }: { data: DocumentData }) => (
  <Document
    author={data.issuer.name}
    creationDate={new Date(data.issuedAt)}
    title={`Pièce de caisse ${data.number}`}
  >
    <Page size="A4" style={styles.page}>
      <Head
        data={data}
        meta={[
          ['Numéro', data.number],
          ['Remis le', data.issuedOn],
          ['Référence', data.reference],
        ]}
        title="Pièce de caisse"
      />
      <Parties data={data} to="Remis à" />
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
        <Text style={styles.label}>Montant remis</Text>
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
      <Text style={{ marginTop: 20 }}>Moyen : {data.method}</Text>
      <Text style={{ marginTop: 4 }}>Motif : {data.reason}</Text>
      <View style={[styles.between, { marginTop: 40 }]} wrap={false}>
        <Signature who="Signature du bénéficiaire" />
        <Signature who="Signature de la caisse" />
      </View>
      <Foot data={data} />
    </Page>
  </Document>
)
