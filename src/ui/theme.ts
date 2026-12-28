import { useSyncExternalStore } from 'react'

export type Theme = 'clair' | 'sombre'
const CLE = 'theme'
const suivis = new Set<() => void>()

const range = (): Theme | null => { try { const t = localStorage.getItem(CLE); return t === 'clair' || t === 'sombre' ? t : null } catch { return null } }
const systeme = matchMedia('(prefers-color-scheme: dark)')
let theme: Theme = range() ?? (systeme.matches ? 'sombre' : 'clair')

function appliquer(t: Theme) {
  theme = t
  document.documentElement.dataset.theme = t
  for (const f of suivis) f()
}
appliquer(theme)
// Tant que rien n'est choisi dans l'application, elle suit le réglage de l'ordinateur.
systeme.addEventListener('change', () => { if (!range()) appliquer(systeme.matches ? 'sombre' : 'clair') })

export function choisirTheme(t: Theme) {
  try { localStorage.setItem(CLE, t) } catch { /* choix valable jusqu'à la fermeture */ }
  appliquer(t)
}
/** Prévient à chaque changement ; renvoie la fonction qui arrête. */
export const suivreTheme = (f: () => void) => { suivis.add(f); return () => { suivis.delete(f) } }
export const useTheme = () => useSyncExternalStore(suivreTheme, () => theme)
/** Couleur du thème en cours, pour les vues 3D. */
export const couleur = (nom: string) => getComputedStyle(document.documentElement).getPropertyValue(nom).trim()
