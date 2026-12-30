// Solidité des meubles : ce qui est à plat et porte une charge (étagères, plateaux, assises, sommiers, lattes) plie-t-il trop, risque-t-il de casser ?
// Les appuis sont lus dans la géométrie, comme la notice de montage : le calcul vaut donc aussi pour les meubles créés ou recoupés.
// Non calculés : les vis et les colles, les ferrures, les pieds, la tenue au freinage et la fixation au van.
import { Matrix4, Vector3 } from 'three'
import { instancesReelles } from './adaptation'
import { matriceInstance, matricePiece } from './controles'
import { poidsMeuble } from './debit'
import { barreChargee, PlaqueAppuyee, type Raidisseur, type Zone } from './flexion'
import { estMatelas } from './matelas'
import { construireMeuble, modele } from './meublesPrets'
import type { Constat } from './verification'
import { APPUI_VOISIN } from './notice'
import { mouvements } from './ouvertures'
import { reservoir } from './poids'
import { resistance, type Resistance } from './resistance'
import type { Axe, Materiau, Meuble, Piece, Projet, V3 } from './types'

const G = 9.81
/** Étagères, dessus et dessous : 0,65 kg par dm² (EN 14749, rangements domestiques). */
const RANGEMENT = 65
/** Tiroirs : 0,2 kg par dm³ (même norme). */
const TIROIR = 0.2
/** Une personne de 110 kg qui s'assoit ou se couche : essai de 1400 N des lits (EN 1725), étalé ici sur la largeur d'une assise. */
export const PERSONNE = 1400
const ASSISE = 350
/** Même essai au bord du lit : 1200 N. */
const BORD_LIT = 1200
/** Quelqu'un qui s'appuie ou s'assoit sur un plan de travail ou un coffre. Choix fait ici. */
const APPUI = 1000
/** Un cahot double le poids des objets, le temps d'un choc. Choix fait ici. */
const CAHOT = 2
/** Marge de l'Eurocode sur les charges. */
const MARGE = 1.5
/** Part d'un rangement qui reste chargée des années. */
const DURABLE = 0.8
/** Une étagère qui descend de plus de 1/200 de sa portée se voit (repère du laboratoire CATAS). */
export const FLECHE = 200
/** Fond de tiroir, qui ne doit pas frotter : 1/100. Couchage et assise, où un peu de souplesse ne gêne pas : 1/60. Choix faits ici. */
const FLECHE_TIROIR = 100
const FLECHE_LIT = 60

export type Usage = 'rangement' | 'tiroir' | 'couchage' | 'appui'
export interface Verification {
  piece: Piece
  usage: Usage
  /** Part de la résistance utilisée, marges comprises : au-delà de 1, la marge est entamée. */
  effort: number
  /** Même chose sans les marges : au-delà de 1, une pièce sur vingt casserait. */
  rupture: number
  /** mm, au point le plus bas. */
  fleche: number
  flecheMax: number
  portee: number
  /** Charge répartie en kg, ou null pour une personne. */
  charge: number | null
  /** Épaisseur qui suffirait dans le même matériau. */
  epaisseur: number
  resistance: Resistance & { connu: boolean }
}
export interface Bilan { verifiees: Verification[]; /** Pièces qui portent sans que l'application voie sur quoi elles s'appuient. */ sansAppui: Piece[] }

interface Boite { min: V3; max: V3 }
/** Matelas séparé posé sur le meuble, dans son repère, lit plié puis déplié. */
export type Couchages = [plie: Boite[], deplie: Boite[]]
/** Pièce dans un état donné du meuble : plié ou déplié. */
interface Corps extends Boite { p: Piece; axe: Axe; groupe: string; genreGroupe: string | null; tourne: boolean; bouge: boolean }
interface Poids extends Boite { kg: number; piece?: string }

const boite = (m: Matrix4, t: V3): Boite => {
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity]
  for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5])
    new Vector3(x * t[0], y * t[1], z * t[2]).applyMatrix4(m).toArray().forEach((v, a) => { min[a] = Math.min(min[a], v); max[a] = Math.max(max[a], v) })
  return { min, max }
}
const recouvre = (a: Boite, b: Boite, k: number) => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k])
const dimension = (b: Boite, k: number) => b.max[k] - b.min[k]
const COUCHAGE = /^(matelas|coussin)/i
const ASSIS = /^(assise|banc|si[èe]ge|sommier|couchage|planche de lit)/i
const CONTACT = 1.5

