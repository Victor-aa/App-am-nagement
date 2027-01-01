// Ce qui se pose sur l'extérieur du van : fenêtres, store, galerie, panneaux, lanterneaux. Où cela se place, ce qu'il faut découper, ce qui coince.
import { pointsPieces } from './comparaison'
import { hauteurToit, largeurA } from './controles'
import { BORDS } from './fenetres'
import { massesDe } from './masses'
import { portesDe, signePorte } from './passages'
import type { Variante } from './meublesPrets'
import type { Instance, Meuble, Projet, V3, Vehicule } from './types'
import type { Constat } from './verification'

export type Face = 'gauche' | 'droite' | 'arriere' | 'toit'
/** Posé dehors : hors de la place, des passages et du plafond de l'intérieur. */
export const dehors = (m: Meuble) => !!(m.toit || m.flanc)

/** Face du van qui porte cet équipement. */
export function faceDe(i: Pick<Instance, 'meuble' | 'rotY'>): Face {
  if (i.meuble.toit) return 'toit'
  const r = ((i.rotY % 360) + 360) % 360
  return r > 135 && r < 225 ? 'arriere' : r >= 225 && r < 315 ? 'droite' : 'gauche'
}
const ANGLES: Record<Exclude<Face, 'toit'>, number> = { gauche: 90, arriere: 180, droite: 270 }
/** Parois où se pose un équipement de flanc. Un store ne va pas à l'arrière : les portes s'y ouvrent. */
export type CoteVan = Exclude<Face, 'toit'>
export const cotesDe = (m: Meuble): CoteVan[] => (estStore(m) ? ['gauche', 'droite'] : ['gauche', 'arriere', 'droite'])
export const angleDe = (f: Exclude<Face, 'toit'>) => ANGLES[f]

/** Forme du dessin de l'équipement, qui dit ce qu'il est. */
const dessin = (m: Meuble) => m.pieces[0]?.dessin ?? ''
export const estFenetre = (m: Meuble) => !!m.flanc && /^fenetre/.test(dessin(m))
export const estStore = (m: Meuble) => dessin(m) === 'store'
/** Galerie ou barres : un panneau rigide se pose dessus. */
export const estPorteur = (m: Meuble) => /^(galerie|barres)$/.test(dessin(m))
/** Seul un panneau à cadre se fixe sur une galerie. */
const sePorte = (m: Meuble) => !!m.toit && dessin(m) === 'panneau'

export interface Trou { l: number; h: number; r: number }
/** Découpe à faire dans la tôle, ou null. */
export function decoupeDe(m: Meuble): Trou | null {
  const d = dessin(m), [L, H, P] = m.taille
  if (d in BORDS) return { l: L - BORDS[d], h: H - BORDS[d], r: Math.min(75, L / 4, H / 4) }
  if (/^lanterneau/.test(d)) return { l: Math.min(400, L - 60), h: Math.min(400, P - 50), r: 20 }
  if (d === 'aerateur') { const c = Math.min(L, P) * 0.6; return { l: c, h: c, r: c / 2 } }
  return null
}

const emprise = (i: Instance) => {
  const [L, , P] = i.meuble.taille, a = (i.rotY * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a))
  return { x: (c * L + s * P) / 2, z: (s * L + c * P) / 2 }
}
/** Galerie sur laquelle repose un panneau. */
export function porteurDe(i: Instance, instances: Instance[]): Instance | undefined {
  if (!sePorte(i.meuble)) return undefined
  const a = emprise(i)
  return instances.find((g) => {
    if (g.id === i.id || !estPorteur(g.meuble)) return false
    const b = emprise(g)
    return Math.abs(g.pos[0] - i.pos[0]) < a.x + b.x && Math.abs(g.pos[2] - i.pos[2]) < a.z + b.z
  })
}

