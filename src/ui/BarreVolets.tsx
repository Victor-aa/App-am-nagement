import { ChevronDown, ChevronUp } from 'lucide-react'
import type { ReactNode } from 'react'
import { ouvrirVolet, useEtroit, useVolet, type Cote } from './volet'

/** Sous la vue 3D d'un petit écran : ouvre l'une des deux colonnes, et garde sous le pouce ce qui se fait ailleurs au clavier. */
export function BarreVolets({ gauche, droite, children }: { gauche: string; droite: string; children?: ReactNode }) {
  const volet = useVolet((v) => v.volet)
  if (!useEtroit()) return null
  const bouton = (cote: Cote, nom: string) => (
    <button aria-expanded={volet === cote} onClick={() => ouvrirVolet(volet === cote ? null : cote)}>{nom}{volet === cote ? <ChevronDown /> : <ChevronUp />}</button>
  )
  return <div className="barre-volets">{bouton('gauche', gauche)}{bouton('droite', droite)}{children && <div>{children}</div>}</div>
}
