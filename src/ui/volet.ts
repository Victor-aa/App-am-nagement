// Petit écran : les colonnes de gauche et de droite deviennent un volet, ouvert sous la vue 3D.
import { useSyncExternalStore } from 'react'
import { create } from 'zustand'

/** La même limite est écrite dans mobile.css. La fenêtre de l'application Windows est toujours plus large. */
const ETROIT = '(max-width: 960px)'
const media = typeof matchMedia === 'undefined' ? null : matchMedia(ETROIT)
export const useEtroit = () => useSyncExternalStore((f) => { media?.addEventListener('change', f); return () => media?.removeEventListener('change', f) }, () => !!media?.matches)

export type Cote = 'gauche' | 'droite'
export const useVolet = create<{ volet: Cote | null }>(() => ({ volet: null }))
export const ouvrirVolet = (volet: Cote | null) => useVolet.setState({ volet })

/** Ouvre le volet qui contient `cible`, ou le ferme si elle est dans la vue. */
export function montrerVolet(cible: Element) {
  if (!media?.matches) return
  const panneau = cible.closest('.trois > .panneau')
  if (panneau) ouvrirVolet(panneau.classList.contains('droite') ? 'droite' : 'gauche')
  else if (cible.closest('.vue')) ouvrirVolet(null)
}
