/** Police, couleurs et morceaux communs aux trois gabarits. */
import { fileURLToPath } from 'node:url'
import type {
  DocumentColors,
  DocumentData,
  Signatory,
} from '@2nm-studio/better-billing/invoicing/contract'
import ReactPDF, { Image, Text, View } from '@react-pdf/renderer'

const { Font, StyleSheet } = ReactPDF

const font = (name: string): string =>
  fileURLToPath(new URL(`../../fonts/Inter_${name}.ttf`, import.meta.url))

Font.register({
  family: 'Inter',
  fonts: [
    { fontWeight: 400, src: font('400Regular') },
    { fontWeight: 500, src: font('500Medium') },
    { fontWeight: 600, src: font('600SemiBold') },
    { fontWeight: 700, src: font('700Bold') },
  ],
})
Font.registerHyphenationCallback((word) => [word])

export const ink = '#141B18'
export const line = '#E3E8E6'
export const faint = '#626F6A'

const channels = (hex: string): number[] =>
  [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16))

/** `primary` : la marque et le bouton. `secondary` : les fonds doux, tirés de `primary`. */
export const palette = ({ primary = ink, secondary }: DocumentColors) => {
  const tint = channels(primary).map((value) =>
    Math.round(255 - (255 - value) * 0.06)
      .toString(16)
      .padStart(2, '0'),
  )
  const [red = 0, green = 0, blue = 0] = channels(primary)
  return {
    onPrimary: red * 0.299 + green * 0.587 + blue * 0.114 > 150 ? ink : '#FFFFFF',
    primary,
    secondary: secondary ?? `#${tint.join('')}`,
  }
}

export const styles = StyleSheet.create({
  between: { flexDirection: 'row', justifyContent: 'space-between' },
  footer: {
    borderTopColor: line,
    borderTopWidth: 0.75,
    bottom: 34,
    color: faint,
    flexDirection: 'row',
    fontSize: 7.5,
    justifyContent: 'space-between',
    left: 52,
    paddingTop: 10,
    position: 'absolute',
    right: 52,
  },
  label: { color: faint, fontSize: 8, fontWeight: 500 },
  page: {
    color: ink,
    fontFamily: 'Inter',
    fontSize: 9,
    paddingBottom: 84,
    paddingHorizontal: 52,
    paddingTop: 52,
  },
  soft: { color: '#4D5A55' },
  strong: { fontWeight: 600 },
  title: { fontSize: 26, fontWeight: 700, letterSpacing: -0.6, lineHeight: 1.1 },
})

export const Head = ({
  data,
  meta,
  title,
}: {
  data: DocumentData
  meta: readonly (readonly [string, string | undefined])[]
  title: string
}) => (
  <View style={[styles.between, { alignItems: 'flex-start' }]}>
    <View>
      <Text style={styles.title}>{title}</Text>
      <View style={{ marginTop: 14 }}>
        {meta.map(([label, value]) =>
          value ? (
            <View key={label} style={{ flexDirection: 'row', marginBottom: 2 }}>
              <Text style={{ color: faint, width: 96 }}>{label}</Text>
              <Text style={{ fontWeight: 500 }}>{value}</Text>
            </View>
          ) : null,
        )}
      </View>
    </View>
    {data.logo ? (
      <Image src={data.logo} style={{ maxHeight: 42, maxWidth: 140, objectFit: 'contain' }} />
    ) : null}
  </View>
)

const Party = ({ label, party }: { label: string; party: Signatory }) => (
  <View style={{ width: '46%' }}>
    <Text style={[styles.label, { marginBottom: 5 }]}>{label}</Text>
    <Text style={[styles.strong, { fontSize: 10, marginBottom: 2 }]}>{party.name}</Text>
    {party.lines.map((text) => (
      <Text key={text} style={[styles.soft, { marginBottom: 2 }]}>
        {text}
      </Text>
    ))}
  </View>
)

export const Parties = ({ data, to }: { data: DocumentData; to: string }) => (
  <View style={[styles.between, { marginTop: 30 }]}>
    <Party label="De" party={data.issuer} />
    <Party label={to} party={data.recipient} />
  </View>
)

export const Foot = ({ data }: { data: DocumentData }) => (
  <View fixed style={styles.footer}>
    <Text>{data.issuer.legal}</Text>
    <Text
      render={({ pageNumber, totalPages }) => `${data.number}   ·   ${pageNumber} / ${totalPages}`}
    />
  </View>
)