function corpsDe(m: Meuble, deplie: boolean): Corps[] {
  const lits = (m.ouvertures ?? []).filter((o) => o.genre === 'lit')
  const mv = deplie ? mouvements(m, Object.fromEntries(lits.map((o) => [o.id, 1]))) : new Map<string, Matrix4>()
  return m.pieces.map((p) => {
    const d = mv.get(p.id), t = d ? d.clone().multiply(matricePiece(p)) : matricePiece(p)
    const n = new Vector3().setFromMatrixColumn(t, p.axe).toArray().map(Math.abs), axe = n.indexOf(Math.max(...n)) as Axe
    const o = (m.ouvertures ?? []).filter((x) => x.etapes.some((e) => e.pieces.includes(p.id)))
    return { ...boite(t, p.taille), p, axe, tourne: Math.max(...n) < 0.999, bouge: !!d, groupe: o.map((x) => x.id).join(), genreGroupe: o[0]?.genre ?? null }
  })
}

/** Vrai si l'on pose quelque chose dessus : panneau à plat, ou tasseau couché. */
const aPlat = (c: Corps) => !c.tourne && c.p.genre === 'panneau' && c.axe === 1
/** Tasseau couché ou bandeau posé sur chant : il porte, mais il plie aussi. */
const poutre = (c: Corps): 0 | 2 | null => {
  if (c.tourne || c.p.genre === 'equipement') return null
  if (c.p.genre === 'barre') return c.axe === 1 ? null : c.axe
  if (c.axe === 1 || dimension(c, 1) > 150) return null
  const long = c.axe === 0 ? 2 : 0
  return dimension(c, long) > 1.5 * dimension(c, 1) ? long : null
}
/** Panneau vertical assez haut pour ne pas plier. */
const debout = (c: Corps) => !c.tourne && c.p.genre === 'panneau' && c.axe !== 1 && dimension(c, 1) > 150
const inertie = (c: Corps) => { const k = poutre(c)!, b = dimension(c, k === 0 ? 2 : 0), h = dimension(c, 1); return { I: (b * h ** 3) / 12, W: (b * h * h) / 6 } }

