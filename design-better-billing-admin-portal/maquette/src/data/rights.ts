import type {Row} from './model'

// Modes d'une ligne de l'essai : par défaut, la ligne reprend le plan.
export const trialModes=['comme le plan','autre valeur','retirée']

// Droits pendant l'essai : le plan entier, moins les différences saisies ligne par ligne.
export function trialRows(rows:Row[],trial?:Row):Row[]{
  if(!trial)return rows
  let out=[...rows]
  for(const d of trial.Différences||[]){
    const prev=out.find(x=>x.Clé===d.Clé&&x.Fonctionnalité===d.Fonctionnalité)
    out=out.filter(x=>!(x.Clé===d.Clé&&x.Fonctionnalité===d.Fonctionnalité))
    if(d.Mode==='autre valeur')out.push({Clé:d.Clé,Fonctionnalité:d.Fonctionnalité,Valeur:d.Valeur,'Remise à zéro':prev?.['Remise à zéro']})
  }
  return out
}
