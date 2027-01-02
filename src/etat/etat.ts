import { create } from 'zustand'
import { vehiculeExemple } from '../modele/exemple'
import { completerMateriaux, MATERIAUX_DE_BASE } from '../modele/materiaux'
import { adaptation, instanceReelle, instancesReelles, JEU_PAROI } from '../modele/adaptation'
import { deposer, ranger as mettreDansTiroir, rattacher, suivre, tiroirDe, tiroirSous } from '../modele/tiroirs'
import { cotesDe, dehors, faceDe, placeDehors, placeProche, rangerDehors, tailleAdaptee, type CoteVan } from '../modele/exterieur'
import { controler, hauteurToit, largeurEntre, largeurPour } from '../modele/controles'
import { bornesTaille, construireMeuble, modele, suivreModele, type Variante } from '../modele/meublesPrets'
import { banquetteRelevee, glissement, reglerBanquette } from '../modele/banquette'
import { habiller, vehiculeNu } from '../modele/habillage'
import { etirer, recadrer } from '../modele/etirer'
import { decorDe, etatPourLits, placer, reposer, tailleDeDepart, verifier, type Place } from '../modele/personnage'
import { ANGLES, peigneDe } from '../modele/bloc'
import type { CoteBloc, Couche, Dans, FaceBloc, Gabarit, Habillage, Instance, Masses, Materiau, Meuble, Personnage, Piece, Posture, Projet, ReglagesBloc, ReglagesEauGaz, ReglagesElectricite, ReglagesHomologation, ReglagesPoids, V3, Vehicule } from '../modele/types'
import { nouvelId } from '../modele/types'
import { originaux } from '../modele/originaux'
import { recaler, type Recalage } from '../modele/recaler'
import { ajuster, estMatelas, plierEnsemble, portable, porteurA, suivreMatelas } from '../modele/matelas'
import { nettoyerOuvertures } from '../modele/ouvertures'
import { degager } from '../modele/aeration'
import { aimanter, boiteInstance } from '../modele/aimants'
import { videEntreMeubles } from '../modele/planche'
import { ecrireJson, lireJson, pont } from '../plateforme'

export type Onglet = 'amenagement' | 'atelier' | 'decoupe' | 'notice'

export interface Atelier {
  meuble: Meuble
  /** Meuble posé dans le véhicule que l'on modifie, s'il y en a un. */
  instance: string | null
  selection: string[]
  passe: Meuble[]
  futur: Meuble[]
  /** État du meuble à son dernier enregistrement dans la bibliothèque. */
  enregistre?: Meuble
}

/** Projet rangé dans l'application, un fichier chacun : projets/<id>.json. */
export interface ProjetRange { id: string; modifie: number; projet: Projet }

export interface Message { id: number; texte: string; erreur: boolean }

interface Etat {
  pret: boolean
  onglet: Onglet
  /** Projet ouvert ; null sur l'écran d'accueil, où `projet` n'est qu'un support vide. */
  projetId: string | null
  projets: ProjetRange[]
  projet: Projet
  passe: Projet[]
  futur: Projet[]
  /** Des changements attendent d'être écrits sur le disque. */
  modifie: boolean
  selection: string | null
  /** Partie de façade choisie sur un bloc. */
  zone: { instance: string; face: FaceBloc; id: string } | null
  atelier: Atelier | null
  catalogue: Vehicule[]
  vehiculesPerso: Vehicule[]
  meublesPerso: Meuble[]
  /** Chiffres de carte grise déjà saisis, par véhicule : ils servent à tous les projets. */
  masses: Record<string, Masses>
  message: Message | null
  /** L'onglet Montage montre le schéma électrique plutôt qu'un meuble. */
  schema: boolean
  /** Dernière personne décrite : proposée dans les projets suivants. */
  gabarit: Gabarit
}

export const VEHICULE_DE_SECOURS: Vehicule = {
  id: 'fourgon-l2h2', marque: 'Fourgon', modele: 'générique', variante: 'type L2H2', fichier: null, approximatif: true,
  dimensions: { longueur: 5413, largeur: 2050, hauteur: 2524 },
  chargement: { longueur: 3120, largeur: 1870, hauteur: 1932, position: { x: 0, y: 560, z: -1080 } },
  passagesRoue: { longueur: 850, largeur: 224, hauteur: 320, z: -350 },
}

export const projetVide = (vehicule: Vehicule, materiaux: Materiau[] = MATERIAUX_DE_BASE): Projet => ({
  version: 1, nom: 'Mon aménagement', vehicule, instances: [], materiaux, reglages: { trait: 3, bord: 0 },
})

export const useEtat = create<Etat>()(() => ({
  pret: false, onglet: 'amenagement', projetId: null, projets: [], projet: projetVide(VEHICULE_DE_SECOURS), passe: [], futur: [], modifie: false,
  selection: null, zone: null, atelier: null, catalogue: [], vehiculesPerso: [], meublesPerso: [], masses: {}, message: null, schema: false, gabarit: { corps: 'homme', taille: tailleDeDepart('homme') },
}))

const set = useEtat.setState
const get = useEtat.getState

let minuterie: ReturnType<typeof setTimeout> | undefined
export function dire(texte: string, erreur = false) {
  clearTimeout(minuterie)
  set({ message: { id: Date.now(), texte, erreur } })
  minuterie = setTimeout(() => set({ message: null }), erreur ? 9000 : 4500)
}

/* Projet */

export function modifierProjet(f: (p: Projet) => Projet) {
  const { projet, passe } = get()
  let n = f(projet)
  if (n === projet) return
  const instances = suivreMatelas(rangerDehors(n.instances, n.vehicule), n.vehicule, n.materiaux)
  if (instances !== n.instances) n = { ...n, instances }
  const suivis = suivre(projet, n, (t) => dire(t, true))
  if (suivis !== n.instances) n = { ...n, instances: suivis }
  set({ projet: n, passe: [...passe.slice(-99), projet], futur: [], modifie: true })
}

/** La sélection désigne un meuble ou un personnage. */
const garder = (p: Projet, id: string | null) => ([...p.instances, ...(p.personnages ?? [])].some((i) => i.id === id) ? id : null)

export function annuler() {
  const { onglet, atelier, projet, passe, futur, selection } = get()
  if (onglet === 'atelier' && atelier) {
    const m = atelier.passe.at(-1)
    if (m) set({ atelier: { ...atelier, meuble: m, passe: atelier.passe.slice(0, -1), futur: [atelier.meuble, ...atelier.futur], selection: atelier.selection.filter((id) => m.pieces.some((p) => p.id === id)) } })
    return
  }
  const p = passe.at(-1)
  if (p) set({ projet: p, passe: passe.slice(0, -1), futur: [projet, ...futur], modifie: true, selection: garder(p, selection) })
}

export function retablir() {
  const { onglet, atelier, projet, passe, futur, selection } = get()
  if (onglet === 'atelier' && atelier) {
    const [m, ...reste] = atelier.futur
    if (m) set({ atelier: { ...atelier, meuble: m, futur: reste, passe: [...atelier.passe, atelier.meuble], selection: atelier.selection.filter((id) => m.pieces.some((p) => p.id === id)) } })
    return
  }
  const [p, ...reste] = futur
  if (p) set({ projet: p, futur: reste, passe: [...passe, projet], modifie: true, selection: garder(p, selection) })
}

