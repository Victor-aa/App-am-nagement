// Dessins de la notice de montage : trait net sur fond blanc, pièces à poser en couleur et écartées de leur place.
import * as THREE from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { matricePiece } from '../modele/controles'
import { formePanneau } from '../modele/formes'
import type { EtapeNotice } from '../modele/notice'
import { mouvements } from '../modele/ouvertures'
import type { Meuble, Piece } from '../modele/types'
import { axesPlan } from '../modele/types'

/** Positions en parts de l'image, de 0 à 1. */
export interface Etiquette { texte: string; x: number; y: number; /** Point désigné sur la pièce. */ px: number; py: number; nouvelle: boolean; /** Bout de la flèche de pose. */ fleche?: [number, number] }
export interface Dessin { image: string; etiquettes: Etiquette[]; dos: boolean }

export const FORMAT = 4 / 3
const L = 1200, H = L / FORMAT
/** Image des repérages : chaque pièce y a sa couleur, pour savoir ce qui se voit. */
const l = 320, h = l / FORMAT

const VUES = [[0.8, 0.62, 1.15], [-0.8, 0.62, 1.15], [0.8, 0.62, -1.15], [-0.8, 0.62, -1.15], [0.8, -0.6, 1.15]].map((v) => new THREE.Vector3(...v).normalize())

function geometrie(p: Piece): THREE.BufferGeometry {
  if (p.genre !== 'panneau') return new THREE.BoxGeometry(...p.taille).toNonIndexed()
  const [au, av] = axesPlan(p.axe)
  const formes = formePanneau(p.taille[au], p.taille[av], p.decoupes, p.contour).map(([ext, ...trous]) => {
    const f = new THREE.Shape(ext.map(([x, y]) => new THREE.Vector2(x, y)))
    f.holes.push(...trous.map((t) => new THREE.Path(t.map(([x, y]) => new THREE.Vector2(x, y)))))
    return f
  })
  const g = new THREE.ExtrudeGeometry(formes, { depth: p.taille[p.axe], bevelEnabled: false })
  const pos = g.getAttribute('position') as THREE.BufferAttribute, q = [0, 0, 0]
  for (let i = 0; i < pos.count; i++) {
    q[au] = pos.getX(i) - p.taille[au] / 2; q[av] = pos.getY(i) - p.taille[av] / 2; q[p.axe] = pos.getZ(i) - p.taille[p.axe] / 2
    pos.setXYZ(i, q[0], q[1], q[2])
  }
  // Vue par x, z, y, la pièce est en miroir : on remet ses faces à l'endroit.
  if (p.axe !== 2) for (let i = 0; i < pos.count; i += 3) for (let k = 0; k < 3; k++) {
    const t = pos.getComponent(i + 1, k)
    pos.setComponent(i + 1, k, pos.getComponent(i + 2, k))
    pos.setComponent(i + 2, k, t)
  }
  g.computeVertexNormals()
  return g
}

let atelier: { rendu: THREE.WebGLRenderer; cible: THREE.WebGLRenderTarget; lumieres: THREE.Object3D[] } | null = null
function preparer() {
  if (atelier) return atelier
  const rendu = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  rendu.setPixelRatio(1)
  rendu.setSize(L, H, false)
  const s = new THREE.DirectionalLight('#ffffff', 1.5)
  return (atelier = { rendu, cible: new THREE.WebGLRenderTarget(l, h), lumieres: [new THREE.AmbientLight('#ffffff', 2.2), s] })
}

interface Objet { p: Piece; g: THREE.BufferGeometry; m: THREE.Matrix4; ecart: THREE.Vector3; nouvelle: boolean }