function verifierMeuble(m: Meuble, materiaux: Materiau[], sol: boolean, poses: Poids[], contenu: number, couchages?: Couchages): Bilan {
  const pires = new Map<string, Verification>(), sansAppui = new Map<string, Piece>()
  const mats = new Map([...(m.materiauxInclus ?? []), ...materiaux].map((x) => [x.id, x]))
  const taquets = m.quincaillerie.some((q) => /taquet/i.test(q.nom)), charniere = m.quincaillerie.some((q) => /charnière piano/i.test(q.nom))
  const noter = (v: Omit<Verification, 'resistance' | 'epaisseur'>, r: Verification['resistance']) => {
    const gravite = (x: { effort: number; fleche: number; flecheMax: number }) => Math.max(x.effort, x.fleche / x.flecheMax)
    const a = pires.get(v.piece.id)
    if (a && gravite(a) >= gravite(v)) return
    const e = mats.get(v.piece.materiau)!.epaisseur
    pires.set(v.piece.id, { ...v, resistance: r, epaisseur: Math.ceil(e * Math.max(1, Math.sqrt(v.effort), Math.cbrt(v.fleche / v.flecheMax))) })
  }

  for (const deplie of m.ouvertures?.some((o) => o.genre === 'lit') ? [false, true] : [false]) {
    const tous = corpsDe(m, deplie), bois = tous.filter((c) => c.p.genre !== 'equipement' && mats.has(c.p.materiau))
    const bas = Math.min(...bois.map((c) => c.min[1]))
    const auSol = (c: Corps) => sol && c.min[1] < bas + 1
    const mousses = tous.filter((c) => c.p.genre === 'equipement' && COUCHAGE.test(c.p.nom))
    // Relevé contre la paroi, un matelas ne porte personne.
    const aPlatMousses: Boite[] = [...mousses, ...(couchages?.[deplie ? 1 : 0] ?? [])].filter((c) => dimension(c, 1) <= Math.min(dimension(c, 0), dimension(c, 2)))
    const poids: Poids[] = [
      ...poses,
      ...tous.filter((c) => c.p.genre === 'equipement' && !c.p.compris && !mousses.includes(c)).map((c) => { const eau = reservoir(c.p); return { min: c.min, max: c.max, kg: eau ? eau.vide + eau.litres : c.p.poids ?? 0 } }),
    ]
    const sur = (c: Boite, x: Boite) => Math.abs(x.min[1] - c.max[1]) < 6 && recouvre(c, x, 0) > 5 && recouvre(c, x, 2) > 5
    const couche = (c: Corps) => aPlatMousses.some((x) => sur(c, x))
    // Sous un lit à charnières, une planche peut séparer la latte du matelas : la latte porte quand même.
    const sousPlanche = (c: Corps) => /^latte/i.test(c.p.nom) && bois.some((s) => aPlat(s) && s.genreGroupe !== 'tiroir' && sur(c, s) && couche(s))
    const zone = (c: Boite, x: Boite): Zone => ({
      u0: Math.max(0, x.min[0] - c.min[0]), u1: Math.min(dimension(c, 0), x.max[0] - c.min[0]), v0: Math.max(0, x.min[2] - c.min[2]), v1: Math.min(dimension(c, 2), x.max[2] - c.min[2]),
    })

    /** Ce qui porte une pièce : dessous, vissé à ses bords, ou au-dessus pour le fond d'un tiroir. */
    const porteurs = (c: Corps) => bois.filter((s) => {
      if (s === c || s.tourne) return false
      const [x, y, z] = [0, 1, 2].map((k) => recouvre(c, s, k))
      if (x > 3 && z > 3 && Math.abs(s.max[1] - c.min[1]) < CONTACT) return true
      if (s.groupe !== c.groupe) {
        // Deux plateaux bout à bout, reliés par une charnière.
        return charniere && aPlat(c) && aPlat(s) && c.genreGroupe === 'lit' && y > 3 && ((Math.abs(z) < CONTACT && x > 100) || (Math.abs(x) < CONTACT && z > 100))
      }
      if (c.genreGroupe === 'tiroir' && x > 3 && z > 3 && Math.abs(s.min[1] - c.max[1]) < CONTACT && s.axe !== 1) return true
      // Une séparation vissée par-dessous porte la planche, si elle est elle-même fixée à un fond ou à un autre panneau debout.
      if (aPlat(c) && x > 3 && z > 3 && Math.abs(s.min[1] - c.max[1]) < CONTACT && debout(s) && bois.some((q) => q !== s && debout(q) && q.groupe === s.groupe && q.axe !== s.axe && Math.abs(recouvre(s, q, q.axe)) < CONTACT && recouvre(s, q, s.axe) > 3 && recouvre(s, q, 1) > dimension(s, 1) * 0.8)) return true
      if (y < 3) return false
      const cote: Axe | null = Math.abs(x) < CONTACT && z > 3 ? 0 : Math.abs(z) < CONTACT && x > 3 ? 2 : null
      if (cote === null) return false
      if (taquets && /^étagère/i.test(c.p.nom)) return cote === 0 && s.axe === 0 && s.p.genre === 'panneau'
      // Un bandeau contre le chant d'une planche la raidit ; une planche ne porte pas sa voisine.
      return s.p.genre === 'barre' || c.p.genre === 'barre' || s.axe === cote || c.axe === cote
    })
    const appuisPoutre = (b: Corps, sauf: Corps | null, k: 0 | 2): [number, number][] => [
      // Vissé sur toute sa longueur au meuble voisin, un tasseau d'appui ne plie pas.
      ...(auSol(b) || APPUI_VOISIN.test(b.p.nom) ? [[0, dimension(b, k)] as [number, number]] : []),
      ...porteurs(b).filter((s) => s !== sauf).map((s): [number, number] => {
        const x = Math.max(0, s.min[k] - b.min[k]), y = Math.min(dimension(b, k), s.max[k] - b.min[k])
        return x > y ? [y, x] : [x, y]
      }),
    ]

    /* Lattes : elles se partagent la personne couchée dessus. */
    const lattes = bois.filter((c) => c.p.genre === 'barre' && poutre(c) !== null && !auSol(c) && (couche(c) || sousPlanche(c)))
    const tenues = new Map(lattes.map((c) => { const k = poutre(c)!, a = appuisPoutre(c, null, k); return [c, { k, a, de: c.min[k] + Math.min(...a.map((x) => x[0])), fin: c.min[k] + Math.max(...a.map((x) => x[1])) }] }))
    for (const c of lattes) {
      const k = poutre(c)!, t = k === 0 ? 2 : 0, r = resistance(mats.get(c.p.materiau)!), { I, W } = inertie(c), l = dimension(c, k), voisines = lattes.filter((o) => poutre(o) === k && Math.abs(o.max[1] - c.max[1]) < 3)
      const matelas = aPlatMousses.filter((q) => recouvre(q, c, t) > 0)
      const bords = [Math.min(...matelas.map((q) => q.min[t])) + ASSISE / 2, Math.max(...matelas.map((q) => q.max[t])) - ASSISE / 2]
      const milieu = bords[0] > bords[1] ? (bords[0] + bords[1]) / 2 : Math.min(bords[1], Math.max(bords[0], (c.min[t] + c.max[t]) / 2))
      const personne = bords[0] > bords[1] || milieu === bords[0] || milieu === bords[1] ? BORD_LIT : PERSONNE
      const part = (x: Boite) => Math.max(0, Math.min(x.max[t], milieu + ASSISE / 2) - Math.max(x.min[t], milieu - ASSISE / 2))
      const e = barreChargee(l, r.E * I, tenues.get(c)!.a, ASSISE, (centre) => {
        const x = c.min[k] + centre
        const ici = voisines.filter((o) => o.min[k] < x && o.max[k] > x && part(o) > 0)
        // Le bout d'une latte qui dépasse de ses appuis fléchit : ses voisines, tenues des deux côtés, prennent la charge.
        const fermes = ici.filter((o) => { const t = tenues.get(o)!; return t.de - 1 <= x && t.fin + 1 >= x })
        if (fermes.length && !fermes.includes(c)) return 0
        const s = (fermes.length ? fermes : ici).reduce((n, o) => n + part(o), 0)
        // Une charge qui tomberait hors du matelas n'existe pas.
        return matelas.some((q) => q.min[k] - 1 <= x && q.max[k] + 1 >= x) && s ? (personne * part(c)) / s : 0
      })
      if (!e) { sansAppui.set(c.p.id, c.p); continue }
      const s = e.moment / W
      noter({ piece: c.p, usage: 'couchage', effort: (s * r.gamma) / (r.f * r.kPersonne), rupture: s / (r.f * r.kPersonne), fleche: e.fleche, flecheMax: e.portee / FLECHE_LIT, portee: e.portee, charge: null }, r)
    }
    /* Ce qui porte des lattes. */
    const sousLattes = bois.filter((c) => poutre(c) !== null && !lattes.includes(c) && !auSol(c) && lattes.filter((l) => Math.abs(l.min[1] - c.max[1]) < CONTACT && recouvre(l, c, 0) > 3 && recouvre(l, c, 2) > 3).length > 2)
    for (const c of sousLattes) {
      const k = poutre(c)!, r = resistance(mats.get(c.p.materiau)!), { I, W } = inertie(c)
      const appuis = appuisPoutre(c, null, k), e = barreChargee(dimension(c, k), r.E * I, appuis, ASSISE, () => BORD_LIT)
      if (!e) { sansAppui.set(c.p.id, c.p); continue }
      const s = e.moment / W
      noter({ piece: c.p, usage: 'couchage', effort: (s * r.gamma) / (r.f * r.kPersonne), rupture: s / (r.f * r.kPersonne), fleche: e.fleche, flecheMax: e.portee / FLECHE_LIT, portee: e.portee, charge: null }, r)
    }

    /* Planches à plat. */
    const planches = bois.filter((c) => aPlat(c) && !auSol(c))
    const surfaces = bois.filter(aPlat).reduce((s, c) => s + (dimension(c, 0) * dimension(c, 2)) / 1e6, 0)
    for (const c of planches) {
      const assis = couche(c) || (ASSIS.test(c.p.nom) && c.genreGroupe !== 'lit')
      if (c.genreGroupe === 'lit' && !(deplie && assis)) continue
      const l = dimension(c, 0), h = dimension(c, 2), aire = l * h
      // Recouverte par une autre planche, elle ne porte rien elle-même.
      if (bois.some((s) => s !== c && s.groupe === c.groupe && s.axe === 1 && s.p.genre === 'panneau' && Math.abs(s.min[1] - c.max[1]) < CONTACT && Math.max(0, recouvre(c, s, 0)) * Math.max(0, recouvre(c, s, 2)) > aire / 2)) continue
      // Posée sur un autre meuble, ou à plat sur une planche.
      const dessous = porteurs(c)
      if (dessous.some((s) => aPlat(s) && Math.abs(s.max[1] - c.min[1]) < CONTACT && recouvre(c, s, 0) * recouvre(c, s, 2) > aire / 2)) continue
      const mat = mats.get(c.p.materiau)!, r = resistance(mat), t = mat.epaisseur
      const D = (r.E * t ** 3) / 12, nu = r.G ? 0.05 : 0.3, DT = ((r.G ?? r.E / (2 * (1 + nu))) * t ** 3) / 12
      const appuis: Zone[] = [], raidisseurs: (Raidisseur & { c: Corps })[] = []
      for (const s of dessous) {
        const z = zone(c, s), k = poutre(s)
        const rive = { u0: Math.min(z.u0, l), u1: Math.max(z.u1, 0), v0: Math.min(z.v0, h), v1: Math.max(z.v1, 0) }
        for (const [a, b] of [['u0', 'u1'], ['v0', 'v1']] as const) if (rive[a] > rive[b]) [rive[a], rive[b]] = [rive[b], rive[a]]
        if (k === null) { appuis.push(rive); continue }
        const bord = c.min[k], q = resistance(mats.get(s.p.materiau)!)
        raidisseurs.push({
          c: s, long: k === 0 ? 'u' : 'v', pos: k === 0 ? (rive.v0 + rive.v1) / 2 : (rive.u0 + rive.u1) / 2, de: Math.max(0, s.min[k] - bord), a: Math.min(k === 0 ? l : h, s.max[k] - bord), EI: q.E * inertie(s).I,
          appuis: appuisPoutre(s, c, k).map(([x, y]) => [x + s.min[k] - bord, y + s.min[k] - bord]),
        })
      }
      const trous = c.bouge ? [] : c.p.decoupes, contour = c.bouge ? undefined : c.p.contour
      const dedans = (u: number, v: number) => {
        if (trous.some((d) => (d.forme === 'rond' ? Math.hypot(u - d.u, v - d.v) < d.l / 2 : u > d.u && u < d.u + d.l && v > d.v && v < d.v + d.h))) return false
        if (!contour) return true
        let x = false
        for (let i = 0, j = contour.length - 1; i < contour.length; j = i++) if (contour[i][1] > v !== contour[j][1] > v && u < ((contour[j][0] - contour[i][0]) * (v - contour[i][1])) / (contour[j][1] - contour[i][1]) + contour[i][0]) x = !x
        return x
      }
      const bords = trous.map((d) => (d.forme === 'rond' ? { u0: d.u - d.l / 2, u1: d.u + d.l / 2, v0: d.v - d.l / 2, v1: d.v + d.l / 2 } : { u0: d.u, u1: d.u + d.l, v0: d.v, v1: d.v + d.h }))
      const plaque = new PlaqueAppuyee({ l, h, D, DT, nu, appuis, raidisseurs, plein: dedans, reperes: { u: bords.flatMap((b) => [b.u0, b.u1]), v: bords.flatMap((b) => [b.v0, b.v1]) } })
      if (!plaque.stable) { sansAppui.set(c.p.id, c.p); continue }

      const tiroir = c.genreGroupe === 'tiroir' && dessous.some((s) => s.min[1] > c.min[1] + 1 && s.axe !== 1)
      const usage: Usage = assis ? 'couchage' : tiroir ? 'tiroir' : 'rangement'
      const evaluer = (e: ReturnType<PlaqueAppuyee['charger']>, usage: Usage, k: number, facteur: number, fluage: boolean, max: number, charge: number | null) => {
        const resultat = (piece: Piece, s: number, q: Verification['resistance'], fleche: number, portee: number) => noter({
          piece, usage, effort: (s * facteur * q.gamma) / (q.f * (k ? q.kPersonne : q.kCahot)), rupture: (s * Math.max(1, facteur / MARGE)) / (q.f * (k ? q.kPersonne : q.kCahot)),
          fleche: fleche * (fluage ? 1 + DURABLE * q.fluage : 1), flecheMax: max, portee, charge,
        }, q)
        // Un fond mince tenu sur ses quatre bords se tend en pliant et résiste mieux que ne le dit la théorie des petites flèches.
        let w = e.fleche * (fluage ? 1 + DURABLE * r.fluage : 1)
        if (tiroir) { const but = w; for (let i = 0; i < 20; i++) w -= (w + (0.3 * w ** 3) / (t * t) - but) / (1 + (0.9 * w * w) / (t * t)) }
        resultat(c.p, (e.moment * 6) / (t * t), r, w / (fluage ? 1 + DURABLE * r.fluage : 1), e.portee)
        e.raidisseurs.forEach((M, i) => { const x = raidisseurs[i], bouts = x.appuis.flat(); if (M > 1) resultat(x.c.p, M / inertie(x.c).W, resistance(mats.get(x.c.p.materiau)!), 0, bouts.length > 2 ? Math.max(...bouts) - Math.min(...bouts) : x.a - x.de) })
      }
      const promener = (force: number, bord: number, largeur: number) => {
        const du = Math.min(largeur, l), dv = Math.min(largeur, h)
        return [0, 0.25, 0.5, 0.75, 1].flatMap((x) => [0, 0.5, 1].map((y) => plaque.charger([{ zone: { u0: (l - du) * x, u1: (l - du) * x + du, v0: (h - dv) * y, v1: (h - dv) * y + dv }, force: x % 1 && y % 1 ? force : bord }])))
      }
      if (assis) { for (const e of promener(PERSONNE, BORD_LIT, ASSISE)) evaluer(e, usage, 1, 1, false, e.portee / FLECHE_LIT, null); continue }
      const cotes = tiroir ? Math.max(...dessous.filter((s) => s.min[1] > c.min[1] + 1).map((s) => dimension(s, 1))) : 0
      const kgm2 = Math.max(tiroir ? TIROIR * 100 * (cotes / 100) : RANGEMENT, surfaces ? contenu / surfaces : 0)
      const objets = poids.filter((x) => sur(c, x) && x.kg > 0).map((x) => ({ zone: zone(c, x), force: (x.kg * G * recouvre(c, x, 0) * recouvre(c, x, 2)) / (dimension(x, 0) * dimension(x, 2)) }))
      const lourds = objets.reduce((s, o) => s + o.force, 0), reparti = (kgm2 * G * aire) / 1e6
      // Un appareil prend la place de ce qu'on aurait rangé : on garde le plus sévère des deux.
      for (const charges of [[{ zone: { u0: 0, u1: l, v0: 0, v1: h }, force: reparti }], ...(objets.length ? [objets] : [])]) {
        const e = plaque.charger(charges), kg = (charges === objets ? lourds : reparti) / G
        evaluer(e, usage, 0, CAHOT * MARGE, true, e.portee / (tiroir ? FLECHE_TIROIR : FLECHE), kg)
      }
      // Un dessus libre, à bonne hauteur : tôt ou tard, quelqu'un s'y appuie ou s'y assoit.
      const libre = !tiroir && sol && !tous.some((s) => s !== c && s.min[1] > c.max[1] - 1 && s.min[1] < c.max[1] + 250 && recouvre(c, s, 0) > 5 && recouvre(c, s, 2) > 5 && dimension(s, 0) * dimension(s, 2) > aire / 4) &&
        !bois.some((s) => s !== c && s.max[1] > c.max[1] + 100 && s.min[1] < c.max[1] && recouvre(c, s, 0) > -2 && recouvre(c, s, 2) > -2)
      const hauteur = c.max[1] - bas
      if (libre && hauteur > 250 && hauteur < 1100 && Math.min(l, h) >= 200) for (const e of promener(APPUI, APPUI, 300)) evaluer(e, 'appui', 1, 1, false, Infinity, null)
    }
  }
  return { verifiees: [...pires.values()], sansAppui: [...sansAppui.values()].filter((p) => !pires.has(p.id)) }
}