/** Redimensionne un meuble : le modèle est recalculé s'il y en a un, sinon les pièces sont étirées. */
export function tailler(m: Meuble, taille: V3, materiaux = get().projet.materiaux): Meuble {
  const mod = modele(m.modele)
  if (!mod) return etirer(m, taille)
  // Seules les cotes demandées bougent : une limite ne doit pas en changer une autre.
  const b = bornesTaille(mod, m, materiaux)
  const permise = taille.map((t, a) => (t === m.taille[a] ? t : Math.min(b.max[a], Math.max(b.min[a], t)))) as V3
  // La contenance d'un réservoir ou d'un frigo suit son volume.
  const rapport = permise.reduce((s, t, a) => (s * t) / m.taille[a], 1)
  const params = { ...m.params }
  // Les décimales sont gardées, sinon de petits changements répétés fausseraient le résultat.
  if (rapport !== 1) for (const q of mod.params) if (q.volume && params[q.cle]) {
    const l = params[q.cle] * rapport, rond = Math.round(l)
    params[q.cle] = Math.max(q.min, Math.abs(l - rond) < 0.02 ? rond : Math.round(l * 1000) / 1000)
  }
  return construireMeuble(mod, materiaux, { id: m.id, nom: m.nom, taille: permise, params, materiaux: m.materiaux, bloc: m.bloc })
}

/** Donne à un équipement la taille, le poids et les options d'un modèle vendu. */
export function choisirModele(m: Meuble, v: Variante): Meuble {
  const mod = modele(m.modele)
  return mod ? construireMeuble(mod, get().projet.materiaux, { id: m.id, nom: m.nom, taille: v.taille, params: { ...m.params, ...v.params }, materiaux: m.materiaux }) : m
}

/** Change le modèle ou une option d'un équipement posé : son dos reste contre la paroi, et il ne sort pas du véhicule. */
export function remplacerEquipement(i: Instance, meuble: Meuble) {
  const pos: V3 = [...i.pos], { largeur, longueur, hauteur } = get().projet.vehicule.chargement
  if (!dehors(meuble) && !i.dans && meuble.taille.some((t, a) => t !== i.meuble.taille[a])) {
    const a = (i.rotY * Math.PI) / 180, dz = (meuble.taille[2] - i.meuble.taille[2]) / 2, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a))
    const dans = (v: number, place: number, t: number) => (t > place ? v : Math.max(-(place - t) / 2, Math.min((place - t) / 2, v)))
    pos[0] = dans(pos[0] + Math.sin(a) * dz, largeur, meuble.taille[0] * c + meuble.taille[2] * s)
    pos[2] = dans(pos[2] + Math.cos(a) * dz, longueur, meuble.taille[0] * s + meuble.taille[2] * c)
    pos[1] = Math.max(0, Math.min(pos[1], hauteur - meuble.taille[1]))
  }
  changerInstance(i.id, { meuble, pos })
}

export function reconstruire(m: Meuble, o: { params?: Record<string, number>; materiaux?: Meuble['materiaux']; bloc?: Meuble['bloc'] }): Meuble {
  const mod = modele(m.modele)
  if (!mod) return m
  return construireMeuble(mod, get().projet.materiaux, {
    id: m.id, nom: m.nom, ...suivreModele(mod, m, o.params ?? {}), materiaux: o.materiaux ?? m.materiaux, bloc: o.bloc ?? m.bloc,
  })
}

/** Tourne vers les portes arrière le tiroir d'un meuble qui s'ouvre par un bout. */
function versPortesArriere(m: Meuble, rotY: number): Meuble {
  if (!modele(m.modele)?.sortieArriere || rotY % 180 === 0) return m
  const sortie = rotY === 90 ? 1 : 0
  return m.params?.sortie === sortie ? m : reconstruire(m, { params: { sortie } })
}

const majInstance = (id: string, f: (i: Instance) => Instance) =>
  modifierProjet((p) => ({ ...p, instances: p.instances.map((i) => (i.id === id ? f(i) : i)) }))

export function changerInstance(id: string, c: Partial<Instance>) {
  const { projet } = get(), i = projet.instances.find((x) => x.id === id)
  if (i && estMatelas(i.meuble) && !('sur' in c)) c = matelasBouge(i, { ...i, ...c }, projet)
  majInstance(id, (x) => ({ ...x, ...c }))
}

/** Un matelas qu'on dépose sur un bloc le suit ; retaillé à la main, il redevient libre. */
function matelasBouge(avant: Instance, i: Instance, p: Projet): Instance {
  const [a, b] = [avant.meuble.taille, i.meuble.taille]
  if (avant.sur && (a[0] !== b[0] || a[2] !== b[2] || avant.meuble.params?.pli !== i.meuble.params?.pli)) {
    dire('Le matelas garde ta taille : il ne suit plus le bloc. Le bouton « Ajuster au bloc » le remet à sa mesure.')
    return { ...i, sur: null }
  }
  if (avant.sur === null || (i.rotY === avant.rotY && i.pos.every((x, k) => x === avant.pos[k]))) return i
  const porteur = porteurA(p.instances, i.pos[0], i.pos[2], i.id)
  if (porteur) {
    if (avant.sur?.id === porteur.id) dire('Le matelas reste à la mesure de ce qui le porte. Choisis « Libre » dans ses réglages pour le décaler.')
    return { ...i, sur: avant.sur?.id === porteur.id ? avant.sur : { id: porteur.id } }
  }
  return { ...i, sur: undefined, ...(avant.sur && { pos: [i.pos[0], 0, i.pos[2]] as V3 }) }
}

/** Pose le matelas sur ce meuble, à sa mesure. Sans meuble donné, il prend celui qui est dessous, ou le plus proche. */
export function ajusterMatelas(id: string, o: { sur?: string; seul?: boolean } = {}) {
  const { instances } = get().projet, i = instances.find((x) => x.id === id)
  if (!i) return
  const loin = (x: Instance) => Math.hypot(x.pos[0] - i.pos[0], x.pos[2] - i.pos[2]) - (x.meuble.modele === 'bloc' ? 1e5 : 0)
  const cible = o.sur ?? porteurA(instances, i.pos[0], i.pos[2], id)?.id ?? porteursLibres(instances).sort((a, b) => loin(a) - loin(b))[0]?.id
  if (!cible) { dire('Il n’y a pas de meuble pour porter ce matelas : ajoute d’abord un bloc à modeler.', true); return }
  changerInstance(id, { sur: { id: cible, ...(o.seul && { seul: true }) } })
}
const porteursLibres = (l: Instance[]) => l.filter((i) => portable(i) && !l.some((x) => x.sur?.id === i.id))

/* Bloc à modeler */

/** Change les façades d'un bloc. Un lit peigne qu'on vient d'ajouter se déplie, pour le montrer. */
export function changerBloc(id: string, bloc: ReglagesBloc) {
  const i = get().projet.instances.find((x) => x.id === id)
  if (!i) return
  const meuble = reconstruire(i.meuble, { bloc }), avant = peigneDe(i.meuble)?.face, face = peigneDe(meuble)?.face
  changerInstance(id, { meuble })
  if (face && face !== avant) ouvrir({ [id]: { lit: 1 } })
}

/** Rallonge qui donne un lit de 1300 mm de large, ou de 1900 mm de long, selon le sens du bloc. */
export function sortieConseillee(m: Meuble, face: CoteBloc) {
  const [L, , P] = m.taille, [W, D] = ANGLES[face] % 180 ? [P, L] : [L, P]
  return Math.max(100, Math.min(D - 150, (W >= 1700 ? 1300 : 1900) - D))
}

