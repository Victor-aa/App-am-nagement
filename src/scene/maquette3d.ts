// Dessine un van à partir de ses cotes, avec les mêmes formes et les mêmes noms de pièces que les véhicules du catalogue.
// Repère du catalogue : mètres, y vers le haut, avant vers +z, sol à y = 0. « s » est la distance depuis l'avant.
import * as THREE from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { PORTE_ARRIERE } from '../modele/maquette'
import type { Silhouette, V3, Vehicule } from '../modele/types'

const MATIERES: Record<string, [couleur: string, opacite: number, metal: number, rugosite: number]> = {
  peinture: ['#eef0f1', 1, 0.1, 0.45], plastique: ['#555558', 1, 0, 0.8], verre: ['#596a75', 0.55, 0, 0.08], joint: ['#303030', 1, 0, 0.9],
  pneu: ['#383838', 1, 0, 0.95], jante: ['#c4c5c7', 1, 0.7, 0.4], phare: ['#cedae2', 1, 0.2, 0.15], feu: ['#c43030', 1, 0, 0.3],
  interieur: ['#dcddde', 1, 0, 0.85], plancher: ['#b3a18b', 1, 0, 0.9], arche: ['#a0a4aa', 1, 0, 0.85], siege: ['#737679', 1, 0, 0.95],
}

/** Traits de la carrosserie, en mètres, pour un véhicule de hauteur `ref`. */
interface Style {
  ref: number; roue: number; bas: number; ceinture: number; nez: number; capot: number; torpedo: number; parebrise: number; chute: number
  arrondiNez: number; largeurNez: number; resserre: number; rayon: number; bombe: number; bouclier: number
  phares: [number, number, number]; feux: [number, number]; retro: number; cabine: number; pneu: number; essieu: number; porteAFaux: number
}
const STYLES: Record<Silhouette, Style> = {
  fourgonnette: { ref: 1.836, roue: 0.317, bas: 0.25, ceinture: 1.02, nez: 0.93, capot: 0.86, torpedo: 1.15, parebrise: 0.7, chute: 0.1, arrondiNez: 0.75, largeurNez: 0.62, resserre: 0.8, rayon: 0.1, bombe: 0.035, bouclier: 0.5, phares: [0.7, 0.9, 0.45], feux: [0.8, 1.35], retro: 0.2, cabine: 0.42, pneu: 0.195, essieu: 0.875, porteAFaux: 0.71 },
  van: { ref: 1.97, roue: 0.33, bas: 0.27, ceinture: 1.16, nez: 0.98, capot: 0.8, torpedo: 1.24, parebrise: 0.8, chute: 0.11, arrondiNez: 0.65, largeurNez: 0.66, resserre: 0.84, rayon: 0.11, bombe: 0.035, bouclier: 0.54, phares: [0.74, 0.95, 0.4], feux: [0.86, 1.35], retro: 0.25, cabine: 0.52, pneu: 0.215, essieu: 0.92, porteAFaux: 0.97 },
  fourgon: { ref: 2.522, roue: 0.345, bas: 0.3, ceinture: 1.3, nez: 1.14, capot: 0.62, torpedo: 1.42, parebrise: 0.78, chute: 0.42, arrondiNez: 0.6, largeurNez: 0.7, resserre: 0.9, rayon: 0.13, bombe: 0.04, bouclier: 0.6, phares: [0.86, 1.1, 0.38], feux: [0.95, 1.5], retro: 0.36, cabine: 0.66, pneu: 0.225, essieu: 0.948, porteAFaux: 1.015 },
}

type P2 = [number, number]
const borner = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const lisse = (t: number) => { const x = borner(t, 0, 1); return x * x * (3 - 2 * x) }
const suite = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1))
function interpoler(x: number, pts: P2[]): number {
  if (x <= pts[0][0]) return pts[0][1]
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]
    return x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
  }
  return pts[pts.length - 1][1]
}
/** Valeurs triées, sans doublon à `ecart` près. */
const trier = (l: number[], ecart: number) => { const r: number[] = []; for (const x of [...l].sort((a, b) => a - b)) if (!r.length || x - r[r.length - 1] > ecart) r.push(x); return r }

