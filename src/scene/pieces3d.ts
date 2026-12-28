import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { matriceInstance, matricePiece } from '../modele/controles'
import { formePanneau } from '../modele/formes'
import { mouvements, type Etat } from '../modele/ouvertures'
import type { Axe, Instance, Materiau, Meuble, Piece, V3 } from '../modele/types'
import { axesPlan } from '../modele/types'
import { garnir, meshEquipement } from './garnitures'
import { matieresBois, TRAME_BOIS } from './matieres'

const LIGNE = new THREE.LineBasicMaterial({ color: '#2a3331', transparent: true, opacity: 0.5 })

/** Nombre stable entre 0 et 1, tiré d'un texte : deux pièces voisines ne montrent pas le même morceau de bois. */
function tirage(t: string) {
  let h = 2166136261
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619)
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296
}

/** Section d'une barre : angles adoucis pour le bois, rainures pour un profilé d'aluminium. */
function section(l: number, h: number, rainures: boolean): THREE.Shape {
  const s = new THREE.Shape()
  if (rainures && Math.min(l, h) >= 20) {
    const cote = (ax: number, ay: number, dx: number, dy: number, n: number) => {
      // Une rainure de 8 mm au milieu de chaque côté, creusée vers l'intérieur.
      const m = n / 2, p = Math.min(l, h) * 0.2
      for (const [t, q] of [[0, 0], [m - 4, 0], [m - 4, p], [m + 4, p], [m + 4, 0]]) s[t || q ? 'lineTo' : s.curves.length ? 'lineTo' : 'moveTo'](ax + dx * t - dy * q, ay + dy * t + dx * q)
    }
    cote(-l / 2, -h / 2, 1, 0, l); cote(l / 2, -h / 2, 0, 1, h); cote(l / 2, h / 2, -1, 0, l); cote(-l / 2, h / 2, 0, -1, h)
    s.closePath()
    return s
  }
  const r = Math.min(3, l / 6, h / 6), x = l / 2, y = h / 2
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y)
  s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y)
  return s
}

function geometrieBarre(p: Piece): THREE.BufferGeometry {
  const a = p.axe, b = ((a + 1) % 3) as Axe, c = ((a + 2) % 3) as Axe
  const L = p.taille[a]
  const g = new THREE.ExtrudeGeometry(section(p.taille[b], p.taille[c], /alu/i.test(p.materiau)), { depth: L, bevelEnabled: false, curveSegments: 3 })
  const pos = g.getAttribute('position') as THREE.BufferAttribute, uv = g.getAttribute('uv') as THREE.BufferAttribute
  const du = tirage(p.nom), dv = tirage(`${p.nom}v`), q = [0, 0, 0]
  const cotes = g.groups[1]?.start ?? 0
  for (let i = 0; i < pos.count; i += 3) {
    const surCote = i >= cotes
    // Le fil suit la longueur ; en travers, on suit le côté le plus large du triangle.
    const etendue = (f: (k: number) => number) => Math.max(f(i), f(i + 1), f(i + 2)) - Math.min(f(i), f(i + 1), f(i + 2))
    const enX = etendue((k) => pos.getX(k)) > etendue((k) => pos.getY(k))
    for (let k = i; k < i + 3; k++) {
      const x = pos.getX(k), y = pos.getY(k), t = pos.getZ(k)
      if (surCote) uv.setXY(k, du + t / TRAME_BOIS[0], dv + (enX ? x : y + 60) / TRAME_BOIS[1])
      else uv.setXY(k, du + x / 60, dv + y / 60)
      q[b] = x; q[c] = y; q[a] = t - L / 2
      pos.setXYZ(k, q[0], q[1], q[2])
    }
  }
  g.computeVertexNormals()
  return g
}