/** Un second bloc, collé contre cette face, de même hauteur et de même côté. */
export function ajouterBlocContre(id: string, face: CoteBloc) {
  const { projet } = get(), i = projet.instances.find((x) => x.id === id)
  if (!i) return
  const [L, H, P] = i.meuble.taille, LARGE = 400, surX = ANGLES[face] % 180 !== 0, n = nouvelId('i')
  const meuble = construireMeuble(modele('bloc')!, projet.materiaux, { taille: surX ? [LARGE, H, P] : [L, H, LARGE], materiaux: i.meuble.materiaux })
  const a = ((i.rotY + ANGLES[face]) * Math.PI) / 180, d = (surX ? L : P) / 2 + LARGE / 2
  const pos = [i.pos[0] + Math.sin(a) * d, i.pos[1], i.pos[2] + Math.cos(a) * d].map((x) => Math.round(x * 10) / 10) as V3
  modifierProjet((p) => ({ ...p, instances: [...p.instances, { id: n, meuble, pos, rotY: i.rotY }] }))
  set({ selection: n, zone: null })
}

/** Range un meuble du véhicule dans la bibliothèque, tel quel : un bloc y reste un bloc. */
export async function garderMeuble(m: Meuble) {
  const utilises = new Set(m.pieces.map((p) => p.materiau))
  const liste = [...get().meublesPerso, { ...structuredClone(m), id: nouvelId('m'), categorie: 'Mes meubles', materiauxInclus: get().projet.materiaux.filter((x) => utilises.has(x.id)) }]
  set({ meublesPerso: liste })
  await ecrireJson('meubles.json', liste)
  dire(`« ${m.nom} » est dans ta bibliothèque.`)
}

/** Pose un matelas neuf sur un meuble. */
export function poserMatelas(sur: string) {
  poserMeuble(construireMeuble(modele('matelas')!, get().projet.materiaux), undefined, sur)
}

/** Ouvrir une porte n'est pas une étape de conception : cela ne passe pas par l'annulation. */
export function ouvrir(etats: Record<string, Record<string, number>>) {
  const { projet } = get()
  etats = plierEnsemble(projet.instances, etats)
  const p = { ...projet, instances: projet.instances.map((i) => (etats[i.id] ? { ...i, ouvert: { ...i.ouvert, ...etats[i.id] } } : i)) }
  const ouvre = projet.instances.flatMap((i) => Object.entries(etats[i.id] ?? {}).filter(([o, v]) => v > 0 && !i.ouvert?.[o]).map(([ouverture]) => ({ meuble: i.id, ouverture })))
  set({ projet: { ...p, instances: rattacher(p, ouvre, (t) => dire(t, true)) } })
}

/** Pose un objet là où la souris le lâche : par terre, sur un meuble, ou dans un tiroir ouvert. */
export function deplacerInstance(id: string, vu: V3) {
  const { projet } = get(), i = projet.instances.find((x) => x.id === id)
  if (!i) return
  const r = deposer(projet, i, vu)
  changerInstance(id, r.place)
  if (r.refus) dire(r.refus, true)
}

/** Range un objet dans un tiroir, qui s'ouvre pour le montrer ; null l'en sort. */
export function rangerDans(id: string, dans: Dans | null) {
  const { projet } = get(), i = projet.instances.find((x) => x.id === id)
  if (!i) return
  if (!dans) { changerInstance(id, { ...placeLibre(i.meuble, projet, 0, false, 0), dans: undefined }); return }
  const t = tiroirDe(projet, dans, id), r = t && mettreDansTiroir(projet, i, t)
  if (!r) return
  if (typeof r === 'string') { dire(r, true); return }
  changerInstance(id, { ...r, pos: degager(projet, { ...i, ...r }) ?? r.pos })
  ouvrir({ [dans.meuble]: { [dans.ouverture]: 1 } })
}

/** Décale un appareil à compresseur pour que ses grilles respirent. */
export function laisserAir(id: string) {
  const { projet } = get(), i = projet.instances.find((x) => x.id === id), pos = i && degager(projet, i)
  if (pos) changerInstance(id, { pos })
  else dire(i?.dans ? 'Pas assez de place dans ce tiroir : agrandis-le, ou range moins de choses avec l’appareil.' : 'Pas assez de place ici : écarte d’abord ce qui l’entoure, ou change-le de place.', true)
}

/** Ouvre ou ferme tout ce qui peut l'être, dans tous les meubles. */
export const toutOuvrir = (v: 0 | 1) =>
  ouvrir(Object.fromEntries(get().projet.instances.map((i) => [i.id, Object.fromEntries((i.meuble.ouvertures ?? []).map((o) => [o.id, v]))])))

/** Passe une fenêtre ou un store sur une autre paroi, à la bonne place la plus proche. */
export function changerCote(id: string, f: CoteVan) {
  const { projet } = get(), i = projet.instances.find((x) => x.id === id)
  if (i?.meuble.flanc && faceDe(i) !== f) changerInstance(id, placeProche(i, f, projet))
}

/** Tourne d'un quart de tour, en gardant le meuble à l'intérieur du véhicule. */
export function tournerInstance(id: string) {
  const { projet } = get()
  const i = projet.instances.find((x) => x.id === id)
  if (!i) return
  if (i.meuble.flanc) { const l = cotesDe(i.meuble); changerCote(id, l[(l.indexOf(faceDe(i) as CoteVan) + 1) % l.length]); return }
  const n = { ...i, rotY: (i.rotY + 90) % 360 }
  changerInstance(id, { rotY: n.rotY, meuble: versPortesArriere(i.meuble, n.rotY), pos: i.dans ? i.pos : aimanter(n, i.pos, projet, false) })
}

/** Oriente un meuble tourné à la souris. */
export const orienterInstance = (id: string, rotY: number, pos: V3) =>
  changerInstance(id, { rotY, pos, meuble: ((m) => (rotY % 90 ? m : versPortesArriere(m, rotY)))(get().projet.instances.find((i) => i.id === id)!.meuble) })

/** Distance à une paroi en dessous de laquelle le meuble y est poussé avant d'être recoupé. */
const PRES = 300

/** Pousse le meuble contre la paroi la plus proche et recoupe ce qui la traverse. */
export function adapterInstance(id: string) {
  const { projet } = get()
  const v = projet.vehicule
  const avant = projet.instances.find((x) => x.id === id)
  if (!avant) return
  const i: Instance = { ...avant, adapte: { jeu: JEU_PAROI } }
  const pos: V3 = [...i.pos]
  const plafond = v.chargement.hauteur
  pos[1] = Math.max(0, Math.min(pos[1], plafond - i.meuble.taille[1]))
  const b = boiteInstance(i)
  const demi = (b.max[0] - b.min[0]) / 2, limite = largeurPour(i, pos[1], v) / 2 - demi
  const cote = Math.sign(pos[0]) || 1, espace = limite - Math.abs(pos[0]), enFace = limite + Math.abs(pos[0])
  if (limite <= 0) pos[0] = 0
  // Un meuble qui occupe presque toute la largeur reste où il est, sauf s'il dépasse.
  else if (espace < 0 || (espace <= PRES && enFace > PRES)) pos[0] = Math.round(cote * limite * 10) / 10
  let pose = { ...i, pos }
  // Un coussin ou un appareil ne se recoupe pas : s'il touche déjà la paroi, le meuble reste où il est.
  const traverse = (x: Instance) => controler([instanceReelle(x, v)], v).some((a) => a.texte.startsWith('traverse la paroi'))
  if (traverse(pose) && !traverse(i)) pose = i
  const r = adaptation(pose, v)!
  if (!r.changees.length && !r.notes.length) {
    dire(pose === i ? 'Ce meuble est déjà au plus près : ses coussins ou ses appareils touchent la paroi et ne se recoupent pas.' : espace > PRES ? 'Ce meuble est loin des parois : approche-le d’un côté du véhicule, puis recommence.'
      : 'Rien à recouper : la paroi est droite à cet endroit. Si elle ne l’est pas dans ton véhicule, corrige sa largeur selon la hauteur.')
    return
  }
  changerInstance(id, { pos: pose.pos, adapte: pose.adapte })
}