/** Cadre une caméra sans perspective sur tous les sommets. */
function cadrer(dir: THREE.Vector3, objets: Objet[]) {
  const c = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 60000)
  c.position.copy(dir).multiplyScalar(20000)
  c.lookAt(0, 0, 0)
  c.updateMatrixWorld()
  const vue = c.matrixWorld.clone().invert(), b = new THREE.Box3(), v = new THREE.Vector3()
  for (const o of objets) for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5])
    b.expandByPoint(v.set(x * o.p.taille[0], y * o.p.taille[1], z * o.p.taille[2]).applyMatrix4(o.m).applyMatrix4(vue))
  const t = b.getSize(new THREE.Vector3()), m = b.getCenter(new THREE.Vector3())
  // La marge laisse la place des étiquettes.
  const demi = Math.max(t.y / 2, t.x / 2 / FORMAT) * 1.14
  Object.assign(c, { left: m.x - demi * FORMAT, right: m.x + demi * FORMAT, top: m.y + demi, bottom: m.y - demi })
  c.updateProjectionMatrix()
  return c
}

/** Pour chaque pièce visible : nombre de points, et point le plus au large de ses bords. */
function reperer(objets: Objet[], camera: THREE.Camera) {
  const { rendu, cible } = preparer()
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0)
  objets.forEach((o, i) => {
    const mesh = new THREE.Mesh(o.g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { n: { value: new THREE.Vector2(((i + 1) % 256) / 255, Math.floor((i + 1) / 256) / 255) } },
      vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform vec2 n;void main(){gl_FragColor=vec4(n,0.,1.);}' }))
    mesh.matrixAutoUpdate = false
    mesh.matrix.copy(o.m)
    scene.add(mesh)
  })
  rendu.setRenderTarget(cible)
  rendu.render(scene, camera)
  const px = new Uint8Array(l * h * 4)
  rendu.readRenderTargetPixels(cible, 0, 0, l, h, px)
  rendu.setRenderTarget(null)
  scene.traverse((o) => ((o as THREE.Mesh).material as THREE.Material | undefined)?.dispose())
  const id = (x: number, y: number) => px[(y * l + x) * 4] + px[(y * l + x) * 4 + 1] * 256
  const d = new Uint16Array(l * h)
  const passe = (x: number, y: number, dx: number, dy: number) => {
    const k = y * l + x, me = id(x, y)
    const vois = (a: number, b: number) => (a < 0 || b < 0 || a >= l || b >= h || id(a, b) !== me ? 0 : d[b * l + a])
    return [k, Math.min(vois(x + dx, y), vois(x, y + dy), vois(x + dx, y + dy), vois(x - dx, y + dy)) + 1]
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) { const [k, n] = passe(x, y, -1, -1); d[k] = n }
  const vus = new Map<number, { n: number; x: number; y: number; r: number }>()
  for (let y = h - 1; y >= 0; y--) for (let x = l - 1; x >= 0; x--) {
    const [k, n] = passe(x, y, 1, 1)
    d[k] = Math.min(d[k], n)
    const i = id(x, y)
    if (!i) continue
    const v = vus.get(i - 1) ?? { n: 0, x: 0, y: 0, r: 0 }
    v.n++
    if (d[k] > v.r) Object.assign(v, { x: (x + 0.5) / l, y: 1 - (y + 0.5) / h, r: d[k] })
    vus.set(i - 1, v)
  }
  return vus
}

