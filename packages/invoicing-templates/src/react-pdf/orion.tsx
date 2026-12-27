/** Orion : un registre. Bandeau plein, tableau rayé, total en aplat, angles droits. */
import type { DocumentData, Signatory } from '@2nm-studio/better-billing/invoicing/contract'
import ReactPDF, { Document, Image, Link, Page, Text, View } from '@react-pdf/renderer'
import type { Kind, Model } from './model.js'
import { modelOf } from './model.js'
import { palette } from './theme.js'

const s = ReactPDF.StyleSheet.create({
  amount: { fontSize: 24, fontWeight: 700 },
  band: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 40,
    paddingVertical: 28,
  },
  body: { paddingHorizontal: 40, paddingTop: 22 },
  cell: { textAlign: 'right' },
  footer: {
    bottom: 28,
    color: '#59635F',
    flexDirection: 'row',
    fontSize: 7.5,
    justifyContent: 'space-between',
    left: 40,
    position: 'absolute',
    right: 40,
  },
  head: { fontSize: 8, fontWeight: 700 },
  page: { color: '#141B18', fontFamily: 'Inter', fontSize: 9, paddingBottom: 64 },
  row: { flexDirection: 'row', paddingHorizontal: 8, paddingVertical: 7 },
  title: { fontSize: 30, fontWeight: 700, letterSpacing: -0.8, lineHeight: 1.1 },
})
const widths = [
  { flex: 1, paddingRight: 10 },
  [s.cell, { width: 34 }],
  [s.cell, { width: 82 }],
  [s.cell, { width: 88 }],
]

const Party = ({ label, party }: { label: string; party: Signatory }) => (
  <View style={{ flex: 1, paddingRight: 16 }}>
    <Text style={[s.head, { borderBottomWidth: 1, marginBottom: 6, paddingBottom: 3 }]}>
      {label}
    </Text>
    <Text style={{ fontWeight: 600 }}>{party.name}</Text>
    {party.lines.map((text) => (
      <Text key={text}>{text}</Text>
    ))}
  </View>
)

const Table = ({ data, total }: { data: DocumentData; total: string }) => {
  const colors = palette(data.colors)
  return (
    <View style={{ marginTop: 22 }}>
      <View fixed style={[s.row, { borderBottomWidth: 1.5 }]}>
        {['Description', 'Qté', 'Prix unitaire', 'Montant'].map((heading, index) => (
          <Text key={heading} style={[s.head, widths[index] as never]}>
            {heading}
          </Text>
        ))}
      </View>
      {data.lines.map((entry, index) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: un PDF n'est dessiné qu'une fois
          key={index}
          style={[s.row, index % 2 ? { backgroundColor: colors.secondary } : {}]}
          wrap={false}
        >
          <View style={widths[0] as never}>
            <Text style={{ fontWeight: 500 }}>{entry.label}</Text>
            {entry.note ? <Text style={{ fontSize: 8 }}>{entry.note}</Text> : null}
          </View>
          <Text style={widths[1] as never}>{entry.quantity}</Text>
          <Text style={widths[2] as never}>{entry.unit}</Text>
          <Text style={widths[3] as never}>{entry.amount}</Text>
        </View>
      ))}
      <View style={{ alignSelf: 'flex-end', marginTop: 10, width: 250 }} wrap={false}>
        {data.totals.map(([label, value]) => (
          <View
            key={label}
            style={[s.row, { justifyContent: 'space-between', paddingVertical: 3 }]}
          >
            <Text>{label}</Text>
            <Text>{value}</Text>
          </View>
        ))}
        <View
          style={[
            s.row,
            {
              backgroundColor: colors.primary,
              color: colors.onPrimary,
              fontSize: 12,
              fontWeight: 700,
              justifyContent: 'space-between',
            },
          ]}
        >
          <Text>{total}</Text>
          <Text>{data.total}</Text>
        </View>
      </View>
    </View>
  )
}

const Orion = ({ data, model }: { data: DocumentData; model: Model }) => {
  const colors = palette(data.colors)
  return (
    <Document
      author={data.issuer.name}
      creationDate={new Date(data.issuedAt)}
      title={`${model.title} ${data.number}`}
    >
      <Page size="A4" style={s.page}>
        <View style={[s.band, { backgroundColor: colors.primary, color: colors.onPrimary }]}>
          <View>
            <Text style={s.title}>{model.title}</Text>
            {model.meta.map(([label, value]) =>
              value ? (
                <Text key={label} style={{ marginTop: 3 }}>{`${label} : ${value}`}</Text>
              ) : null,
            )}
          </View>
          {data.logo ? (
            <View style={{ alignSelf: 'flex-start', backgroundColor: '#FFFFFF', padding: 6 }}>
              <Image
                src={data.logo}
                style={{ maxHeight: 36, maxWidth: 120, objectFit: 'contain' }}
              />
            </View>
          ) : null}
        </View>
        <View style={s.body}>
          <View style={{ flexDirection: 'row' }}>
            <Party label="De" party={data.issuer} />
            <Party label={model.to} party={data.recipient} />
          </View>
          {model.amount ? (
            <View
              style={{
                borderBottomWidth: 1.5,
                borderTopWidth: 1.5,
                marginTop: 22,
                paddingVertical: 12,
              }}
            >
              <Text>{model.amount.label}</Text>
              <Text style={s.amount}>{model.amount.value}</Text>
            </View>
          ) : null}
          {model.lines ? <Table data={data} total={model.lines} /> : null}
          {model.notes.map(([label, text]) => (
            <View key={label} style={{ marginTop: 16, width: 340 }} wrap={false}>
              <Text style={s.head}>{label}</Text>
              <Text style={{ marginTop: 3 }}>{text}</Text>
            </View>
          ))}
          {model.url ? (
            <Link src={model.url} style={{ color: '#141B18', fontWeight: 700, marginTop: 14 }}>
              {`Payer en ligne : ${model.url}`}
            </Link>
          ) : null}
          <View
            style={{ flexDirection: 'row', gap: 16, marginTop: model.signatures.length ? 36 : 0 }}
            wrap={false}
          >
            {model.signatures.map((who) => (
              <View key={who} style={{ borderWidth: 1, height: 84, padding: 10, width: 220 }}>
                <Text style={s.head}>{who}</Text>
              </View>
            ))}
          </View>
        </View>
        <View fixed style={s.footer}>
          <Text>{data.issuer.legal}</Text>
          <Text
            render={({ pageNumber, totalPages }) =>
              `${data.number}   ·   ${pageNumber} / ${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  )
}

const Sheet = ({ data, kind }: { data: DocumentData; kind: Kind }) => (
  <Orion data={data} model={modelOf(kind, data)} />
)

const OrionInvoice = ({ data }: { data: DocumentData }) => <Sheet data={data} kind="invoice" />
const OrionQuote = ({ data }: { data: DocumentData }) => <Sheet data={data} kind="quote" />
const OrionReceipt = ({ data }: { data: DocumentData }) => <Sheet data={data} kind="receipt" />
const OrionRefund = ({ data }: { data: DocumentData }) => <Sheet data={data} kind="refund" />
const OrionCreditNote = ({ data }: { data: DocumentData }) => (
  <Sheet data={data} kind="credit-note" />
)
const OrionDebitNote = ({ data }: { data: DocumentData }) => <Sheet data={data} kind="debit-note" />

export const orionDocuments = {
  'credit-note': OrionCreditNote,
  'debit-note': OrionDebitNote,
  invoice: OrionInvoice,
  quote: OrionQuote,
  receipt: OrionReceipt,
  refund: OrionRefund,
}