/** Rend au meuble ses pièces entières et le replace là où il tient. */
export function desadapterInstance(id: string) {
  const { projet } = get()
  const i = projet.instances.find((x) => x.id === id)
  if (!i) return
  const entier = { ...i, adapte: undefined }
  changerInstance(id, { adapte: undefined, pos: aimanter(entier, i.pos, projet, false) })
}

/** Ajoute au projet les matériaux d'un meuble venu d'un autre projet. */
function avecMateriaux(p: Projet, m: Meuble): Projet {
  const manquants = (m.materiauxInclus ?? []).filter((x) => !p.materiaux.some((y) => y.id === x.id))
  return manquants.length ? { ...p, materiaux: [...p.materiaux, ...manquants] } : p
}

/** Première place libre pour un nouveau meuble : dos à une paroi, façade vers l'allée, en partant de l'avant. */
function placeLibre(m: Meuble, projet: Projet, y: number, auCentre: boolean, face: number, parArriere = false): { pos: V3; rotY: number } {
  const v = projet.vehicule, c = v.chargement
  const [L, H, P] = m.taille
  const essai = (pos: V3, rotY: number) => {
    // Un panneau posé là où il y a une galerie monte dessus.
    const [i] = rangerDehors([{ id: '?', meuble: m, pos, rotY }, ...poses], v)
    return controler([...poses, i], v).every((a) => a.instance !== '?') &&
      poses.every((x) => !controler([x, i], v).some((a) => a.texte.startsWith('et')))
  }
  const poses = instancesReelles(projet)
  const larg = largeurEntre(v, y, Math.max(y, Math.min(y + H, c.hauteur))) / 2
  const retrait = v.passagesRoue && y < v.passagesRoue.hauteur ? c.largeur / 2 - v.passagesRoue.largeur : larg
  if (auCentre) {
    for (let z = -c.longueur / 2 + P / 2; z <= c.longueur / 2 - P / 2; z += 100) if (essai([0, y, z], face)) return { pos: [0, y, z], rotY: face }
  } else {
    for (const mur of [larg, Math.min(larg, retrait)]) for (const s of [1, -1])
      for (let d = 0; d <= c.longueur - L; d += 50) {
        const pos: V3 = [s * (mur - P / 2), y, (parArriere ? -1 : 1) * (c.longueur / 2 - L / 2 - d)]
        const rotY = s > 0 ? 270 : 90
        if (essai(pos, rotY)) return { pos, rotY }
      }
  }
  return { pos: [0, y, 0], rotY: face }
}

/** Meuble déposé à la souris : dos à la paroi la plus proche, puis aimanté. */
function placeSousLeCurseur(m: Meuble, projet: Projet, y: number, [x, z]: [number, number], auCentre: boolean, face: number) {
  const rotY = auCentre ? face : x > 0 ? 270 : 90
  return { pos: aimanter({ id: '?', meuble: m, pos: [x, y, z], rotY }, [x, y, z], projet, false), rotY }
}

export function poserMeuble(m: Meuble, ou?: [number, number], sur?: string, paroi?: { face: CoteVan; hauteur: number }) {
  const { projet } = get()
  const id = nouvelId('i')
  const mod = modele(m.modele)
  // Sorti de la bibliothèque à sa taille de départ, un équipement extérieur prend celle qui va sur ce véhicule.
  const adaptee = mod && m.taille.every((t, a) => t === mod.taille[a]) && tailleAdaptee(m, projet.vehicule, mod.modeles)
  if (adaptee) m = construireMeuble(mod, projet.materiaux, { id: m.id, nom: m.nom, taille: adaptee.taille, params: { ...m.params, ...('params' in adaptee ? adaptee.params : {}) }, materiaux: m.materiaux })
  // Une planche sortie de la bibliothèque prend la taille du vide à combler entre deux meubles.
  const vide = mod?.id === 'planchetable' && m.taille.every((t, a) => t === mod.taille[a]) ? videEntreMeubles(projet, ou) : null
  if (vide) m = construireMeuble(mod!, projet.materiaux, { id: m.id, nom: m.nom, taille: vide.taille, params: m.params, materiaux: m.materiaux })
  const copie: Meuble = { ...structuredClone(m), id: nouvelId('m'), materiauxInclus: undefined }
  const plafond = projet.vehicule.chargement.hauteur
  const y = m.toit ? hauteurToit(projet.vehicule) : Math.max(0, Math.min(mod?.poseHauteur ?? 0, plafond - m.taille[1]))
  const face = mod?.versArriere ? 180 : 0
  const poses = instancesReelles(projet)
  const libre = (pos: V3, rotY: number) => {
    const n = rangerDehors([...poses, { id: '?', meuble: copie, pos, rotY }], projet.vehicule)
    return controler([n[n.length - 1]], projet.vehicule).length === 0 && poses.every((x) => !controler([x, n[n.length - 1]], projet.vehicule).some((a) => a.texte.startsWith('et')))
  }
  const porteur = estMatelas(m) ? poseMatelas(projet, ou, sur) : undefined
  if (porteur) {
    const i = ajuster({ id, meuble: copie, pos: [0, 0, 0], rotY: 0, sur: { id: porteur.id } }, porteur, projet.instances, projet.vehicule, projet.materiaux)
    modifierProjet((p) => ({ ...p, instances: [...p.instances, i] }))
    set({ selection: id })
    return id
  }
  // Lâché sur un tiroir ouvert, il va dedans.
  const objet: Instance = { id, meuble: copie, pos: ou ? [ou[0], 0, ou[1]] : [0, 0, 0], rotY: face }, tiroir = ou && !vide && !m.toit && !m.flanc ? tiroirSous(projet, objet, objet.pos) : null
  const range = tiroir && mettreDansTiroir(projet, objet, tiroir.tiroir, objet.pos.map((x, a) => x - tiroir.ecart[a]) as V3)
  if (typeof range === 'string') ou = undefined
  const place = vide ? { pos: vide.pos, rotY: vide.rotY } : range && typeof range !== 'string' ? range : m.flanc ? placeDehors(copie, projet, libre, ou, paroi && paroi.hauteur - copie.taille[1] / 2, paroi?.face) : ou ? placeSousLeCurseur(copie, projet, y, ou, !!mod?.auCentre, face) : placeLibre(copie, projet, y, !!mod?.auCentre, face, mod?.sortieArriere)
  // Un appareil à compresseur garde d'emblée la place pour l'air derrière lui.
  place.pos = degager(projet, { ...objet, ...place }) ?? place.pos
  modifierProjet((p) => { const q = avecMateriaux(p, m); return { ...q, instances: [...q.instances, { id, meuble: versPortesArriere(copie, place.rotY), ...place }] } })
  set({ selection: id })
  const manque = besoin(m, projet)
  if (typeof range === 'string') dire(range, true)
  else if (manque) dire(manque)
  else if (estMatelas(m) && !projet.instances.some(portable)) dire('Le matelas est posé au plancher. Fais-le glisser sur un bloc à modeler : il en prendra la taille.')
  return id
}

