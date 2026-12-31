/** Le devis, avec sa validité et la place pour l'accord. */
import type { DocumentData } from '@2nm-studio/better-billing/invoicing/contract'
import { Document, Page, Text, View } from '@react-pdf/renderer'
import { Lines } from './lines.js'
import { Foot, Head, line, Parties, palette, styles } from './theme.js'

export const Quote = ({ data }: { data: DocumentData }) => (
  <Document
    author={data.issuer.name}
    creationDate={new Date(data.issuedAt)}
    title={`Devis ${data.number}`}
  >
    <Page size="A4" style={styles.page}>
      <Head
        data={data}
        meta={[
          ['Numéro', data.number],
          ['Établi le', data.issuedOn],
          ['Valable jusqu’au', data.validUntil],
        ]}
        title="Devis"
      />
      <Parties data={data} to="Proposé à" />
      <View
        style={{
          backgroundColor: palette(data.colors).secondary,
          borderRadius: 10,
          marginTop: 30,
          paddingHorizontal: 18,
          paddingVertical: 16,
        }}
      >
        <Text style={{ fontSize: 20, fontWeight: 700, letterSpacing: -0.4, lineHeight: 1.2 }}>
          {data.total}
        </Text>
        <Text style={[styles.soft, { marginTop: 3 }]}>
          taxes comprises{data.validUntil ? `, offre valable jusqu’au ${data.validUntil}` : ''}.
        </Text>
      </View>
      <Lines data={data} total="Total" />
      <View style={[styles.between, { marginTop: 30 }]} wrap={false}>
        <View style={{ width: 240 }}>
          {data.variables.terms ? (
            <View>
              <Text style={styles.label}>Conditions</Text>
              <Text style={[styles.soft, { marginTop: 4 }]}>{data.variables.terms}</Text>
            </View>
          ) : null}
        </View>
        <View
          style={{
            borderColor: line,
            borderRadius: 10,
            borderWidth: 0.75,
            height: 82,
            padding: 12,
            width: 210,
          }}
        >
          <Text style={styles.label}>Bon pour accord</Text>
          <Text style={[styles.label, { marginTop: 38 }]}>Date et signature</Text>
        </View>
      </View>
      <Foot data={data} />
    </Page>
  </Document>
)