class Maillage {
  private noeuds = new Map<string, Map<string, number[]>>()
  tri(noeud: string, matiere: string, a: V3, b: V3, c: V3) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    if (Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) < 1e-9) return
    let n = this.noeuds.get(noeud)
    if (!n) this.noeuds.set(noeud, (n = new Map()))
    let l = n.get(matiere)
    if (!l) n.set(matiere, (l = []))
    l.push(...a, ...b, ...c)
  }
  /** `envers` retourne la face, pour l'autre côté du véhicule. */
  quad(noeud: string, matiere: string, a: V3, b: V3, c: V3, d: V3, envers = false) {
    if (envers) [a, b, c, d] = [d, c, b, a]
    this.tri(noeud, matiere, a, b, c)
    this.tri(noeud, matiere, a, c, d)
  }
  boite(noeud: string, matiere: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
    const p = (i: number, j: number, k: number): V3 => [i ? x1 : x0, j ? y1 : y0, k ? z1 : z0]
    this.quad(noeud, matiere, p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1))
    this.quad(noeud, matiere, p(1, 0, 0), p(0, 0, 0), p(0, 1, 0), p(1, 1, 0))
    this.quad(noeud, matiere, p(1, 0, 1), p(1, 0, 0), p(1, 1, 0), p(1, 1, 1))
    this.quad(noeud, matiere, p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0))
    this.quad(noeud, matiere, p(0, 1, 1), p(1, 1, 1), p(1, 1, 0), p(0, 1, 0))
    this.quad(noeud, matiere, p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1))
  }
  groupe(): THREE.Group {
    const g = new THREE.Group()
    const materiaux = new Map<string, THREE.MeshStandardMaterial>()
    for (const [nom, parMatiere] of this.noeuds) {
      const n = new THREE.Group()
      n.name = nom
      // Les normales sont lissées sur tout le nœud, pour ne pas marquer la limite entre deux matières.
      const brut = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([...parMatiere.values()].flat(), 3))
      const normales = toCreasedNormals(brut, 0.55).getAttribute('normal').array as Float32Array
      let i = 0
      for (const [matiere, points] of parMatiere) {
        let m = materiaux.get(matiere)
        if (!m) {
          const [color, opacity, metalness, roughness] = MATIERES[matiere]
          materiaux.set(matiere, (m = new THREE.MeshStandardMaterial({ name: matiere, color, opacity, transparent: opacity < 1, metalness, roughness, side: THREE.DoubleSide })))
        }
        const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
        geo.setAttribute('normal', new THREE.BufferAttribute(normales.slice(i, (i += points.length)), 3))
        n.add(new THREE.Mesh(geo, m))
      }
      brut.dispose()
      g.add(n)
    }
    return g
  }
}

