import React, { useState } from 'react'
import { type Row, t } from '../data/model'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Label } from './ui/label'
import { NativeSelect, NativeSelectOption } from './ui/native-select'

const DISCOUNTS = ['Montant', 'Pourcentage']

interface Line {
  readonly id: string
  readonly row: Row
}

const lineOf = (row: Row): Line => ({ id: crypto.randomUUID(), row })

/** Les durées en vente d'un plan : une ligne par durée, avec sa remise. */
export function Durations({ initial }: { readonly initial?: readonly Row[] | undefined }) {
  const [lines, setLines] = useState(() => (initial?.length ? initial : [{ Durée: 1 }]).map(lineOf))

  return (
    <fieldset>
      <legend>{t('Durées en vente')}</legend>
      {lines.map(({ id, row }, index) => (
        <div className="fields" key={id}>
          <Label>
            {t('Durée (en rythmes)')}
            <Input
              defaultValue={row.Durée}
              max={120}
              min={1}
              name={`Durées${index}|Durée`}
              required
              step={1}
              type="number"
            />
          </Label>
          <Label>
            {t('Type de remise')}
            <NativeSelect
              defaultValue={row['Type de remise'] ?? ''}
              name={`Durées${index}|Type de remise`}
            >
              <NativeSelectOption value="">{t('Aucune')}</NativeSelectOption>
              {DISCOUNTS.map((type) => (
                <NativeSelectOption key={type} value={type}>
                  {t(type)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Label>
          <Label>
            {t('Valeur de remise')}
            <Input
              defaultValue={row['Valeur de remise'] ?? ''}
              min={0}
              name={`Durées${index}|Valeur de remise`}
              step="any"
              type="number"
            />
          </Label>
          <Label>
            {t('Échéances proposées')}
            <Input
              defaultValue={row.Échéances ?? ''}
              name={`Durées${index}|Échéances`}
              placeholder="1, 3, 12"
            />
          </Label>
          {lines.length > 1 && (
            <Button
              className="wide"
              onClick={() => setLines(lines.filter((line) => line.id !== id))}
              size="portal"
              type="button"
              variant="ghost"
            >
              {t('Retirer cette durée')}
            </Button>
          )}
        </div>
      ))}
      <Button
        className="secondary"
        onClick={() => setLines([...lines, lineOf({})])}
        size="portal"
        type="button"
        variant="ghost"
      >
        {t('Ajouter une durée')}
      </Button>
    </fieldset>
  )
}
