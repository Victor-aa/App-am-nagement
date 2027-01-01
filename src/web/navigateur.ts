// Ce que le site ajoute à l'application : un seul onglet à la fois, sauvegarde en quittant la page, bouton Précédent.
import { allerAccueil, atelierEnCours, dire, meubleVide, ouvrirProjet, sauverProjet, useEtat } from '../etat/etat'

/** Prend la main sur les autres onglets. Deux onglets ouverts écraseraient leurs projets l'un l'autre. */
export function prendreLaMain(surPerte: () => void): Promise<void> {
  if (!navigator.locks) return Promise.resolve()
  return new Promise((ok) => {
    navigator.locks.request('atelier-van', { steal: true }, () => { ok(); return new Promise(() => {}) }).catch(() => { ok(); surPerte() })
  })
}

/** `quitter` demande confirmation si un meuble est en cours dans l'atelier. */
export function vivreDansUnNavigateur(quitter: () => boolean): () => void {
  const arret = new AbortController(), { signal } = arret
  const ranger = () => void sauverProjet().catch((e) => console.error('Enregistrement impossible', e))
  document.addEventListener('visibilitychange', () => { if (document.hidden) ranger() }, { signal })
  addEventListener('pagehide', ranger, { signal })
  addEventListener('beforeunload', (e) => {
    const s = useEtat.getState()
    if (!s.modifie && (!atelierEnCours(s) || meubleVide(s))) return
    ranger()
    e.preventDefault()
  }, { signal })

  const marquer = (id: string) => { if (history.state?.projet !== id) history[history.state?.projet ? 'replaceState' : 'pushState']({ projet: id }, '') }
  const { projetId } = useEtat.getState()
  if (projetId) marquer(projetId)
  const oublier = useEtat.subscribe((e, avant) => {
    if (e.projetId === avant.projetId) return
    if (!e.projetId) { if (history.state?.projet) history.replaceState(null, ''); return }
    marquer(e.projetId)
    // Sans cet accord, un navigateur à court de place peut effacer les projets.
    if (!avant.projetId) void navigator.storage?.persist?.().catch(() => {})
  })
  addEventListener('popstate', () => {
    const voulu = history.state?.projet as string | undefined, { projetId: ouvert, projets } = useEtat.getState()
    const echec = (e: unknown) => { console.error(e); dire('Ce projet n’a pas pu être ouvert.', true) }
    if (voulu === ouvert) return
    if (ouvert && !quitter()) { history.pushState({ projet: ouvert }, ''); return }
    if (voulu && projets.some((p) => p.id === voulu)) ouvrirProjet(voulu).catch(echec)
    else if (ouvert) allerAccueil().catch(echec)
  }, { signal })
  return () => { arret.abort(); oublier() }
}