/** Meuble sur lequel poser un matelas neuf : celui qu'on vise, celui qui est choisi, ou le plus grand bloc sans matelas. */
function poseMatelas(p: Projet, ou?: [number, number], sur?: string): Instance | undefined {
  if (ou) return porteurA(p.instances, ...ou)
  const l = porteursLibres(p.instances), aire = (i: Instance) => i.meuble.taille[0] * i.meuble.taille[2]
  return l.find((i) => i.id === (sur ?? get().selection)) ?? l.filter((i) => i.meuble.modele === 'bloc').sort((a, b) => aire(b) - aire(a))[0]
}

/** Ce qu'il manque dans le van pour que l'équipement qu'on y pose fonctionne. */
function besoin(m: Meuble, p: Projet): string | null {
  const a = (id: string) => p.instances.some((i) => i.meuble.modele === id)
  if (m.modele === 'eqprise230' && !a('eqconvertisseur')) return 'Une prise 230 V a besoin d’un convertisseur 230 V : ajoute-le aussi depuis la bibliothèque.'
  if (m.params?.branchement === 1 && !a('eqallumecigare')) return 'La glacière se branche sur une prise allume-cigare 12 V : ajoute-la aussi, ou choisis « Câble direct » dans ses options.'
  return null
}

export function supprimerInstance(id: string) {
  modifierProjet((p) => ({ ...p, instances: p.instances.filter((i) => i.id !== id) }))
  set({ selection: null })
}

export function dupliquerInstance(id: string) {
  const i = get().projet.instances.find((x) => x.id === id)
  if (!i) return
  const n: Instance = { ...structuredClone(i), id: nouvelId('i'), pos: [i.pos[0], i.pos[1], i.pos[2] + i.meuble.taille[i.rotY % 180 ? 0 : 2]] }
  n.meuble.id = nouvelId('m')
  if (n.sur) { n.sur = undefined; n.pos[1] = 0 }
  // Dans un tiroir, la copie va à côté s'il reste de la place, sinon dans le van. Un meuble est copié avec ce que portent ses tiroirs.
  const { projet } = get(), t = tiroirDe(projet, i.dans, i.id), r = t && mettreDansTiroir(projet, n, t, i.pos)
  if (i.dans) Object.assign(n, r && typeof r !== 'string' ? r : { ...placeLibre(n.meuble, projet, 0, false, 0), dans: undefined })
  const contenu = projet.instances.filter((x) => x.dans?.meuble === id).map((x): Instance => {
    const c = structuredClone(x)
    return { ...c, id: nouvelId('i'), meuble: { ...c.meuble, id: nouvelId('m') }, dans: { ...x.dans!, meuble: n.id }, pos: x.pos.map((v, a) => v + n.pos[a] - i.pos[a]) as V3 }
  })
  modifierProjet((p) => ({ ...p, instances: [...p.instances, n, ...contenu] }))
  set({ selection: n.id })
}

/* Personnages */

export function changerGabarit(g: Gabarit) {
  set({ gabarit: g })
  void ecrireJson('gabarit.json', g)
}

export const changerPersonnage = (id: string, c: Partial<Personnage>) =>
  modifierProjet((p) => ({ ...p, personnages: p.personnages?.map((q) => (q.id === id ? { ...q, ...c } : q)) }))

/** Installe un personnage à sa meilleure place, en dépliant ou repliant les lits si elle le demande. `id` absent : il est ajouté. */
export function installerPersonnage(posture: Posture, place: Place, id?: string) {
  const { gabarit } = get(), { pos, rotY, lits } = place
  if (id) changerPersonnage(id, { posture, pos, rotY })
  else {
    id = nouvelId('h')
    const n: Personnage = { id, nom: gabarit.corps === 'homme' ? 'Homme' : 'Femme', ...gabarit, posture, pos, rotY }
    modifierProjet((p) => ({ ...p, personnages: [...(p.personnages ?? []), n] }))
  }
  set({ selection: id })
  if (lits) ouvrir(Object.fromEntries(get().projet.instances.filter((i) => lits.ids.includes(i.id))
    .map((i) => [i.id, Object.fromEntries((i.meuble.ouvertures ?? []).flatMap((o) => { const e = etatPourLits(o, lits.etat); return e === null ? [] : [[o.id, e]] }))])))
}

export function supprimerPersonnage(id: string) {
  modifierProjet((p) => ({ ...p, personnages: p.personnages?.filter((q) => q.id !== id) }))
  set({ selection: null })
}

export function changerMateriaux(materiaux: Materiau[]) {
  modifierProjet((p) => ({ ...p, materiaux }))
  void ecrireJson('materiaux.json', materiaux)
}

/** Prix d'un article, saisi par l'utilisateur ; null revient au prix indicatif. */
export function changerPrix(nom: string, prix: number | null) {
  const { [nom]: _, ...autres } = get().projet.prix ?? {}
  const liste = prix === null ? autres : { ...autres, [nom]: prix }
  modifierProjet((p) => ({ ...p, prix: liste }))
  void ecrireJson('prix.json', liste)
}

/** Réglage du voyage (passagers, eau, bagages) ; undefined revient à la valeur proposée. */
export const changerPoids = (c: ReglagesPoids) => modifierProjet((p) => ({ ...p, poids: propre({ ...p.poids, ...c }) }))

/** Réglage de l'électricité ; undefined revient à la valeur proposée. */
export const changerElectricite = (c: ReglagesElectricite) => modifierProjet((p) => ({ ...p, electricite: propre({ ...p.electricite, ...c }) }))

/** Réponses et pièces prêtes du dossier d'homologation. */
export const changerHomologation = (c: ReglagesHomologation) => modifierProjet((p) => ({ ...p, homologation: propre({ ...p.homologation, ...c }) }))

/** Retire un point de la vérification, ou l'y remet. */
export const mettreDeCote = (cle: string, oui: boolean) => modifierProjet((p) => {
  const vus = (p.vus ?? []).filter((x) => x !== cle)
  return { ...p, vus: oui ? [...vus, cle] : vus }
})

/** Réglage de l'eau et du gaz ; undefined revient à la valeur proposée. */
export const changerEauGaz = (c: ReglagesEauGaz) => modifierProjet((p) => ({ ...p, eauGaz: propre({ ...p.eauGaz, ...c }) }))

/** Masse du véhicule, lue sur la carte grise ou à la bascule ; undefined l'efface. */
export function changerMasses(c: Masses) {
  const id = get().projet.vehicule.id
  const masses = { ...get().masses, [id]: propre({ ...get().projet.masses?.[id], ...c }) }
  set({ masses })
  modifierProjet((p) => ({ ...p, masses: { ...p.masses, [id]: masses[id] } }))
  void ecrireJson('masses.json', masses)
}

const propre = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

/** Change un matériau et remet à jour l'épaisseur de toutes les pièces qui l'utilisent. */
export function changerMateriau(m: Materiau) {
  const { projet } = get()
  const ancien = projet.materiaux.find((x) => x.id === m.id)
  changerMateriaux(projet.materiaux.map((x) => (x.id === m.id ? m : x)))
  if (!ancien || (ancien.epaisseur === m.epaisseur && ancien.largeur === m.largeur)) return
  const { projet: p2, passe } = get()
  set({
    passe: passe.slice(0, -1).concat(projet),
    projet: {
      ...p2,
      instances: p2.instances.map((i) => i.meuble.pieces.some((q) => q.materiau === m.id)
        ? { ...i, meuble: i.meuble.modele ? reconstruire(i.meuble, {}) : { ...i.meuble, pieces: i.meuble.pieces.map((q) => (q.materiau === m.id ? avecMateriau(q, m) : q)) } }
        : i),
    },
  })
}

