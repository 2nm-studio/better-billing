import { ValidationError } from '@2nm-studio/better-billing'
import { useActionState } from 'react'
import type { Billing } from './compose.js'

type Result = { readonly failed: boolean; readonly text: string } | undefined

const attempt = async (call: () => Promise<string>): Promise<Result> => {
  try {
    return { failed: false, text: await call() }
  } catch (error) {
    if (error instanceof ValidationError) {
      const reasons = error.issues.map((issue) => issue.message).join(' ')
      return { failed: true, text: `${error.message} — ${reasons}` }
    }
    throw error
  }
}

const outcomeClass = (result: Result) => {
  if (!result) {
    return 'result muted'
  }
  return result.failed ? 'result result-error' : 'result'
}

const Outcome = ({ result }: { readonly result: Result }) => (
  <output className={outcomeClass(result)}>{result ? result.text : 'Pas encore appelé.'}</output>
)

export const AddNote = ({ billing }: { readonly billing: Billing }) => {
  const [result, submit, pending] = useActionState(
    async (_previous: Result, data: FormData) =>
      await attempt(async () => {
        const style = data.get('style') === 'shout' ? 'shout' : 'plain'
        return await billing.notes.add({ style, text: String(data.get('text') ?? '') })
      }),
    undefined,
  )

  return (
    <section aria-labelledby="add-title">
      <h2 id="add-title">Appeler une fonction typée</h2>
      <p>
        Les styles <code>plain</code> et <code>shout</code> remplissent un emplacement du plugin.
        Une entrée vide est refusée avant le traitement.
      </p>
      <pre>
        <code>await billing.notes.add({'{ text, style }'})</code>
      </pre>
      <form action={submit}>
        <label>
          Texte de la note
          <input autoComplete="off" name="text" type="text" />
        </label>
        <label>
          Style
          <select name="style">
            <option value="plain">plain</option>
            <option value="shout">shout</option>
          </select>
        </label>
        <button disabled={pending} type="submit">
          Ajouter
        </button>
      </form>
      <Outcome result={result} />
    </section>
  )
}

export const Summary = ({ billing }: { readonly billing: Billing }) => {
  const [result, submit, pending] = useActionState(
    async () => await attempt(async () => await billing.digest.summary({})),
    undefined,
  )

  return (
    <section aria-labelledby="summary-title">
      <h2 id="summary-title">Un plugin en appelle un autre</h2>
      <p>
        <code>digest</code> n'importe qu'une pièce de <code>notes</code> et ne peut appeler qu'elle.
      </p>
      <pre>
        <code>const all = await ctx.use(listNotes)({'{}'})</code>
      </pre>
      <form action={submit}>
        <button disabled={pending} type="submit">
          Résumer
        </button>
      </form>
      <Outcome result={result} />
    </section>
  )
}