const arrondi = (x: number) => Math.round(x * 10) / 10
/** Colle chaque équipement extérieur à la face qui le porte. Renvoie la même liste si rien ne change. */
export function rangerDehors(instances: Instance[], v: Vehicule): Instance[] {
  if (!instances.some((i) => dehors(i.meuble))) return instances
  const { dimensions: d, chargement: { position: p } } = v, toit = hauteurToit(v)
  let change = false
  const l = instances.map((i) => {
    if (!dehors(i.meuble)) return i
    const [, H, P] = i.meuble.taille, pos: V3 = [...i.pos]
    let { rotY } = i
    if (i.meuble.toit) pos[1] = toit + (porteurDe(i, instances)?.meuble.taille[1] ?? 0)
    else {
      let f = faceDe(i) as Exclude<Face, 'toit'>
      if (estStore(i.meuble) && f === 'arriere') f = 'droite'
      rotY = ANGLES[f]
      if (f === 'arriere') pos[2] = -d.longueur / 2 - p.z - P / 2
      else pos[0] = (f === 'gauche' ? 1 : -1) * (d.largeur / 2 + P / 2) - p.x
      // Sur un van bas, les équerres d'un store le portent au-dessus de la porte, plus haut que le toit.
      pos[1] = Math.max(0, Math.min(estStore(i.meuble) ? toit : toit - H, pos[1]))
    }
    const net = pos.map(arrondi) as V3
    if (rotY === i.rotY && net.every((x, k) => x === i.pos[k])) return i
    change = true
    return { ...i, pos: net, rotY }
  })
  return change ? l : instances
}

/** Première place où l'équipement ne gêne rien, sur le flanc demandé ou le plus logique. */
export function placeDehors(m: Meuble, projet: Projet, libre: (pos: V3, rotY: number) => boolean, ou?: [number, number], hauteur?: number, face?: Exclude<Face, 'toit'>): { pos: V3; rotY: number } {
  const v = projet.vehicule, c = v.chargement, [L, H] = m.taille, lat = portesDe(v)?.laterale
  const cotePorte: Face = lat && signePorte(lat) > 0 ? 'gauche' : 'droite', autre: Face = cotePorte === 'gauche' ? 'droite' : 'gauche'
  const poser = (f: Exclude<Face, 'toit'>, y: number, u: number) => {
    const i = { id: '?', meuble: m, pos: (f === 'arriere' ? [u, y, 0] : [0, y, u]) as V3, rotY: ANGLES[f] }
    const { pos, rotY } = rangerDehors([i], v)[0]
    return { pos, rotY }
  }
  if (estStore(m)) {
    const f = ou ? (ou[0] > 0 ? 'gauche' : 'droite') : cotePorte, bord = Math.max(0, (c.longueur - L) / 2)
    const z = ou ? ou[1] : lat ? Math.max(-bord, Math.min(bord, lat.z)) : 0
    // Près du toit, et toujours au-dessus de la porte.
    return poser(f, Math.max(hauteurToit(v) - H - 15, lat ? lat.hauteur + 5 : 0), z)
  }
  if (ou) {
    const f = face ?? (Math.abs(ou[0]) < c.largeur / 2 && ou[1] < -c.longueur / 2 ? 'arriere' : ou[0] > 0 ? 'gauche' : 'droite')
    return placeProche({ id: '?', meuble: m, ...poser(f, hauteur ?? c.hauteur * 0.72 - H / 2, f === 'arriere' ? ou[0] : ou[1]) }, f, projet)
  }
  // Assez haut pour voir dehors et passer au-dessus des roues, assez bas pour rester sur la partie droite de la paroi.
  const y0 = Math.max((v.passagesRoue?.hauteur ?? 0) + 30, Math.min(c.hauteur - H - 60, c.hauteur * 0.66 - H / 2))
  // Entre le milieu et les roues arrière, un fourgon a presque toujours un grand panneau de tôle lisse.
  const z0 = Math.round((v.passagesRoue?.z ?? 0) / 2)
  for (const f of [autre, cotePorte, 'arriere'] as const) for (const y of [y0, y0 - 60, y0 - 120]) for (let t = 0; t <= c.longueur; t += 40) for (const s of t ? [1, -1] : [1]) {
    const p = poser(f, Math.round(y), (f === 'arriere' ? 0 : z0) + s * t)
    if (libre(p.pos, p.rotY)) return p
  }
  return poser(autre as 'gauche', Math.round(y0), z0)
}