const memoire = new WeakMap<Meuble, { cle: string; bilan: Bilan }>()

/** Vérifie un meuble. `sol` : il est posé par terre ; sinon il est accroché. `poses` : ce qui est posé dessus, dans son repère. */
export function soliditeMeuble(m: Meuble, materiaux: Materiau[], o: { sol?: boolean; poses?: Poids[]; contenu?: number; couchages?: Couchages } = {}): Bilan {
  const { sol = true, poses = [], contenu = 0, couchages } = o
  const ids = new Set(m.pieces.map((p) => p.materiau))
  const cle = JSON.stringify([sol, poses, contenu, couchages, materiaux.filter((x) => ids.has(x.id)).map((x) => [x.id, x.nom, x.epaisseur, x.largeur, x.genre])])
  const a = memoire.get(m)
  if (a?.cle === cle) return a.bilan
  const bilan = verifierMeuble(m, materiaux, sol, poses, contenu, couchages)
  memoire.set(m, { cle, bilan })
  return bilan
}

/* Constats, en phrases */


/** Le bois varie d'un panneau à l'autre : on ne prévient pas pour un écart plus petit que cette variation. */
const TOLERANCE = 1.05
const TOLERANCE_FLECHE = 1.2
const ORDRE = { grave: 0, attention: 1, conseil: 2 }