export function dessiner(m: Meuble, e: EtapeNotice, reperes: Map<string, string>): Dessin {
  const { rendu, lumieres } = preparer()
  const parId = new Map(m.pieces.map((p) => [p.id, p])), mv = mouvements(m, e.etat)
  const nouvelles = new Set(e.pieces)
  const presentes = [...e.deja, ...e.pieces].map((id) => parId.get(id)!)
  const boite = new THREE.Box3()
  const objets = presentes.map((p): Objet => {
    const mp = matricePiece(p), d = mv.get(p.id)
    if (d) mp.premultiply(d)
    boite.union(new THREE.Box3(new THREE.Vector3(...p.taille).multiplyScalar(-0.5), new THREE.Vector3(...p.taille).multiplyScalar(0.5)).applyMatrix4(mp))
    return { p, g: geometrie(p), m: mp, ecart: new THREE.Vector3(), nouvelle: nouvelles.has(p.id) }
  })
  const pas = Math.min(260, Math.max(50, boite.getSize(new THREE.Vector3()).length() * 0.2))
  for (const o of objets) {
    const s = o.nouvelle && (e.sorties[o.p.id] ?? (o.p.genre === 'equipement' && e.deja.length ? [0, 1, 0] : null))
    if (!s) continue
    o.ecart.set(...(s as [number, number, number])).multiplyScalar(pas)
    o.m.premultiply(new THREE.Matrix4().makeTranslation(o.ecart))
  }
  // La première vue où toutes les pièces à poser se voient ; de dos si elles arrivent par l'arrière.
  const parDerriere = objets.filter((o) => o.ecart.z < -1).length * 2 > e.pieces.length, dessous = objets.filter((o) => o.ecart.y < -1).length * 2 > e.pieces.length
  const ordre = dessous ? [4, 0, 1, 2, 3] : parDerriere ? [2, 3, 0, 1, 4] : [0, 1, 2, 3, 4]
  let choix: { v: number; camera: THREE.OrthographicCamera; vus: ReturnType<typeof reperer>; note: number } | null = null
  for (const v of ordre) {
    const camera = cadrer(VUES[v], objets), vus = reperer(objets, camera)
    const note = objets.reduce((s, o, i) => s + (o.nouvelle && (vus.get(i)?.n ?? 0) >= 25 ? 1 : 0), 0)
    if (!choix || note > choix.note) choix = { v, camera, vus, note }
    if (note === e.pieces.length) break
  }
  const { camera, vus, v } = choix!

  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#ffffff')
  lumieres[1].position.copy(VUES[v]).add(new THREE.Vector3(-0.5 * Math.sign(VUES[v].x), 1.1, 0))
  scene.add(...lumieres)
  const jeter: { dispose(): void }[] = []
  const matiere = (color: string) => { const x = new THREE.MeshLambertMaterial({ color, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 }); jeter.push(x); return x }
  const trait = (color: string, linewidth: number) => { const x = new LineMaterial({ color, linewidth }); x.resolution.set(L, H); jeter.push(x); return x }
  const [neuf, ancien, traitNeuf, traitAncien] = [matiere('#e8a951'), matiere('#e9e5dc'), trait('#24211c', 3.2), trait('#8d877b', 2)]
  for (const o of objets) {
    const mesh = new THREE.Mesh(o.g, o.nouvelle ? neuf : ancien)
    const aretes = new THREE.EdgesGeometry(o.g, 25), lignes = new LineSegmentsGeometry().fromEdgesGeometry(aretes)
    aretes.dispose()
    jeter.push(o.g, lignes)
    for (const x of [mesh, new LineSegments2(lignes, o.nouvelle ? traitNeuf : traitAncien)]) { x.matrixAutoUpdate = false; x.matrix.copy(o.m); scene.add(x) }
  }
  rendu.render(scene, camera)
  const image = rendu.domElement.toDataURL('image/png')

  const projeter = (x: THREE.Vector3) => { const q = x.clone().project(camera); return [(q.x + 1) / 2, (1 - q.y) / 2] as const }
  const rang = new Map(objets.map((o, i) => [o.p.id, i]))
  /** L'étiquette va sur la pièce la mieux visible du groupe. */
  const marquer = (texte: string, ids: string[], nouvelle: boolean): (Etiquette & { r: number }) | null => {
    const x = ids.flatMap((id) => { const i = rang.get(id)!, vu = vus.get(i); return vu && vu.n >= 6 ? [{ vu, o: objets[i] }] : [] }).sort((a, b) => b.vu.r - a.vu.r)[0]
    if (!x) return null
    const centre = new THREE.Vector3().setFromMatrixPosition(x.o.m)
    const [ax, ay] = projeter(centre), [bx, by] = projeter(centre.clone().sub(x.o.ecart))
    return { texte, x: x.vu.x, y: x.vu.y, px: x.vu.x, py: x.vu.y, r: x.vu.r, nouvelle, ...(x.o.ecart.length() > 1 && { fleche: [x.vu.x + (bx - ax) * 0.85, x.vu.y + (by - ay) * 0.85] as [number, number] }) }
  }
  const brutes: ((Etiquette & { r: number }) | null)[] = []
  if (e.blocs.some((b) => b.pieces.length > 1)) for (const b of e.blocs) brutes.push(marquer(b.pieces.length > 1 ? b.nom : reperes.get(b.pieces[0]) ?? b.nom, b.pieces, true))
  else {
    const groupes = new Map<string, string[]>()
    for (const id of e.pieces) { const k = reperes.get(id) ?? parId.get(id)!.nom.replace(/ [\d,.]+ × .*$/, ''); groupes.set(k, [...(groupes.get(k) ?? []), id]) }
    for (const [k, ids] of groupes) if (ids.length > 4) brutes.push(marquer(`${ids.length} × ${k}`, ids, true)); else for (const id of ids) brutes.push(marquer(k, [id], true))
  }
  const cites = new Set(e.joints.flatMap((j) => [j.de, j.vers]).filter((id) => !nouvelles.has(id)))
  for (const k of new Set([...cites].map((id) => reperes.get(id)!))) brutes.push(marquer(k, [...cites].filter((id) => reperes.get(id) === k), false))
  return { image, etiquettes: ranger(brutes.filter((x) => x !== null)), dos: v === 2 || v === 3 }
}

