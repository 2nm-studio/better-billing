/** Les graphiques que chacun déplace, redimensionne ou masque ; le choix reste dans son navigateur. */
import { useEffect, useState } from 'react'
import { ResponsiveGridLayout, useContainerWidth } from 'react-grid-layout'
import { money } from '../app/format.js'
import type { ChartData, ChartId } from '../data.js'
import { DATA_HEADER } from '../data.js'
import { EvilBarChart } from './evil/recharts-bar-chart.js'

const TITLES: Readonly<Record<ChartId, string>> = {
  invoices: 'Factures par état',
  payments: 'Paiements par état',
  receivables: 'Reste dû par client',
}
const WIDTH: Readonly<Record<ChartId, number>> = { invoices: 1, payments: 1, receivables: 2 }
const HIDDEN = 'bb-admin.hidden'
const LAYOUT = 'bb-admin.layout'
const COLORS = ['var(--bb-primary)']

interface Placed {
  readonly h: number
  readonly i: string
  readonly w: number
  readonly x: number
  readonly y: number
}

const stored = <Value,>(key: string, fallback: Value): Value => {
  try {
    const found = localStorage.getItem(key)
    return found ? (JSON.parse(found) as Value) : fallback
  } catch {
    return fallback
  }
}

const keep = (key: string, value: unknown): void => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Stockage refusé : la disposition ne sera pas retenue.
  }
}

const useChart = (id: ChartId) => {
  const [data, setData] = useState<ChartData>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    fetch(location.pathname, { headers: { [DATA_HEADER]: `chart.${id}` } })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(String(response.status))
        }
        setData((await response.json()) as ChartData)
      })
      .catch(() => setFailed(true))
  }, [id])
  return { data, failed }
}

const majorOf = (minor: number, currency: string): number => {
  const format = new Intl.NumberFormat('fr-FR', { currency, style: 'currency' })
  return minor / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 0)
}

const Series = ({ rows, unit }: ChartData['groups'][number]) => {
  return (
    <figure>
      <EvilBarChart
        chartProps={{ maxBarSize: 56 }}
        className="h-full w-full"
        config={{ value: { colors: { dark: COLORS, light: COLORS }, label: unit ?? 'Nombre' } }}
        // En unités de la devise : l'info-bulle ne doit pas montrer des centimes.
        data={rows.map(({ label, value }) => ({
          label,
          value: unit ? majorOf(value, unit) : value,
        }))}
        xDataKey="label"
      >
        <EvilBarChart.Grid />
        <EvilBarChart.XAxis dataKey="label" />
        <EvilBarChart.YAxis allowDecimals={false} />
        <EvilBarChart.Tooltip />
        <EvilBarChart.Bar dataKey="value" />
      </EvilBarChart>
      {/* Les mêmes chiffres en texte, pour les lecteurs d'écran. */}
      <figcaption className="sr-only">
        {rows
          .map(({ label, value }) => `${label} : ${unit ? money(value, unit) : value}`)
          .join(', ')}
      </figcaption>
    </figure>
  )
}

const Groups = ({ data }: { readonly data: ChartData | undefined }) => {
  if (!data) {
    return null
  }
  if (data.groups.length === 0) {
    return <p className="bb-empty">Rien à montrer.</p>
  }
  return data.groups.map((group) => <Series key={group.unit ?? 'count'} {...group} />)
}

const Chart = ({ id, onHide }: { readonly id: ChartId; readonly onHide: () => void }) => {
  const { data, failed } = useChart(id)
  return (
    <>
      <header>
        <h2 className="bb-drag">{TITLES[id]}</h2>
        <button onClick={onHide} type="button">
          Masquer
        </button>
      </header>
      <div className="bb-plot">
        {failed ? <p className="bb-empty">Chiffres indisponibles.</p> : null}
        <Groups data={data} />
      </div>
    </>
  )
}

export const Dashboard = ({ charts }: { readonly charts: readonly ChartId[] }) => {
  const { containerRef, mounted, width } = useContainerWidth({ measureBeforeMount: true })
  const [hidden, setHidden] = useState<readonly ChartId[]>(() => stored(HIDDEN, []))
  const [placed, setPlaced] = useState<Record<string, readonly Placed[]>>(() => stored(LAYOUT, {}))
  const shown = charts.filter((id) => !hidden.includes(id))
  const choose = (next: readonly ChartId[]) => {
    setHidden(next)
    keep(HIDDEN, next)
  }
  const initial = shown.map((id, index) => ({ h: 4, i: id, w: WIDTH[id], x: index % 2, y: index }))
  return (
    <div className="bb-dashboard" ref={containerRef}>
      {charts.some((id) => hidden.includes(id)) ? (
        <p className="bb-hidden">
          {charts
            .filter((id) => hidden.includes(id))
            .map((id) => (
              <button
                key={id}
                onClick={() => choose(hidden.filter((other) => other !== id))}
                type="button"
              >
                Afficher « {TITLES[id]} »
              </button>
            ))}
        </p>
      ) : null}
      {mounted ? (
        <ResponsiveGridLayout
          breakpoints={{ lg: 720, sm: 0 }}
          cols={{ lg: 2, sm: 1 }}
          containerPadding={[0, 0]}
          dragConfig={{ handle: '.bb-drag' }}
          layouts={{
            lg: placed.lg ?? initial,
            sm: placed.sm ?? initial.map((item) => ({ ...item, w: 1, x: 0 })),
          }}
          margin={[16, 16]}
          onLayoutChange={(_layout, layouts) => {
            setPlaced(layouts as Record<string, readonly Placed[]>)
            keep(LAYOUT, layouts)
          }}
          rowHeight={72}
          width={width}
        >
          {shown.map((id) => (
            <article className="bb-chart" key={id}>
              <Chart id={id} onHide={() => choose([...hidden, id])} />
            </article>
          ))}
        </ResponsiveGridLayout>
      ) : null}
    </div>
  )
}