export function niveau(v: Verification): Constat['niveau'] | null {
  const plie = v.fleche / v.flecheMax
  return v.rupture > 1 ? 'grave' : v.effort > TOLERANCE || plie > 2 ? 'attention' : plie > TOLERANCE_FLECHE ? 'conseil' : null
}

const nombre = (x: number) => Math.round(x).toLocaleString('fr-FR')
/** « Latte mobile 3 » et « Latte mobile 7 » : même famille. */
const famille = (nom: string) => nom.replace(/^Tiroir \d+(?=,)/, 'Tiroir').replace(/ \d+$/, '')

/** Autre panneau du projet avec lequel la pièce passerait, le plus proche en épaisseur. */
function remplacant(v: Verification, materiaux: Materiau[]): Materiau | null {
  const actuel = materiaux.find((m) => m.id === v.piece.materiau), r = v.resistance
  if (!actuel || actuel.genre !== 'panneau') return null
  const possibles = materiaux.filter((m) => {
    if (m.genre !== 'panneau' || m.id === actuel.id) return false
    const q = resistance(m), t = m.epaisseur / actuel.epaisseur
    const k = v.usage === 'couchage' || v.usage === 'appui' ? 'kPersonne' : 'kCahot', dure = k === 'kCahot' ? (1 + DURABLE * q.fluage) / (1 + DURABLE * r.fluage) : 1
    return q.connu && q.famille !== 'stratifié compact' && (v.effort * r.f * r[k] * q.gamma) / (r.gamma * q.f * q[k] * t * t) <= 1 && (v.fleche * r.E * dure) / (q.E * t ** 3) <= v.flecheMax
  })
  return possibles.sort((a, b) => Math.abs(a.epaisseur - actuel.epaisseur) - Math.abs(b.epaisseur - actuel.epaisseur) || a.densite - b.densite)[0] ?? null
}