export function dessinerMaquette(v: Vehicule): THREE.Group {
  const c = v.chargement, q = v.maquette!
  const L = v.dimensions.longueur / 1000, W = v.dimensions.largeur / 1000, H = v.dimensions.hauteur / 1000
  const LL = c.longueur / 1000, LH = c.hauteur / 1000, sol = c.position.y / 1000
  const st = STYLES[q.silhouette]
  // Un véhicule plus bas que d'ordinaire garde ses proportions ; plus haut, seul le toit monte.
  const k = Math.min(1, H / st.ref)
  const bas = Math.min(st.bas * k, sol - 0.1), roue = st.roue * Math.min(1, Math.max(0.6, k)), passage = roue + 0.065
  const ceinture = Math.max(st.ceinture * k, bas + 0.3), nez = st.nez * k, torpedo = st.torpedo * k, bouclier = Math.max(st.bouclier * k, bas + 0.08)
  const phares = [st.phares[0] * k, st.phares[1] * k, st.phares[2]], feux = [st.feux[0] * k, st.feux[1] * k]
  const rayon = st.rayon * k, bombe = st.bombe * k, chute = st.chute * k
  const J = 0.009, th = PORTE_ARRIERE / 1000
  const z = (s: number) => L / 2 - s
  const sFond = L - th, sCloison = sFond - LL
  const r = v.passagesRoue
  const roueAr = r ? borner(L - th - (r.z / 1000 + LL / 2), sCloison, L - passage - 0.05) : L - Math.max(passage + 0.1, Math.min(st.porteAFaux, L * 0.22))
  const roueAv = Math.min(st.essieu, roueAr - 2 * passage - 0.2)
  const finCapot = st.capot, hautPB = finCapot + st.parebrise
  const profilInt: P2[] = (c.profil?.length ? [...c.profil].sort((a, b) => a.hauteur - b.hauteur) : [{ hauteur: 0, largeur: c.largeur }, { hauteur: c.hauteur, largeur: c.largeur }]).map((p) => [p.hauteur / 1000, p.largeur / 2000])
  const largInt = (y: number) => interpoler(y, profilInt)

  const ligneToit: P2[] = [[0, nez - 0.1], [0.05, nez - 0.03], [0.16, nez], [finCapot, torpedo], [hautPB, H - chute], [hautPB + 0.25, H - chute * 0.45], [hautPB + 0.7, H - 0.004], [Math.max(hautPB + 1.1, L - 0.6), H], [L - 0.08, H - 0.015], [L, H - 0.05]]
  const toit = (s: number) => interpoler(s, ligneToit)
  const demi = (s: number) => {
    const t = Math.min(1, s / st.arrondiNez)
    return (W / 2) * (st.largeurNez + (1 - st.largeurNez) * Math.sqrt(1 - (1 - t) ** 2.4)) - 0.035 * lisse((s - (L - 0.1)) / 0.1)
  }
  // La tôle suit la paroi intérieure demandée : elle se resserre moins si l'intérieur reste large en haut.
  const galbe = (resserre: number, y: number) => y < ceinture
    ? interpoler(y, [[bas, 0.965], [bas + 0.2 * k, 0.99], [Math.min(bas + 0.4 * k, ceinture - 0.11), 1], [ceinture - 0.1, 0.997], [ceinture, 0.985]])
    : 0.985 + (resserre - 0.985) * Math.max(0, (y - ceinture) / (H - ceinture)) ** 1.15
  let resserre = st.resserre
  while (resserre < 0.985 && suite(0, LH, 12).some((y) => largInt(y) + 0.02 > (W / 2 - 0.03) * galbe(resserre, sol + y))) resserre += 0.01
  const flanc = (y: number) => galbe(Math.min(0.985, resserre), y)
  const dessous = (s: number) => {
    let y = bas
    for (const a of [roueAv, roueAr]) { const d = Math.abs(s - a); if (d < passage) y = Math.max(y, roue + Math.sqrt(passage * passage - d * d)) }
    return y
  }

  // Portes
  const cab0 = Math.min(finCapot + 0.24, sCloison - 1), cab1 = Math.min(cab0 + 1.1, sCloison + 0.02)
  const lat0 = Math.max(cab1 + 0.05, sCloison - 0.02), lat1 = lat0 + (q.porteLaterale ?? 0) / 1000
  const bas0 = sol - 0.03, bas1 = sol + LH * 0.94, laterale = !!q.porteLaterale

  const S = trier([
    ...suite(0, L, Math.ceil(L / 0.05) + 1), 0.02, finCapot, finCapot + 0.03, hautPB - 0.03, hautPB, cab0 + 0.07, cab1 - 0.07,
    ...[cab0, cab1, ...(laterale ? [lat0, lat1] : [])].flatMap((x) => [x, x + J]),
    ...[roueAv, roueAr].flatMap((a) => [a - passage - 0.0005, a + passage + 0.0005, ...suite(0, Math.PI, 25).map((t) => a + passage * Math.cos(t))]),
  ].filter((x) => x >= 0 && x <= L), 4e-4)
  const Y = [...trier([bas, bas + 0.06, bouclier, bas0, bas0 + J, ceinture - 0.02, phares[0], phares[1], feux[0], ...suite(bas, ceinture, 9)].filter((y) => y >= bas && y <= ceinture - 0.005), 1e-6), ceinture]
  const U = [0, 0.07, 0.3, 0.5, 0.7, 0.86, 0.93, 0.95, 1], nArc = 5, nToit = 6

  const section = (s: number): P2[] => {
    const t = toit(s), h = demi(s), epaule = t - rayon, b = Math.min(ceinture, epaule - 0.02), lo = Math.min(dessous(s), b)
    const pts: P2[] = Y.map((y) => { const w = Math.min(b, Math.max(lo, y)); return [h * flanc(w), w] })
    for (const u of U.slice(1)) { const y = b + (epaule - b) * u; pts.push([h * flanc(y), y]) }
    const xs = pts[pts.length - 1][0], cr = bombe * Math.min(1, Math.max(0, (t - nez) / 0.4) + 0.35)
    for (let i = 1; i <= nArc; i++) { const a = ((i / nArc) * Math.PI) / 2; pts.push([xs - rayon * 1.15 * (1 - Math.cos(a)), epaule + (rayon - cr) * Math.sin(a)]) }
    const xe = pts[pts.length - 1][0]
    for (let i = 1; i <= nToit; i++) { const w = 1 - i / nToit; pts.push([xe * w, t - cr * w * w]) }
    return pts
  }
  const sections = S.map(section)
  const nY = Y.length, nU = U.length
  const m = new Maillage()
  for (let i = 0; i < S.length - 1; i++) {
    const s0 = S[i], s1 = S[i + 1], sc = (s0 + s1) / 2, A = sections[i], B = sections[i + 1]
    for (let j = 0; j < A.length - 1; j++) {
      const yc = (A[j][1] + A[j + 1][1] + B[j][1] + B[j + 1][1]) / 4
      const zone = j < nY - 1 ? 'bas' : j < nY + nU - 2 ? 'haut' : j < nY + nU - 2 + nArc ? 'arc' : 'toit'
      const u = zone === 'haut' ? (U[j - nY + 1] + U[j - nY + 2]) / 2 : 0
      for (const cote of [1, -1]) {
        let noeud = 'carrosserie', mat = 'peinture'
        if (zone === 'arc' || zone === 'toit') {
          if (sc > hautPB) noeud = 'toit'
          if (zone === 'toit' && sc > finCapot + 0.03 && sc < hautPB - 0.03) { noeud = 'vitrages'; mat = 'verre' }
          else if (zone === 'toit' && sc > finCapot && sc <= finCapot + 0.03) mat = 'plastique'
        } else {
          if (yc < bouclier && (sc < roueAv - passage || sc > roueAr + passage || yc < bas + 0.06)) mat = 'plastique'
          if (zone === 'bas' && sc < phares[2] && yc > phares[0] && yc < phares[1]) mat = 'phare'
          if (sc > L - 0.07 && yc > feux[0] && yc < feux[1]) mat = 'feu'
          if (zone === 'haut' && sc > cab0 + 0.07 && sc < cab1 - 0.07 && u > 0.07 && u < 0.86) { noeud = 'vitrages'; mat = 'verre' }
          if (yc > bas + 0.06 && (zone === 'bas' || u < 0.95) && [cab0, cab1].some((x) => sc > x && sc < x + J)) { noeud = 'carrosserie'; mat = 'joint' }
          if (laterale && cote === -1 && sc > lat0 && sc < lat1 + J && yc > bas0 && (zone === 'bas' || u < 0.95)) {
            noeud = 'porte_laterale'
            mat = sc < lat0 + J || sc > lat1 || yc < bas0 + J || (zone === 'haut' && u > 0.93) ? 'joint' : 'peinture'
          }
        }
        m.quad(noeud, mat, [cote * A[j][0], A[j][1], z(s0)], [cote * B[j][0], B[j][1], z(s1)], [cote * B[j + 1][0], B[j + 1][1], z(s1)], [cote * A[j + 1][0], A[j + 1][1], z(s0)], cote === -1)
      }
    }
  }

  // Faces avant et arrière
  for (const arriere of [false, true]) {
    const P = sections[arriere ? sections.length - 1 : 0], s = arriere ? L : 0, n0 = nY + nU - 2, sommet = P[P.length - 1][1]
    const inverse = (l: P2[]): P2[] => l.map(([x, y]) => [y, x])
    const flancs = inverse(P.slice(0, n0 + 1)), dessus = inverse(P.slice(n0))
    const bord = (y: number) => (y < P[n0][1] ? interpoler(y, flancs) : interpoler(y, dessus))
    const yh = Math.min(bas1, sommet - J - 0.02), ym = Math.min(ceinture, yh - 0.2)
    const limite = (y: number) => bord(y) - J - 0.012
    const xb = Math.min(profilInt[0][1] * 0.86, ...suite(bas0, ym, 12).map(limite)), xh = Math.min(xb, limite(yh + J))
    const battant = (y: number) => interpoler(y, [[ym, xb], [yh, xh]])
    const niveaux = trier([...P.map((p) => p[1]), ...(arriere ? [bas0, bas0 + J, ym, yh, yh + J, ...feux] : [])].filter((y) => y >= P[0][1] && y <= sommet), 1e-6)
    const colonnes = (y: number) => {
      const x = bord(y)
      if (!arriere) return [0, 0.35, 0.55, 0.78, 0.9, 1].map((f) => f * x)
      const d = Math.min(battant(y), x), e = Math.min(d + J, x)
      return [0, J / 2, Math.max(J / 2, 0.12 * d), Math.max(J / 2, 0.86 * d), Math.max(J / 2, d), Math.max(J / 2, e), Math.max(J / 2, e, x - 0.012), x]
    }
    for (let i = 0; i < niveaux.length - 1; i++) {
      const y0 = niveaux[i], y1 = niveaux[i + 1], yc = (y0 + y1) / 2, c0 = colonnes(y0), c1 = colonnes(y1)
      for (let n = 0; n < c0.length - 1; n++) {
        let noeud = 'carrosserie', mat = yc < bouclier ? 'plastique' : 'peinture'
        if (!arriere) { if (yc >= bouclier && yc > phares[0] && yc < phares[1]) mat = n >= 3 ? 'phare' : n < 2 ? 'plastique' : 'peinture' }
        else {
          if (n >= 5 && yc >= bouclier && yc > feux[0] && yc < feux[1]) mat = 'feu'
          if (yc > bas0 && yc < yh + J && n < 5) { noeud = 'portes_arriere'; mat = n === 0 || n === 4 || yc < bas0 + J || yc > yh ? 'joint' : 'peinture' }
        }
        for (const cote of [1, -1]) m.quad(noeud, mat, [cote * c0[n], y0, z(s)], [cote * c0[n + 1], y0, z(s)], [cote * c1[n + 1], y1, z(s)], [cote * c1[n], y1, z(s)], (cote === -1) !== arriere)
      }
    }
  }

  // Roues et ailes
  const xo = (W / 2) * 0.955, xi = xo - st.pneu
  for (const a of [roueAv, roueAr]) for (const cote of [1, -1]) {
    const tour = 32
    const point = (x: number, ry: number, i: number): V3 => { const t = (2 * Math.PI * i) / tour; return [cote * x, roue + ry * Math.sin(t), z(a) + ry * Math.cos(t)] }
    const tourner = (mat: string, profil: P2[]) => {
      for (let p = 1; p < profil.length; p++) for (let i = 0; i < tour; i++) {
        const [x0, r0] = profil[p - 1], [x1, r1] = profil[p]
        m.quad('roues', mat, point(x0, r0, i), point(x1, r1, i), point(x1, r1, i + 1), point(x0, r0, i + 1))
      }
    }
    tourner('pneu', [[xi, 0.6 * roue], [xi, 0.94 * roue], [xi + 0.02, roue], [xo - 0.02, roue], [xo, 0.94 * roue], [xo, 0.66 * roue]])
    tourner('jante', [[xo - 0.005, 0.66 * roue], [xo - 0.035, 0.58 * roue], [xo - 0.02, 0.2 * roue], [xo - 0.02, 0]])
    const xj = (W / 2) * 0.95 - st.pneu - 0.06, angles = suite(0, Math.PI, 17)
    const dedans = (t: number): V3 => [cote * xj, roue + passage * Math.sin(t), z(a) + passage * Math.cos(t)]
    const dehors = (t: number): V3 => [cote * demi(a - passage * Math.cos(t)) * 0.985, roue + passage * Math.sin(t), z(a) + passage * Math.cos(t)]
    for (let i = 1; i < angles.length; i++) {
      m.quad('carrosserie', 'joint', dehors(angles[i - 1]), dedans(angles[i - 1]), dedans(angles[i]), dehors(angles[i]))
      m.tri('carrosserie', 'joint', [cote * xj, bas, z(a)], dedans(angles[i - 1]), dedans(angles[i]))
    }
  }
  for (const [a, b] of [[0.12, roueAv - passage], [roueAv + passage, roueAr - passage], [roueAr + passage, L - 0.02]]) {
    if (b <= a) continue
    const w = Math.min(demi(a), demi(b)) * 0.96
    m.boite('carrosserie', 'joint', -w, w, bas, bas + 0.02, z(b), z(a))
  }
  const sr = finCapot + st.parebrise * 0.38, yr = ceinture + 0.02, xr = W / 2 + 0.18
  for (const cote of [1, -1]) {
    const bras = [cote * demi(sr) * 0.98, cote * xr].sort((a, b) => a - b), coque = [cote * (W / 2 + 0.05), cote * xr].sort((a, b) => a - b)
    m.boite('carrosserie', 'plastique', bras[0], bras[1], yr + 0.02, yr + 0.06, z(sr) - 0.03, z(sr) + 0.03)
    m.boite('carrosserie', 'plastique', coque[0], coque[1], yr, yr + st.retro * k, z(sr) - 0.06, z(sr) + 0.05)
  }

  // Intérieur : plancher, parois, plafond, passages de roue. La tôle dessinée garde toujours une petite marge.
  const z0 = z(sFond), z1 = z(sCloison)
  const paroi = (y: number) => Math.min(largInt(y), (W / 2 - 0.036) * flanc(sol + y) - 0.012)
  m.boite('plancher', 'plancher', -paroi(0), paroi(0), sol - 0.012, sol, z0, z1)
  const hauteurs = trier([...profilInt.map((p) => p[0]), ...suite(0, LH, 7), LH * 0.94], 1e-4).filter((y) => y <= LH)
  const tranches = trier([z0, z1, ...(laterale ? [borner(z(lat0), z0, z1), borner(z(lat1), z0, z1)] : [])], 1e-4)
  for (let i = 1; i < tranches.length; i++) for (let j = 1; j < hauteurs.length; j++) for (const cote of [1, -1]) {
    const a = tranches[i - 1], b = tranches[i], y0 = hauteurs[j - 1], y1 = hauteurs[j]
    if (laterale && cote === -1 && (a + b) / 2 > z(lat1) && (a + b) / 2 < z(lat0) && (y0 + y1) / 2 < LH * 0.94) continue
    m.quad('parois_interieures', 'interieur', [cote * paroi(y0), sol + y0, a], [cote * paroi(y1), sol + y1, a], [cote * paroi(y1), sol + y1, b], [cote * paroi(y0), sol + y0, b], cote === 1)
  }
  const xt = paroi(LH)
  m.quad('plafond_interieur', 'interieur', [-xt, sol + LH, z0], [xt, sol + LH, z0], [xt, sol + LH, z1], [-xt, sol + LH, z1])
  if (r && r.largeur > 0) {
    const al = r.longueur / 1000, ah = r.hauteur / 1000, az = c.position.z / 1000 + r.z / 1000, x0 = c.largeur / 2000 - r.largeur / 1000, x1 = Math.max(x0 + 0.02, paroi(0)), biais = Math.min(0.12, al / 4)
    const contour = ([[-al / 2, 0], [-al / 2 + biais * 0.4, ah * 0.6], [-al / 2 + biais * 1.5, ah], [al / 2 - biais * 1.5, ah], [al / 2 - biais * 0.4, ah * 0.6], [al / 2, 0]] as P2[]).map(([p, h]): P2 => [borner(az + p, z0, z1), sol + h])
    for (let i = 1; i < contour.length; i++) for (const cote of [1, -1]) {
      const [p0, h0] = contour[i - 1], [p1, h1] = contour[i]
      m.quad('passages_de_roue', 'arche', [cote * x0, h0, p0], [cote * x1, h0, p0], [cote * x1, h1, p1], [cote * x0, h1, p1], cote === 1)
      m.quad('passages_de_roue', 'arche', [cote * x0, sol, p0], [cote * x0, h0, p0], [cote * x0, h1, p1], [cote * x0, sol, p1], cote === 1)
    }
  }

  // Cabine
  const cf = Math.min(st.cabine * k, torpedo - 0.45), planche = Math.min(finCapot + st.parebrise * 0.35, sCloison - 1.2)
  m.boite('cabine', 'plastique', -W * 0.4, W * 0.4, cf - 0.02, cf, z(sCloison), z(roueAv))
  m.boite('cabine', 'plastique', -W * 0.41, W * 0.41, cf + 0.35 * k, torpedo - 0.04, z(planche + 0.35), z(planche))
  const dos = sCloison - 0.12
  for (const x of [W * 0.21, -W * 0.21]) {
    const l = Math.min(0.24, W * 0.18)
    m.boite('cabine', 'siege', x - l, x + l, cf + 0.18 * k, cf + 0.42 * k, z(dos - 0.02), z(dos - 0.52))
    m.boite('cabine', 'siege', x - l * 0.95, x + l * 0.95, cf + 0.32 * k, cf + 0.98 * k, z(dos + 0.06), z(dos - 0.07))
    m.boite('cabine', 'siege', x - 0.12, x + 0.12, cf + k, cf + 1.18 * k, z(dos + 0.06), z(dos - 0.03))
  }
  return m.groupe()
}