/** Géométrie centrée sur la pièce, à ses cotes exactes. Premier groupe : les faces (ou les bouts d'une barre) ; second : les chants. */
export function geometriePiece(p: Piece): THREE.BufferGeometry {
  if (p.genre === 'equipement') return new THREE.BoxGeometry(...p.taille)
  if (p.genre === 'barre') return geometrieBarre(p)
  const [au, av] = axesPlan(p.axe)
  const l = p.taille[au], h = p.taille[av], e = p.taille[p.axe]
  const formes = formePanneau(l, h, p.decoupes, p.contour).map(([ext, ...trous]) => {
    const f = new THREE.Shape(ext.map(([x, y]) => new THREE.Vector2(x, y)))
    f.holes.push(...trous.map((t) => new THREE.Path(t.map(([x, y]) => new THREE.Vector2(x, y)))))
    return f
  })
  // Arêtes cassées de 0,8 mm vers l'intérieur : elles accrochent la lumière sans changer les cotes.
  const b = Math.min(0.8, e * 0.1)
  const g = new THREE.ExtrudeGeometry(formes, { depth: e - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1 })
  const pos = g.getAttribute('position') as THREE.BufferAttribute
  const uv = g.getAttribute('uv') as THREE.BufferAttribute
  const enV = p.fil === 'v' || (p.fil === 'libre' && h > l)
  const du = tirage(p.nom), dv = tirage(`${p.nom}v`)
  const surChant = (i: number) => g.groups.some((x) => x.materialIndex === 1 && i >= x.start && i < x.start + x.count)
  const c = [0, 0, 0]
  for (let i = 0; i < pos.count; i += 3) {
    const chant = surChant(i)
    const etendue = (f: (k: number) => number) => Math.max(f(i), f(i + 1), f(i + 2)) - Math.min(f(i), f(i + 1), f(i + 2))
    const enU = chant && etendue((k) => pos.getX(k)) > etendue((k) => pos.getY(k))
    for (let k = i; k < i + 3; k++) {
      const u = pos.getX(k), v = pos.getY(k), t = pos.getZ(k) + b
      if (chant) uv.setXY(k, du + (enU ? u : v) / 400, t / e)
      else uv.setXY(k, du + (enV ? v : u) / TRAME_BOIS[0], dv + (enV ? u : v) / TRAME_BOIS[1])
      c[au] = u - l / 2
      c[av] = v - h / 2
      c[p.axe] = t - e / 2
      pos.setXYZ(k, c[0], c[1], c[2])
    }
  }
  if (p.axe !== 2) {
    // La permutation des axes inverse l'orientation des faces : on la rétablit.
    for (let i = 0; i < pos.count; i += 3)
      for (const at of [pos, uv] as THREE.BufferAttribute[])
        for (let k = 0; k < at.itemSize; k++) {
          const x = at.getComponent(i + 1, k)
          at.setComponent(i + 1, k, at.getComponent(i + 2, k))
          at.setComponent(i + 2, k, x)
        }
  }
  g.computeVertexNormals()
  return g
}

export function couleurPiece(p: Piece, materiaux: Materiau[]) {
  return p.couleur ?? materiaux.find((m) => m.id === p.materiau)?.couleur ?? '#c9b48c'
}

/** `traits` : arêtes dessinées, pour lire les assemblages dans l'atelier. */
export function meshPiece(p: Piece, materiaux: Materiau[], traits = true): THREE.Mesh {
  let mesh: THREE.Mesh
  if (p.genre === 'equipement') mesh = meshEquipement(p)
  else {
    const g = geometriePiece(p)
    const [face, chant] = matieresBois(materiaux.find((m) => m.id === p.materiau), couleurPiece(p, materiaux), p.genre === 'barre')
    // Le premier groupe d'une barre est son bout, celui d'un panneau sa face.
    mesh = new THREE.Mesh(g, p.genre === 'barre' ? [chant, face] : [face, chant])
    mesh.castShadow = mesh.receiveShadow = true
  }
  if (traits) {
    const boite = new THREE.BoxGeometry(...p.taille)
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(p.genre === 'panneau' ? mesh.geometry : boite, 50), LIGNE))
    boite.dispose()
  }
  mesh.matrixAutoUpdate = false
  mesh.matrix.copy(matricePiece(p))
  mesh.traverse((o) => { o.userData.piece = p.id })
  return mesh
}

export function groupeMeuble(m: Meuble, materiaux: Materiau[]) {
  const g = new THREE.Group()
  const meshes = new Map(m.pieces.map((p) => [p.id, meshPiece(p, materiaux, false)]))
  g.add(...meshes.values())
  garnir(g, m, meshes)
  return g
}

/** Met les pièces d'un groupe à leur place pour un état d'ouverture. */
export function ouvrirGroupe(g: THREE.Object3D, m: Meuble, etat: Etat | undefined) {
  const mv = mouvements(m, etat)
  const pieces = new Map(m.pieces.map((p) => [p.id, p]))
  for (const mesh of g.children) {
    mesh.userData.maj?.(mv)
    const p = pieces.get(mesh.userData.piece as string)
    if (!p) continue
    mesh.matrix.copy(matricePiece(p))
    const d = mv.get(p.id)
    if (d) mesh.matrix.premultiply(d)
    mesh.matrixWorldNeedsUpdate = true
  }
}

export function placerGroupe(g: THREE.Object3D, i: Instance) {
  g.matrixAutoUpdate = false
  g.matrix.copy(matriceInstance(i))
  g.matrixWorldNeedsUpdate = true
}