const CHARGES: Record<Usage, string> = {
  rangement: 'rangement compté à 65 kg par m², doublé par les cahots', tiroir: 'tiroir compté à 0,2 kg par litre, doublé par les cahots',
  couchage: 'personne de 110 kg qui s’assoit ou se couche', appui: 'personne de 100 kg qui s’appuie ou s’assoit dessus',
}

const composition = (m: Meuble) => m.pieces.map((p) => `${p.nom}|${p.genre === 'barre' ? p.materiau : ''}`).sort().join()

/** Le même meuble refait avec la version actuelle de son modèle, si elle a été renforcée depuis qu'il a été posé et qu'elle suffit. */
export function modeleRenforce(m: Meuble, materiaux: Materiau[]): Meuble | null {
  const mod = modele(m.modele)
  if (!mod) return null
  const neuf = construireMeuble(mod, materiaux, { ...m, materiaux: { ...m.materiaux!, ...mod.materiaux } })
  return composition(neuf) !== composition(m) && !soliditeMeuble(neuf, materiaux).verifiees.some(niveau) ? neuf : null
}

/** Ce qui est trop faible dans un meuble, une ligne par famille de pièces identiques, du plus grave au plus léger. */
export function constatsMeuble(m: Meuble, materiaux: Materiau[], b: Bilan, prefixe = m.id, instance?: string, origine = m): Constat[] {
  const groupes = new Map<string, Verification[]>()
  for (const v of b.verifiees) if (niveau(v)) { const k = famille(v.piece.nom); groupes.set(k, [...(groupes.get(k) ?? []), v]) }
  const gravite = (v: Verification) => Math.max(v.effort, v.fleche / v.flecheMax)
  const refait = groupes.size > 0 && !!modeleRenforce(origine, materiaux)
  const l = [...groupes].map(([nom, vs]): Constat => {
    const v = vs.reduce((a, x) => (gravite(x) > gravite(a) ? x : a)), n = niveau(v)!, plusieurs = vs.length > 1
    const sujet = `« ${plusieurs ? nom : v.piece.nom} »${plusieurs ? ` (${vs.length} pièces)` : ''}`
    const charge = v.charge === null ? 'sous une personne' : `avec ${nombre(Math.max(1, v.charge))} kg dessus`
    const texte = n === 'grave' ? `${sujet} risque de casser ${charge}, sur ${nombre(v.portee)} mm sans appui.`
      : v.effort > TOLERANCE ? `${sujet} n’a plus assez de marge ${charge}, sur ${nombre(v.portee)} mm sans appui.`
      : v.fleche > v.portee / 25 ? `${sujet} plierait beaucoup trop ${charge}, sur ${nombre(v.portee)} mm sans appui.`
      : `${sujet} descendrait d’environ ${nombre(v.fleche)} mm ${v.usage === 'couchage' ? charge : `avec le temps, ${charge}`}, sur ${nombre(v.portee)} mm sans appui.`
    const e = materiaux.find((x) => x.id === v.piece.materiau)?.epaisseur ?? 0, autre = remplacant(v, materiaux)
    const solutions = [
      refait ? 'ce modèle a été renforcé depuis que tu l’as posé : refais-le avec le modèle renforcé' : '',
      v.usage === 'tiroir' ? 'visse une traverse sous le fond, au milieu' : v.piece.genre === 'barre' ? 'ajoute un appui au milieu' : 'ajoute un appui ou un tasseau au milieu', autre ? `prends du ${autre.nom.charAt(0).toLowerCase()}${autre.nom.slice(1)}` : v.epaisseur > e ? `passe à ${v.epaisseur} mm d’épaisseur environ, au lieu de ${nombre(e)}` : '',
    ].filter(Boolean)
    const aide = (refait ? solutions[0] : solutions.join(', ou ')) + '.'
    return {
      cle: `solidite|${prefixe}|${nom.toLocaleLowerCase('fr')}`, theme: 'solidite', niveau: n, texte, aide: aide.charAt(0).toUpperCase() + aide.slice(1), ...(instance && { instance }),
      estime: `Calcul indicatif : ${CHARGES[v.usage]} ; ${v.resistance.famille}${v.resistance.connu ? '' : ' (matériau non reconnu, compté au plus faible)'}. Les vis, les colles et la fixation au van ne sont pas vérifiées.`,
    }
  })
  if (b.sansAppui.length) {
    const noms = [...new Set(b.sansAppui.map((p) => famille(p.nom)))]
    l.push({
      cle: `solidite|${prefixe}|sans-appui`, theme: 'solidite', niveau: 'conseil', ...(instance && { instance }),
      texte: `L’application ne voit pas ce qui porte ${noms.slice(0, 4).map((n) => `« ${n} »`).join(', ')}${noms.length > 4 ? '…' : ''} : la solidité n’est pas vérifiée là.`,
      aide: 'Vérifie que ces pièces touchent bien leurs appuis, à deux endroits au moins.',
    })
  }
  return l.sort((a, b) => ORDRE[a.niveau] - ORDRE[b.niveau])
}

