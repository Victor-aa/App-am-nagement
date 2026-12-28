import polygonClipping, { type Polygon } from 'polygon-clipping'
import * as THREE from 'three'
import { matriceInstance, matricePiece } from '../modele/controles'
import { mouvements, type Etat } from '../modele/ouvertures'
import type { Instance, Materiau, Meuble, Piece, V3 } from '../modele/types'
import { axesPlan } from '../modele/types'

let texture: THREE.Texture | null = null
/** Veinage discret, dessiné une fois et partagé par tous les panneaux. */
function veinage() {
  if (texture) return texture
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, 512, 256)
  let s = 7
  const h = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 90; i++) {
    g.strokeStyle = `rgba(70,40,10,${0.03 + h() * 0.09})`
    g.lineWidth = 0.6 + h() * 2.2
    const y = h() * 256, a = 2 + h() * 5
    g.beginPath()
    // Des périodes entières pour que le motif se raccorde bord à bord.
    const n = 1 + Math.floor(h() * 2), ph = h() * 6
    for (let x = 0; x <= 512; x += 16) g.lineTo(x, y + Math.sin((x / 512) * Math.PI * 2 * n + ph) * a)
    g.stroke()
  }
  texture = new THREE.CanvasTexture(c)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

const cacheMateriaux = new Map<string, THREE.MeshStandardMaterial>()
function matiere(couleur: string, bois: boolean) {
  const cle = couleur + bois
  let m = cacheMateriaux.get(cle)
  if (!m) cacheMateriaux.set(cle, (m = new THREE.MeshStandardMaterial({ color: couleur, roughness: bois ? 0.78 : 0.6, map: bois ? veinage() : null })))
  return m
}
const LIGNE = new THREE.LineBasicMaterial({ color: '#2a3331', transparent: true, opacity: 0.5 })
const SANS_BOIS = /hpl|mdf|alu|melamine16/

function contour(p: Piece, l: number, h: number): Polygon[] {
  let forme: Polygon[] = [[[[0, 0], [l, 0], [l, h], [0, h]]]]
  for (const d of p.decoupes) {
    const trou: [number, number][] = d.forme === 'rect'
      ? [[d.u, d.v], [d.u + d.l, d.v], [d.u + d.l, d.v + d.h], [d.u, d.v + d.h]]
      : Array.from({ length: 48 }, (_, i) => [d.u + (Math.cos((i * Math.PI) / 24) * d.l) / 2, d.v + (Math.sin((i * Math.PI) / 24) * d.l) / 2])
    try { forme = polygonClipping.difference(forme, [trou]) } catch { /* découpe dégénérée : ignorée à l'affichage */ }
  }
  return forme
}

/** Géométrie centrée sur la pièce. */
export function geometriePiece(p: Piece): THREE.BufferGeometry {
  if (p.genre !== 'panneau') return new THREE.BoxGeometry(...p.taille)
  const [au, av] = axesPlan(p.axe)
  const l = p.taille[au], h = p.taille[av], e = p.taille[p.axe]
  const formes = contour(p, l, h).map(([ext, ...trous]) => {
    const f = new THREE.Shape(ext.map(([x, y]) => new THREE.Vector2(x, y)))
    f.holes.push(...trous.map((t) => new THREE.Path(t.map(([x, y]) => new THREE.Vector2(x, y)))))
    return f
  })
  const g = new THREE.ExtrudeGeometry(formes, { depth: e, bevelEnabled: false })
  const pos = g.getAttribute('position') as THREE.BufferAttribute
  const uv = g.getAttribute('uv') as THREE.BufferAttribute
  const enV = p.fil === 'v' || (p.fil === 'libre' && h > l)
  const c = [0, 0, 0]
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i), v = pos.getY(i), t = pos.getZ(i)
    c[au] = u - l / 2
    c[av] = v - h / 2
    c[p.axe] = t - e / 2
    pos.setXYZ(i, c[0], c[1], c[2])
    const [a, b] = enV ? [v, u] : [u, v]
    uv.setXY(i, a / 900, (b + t) / 420)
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

export function meshPiece(p: Piece, materiaux: Materiau[]): THREE.Mesh {
  const g = geometriePiece(p)
  const mesh = new THREE.Mesh(g, matiere(couleurPiece(p, materiaux), p.genre !== 'equipement' && !SANS_BOIS.test(p.materiau)))
  mesh.castShadow = mesh.receiveShadow = true
  mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 30), LIGNE))
  mesh.matrixAutoUpdate = false
  mesh.matrix.copy(matricePiece(p))
  mesh.userData.piece = p.id
  return mesh
}

export function groupeMeuble(m: Meuble, materiaux: Materiau[]) {
  const g = new THREE.Group()
  for (const p of m.pieces) g.add(meshPiece(p, materiaux))
  return g
}

/** Met les pièces d'un groupe à leur place pour un état d'ouverture. */
export function ouvrirGroupe(g: THREE.Object3D, m: Meuble, etat: Etat | undefined) {
  const mv = mouvements(m, etat)
  const pieces = new Map(m.pieces.map((p) => [p.id, p]))
  for (const mesh of g.children) {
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
    scene.add(new THREE.HemisphereLight('#ffffff', '#9fb0ad', 2.4))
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
    scene.add(new THREE.HemisphereLight('#ffffff', '#9fb0ad', 2.4))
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
    rendu.dispose()
    rendu.forceContextLoss()
  }
}