/** Pose l'équipement sur cette face, à la place permise la plus proche de la sienne ; telle quelle s'il n'y en a pas. */
export function placeProche(i: Instance, f: Exclude<Face, 'toit'>, projet: Projet): { pos: V3; rotY: number } {
  const v = projet.vehicule, c = v.chargement, [L, H] = i.meuble.taille, avant = faceDe(i), k = f === 'arriere' ? 0 : 2
  const arriere = portesDe(v)?.arriere, milieu = arriere && !arriere.hayon ? arriere.largeur / 4 : 0
  // D'un flanc à l'autre, il garde sa place ; vers l'arrière, il vise le milieu d'une porte, du côté d'où il vient.
  const u0 = (avant === 'arriere') === (f === 'arriere') ? i.pos[k] : f === 'arriere' ? (avant === 'droite' ? -milieu : milieu) : -c.longueur / 4
  const essai = (u: number, y: number): Instance => rangerDehors([{ ...i, rotY: ANGLES[f], pos: f === 'arriere' ? [u, y, 0] : [0, y, u] }], v)[0]
  const voisins = projet.instances.filter((x) => x.id !== i.id && x.meuble.flanc && faceDe(x) === f)
  const gene = (x: Instance) => malPose(x, v).length > 0 || voisins.some((w) => Math.abs(w.pos[k] - x.pos[k]) < (w.meuble.taille[0] + L) / 2 && w.pos[1] < x.pos[1] + H && x.pos[1] < w.pos[1] + w.meuble.taille[1])
  const depart = essai(u0, i.pos[1])
  let mieux = depart, loin = gene(depart) ? Infinity : 0
  if (loin) for (let du = -c.longueur; du <= c.longueur; du += 20) for (let dy = -600; dy <= 600; dy += 20) {
    // Il vaut mieux glisser à la même hauteur que descendre.
    const d = Math.hypot(du, dy * 3)
    if (d >= loin) continue
    const x = essai(u0 + du, i.pos[1] + dy)
    if (!gene(x)) { mieux = x; loin = d }
  }
  return { pos: mieux.pos, rotY: mieux.rotY }
}

/** Taille de départ qui convient à ce véhicule : un store ou une galerie de fourgon ne va pas sur une fourgonnette. */
export function tailleAdaptee(m: Meuble, v: Vehicule, modeles: Variante[] | undefined): Variante | { taille: V3 } | null {
  const c = v.chargement, toit = largeurA(v, c.hauteur)
  if (estStore(m)) return modeles?.filter((x) => x.params.genre === (m.params?.genre ?? 0) && x.taille[0] <= Math.max(c.longueur, 1850) && x.taille[0] <= m.taille[0]).at(-1) ?? null
  if (dessin(m) === 'galerie') return modeles?.filter((x) => x.taille[0] <= toit + 120 && x.taille[2] <= c.longueur + 400).at(-1) ?? null
  if (dessin(m) === 'barres') return { taille: [Math.round((toit + 60) / 10) * 10, m.taille[1], m.taille[2]] }
  return null
}

/* Contrôles */

/** Jeu à garder entre une fenêtre et le milieu des portes arrière, pour leur joint et leur serrure. */
const MILIEU = 30

