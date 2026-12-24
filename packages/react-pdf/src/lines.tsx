/** Les lignes et les totaux d'une facture ou d'un devis. */
import type { DocumentData } from '@2nm-studio/better-billing/invoicing/contract'
import { Text, View } from '@react-pdf/renderer'
import { faint, ink, line, styles } from './theme.js'

const columns = [
  { flex: 1, paddingRight: 12 },
  { textAlign: 'right', width: 34 },
  { textAlign: 'right', width: 82 },
  { textAlign: 'right', width: 88 },
] as const

export const Lines = ({ data, total }: { data: DocumentData; total: string }) => (
  <View>
    <View style={{ marginTop: 28 }}>
      <View
        fixed
        style={{
          borderBottomColor: ink,
          borderBottomWidth: 1,
          flexDirection: 'row',
          paddingBottom: 6,
        }}
      >
        {['Description', 'Qté', 'Prix unitaire', 'Montant'].map((heading, index) => (
          <Text key={heading} style={[styles.label, columns[index] ?? {}]}>
            {heading}
          </Text>
        ))}
      </View>
      {data.lines.map((entry, index) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: un PDF n'est dessiné qu'une fois
          key={index}
          style={{
            borderBottomColor: line,
            borderBottomWidth: 0.75,
            flexDirection: 'row',
            paddingVertical: 9,
          }}
          wrap={false}
        >
          <View style={columns[0]}>
            <Text style={{ fontWeight: 500 }}>{entry.label}</Text>
            {entry.note ? <Text style={{ color: faint, fontSize: 8 }}>{entry.note}</Text> : null}
          </View>
          <Text style={columns[1]}>{entry.quantity}</Text>
          <Text style={columns[2]}>{entry.unit}</Text>
          <Text style={columns[3]}>{entry.amount}</Text>
        </View>
      ))}
    </View>
    <View style={{ alignSelf: 'flex-end', marginTop: 14, width: 232 }} wrap={false}>
      {data.totals.map(([label, value]) => (
        <View key={label} style={[styles.between, { paddingVertical: 3 }]}>
          <Text style={styles.soft}>{label}</Text>
          <Text>{value}</Text>
        </View>
      ))}
      <View
        style={[
          styles.between,
          { borderTopColor: ink, borderTopWidth: 1, marginTop: 7, paddingTop: 10 },
        ]}
      >
        <Text style={[styles.strong, { fontSize: 11 }]}>{total}</Text>
        <Text style={{ fontSize: 13, fontWeight: 700 }}>{data.total}</Text>
      </View>
    </View>
  </View>
)