/** Ambiance neutre d'atelier : sans elle, les métaux n'auraient rien à refléter. */
function ambiance(rendu: THREE.WebGLRenderer, scene: THREE.Scene) {
  const pmrem = new THREE.PMREMGenerator(rendu)
  const piece = new RoomEnvironment()
  scene.environment = pmrem.fromScene(piece, 0.04).texture
  scene.environmentIntensity = 0.6
  piece.dispose()
  pmrem.dispose()
}

let vignettes: { rendu: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera } | null = null
const cacheVignettes = new WeakMap<Meuble, string>()
/** Petite image d'un meuble pour la bibliothèque. */
export function vignette(m: Meuble, materiaux: Materiau[]): string {
  const deja = cacheVignettes.get(m)
  if (deja) return deja
  if (!vignettes) {
    const rendu = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    rendu.setSize(200, 150)
    rendu.toneMapping = THREE.NeutralToneMapping
    const scene = new THREE.Scene()
    ambiance(rendu, scene)
    scene.add(new THREE.HemisphereLight('#ffffff', '#9fb0ad', 1))
    const s = new THREE.DirectionalLight('#fff4e2', 2.2)
    s.position.set(-2, 4, 5)
    scene.add(s)
    vignettes = { rendu, scene, camera: new THREE.PerspectiveCamera(26, 200 / 150, 10, 60000) }
  }
  const { rendu, scene, camera } = vignettes
  const g = groupeMeuble(m, materiaux)
  // Un lit se reconnaît mieux déplié.
  ouvrirGroupe(g, m, Object.fromEntries((m.ouvertures ?? []).filter((o) => o.genre === 'lit').map((o) => [o.id, 1])))
  scene.add(g)
  g.updateMatrixWorld(true)
  const b = new THREE.Box3().setFromObject(g)
  const centre = b.getCenter(new THREE.Vector3())
  camera.position.set(0.75, 0.55, 1.25).normalize().multiplyScalar(b.getSize(new THREE.Vector3()).length() * 2.15).add(centre)
  camera.lookAt(centre)
  rendu.render(scene, camera)
  scene.remove(g)
  liberer1(g)
  const url = rendu.domElement.toDataURL('image/png')
  cacheVignettes.set(m, url)
  return url
}
const liberer1 = (g: THREE.Object3D) => g.traverse((o) => (o as THREE.Mesh).geometry?.dispose())

export type VueImage = 'avant' | 'arriere' | 'dessus'
const DIRECTIONS: Record<VueImage, V3> = { avant: [0.75, 0.55, 1.25], arriere: [-0.75, 0.55, -1.25], dessus: [0, 1, 0.001] }

/** Image PNG (base64) d'un ou plusieurs meubles, avec le volume de chargement en option. */
export function photo(instances: Instance[], materiaux: Materiau[], vue: VueImage, volume?: V3): string {
  const rendu = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  const scene = new THREE.Scene()
  try {
    rendu.setSize(900, 675)
    rendu.toneMapping = THREE.NeutralToneMapping
    scene.background = new THREE.Color('#dde4e4')
    ambiance(rendu, scene)
    scene.add(new THREE.HemisphereLight('#ffffff', '#9fb0ad', 1))
    const s = new THREE.DirectionalLight('#fff4e2', 2.2)
    s.position.set(...DIRECTIONS[vue]).add(new THREE.Vector3(-1.5, 2, 0))
    scene.add(s)
    for (const i of instances) {
      const g = groupeMeuble(i.meuble, materiaux)
      ouvrirGroupe(g, i.meuble, i.ouvert)
      placerGroupe(g, i)
      scene.add(g)
    }
    if (volume) {
      const b = new THREE.BoxGeometry(...volume)
      const boite = new THREE.LineSegments(new THREE.EdgesGeometry(b), new THREE.LineBasicMaterial({ color: '#3a6fb5' }))
      b.dispose()
      boite.position.y = volume[1] / 2
      scene.add(boite)
    }
    scene.updateMatrixWorld(true)
    const b = new THREE.Box3().setFromObject(scene)
    const centre = b.getCenter(new THREE.Vector3()), taille = b.getSize(new THREE.Vector3()).length()
    const camera = new THREE.PerspectiveCamera(26, 900 / 675, 10, taille * 10 + 1000)
    camera.position.set(...DIRECTIONS[vue]).normalize().multiplyScalar(taille * 2.15).add(centre)
    camera.lookAt(centre)
    rendu.render(scene, camera)
    return rendu.domElement.toDataURL('image/png').split(',')[1]
  } finally {
    liberer1(scene)
    scene.environment?.dispose()
    rendu.dispose()
    rendu.forceContextLoss()
  }
}
