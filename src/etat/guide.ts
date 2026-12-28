// Visite guidée et aide « Me montrer ». Le guide n'agit que dans le projet d'exemple ; ailleurs, il montre sans rien changer.
import { create } from 'zustand'
import { amenagerExemple, estExemple, vehiculeExemple } from '../modele/exemple'
import { originaux } from '../modele/originaux'
import { ecrireJson, lireJson } from '../plateforme'
import { ajouterProjet, nouveauProjet, ouvrirProjet, toutOuvrir, useEtat, VEHICULE_DE_SECOURS } from './etat'

interface Visite { projetId: string; etape: number }
interface EtatGuide {
  /** Visite en cours, reprise au même endroit quand on rouvre son projet. */
  visite: Visite | null
  /** Fenêtre « Guide » ouverte. */
  fenetre: boolean
  /** Étape du projet que l'on montre à l'écran. */
  montre: string | null
  /** L'accueil doit s'ouvrir sur le choix du véhicule. */
  creer: boolean
}
const FICHIER = 'guide.json'
export const useGuide = create<EtatGuide>()(() => ({ visite: null, fenetre: false, montre: null, creer: false }))

export async function chargerGuide() {
  const v = await lireJson<Visite | null>(FICHIER, null)
  if (v && typeof v.projetId === 'string' && Number.isInteger(v.etape) && v.etape >= 0 && !useGuide.getState().visite) useGuide.setState({ visite: v })
}

function suivre(visite: Visite | null) {
  useGuide.setState({ visite, fenetre: false, montre: null })
  // Sans cet enregistrement, seule la reprise après fermeture est perdue.
  void ecrireJson(FICHIER, visite).catch((e) => console.error('Avancée du guide non enregistrée', e))
}
export const allerEtape = (etape: number) => { const v = useGuide.getState().visite; if (v) suivre({ ...v, etape }) }
export const quitterVisite = () => suivre(null)

/** Ouvre l'exemple au début de la visite. Il est recréé s'il a été supprimé, renommé ou vidé. */
export async function commencerVisite() {
  const deja = useEtat.getState().projets.find((p) => estExemple(p.projet) && p.projet.instances.length)
  if (!deja) await ajouterProjet(amenagerExemple(await nouveauProjet('', vehiculeExemple(originaux.values()) ?? VEHICULE_DE_SECOURS)))
  else if (useEtat.getState().projetId === deja.id) useEtat.setState({ onglet: 'amenagement', selection: null })
  else await ouvrirProjet(deja.id)
  if (deja) toutOuvrir(0)
  suivre({ projetId: useEtat.getState().projetId!, etape: 0 })
}

/** Reprend la visite là où elle s'est arrêtée. */
export async function reprendreVisite() {
  const { visite } = useGuide.getState()
  if (visite && useEtat.getState().projets.some((p) => p.id === visite.projetId)) {
    if (useEtat.getState().projetId !== visite.projetId) await ouvrirProjet(visite.projetId)
    suivre(visite)
  } else await commencerVisite()
}