/** Ce qui empêche de poser l'équipement là, dit à la suite de son nom. */
export function malPose(i: Instance, v: Vehicule): string[] {
  const m = i.meuble, c = v.chargement, [L, H] = m.taille, f = faceDe(i), portes = portesDe(v), r: string[] = []
  const u = f === 'arriere' ? i.pos[0] : i.pos[2], bas = i.pos[1], haut = bas + H
  const lat = portes?.laterale, surPorte = !!lat && (signePorte(lat) > 0 ? 'gauche' : 'droite') === f, p0 = lat ? lat.z - lat.largeur / 2 : 0, p1 = lat ? lat.z + lat.largeur / 2 : 0
  if (estStore(m)) {
    const bout = Math.abs(i.pos[2] + c.position.z) + L / 2 - v.dimensions.longueur / 2
    if (bout > 1) r.push(`dépasse du van de ${Math.round(bout)} mm en longueur`)
    if (surPorte && bas < lat!.hauteur - 1 && u - L / 2 < p1 && u + L / 2 > p0) r.push('descend devant la porte latérale, qui ne s’ouvrirait plus')
    return r
  }
  const t = decoupeDe(m)
  if (!t) return r
  const marge = (H - t.h) / 2, a = u - t.l / 2, b = u + t.l / 2
  if (f === 'arriere') {
    const bord = (portes?.arriere?.largeur ?? c.largeur) / 2
    if (!portes?.arriere?.hayon && a < MILIEU && b > -MILIEU) r.push('est à cheval sur les deux portes arrière')
    else if (Math.max(Math.abs(a), Math.abs(b)) > bord) r.push(`dépasse du bord ${portes?.arriere?.hayon ? 'du hayon' : 'de la porte arrière'} de ${Math.round(Math.max(Math.abs(a), Math.abs(b)) - bord)} mm`)
    if (portes?.arriere && haut - marge > portes.arriere.hauteur) r.push(`monte plus haut que ${portes.arriere.hayon ? 'le hayon' : 'la porte arrière'}`)
    return r
  }
  const long = Math.max(Math.abs(a), Math.abs(b)) - c.longueur / 2
  if (surPorte && b > p0 && a < p1) {
    if (a < p0 || b > p1) r.push('est à cheval sur le bord de la porte latérale')
    else if (haut - marge > lat!.hauteur) r.push('monte plus haut que la porte latérale')
  } else if (long > 1) r.push(`dépasse de la zone de chargement de ${Math.round(long)} mm en longueur`)
  if (haut - marge > c.hauteur - 20) r.push('monte trop haut : la découpe toucherait le plafond')
  const w = v.passagesRoue
  if (w && bas + marge < w.hauteur && b > w.z - w.longueur / 2 && a < w.z + w.longueur / 2) r.push('touche un passage de roue')
  return r
}

/** Part d'une fenêtre cachée par ce qui est posé juste derrière, et par quoi. */
export function cachee(i: Instance, instances: Instance[], v: Vehicule): { part: number; par: string[] } {
  const t = decoupeDe(i.meuble)!, f = faceDe(i), N = 10, y0 = i.pos[1] + (i.meuble.taille[1] - t.h) / 2
  const u = f === 'arriere' ? i.pos[0] : i.pos[2], k = f === 'arriere' ? 'x' : 'z', prise = new Uint8Array(N * N), par = new Set<string>()
  for (const x of instances) {
    if (dehors(x.meuble)) continue
    for (const { points } of pointsPieces({ ...x, ouvert: {} })) {
      const bornes = (g: (p: (typeof points)[number]) => number) => { const l = points.map(g); return [Math.min(...l), Math.max(...l)] }
      const [, pres] = bornes((p) => (f === 'arriere' ? -p.z : f === 'gauche' ? p.x : -p.x))
      if (pres < (f === 'arriere' ? v.chargement.longueur : v.chargement.largeur) / 2 - 250) continue
      const [a, b] = bornes((p) => p[k]), [c, d] = bornes((p) => p.y)
      for (let q = 0; q < N * N; q++) {
        const pu = u - t.l / 2 + (t.l * ((q % N) + 0.5)) / N, py = y0 + (t.h * (Math.floor(q / N) + 0.5)) / N
        if (pu > a && pu < b && py > c && py < d) { prise[q] = 1; par.add(x.id) }
      }
    }
  }
  return { part: prise.reduce((s, x) => s + x, 0) / (N * N), par: [...par] }
}