/* Atelier */

type AvecAtelier = Pick<Etat, 'atelier' | 'projet'>
const encorePose = ({ atelier, projet }: AvecAtelier) => projet.instances.some((i) => i.id === atelier?.instance)

/** Le meuble ouvert dans l'atelier a été supprimé du véhicule : il n'y a plus rien à y modifier. */
export const atelierOrphelin = (e: AvecAtelier) => !!e.atelier?.instance && !encorePose(e)

/** Quitter maintenant ferait perdre des modifications faites dans l'atelier. */
export function atelierEnCours(e: AvecAtelier): boolean {
  const a = e.atelier
  if (!a?.passe.length) return false
  // Vider un meuble posé est aussi une modification : retirerMeubleVide l'applique dès qu'on quitte l'atelier.
  return a.instance ? encorePose(e) : a.meuble.pieces.length > 0 && a.meuble !== a.enregistre
}

/** Toutes les pièces d'un meuble posé ont été supprimées dans l'atelier. */
export const meubleVide = (e: AvecAtelier) => atelierEnCours(e) && !e.atelier!.meuble.pieces.length

/** Un meuble vidé de ses pièces n'existe plus : il sort aussi du véhicule. À appeler en quittant l'atelier. */
export function retirerMeubleVide() {
  const { atelier } = get()
  if (!meubleVide(get())) return
  supprimerInstance(atelier!.instance!)
  set({ atelier: null })
  dire(`« ${atelier!.meuble.nom} » n’a plus de pièces : ce meuble est retiré du véhicule.`)
}

export const meubleVierge = (): Meuble => ({ id: nouvelId('m'), nom: 'Nouveau meuble', categorie: 'Mes meubles', taille: [0, 0, 0], pieces: [], quincaillerie: [] })

export function ouvrirAtelier(meuble: Meuble, instance: string | null = null) {
  retirerMeubleVide()
  set({ onglet: 'atelier', atelier: { meuble: structuredClone(meuble), instance, selection: [], passe: [], futur: [] } })
}

/** Toute modification à la main détache le meuble de son modèle. */
export function modifierAtelier(f: (m: Meuble) => Meuble, selection?: string[]) {
  const a = get().atelier
  if (!a) return
  const n = f(a.meuble)
  set({ atelier: { ...a, meuble: n, passe: [...a.passe.slice(-99), a.meuble], futur: [], selection: selection ?? a.selection } })
}

export const detacher = (m: Meuble): Meuble => ({ ...m, modele: undefined, params: undefined, materiaux: undefined, bloc: undefined, pieces: m.bloc ? m.pieces.map((p) => ({ ...p, zone: undefined })) : m.pieces })

const encombrement = (m: Meuble): Meuble => {
  // Les pièces ne sont pas ramenées à l'origine pendant le travail, pour ne pas bouger sous le curseur.
  const r = recadrer(m).meuble
  return { ...m, taille: r.taille }
}

export const modifierPieces = (f: (p: Piece[]) => Piece[], selection?: string[]) =>
  modifierAtelier((m) => encombrement(nettoyerOuvertures(detacher({ ...m, pieces: f(m.pieces) }))), selection)

export const remplacerPieces = (nouvelles: Piece[]) => modifierPieces((ps) => ps.map((p) => nouvelles.find((n) => n.id === p.id) ?? p))

export const selectionnerPieces = (selection: string[]) => { const a = get().atelier; if (a) set({ atelier: { ...a, selection } }) }

export function avecMateriau(p: Piece, m: Materiau): Piece {
  const taille: V3 = [...p.taille]
  if (m.genre === 'panneau') taille[p.axe] = m.epaisseur
  else {
    const autres = ([0, 1, 2] as const).filter((a) => a !== p.axe)
    const [petit, grand] = taille[autres[0]] <= taille[autres[1]] ? autres : [autres[1], autres[0]]
    taille[petit] = m.epaisseur
    taille[grand] = m.largeur
  }
  return { ...p, materiau: m.id, taille }
}

const meubleFini = (m: Meuble) => {
  const utilises = new Set(m.pieces.map((p) => p.materiau))
  return { ...recadrer(m).meuble, materiauxInclus: get().projet.materiaux.filter((x) => utilises.has(x.id)) }
}

export async function enregistrerDansBibliotheque() {
  const a = get().atelier
  if (!a || !a.meuble.pieces.length) { dire('Ajoute au moins une pièce avant d’enregistrer le meuble.', true); return }
  const { meublesPerso } = get()
  const existe = meublesPerso.some((m) => m.id === a.meuble.id)
  // Un meuble modifié depuis le véhicule ou depuis un modèle devient une nouvelle entrée.
  const m: Meuble = { ...meubleFini(a.meuble), categorie: 'Mes meubles', id: existe ? a.meuble.id : nouvelId('m') }
  const liste = existe ? meublesPerso.map((x) => (x.id === m.id ? m : x)) : [...meublesPerso, m]
  const range = { ...a.meuble, id: m.id }
  set({ meublesPerso: liste, atelier: a.instance ? a : { ...a, meuble: range, enregistre: range } })
  await ecrireJson('meubles.json', liste)
  dire(`« ${m.nom} » est dans ta bibliothèque.`)
}

export async function supprimerDeBibliotheque(id: string) {
  const liste = get().meublesPerso.filter((m) => m.id !== id)
  set({ meublesPerso: liste })
  await ecrireJson('meubles.json', liste)
}

export function validerAtelier() {
  if (meubleVide(get())) { retirerMeubleVide(); set({ onglet: 'amenagement' }); return }
  const a = get().atelier
  if (!a || !a.meuble.pieces.length) { dire('Ajoute au moins une pièce avant de placer le meuble.', true); return }
  if (a.instance && get().projet.instances.some((i) => i.id === a.instance)) {
    majInstance(a.instance, (i) => {
      const { meuble: m, decalage: d } = recadrer(a.meuble)
      // Le meuble grandit là où des pièces ont été ajoutées : on compense pour que les autres ne bougent pas.
      const r = (i.rotY * Math.PI) / 180
      const dx = d[0] + (m.taille[0] - i.meuble.taille[0]) / 2, dz = d[2] + (m.taille[2] - i.meuble.taille[2]) / 2
      const pos: V3 = [i.pos[0] + dx * Math.cos(r) + dz * Math.sin(r), Math.max(0, i.pos[1] + d[1]), i.pos[2] - dx * Math.sin(r) + dz * Math.cos(r)]
      return { ...i, meuble: { ...m, id: i.meuble.id }, pos: pos.map((v) => Math.round(v * 10) / 10) as V3 }
    })
    set({ onglet: 'amenagement', atelier: null, selection: a.instance })
  } else {
    poserMeuble(meubleFini(a.meuble))
    set({ onglet: 'amenagement', atelier: null })
  }
}

/* Véhicules et fichiers */

const cheminGLB = (id: string) => `vehicules/${id}.glb`

export async function octetsVehicule(v: Vehicule): Promise<ArrayBuffer | null> {
  if (v.maquette) return null
  if (v.perso) return pont.lire(cheminGLB(v.id))
  if (!v.fichier) return null
  const r = await fetch(`./vehicules/${v.fichier}`)
  if (!r.ok) throw new Error(`Modèle introuvable : ${v.fichier}`)
  return r.arrayBuffer()
}

