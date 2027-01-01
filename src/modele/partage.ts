// Projet écrit dans une adresse : la visite 3D par lien n'a besoin d'aucun serveur, et rien n'est envoyé ailleurs.
import { completerMateriaux, MATERIAUX_DE_BASE } from './materiaux'
import { construireMeuble, modele } from './meublesPrets'
import { originaux } from './originaux'
import type { Instance, Materiau, Meuble, Personnage, Projet, Vehicule } from './types'

/** Un meuble prêt tient dans ses réglages : ses pièces sont recalculées à l'arrivée. */
type MeubleCourt = Pick<Meuble, 'id' | 'nom' | 'taille' | 'modele' | 'params' | 'materiaux' | 'bloc'>
interface Lien {
  v: 1
  nom: string
  /** Véhicule du catalogue avec ce qui y a été changé, ou véhicule entier. */
  base?: string
  vehicule: Partial<Vehicule>
  instances: (Omit<Instance, 'meuble'> & { meuble: Meuble | MeubleCourt })[]
  personnages?: Personnage[]
  materiaux: Materiau[]
}

const memes = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Les identifiants tirés au hasard deviennent des numéros, dans l'ordre : courts, et comparables d'un calcul à l'autre. */
function numeroter<T>(x: T, ids: string[]): T {
  const n = new Map(ids.map((id, k) => [id, `n${k}`]))
  return JSON.parse(JSON.stringify(x), (_, v) => (typeof v === 'string' ? n.get(v) ?? v : v)) as T
}
const idsPieces = (m: Meuble) => m.pieces.flatMap((p) => [p.id, ...p.decoupes.map((d) => d.id)])
const forme = (m: Meuble) => numeroter([m.taille, m.params, m.pieces, m.ouvertures], idsPieces(m))

function raccourcir(m: Meuble, materiaux: Materiau[]): Meuble | MeubleCourt {
  const mod = modele(m.modele)
  if (!mod) return m
  const { id, nom, taille, params, bloc } = m, court = { id, nom, taille, modele: m.modele, params, materiaux: m.materiaux, ...(bloc && { bloc }) }
  try {
    return memes(forme(construireMeuble(mod, materiaux, court)), forme(m)) ? court : m
  } catch { return m }
}

function raccourcirVehicule(v: Vehicule): Pick<Lien, 'base' | 'vehicule'> {
  // Le relevé des mesures reste chez l'auteur ; les cotes qui en viennent sont dans `chargement`.
  const { releve: _, ...sans } = v, o = v.perso ? undefined : originaux.get(v.id)
  if (!o) return { vehicule: sans }
  const ecarts = Object.fromEntries(Object.entries(sans).filter(([k, x]) => k !== 'id' && !memes(x, o[k as keyof Vehicule])))
  return { base: o.id, vehicule: ecarts }
}

export async function passer(octets: Uint8Array<ArrayBuffer>, t: CompressionStream | DecompressionStream, limite = Infinity): Promise<Uint8Array<ArrayBuffer>> {
  const morceaux: Uint8Array<ArrayBuffer>[] = []
  let taille = 0
  const lecteur = new Blob([octets]).stream().pipeThrough(t as ReadableWritablePair<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>).getReader()
  for (;;) {
    const { done, value } = await lecteur.read()
    if (done) break
    taille += value.length
    if (taille > limite) { void lecteur.cancel(); throw new Error('Lien trop lourd') }
    morceaux.push(value)
  }
  return new Uint8Array(await new Blob(morceaux).arrayBuffer())
}

/** Ce qui se voit : le van, les meubles et les personnages. Ni prix, ni poids, ni dossier administratif. */
export async function ecrireLien(p: Projet): Promise<string> {
  const materiaux = p.materiaux.map((m) => ({ ...m, prix: null })).filter((m) => !MATERIAUX_DE_BASE.some((b) => memes({ ...b, prix: null }, m)))
  const l: Lien = {
    v: 1, nom: p.nom, ...raccourcirVehicule(p.vehicule), materiaux,
    instances: p.instances.map(({ contenu: _, horsRangement: __, ...i }) => ({ ...i, meuble: raccourcir(i.meuble, p.materiaux) })),
    ...(p.personnages?.length && { personnages: p.personnages }),
  }
  const ids = p.instances.flatMap((i) => [i.id, i.meuble.id, ...idsPieces(i.meuble)]).concat((p.personnages ?? []).map((x) => x.id))
  const o = await passer(new TextEncoder().encode(JSON.stringify(numeroter(l, ids))), new CompressionStream('deflate-raw'))
  let s = ''
  for (let i = 0; i < o.length; i += 32768) s += String.fromCharCode(...o.subarray(i, i + 32768))
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const nombres = (x: unknown, n: number) => Array.isArray(x) && x.length === n && x.every(Number.isFinite)

/** Lève une erreur si le lien est coupé ou abîmé. */
export async function lireLien(texte: string): Promise<Projet> {
  const brut = Uint8Array.from(atob(texte.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
  const l = JSON.parse(new TextDecoder().decode(await passer(brut, new DecompressionStream('deflate-raw'), 2e7))) as Lien
  if (l.v !== 1 || !Array.isArray(l.instances) || !Array.isArray(l.materiaux)) throw new Error('Lien illisible')
  const base = l.base === undefined ? undefined : originaux.get(l.base)
  if (l.base !== undefined && !base) throw new Error('Véhicule inconnu')
  // Un lien ne choisit pas le fichier qui sera chargé : il vient du catalogue.
  const vehicule = { ...base, ...l.vehicule, ...(base ? { id: base.id } : {}), fichier: base?.fichier ?? null } as Vehicule
  const c = vehicule.chargement
  if (!c || !nombres([c.longueur, c.largeur, c.hauteur, c.position?.x, c.position?.y, c.position?.z], 6) || !vehicule.dimensions) throw new Error('Véhicule illisible')
  const propres = completerMateriaux(l.materiaux)
  const instances = l.instances.map((i): Instance => {
    if (!nombres(i.pos, 3) || !Number.isFinite(i.rotY) || !nombres(i.meuble?.taille, 3)) throw new Error('Meuble illisible')
    if ('pieces' in i.meuble) return i as Instance
    const mod = modele(i.meuble.modele)
    if (!mod) throw new Error('Meuble inconnu')
    return { ...i, meuble: construireMeuble(mod, propres, i.meuble) }
  })
  return { version: 1, nom: String(l.nom).slice(0, 80), vehicule, instances, ...(l.personnages && { personnages: l.personnages }), materiaux: propres, reglages: { trait: 3, bord: 0 } }
}