const metres = (mm: number) => `${(mm / 1000).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`
const PORTENT_PEU = 'https://www.autoroutes.sanef.com/sites/default/files/2023-02/ASFA_classes_vehicules_2022.pdf'
export const SOURCE_PEAGES = PORTENT_PEU

/** Conseils sur les équipements extérieurs ; ce qui est mal posé est déjà dans le contrôle de place. */
export function verifierDehors(p: Projet): Constat[] {
  const v = p.vehicule, l = p.instances.filter((i) => dehors(i.meuble)), res: Constat[] = []
  if (!l.length) return res
  const lat = portesDe(v)?.laterale, cotePorte = lat && (signePorte(lat) > 0 ? 'gauche' : 'droite')
  const coupes = l.filter((i) => decoupeDe(i.meuble)), fenetres = l.filter((i) => estFenetre(i.meuble))
  if (coupes.length) res.push({
    cle: 'dehors|renforts', theme: 'exterieur', niveau: 'conseil', instance: coupes.length === 1 ? coupes[0].id : undefined,
    texte: 'Avant de découper la tôle, repère les renforts et les câbles cachés derrière.',
    aide: 'L’application ne connaît pas leur place exacte. Regarde par l’intérieur, perce un petit trou d’essai, et traite les bords coupés contre la rouille.',
  })
  for (const i of fenetres) {
    const { part, par } = cachee(i, p.instances, v)
    if (part >= 0.3) res.push({
      cle: `fenetre|cachee|${i.id}`, theme: 'exterieur', niveau: 'conseil', instance: i.id,
      texte: `« ${i.meuble.nom} » est cachée à ${Math.round(part * 100)} % par ${par.slice(0, 2).map((id) => `« ${p.instances.find((x) => x.id === id)!.meuble.nom} »`).join(' et ')}.`,
      aide: 'Déplace la fenêtre ou le meuble, sauf si c’est voulu.',
    })
    // La porte ouverte recule le long du flanc, juste devant la tôle.
    if (lat && faceDe(i) === cotePorte) {
      const bord = lat.z - lat.largeur / 2, z = i.pos[2]
      if (z < bord && z + i.meuble.taille[0] / 2 > bord - lat.largeur && i.pos[1] < lat.hauteur) res.push({
        cle: `fenetre|porte|${i.id}`, theme: 'exterieur', niveau: 'conseil', instance: i.id,
        texte: `« ${i.meuble.nom} » se trouve derrière la porte latérale quand elle est ouverte.`,
        aide: `Mesure l’espace entre la porte ouverte et la tôle : la fenêtre dépasse d’environ ${i.meuble.taille[2]} mm, et ne doit pas être ouverte à ce moment-là.`,
      })
    }
  }
  const toit = l.filter((i) => i.meuble.toit), saillie = Math.max(0, ...l.map((i) => i.pos[1] + i.meuble.taille[1] - hauteurToit(v)))
  if (saillie >= 10) res.push({
    cle: 'dehors|hauteur', theme: 'exterieur', niveau: 'conseil', texte: `Avec ce qui dépasse du toit, le van mesure environ ${metres(v.dimensions.hauteur + saillie)} de haut.`,
    aide: 'Note cette hauteur dans la cabine, pour les parkings et les barrières. Mesure-la une fois tout posé.',
    estime: 'Hauteur du véhicule publiée, plus celle des équipements. D’après les sociétés d’autoroutes (ASFA), ce qui est attaché au toit ne compte pas au péage.',
  })
  const kg = toit.reduce((s, i) => s + i.meuble.pieces.reduce((t, x) => t + (x.poids ?? 0), 0), 0)
  if (kg > 5 && massesDe(v, p.masses?.[v.id]).toit === null) res.push({
    cle: 'dehors|chargetoit', theme: 'exterieur', niveau: 'conseil', texte: `Le toit porte environ ${Math.round(kg)} kg. La limite de ce véhicule n’est pas connue de l’application.`,
    aide: 'Elle est dans la notice du véhicule, et comprend le poids de la galerie.',
  })
  return res
}