/** Solidité de tous les meubles du projet, avec ce qui est posé les uns sur les autres. */
export function verifierSolidite(p: Projet): Constat[] {
  const l = instancesReelles(p), v = l.map((i) => matriceInstance(i))
  // Encombrement et poids de chaque meuble, dans le repère du van.
  const blocs = l.map((i, k) => {
    const b = i.meuble.pieces.map((x) => boite(v[k].clone().multiply(matricePiece(x)), x.taille))
    const eau = i.meuble.pieces.reduce((s, x) => { const r = reservoir(x); return s + (r ? r.vide + r.litres - (x.poids ?? 0) : 0) }, 0)
    return { min: [0, 1, 2].map((a) => Math.min(...b.map((x) => x.min[a]))) as V3, max: [0, 1, 2].map((a) => Math.max(...b.map((x) => x.max[a]))) as V3, kg: poidsMeuble(i.meuble, p.materiaux) + eau + (i.contenu ?? 0) }
  })
  /** Matelas séparés, plié et déplié : ils ne chargent pas le meuble, ils disent où l'on se couche. */
  const matelas = l.map((i) => (estMatelas(i.meuble) ? [0, 1].map((lit) => { const mv = mouvements(i.meuble, { lit }), m = matriceInstance(i); return i.meuble.pieces.map((x) => boite(m.clone().multiply(mv.get(x.id) ?? new Matrix4()).multiply(matricePiece(x)), x.taille)) }) : null))
  return l.flatMap((i, k) => {
    if (i.meuble.pieces.every((x) => x.genre === 'equipement')) return []
    const inverse = v[k].clone().invert(), moi = blocs[k]
    const versMoi = (b: Boite): Boite => {
      const t = b.max.map((x, a) => x - b.min[a]) as V3, centre = b.max.map((x, a) => (x + b.min[a]) / 2) as V3
      const r = boite(inverse.clone().multiply(new Matrix4().makeTranslation(...centre)), t)
      return { min: r.min.map(Math.round) as V3, max: r.max.map(Math.round) as V3 }
    }
    const dessus = matelas.flatMap((x, j) => (x && Math.abs(blocs[j].min[1] - moi.max[1]) < 6 && recouvre(moi, blocs[j], 0) > 5 && recouvre(moi, blocs[j], 2) > 5 ? [x] : []))
    const couchages = dessus.length ? ([0, 1].map((n) => dessus.flatMap((x) => x[n].map(versMoi))) as Couchages) : undefined
    const poses = blocs.flatMap((b, j) => {
      if (j === k || matelas[j] || b.min[1] < moi.min[1] + 5 || recouvre(moi, b, 0) < 5 || recouvre(moi, b, 2) < 5) return []
      return [{ ...versMoi(b), kg: b.kg }]
    })
    // Posé par terre, ou sur un autre meuble qui le porte.
    const dessous = blocs.some((b, j) => j !== k && Math.abs(b.max[1] - moi.min[1]) < 6 && recouvre(moi, b, 0) > 5 && recouvre(moi, b, 2) > 5)
    return constatsMeuble(i.meuble, p.materiaux, soliditeMeuble(i.meuble, p.materiaux, { sol: moi.min[1] < 5 || dessous, poses, contenu: i.contenu ?? 0, couchages }), i.id, i.id, p.instances.find((x) => x.id === i.id)?.meuble)
  }).sort((a, b) => ORDRE[a.niveau] - ORDRE[b.niveau])
}
