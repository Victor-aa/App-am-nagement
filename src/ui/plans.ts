import { useEffect, useMemo, useState } from 'react'
import { dire } from '../etat/etat'
import { instancesReelles } from '../modele/adaptation'
import { listeCourses } from '../modele/courses'
import { achatsHabillage } from '../modele/habillage'
import { listeDebit } from '../modele/debit'
import type { Projet } from '../modele/types'
import type { Demande, PlanMateriau } from '../optim/plan'

/** Pièces, plans de découpe et liste de courses d'un projet. Les plans se calculent dans un fil séparé ; null en attendant. */
export function usePlans(projet: Projet) {
  const { lignes, achats } = useMemo(() => { const d = listeDebit(instancesReelles(projet)); return { ...d, achats: [...d.achats, ...achatsHabillage(projet.vehicule)] } }, [projet.instances, projet.vehicule])
  const [plans, setPlans] = useState<PlanMateriau[] | null>(null)
  const [echec, setEchec] = useState(false)
  // Changer un prix ne change pas les plans : inutile de relancer le calcul.
  const sansPrix = JSON.stringify(projet.materiaux.map((m) => ({ ...m, prix: null })))
  useEffect(() => {
    setPlans(lignes.length ? null : [])
    setEchec(false)
    if (!lignes.length) return
    const w = new Worker(new URL('../optim/travailleur.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<PlanMateriau[]>) => { setPlans(e.data); w.terminate() }
    w.onerror = () => { setEchec(true); dire('Le calcul des découpes a échoué. Change une cote puis reviens ici pour le relancer.', true); w.terminate() }
    w.postMessage({ lignes, materiaux: projet.materiaux, reglages: projet.reglages, dureeMs: 2500 } satisfies Demande)
    return () => w.terminate()
  }, [lignes, sansPrix, projet.reglages])
  const courses = useMemo(() => plans && listeCourses(plans, achats, projet.materiaux, projet.prix), [plans, achats, projet.materiaux, projet.prix])
  return { lignes, achats, plans, courses, echec }
}