/** Les personnages cherchent une nouvelle place ; avec `avant`, seulement ceux qui tenaient et ne tiennent plus. */
function replacerGens(p: Projet, avant?: Projet): Projet {
  if (!p.personnages?.length) return p
  const d = decorDe(p), a = avant && decorDe(avant)
  return { ...p, personnages: p.personnages.map((q) => {
    if (a && (verifier(reposer(q, d), d).ok || !verifier(reposer(q, a), a).ok)) return q
    const { pos, rotY } = placer(q, q.posture, p)
    return { ...q, pos, rotY }
  }) }
}

/** L'isolation choisie se reporte dans le nouveau véhicule ; ce qui a été mesuré dans l'ancien, non. */
export const choisirVehicule = (nu: Vehicule) => modifierProjet((p) => {
  const h = p.vehicule.habille?.choix, sansMesure = (c?: Couche) => c && { ...c, surface: undefined, creux: undefined }
  const dz = glissement(p.vehicule, nu), v = habiller(nu, h && nu.id !== p.vehicule.id ? { ...h, parois: sansMesure(h.parois), plafond: sansMesure(h.plafond), plancher: sansMesure(h.plancher) } : h)
  return replacerGens({ ...p, vehicule: v, instances: rangerDehors(dz ? p.instances.map((i) => ({ ...i, pos: [i.pos[0], i.pos[1], i.pos[2] + dz] as V3 })) : p.instances, v) })
})

/** Relève ou rabat la banquette d'une voiture : les meubles restent où ils sont dans la voiture. */
export const changerBanquette = (relevee: boolean) => modifierProjet((p) => {
  const v = habiller(reglerBanquette(vehiculeNu(p.vehicule), relevee), p.vehicule.habille?.choix), dz = glissement(p.vehicule, v)
  const glisser = <T extends { pos: V3 }>(x: T): T => ({ ...x, pos: [x.pos[0], x.pos[1], x.pos[2] + dz] })
  return { ...p, vehicule: v, instances: rangerDehors(p.instances.map(glisser), v), ...(p.personnages && { personnages: p.personnages.map(glisser) }) }
})

/** Change les cotes du véhicule d'un projet, données sans l'isolation du projet, et replace ses meubles en conséquence. */
export function avecCotes(p: Projet, nu: Vehicule, choix = p.vehicule.habille?.choix): { projet: Projet; bilan: Recalage } {
  const v = habiller(vehiculeNu(nu), choix)
  const recale = recaler(p.instances, p.vehicule, v, (m, t) => tailler(m, t, p.materiaux)), bilan = { ...recale, instances: suivreMatelas(recale.instances, v, p.materiaux) }
  return { projet: replacerGens({ ...p, vehicule: v, instances: rangerDehors(bilan.instances, v) }, p), bilan }
}

/** Projet avec cette isolation. Le poids d'habillage saisi à la main cède la place à celui des matériaux. */
export function avecHabillage(p: Projet, choix: Habillage) {
  const r = avecCotes(p, vehiculeNu(p.vehicule), choix)
  return { ...r, projet: { ...r.projet, poids: p.poids && propre({ ...p.poids, habillage: undefined }) } }
}
export function changerHabillage(choix: Habillage): Recalage {
  const r = avecHabillage(get().projet, choix)
  modifierProjet(() => r.projet)
  return r.bilan
}

/** Autres projets qui utilisent le même véhicule. */
export const projetsAvec = (idVehicule: string) => get().projets.filter((p) => p.id !== get().projetId && p.projet.vehicule.id === idVehicule)

/** Cotes corrigées par l'utilisateur, gardées pour les prochains projets, et si demandé pour les autres projets de ce véhicule. */
export async function corrigerVehicule(v: Vehicule, autres = false): Promise<Recalage | null> {
  let bilan: Recalage | null = null
  if (get().projetId) modifierProjet((p) => { const r = avecCotes(p, v); bilan = r.bilan; return r.projet })
  if (autres) for (const p of projetsAvec(v.id)) await ranger({ ...p, projet: avecCotes(p.projet, reglerBanquette(vehiculeNu(v), banquetteRelevee(p.projet.vehicule))).projet })
  if (v.perso) {
    const l = get().vehiculesPerso.map((x) => (x.id === v.id ? v : x))
    set({ vehiculesPerso: l })
    await ecrireJson('vehicules.json', l)
    return bilan
  }
  // Un nouveau projet commence avec toute la longueur.
  const rabattu = reglerBanquette(v, false), corrections = await lireJson<Record<string, Vehicule>>('corrections.json', {})
  corrections[v.id] = rabattu
  set({ catalogue: get().catalogue.map((x) => (x.id === v.id ? rabattu : x)) })
  await ecrireJson('corrections.json', corrections)
  return bilan
}

/** `glb` vaut null pour une maquette, dessinée à partir de ses cotes. */
export async function ajouterVehicule(v: Vehicule, glb: ArrayBuffer | null) {
  if (glb) await pont.ecrire(cheminGLB(v.id), glb)
  const l = [...get().vehiculesPerso.filter((x) => x.id !== v.id), v]
  await ecrireJson('vehicules.json', l)
  set({ vehiculesPerso: l })
}

export async function supprimerVehicule(id: string) {
  const l = get().vehiculesPerso.filter((x) => x.id !== id)
  set({ vehiculesPerso: l })
  await ecrireJson('vehicules.json', l)
  // Un projet qui utilise ce véhicule garde son modèle 3D.
  if (!get().projets.some((p) => p.projet.vehicule.id === id) && get().projet.vehicule.id !== id) await pont.supprimer(cheminGLB(id))
}

/** Les meubles prêts d'un projet plus ancien reçoivent leurs portes et tiroirs mobiles, leur quincaillerie, et les équipements leurs câbles et fusibles. */
function mettreAJour(range: Projet): Projet {
  const p = { ...range, materiaux: completerMateriaux(range.materiaux) }
  const instances = p.instances.map((i) => {
    const mod = modele(i.meuble.modele)
    if (!mod) return i
    try {
      const neuf = construireMeuble(mod, p.materiaux, i.meuble)
      // Un bloc se déduit entièrement de ses réglages : il suit le calcul du jour, et ses tiroirs gagnent la hauteur des anciennes traverses.
      if (mod.id === 'bloc') return { ...i, meuble: neuf }
      // Les pièces restent celles du projet ; la quincaillerie suit la notice de montage, sauf si le modèle a depuis gagné ou perdu des pièces.
      if (i.meuble.ouvertures && !mod.id.startsWith('eq') && i.meuble.pieces.length !== neuf.pieces.length) return i
      return { ...i, meuble: i.meuble.ouvertures && !mod.id.startsWith('eq') ? { ...i.meuble, quincaillerie: neuf.quincaillerie } : neuf }
    } catch { return i }
  })
  return { ...p, instances: suivre(p, { ...p, instances }, () => {}) }
}

/* Projets rangés dans l'application */

const cheminProjet = (id: string) => `projets/${id}.json`
const recents = (l: ProjetRange[]) => [...l].sort((a, b) => b.modifie - a.modifie)

async function ranger(p: ProjetRange) {
  await ecrireJson(cheminProjet(p.id), p)
  set({ projets: recents([...get().projets.filter((x) => x.id !== p.id), p]) })
}

/** Écrit tout de suite le projet ouvert, sans attendre l'enregistrement automatique. */
export async function sauverProjet() {
  const { projetId, projet, modifie } = get()
  if (!projetId || !modifie) return
  await ranger({ id: projetId, modifie: Date.now(), projet })
  if (get().projet === projet) set({ modifie: false })
}

