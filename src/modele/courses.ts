import type { PlanMateriau } from '../optim/plan'
import { accorder, type Achat } from './debit'
import { article, prixMateriau, RAYONS } from './prix'
import type { Materiau } from './types'

export interface LigneCourse {
  /** Nom d'article, ou identifiant du matériau. */
  cle: string
  nom: string
  quantite: string
  note: string
  /** Prix d'une unité vendue : panneau, barre, lot, mètre ou pièce. */
  prix: number | null
  /** Saisi par l'utilisateur, et non relevé en ligne. */
  saisi: boolean
  total: number | null
}
export interface RayonCourses { nom: string; lignes: LigneCourse[]; total: number }
export interface Courses { rayons: RayonCourses[]; total: number; sansPrix: number; indicatifs: number }

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? (mot.endsWith('u') ? 'x' : 's') : ''}`
const fr = (n: number, d: number) => n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d })
const somme = (l: LigneCourse[]) => l.reduce((s, x) => s + (x.total ?? 0), 0)

/** Tout ce qu'il faut acheter, rangé par rayon. */
export function listeCourses(plans: PlanMateriau[], achats: Achat[], materiaux: Materiau[], prix: Record<string, number> = {}): Courses {
  const bois = plans.map((p): LigneCourse => {
    // Le plan garde le matériau du moment du calcul ; le prix peut avoir changé depuis.
    const m = materiaux.find((x) => x.id === p.materiau.id) ?? p.materiau
    const unitaire = prixMateriau(m)
    return {
      cle: m.id, nom: m.nom, quantite: pluriel(p.nombre, p.panneaux ? 'panneau' : 'barre'),
      note: `${fr(p.besoin, 2)} ${p.panneaux ? 'm²' : 'm'} de pièces, ${fr((p.panneaux ?? p.barres)!.tauxPerte * 100, 0)} % de chute`,
      prix: unitaire, saisi: m.prix !== null, total: unitaire === null ? null : unitaire * p.nombre,
    }
  })
  const articles = achats.filter((a) => a.quantite > 0).sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true })).map((a) => {
    const x = article(a.nom, a.equipement), lots = Math.ceil(a.quantite / x.lot - 1e-9)
    const saisi = Object.hasOwn(prix, a.nom), unitaire = saisi ? prix[a.nom] : x.prix
    const ligne: LigneCourse = {
      cle: a.nom, nom: accorder(a.nom, a.quantite), quantite: x.surface ? `${fr(a.quantite, 1)} m²` : x.metre ? `${a.quantite} m` : String(a.quantite),
      note: [x.surface ? x.surface !== 'm²' && `${pluriel(lots, x.surface)} de ${x.lot.toLocaleString('fr-FR')} m²` : x.lot > 1 && `${pluriel(lots, 'lot')} de ${x.lot}`, x.note].filter(Boolean).join(', '),
      prix: unitaire, saisi, total: unitaire === null ? null : unitaire * lots,
    }
    return { rayon: x.rayon, ligne }
  })
  const rayons = [{ nom: 'Bois et panneaux', lignes: bois }, ...RAYONS.map((nom) => ({ nom, lignes: articles.filter((a) => a.rayon === nom).map((a) => a.ligne) }))]
    .filter((r) => r.lignes.length).map((r) => ({ ...r, total: somme(r.lignes) }))
  const lignes = rayons.flatMap((r) => r.lignes)
  return { rayons, total: somme(lignes), sansPrix: lignes.filter((l) => l.prix === null).length, indicatifs: lignes.filter((l) => l.prix !== null && !l.saisi).length }
}