/** Écarte les étiquettes trop grandes pour leur pièce, ou qui se couvrent. */
function ranger(brutes: (Etiquette & { r: number })[]): Etiquette[] {
  const places: { x: number; y: number; lx: number }[] = []
  // Hauteur d'une étiquette et largeur d'un caractère, en parts de la largeur de l'image.
  const HAUT = 0.05, CAR = 0.0165
  return brutes.map(({ r, ...e }) => {
    const lx = Math.max(0.055, e.texte.length * CAR + 0.024)
    const libre = (x: number, y: number) => x > lx / 2 && x < 1 - lx / 2 && y > HAUT * 0.7 && y < 1 - HAUT * 0.7 &&
      places.every((p) => Math.abs(p.x - x) > (p.lx + lx) / 2 + 0.006 || Math.abs(p.y - y) / FORMAT > HAUT + 0.006)
    let [x, y] = [e.px, e.py]
    // `r` est compté en points de l'image de repérage.
    // Une longue étiquette cacherait la flèche.
    const cache = e.fleche && Math.hypot(e.fleche[0] - e.px, (e.fleche[1] - e.py) / FORMAT) < lx / 2 + 0.03 && e.texte.length > 4
    if (r / l < 0.022 || cache || !libre(x, y)) {
      const [ox, oy] = [e.px - 0.5, e.py - 0.5], depart = Math.atan2(oy || -0.3, ox || 0.1)
      chercher: for (let d = cache ? 0.055 + lx / 2 : 0.055; d < 0.4; d += 0.025) for (const a of [0, 0.4, -0.4, 0.8, -0.8, 1.3, -1.3, 1.9, -1.9, 2.6, -2.6, 3.14]) {
        const [u, v] = [e.px + Math.cos(depart + a) * d, e.py + Math.sin(depart + a) * d * FORMAT]
        if (libre(u, v)) { [x, y] = [u, v]; break chercher }
      }
    }
    places.push({ x, y, lx })
    return { ...e, x, y }
  })
}

const cache = new WeakMap<Meuble, Map<string, Promise<Dessin[]>>>()
let file: Promise<unknown> = Promise.resolve()

/** Tous les dessins d'une notice, un par étape, faits un par un pour ne pas figer l'écran. */
export function dessinerNotice(m: Meuble, etapes: EtapeNotice[], reperes: Map<string, string>): Promise<Dessin[]> {
  const cle = reperes.values().next().value ?? ''
  const deja = cache.get(m) ?? new Map<string, Promise<Dessin[]>>()
  cache.set(m, deja)
  let r = deja.get(cle)
  if (!r) {
    r = file.then(async () => {
      const res: Dessin[] = []
      for (const e of etapes) {
        await new Promise((ok) => setTimeout(ok))
        res.push(dessiner(m, e, reperes))
      }
      return res
    })
    file = r.catch(() => deja.delete(cle))
    deja.set(cle, r)
  }
  return r
}