/** Le projet tel qu'il s'ouvre : meubles prêts à jour et masses de la carte grise. Celui qui est rangé ne change pas. */
export const projetOuvert = (p: Projet): Projet => ({ ...mettreAJour(p), masses: { ...p.masses, ...get().masses } })

function afficher(id: string, p: Projet) {
  set({ projetId: id, projet: projetOuvert(p), passe: [], futur: [], selection: null, atelier: null, onglet: 'amenagement', modifie: false })
}

/** Range un projet nouveau, ou venu d'un fichier, puis l'ouvre. */
export async function ajouterProjet(p: Projet) {
  await sauverProjet()
  const id = nouvelId('p')
  await ranger({ id, modifie: Date.now(), projet: p })
  afficher(id, p)
}

/** Projet vide, avec les matériaux et les prix habituels de l'utilisateur. */
export const nouveauProjet = async (nom: string, vehicule: Vehicule): Promise<Projet> =>
  ({ ...projetVide(vehicule, completerMateriaux(await lireJson('materiaux.json', MATERIAUX_DE_BASE))), nom, prix: await lireJson('prix.json', {}) })

export const creerProjet = async (nom: string, vehicule: Vehicule) => ajouterProjet(await nouveauProjet(nom, vehicule))

export async function ouvrirProjet(id: string) {
  await sauverProjet()
  const p = get().projets.find((x) => x.id === id)
  if (!p) throw new Error('Projet introuvable')
  afficher(id, p.projet)
}

export async function allerAccueil() {
  await sauverProjet()
  const materiaux = completerMateriaux(await lireJson('materiaux.json', MATERIAUX_DE_BASE))
  set({ projetId: null, projet: projetVide(VEHICULE_DE_SECOURS, materiaux), passe: [], futur: [], selection: null, atelier: null, onglet: 'amenagement', modifie: false })
}

/** Copie un projet pour en essayer une variante. Renvoie l'identifiant de la copie. */
export async function dupliquerProjet(id: string) {
  const p = get().projets.find((x) => x.id === id)
  if (!p) throw new Error('Projet introuvable')
  const copie = nouvelId('p')
  await ranger({ id: copie, modifie: Date.now(), projet: { ...structuredClone(p.projet), nom: `${p.projet.nom} (copie)` } })
  return copie
}

/** Renomme depuis l'accueil, sans changer la date ni l'ordre des projets. */
export async function renommerProjet(id: string, nom: string) {
  const p = get().projets.find((x) => x.id === id)
  if (p && nom.trim() && nom.trim() !== p.projet.nom) await ranger({ ...p, projet: { ...p.projet, nom: nom.trim() } })
}

export async function supprimerProjet(id: string) {
  await pont.supprimer(cheminProjet(id))
  set({ projets: get().projets.filter((x) => x.id !== id) })
}

/* Synchronisation avec le compte en ligne */

/** Vrai pendant qu'un projet reçu remplace celui qui est ouvert : ce n'est pas une modification à enregistrer. */
let reception = false

/** Range un projet venu d'un autre appareil. S'il est ouvert, il est remplacé à l'écran ; « Annuler » revient à la version d'avant. */
export async function recevoirProjet(p: ProjetRange) {
  await ranger(p)
  const { projetId, projet, passe, selection } = get()
  if (projetId !== p.id) return
  const neuf = projetOuvert(p.projet)
  reception = true
  try { set({ projet: neuf, passe: [...passe.slice(-99), projet], futur: [], modifie: false, selection: garder(neuf, selection), zone: null }) } finally { reception = false }
}

/** Garde la version de cet appareil à part. Si le projet est ouvert, on continue dans cette version. */
export async function separerProjet(id: string) {
  const p = get().projets.find((x) => x.id === id)
  if (!p) return
  const nom = `${p.projet.nom} (autre version)`, copie = nouvelId('p')
  await ranger({ ...p, id: copie, projet: { ...p.projet, nom } })
  if (get().projetId !== id) return
  reception = true
  try { set({ projetId: copie, projet: { ...get().projet, nom } }) } finally { reception = false }
}

/** Ajoute ou remplace des meubles de la bibliothèque. */
export async function rangerMeubles(f: (l: Meuble[]) => Meuble[]) {
  const liste = f(get().meublesPerso)
  await ecrireJson('meubles.json', liste)
  set({ meublesPerso: liste })
}

async function lireProjets(): Promise<ProjetRange[]> {
  const ids = await pont.listerProjets()
  const lus = await Promise.all(ids.map((id) => lireJson<ProjetRange | null>(cheminProjet(id), null)))
  return recents(lus.filter((p): p is ProjetRange => !!p?.projet?.vehicule && Array.isArray(p.projet.instances)))
}

/** Avant la 0.6.0, un seul aménagement était gardé, dans reprise.json : il devient un projet. */
async function reprendreAncien() {
  const p = await lireJson<Projet | null>('reprise.json', null)
  if (!p?.vehicule) return
  await ranger({ id: nouvelId('p'), modifie: Date.now(), projet: p })
  await ecrireJson('reprise-ancienne.json', p)
  await pont.supprimer('reprise.json')
}

/** Lit les véhicules livrés avec l'application ; liste vide s'ils sont illisibles. */
async function lireCatalogue(): Promise<Vehicule[]> {
  let catalogue: Vehicule[] = []
  try {
    const r = await fetch('./vehicules/catalogue.json')
    catalogue = ((await r.json()) as { vehicules: Vehicule[] }).vehicules
  } catch (e) { console.error('Catalogue des véhicules illisible', e) }
  for (const v of catalogue) originaux.set(v.id, v)
  const exemple = vehiculeExemple(catalogue)
  if (exemple) originaux.set(exemple.id, exemple)
  return catalogue
}
export const chargerCatalogue = async () => (await lireCatalogue()).length > 0

export async function demarrer() {
  let catalogue = await lireCatalogue()
  const [corrections, vehiculesPerso, meublesPerso, materiaux, projets, masses, gabarit] = await Promise.all([
    lireJson<Record<string, Vehicule>>('corrections.json', {}), lireJson<Vehicule[]>('vehicules.json', []),
    lireJson<Meuble[]>('meubles.json', []), lireJson<Materiau[]>('materiaux.json', MATERIAUX_DE_BASE), lireProjets(),
    lireJson<Record<string, Masses>>('masses.json', {}), lireJson('gabarit.json', get().gabarit),
  ])
  set({ projets, masses, gabarit })
  try { await reprendreAncien() } catch (e) { console.error('Ancien aménagement non repris', e); dire('Ton ancien aménagement n’a pas pu être repris. Il est intact : relance l’application pour réessayer.', true) }
  catalogue = [...catalogue.map((v) => corrections[v.id] ?? v), corrections[VEHICULE_DE_SECOURS.id] ?? VEHICULE_DE_SECOURS]
  set({ pret: true, catalogue, vehiculesPerso, meublesPerso, projet: projetVide(catalogue[0], completerMateriaux(materiaux)) })
  let t: ReturnType<typeof setTimeout> | undefined
  useEtat.subscribe((e, avant) => {
    if (reception || e.projet === avant.projet || !e.projetId || e.projetId !== avant.projetId) return
    if (!e.modifie) set({ modifie: true })
    clearTimeout(t)
    t = setTimeout(() => void sauverProjet().catch((x) => { console.error(x); dire('Le projet n’a pas pu être enregistré. Vérifie l’espace libre sur ton disque.', true) }), 800)
  })
}
