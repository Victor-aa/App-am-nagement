// Personnages : deux corps habillés (MakeHuman, CC0) mis en posture d'après le squelette de modele/personnage.ts.
import * as THREE from 'three'
import { numeroOs, poser, reposDe, type Pose } from '../modele/personnage'
import type { Corps, Gabarit, Posture } from '../modele/types'
import { lireGLB } from './vehicule3d'

/** Une pièce du corps au repos, en mm, avec les os qui l'entraînent. */
interface Morceau { nom: string; geometrie: THREE.BufferGeometry; os: Uint8Array; poids: Float32Array; matiere: THREE.Material }

const modeles = new Map<Corps, Promise<Morceau[]>>()

async function charger(corps: Corps): Promise<Morceau[]> {
  const r = await fetch(`./personnages/${corps}.glb`)
  if (!r.ok) throw new Error(`Personnage introuvable : ${corps}`)
  const scene = await lireGLB(await r.arrayBuffer()), res: Morceau[] = []
  scene.updateMatrixWorld(true)
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh) return
    const g = m.geometry, n = g.getAttribute('position').count
    const pos = new Float32Array(n * 3), os = new Uint8Array(n * 4), poids = new Float32Array(n * 4), v = new THREE.Vector3()
    const joints = g.getAttribute('skinIndex'), w = g.getAttribute('skinWeight')
    const numeros = m.skeleton.bones.map((b) => numeroOs(corps, b.name) ?? 0)
    for (let i = 0; i < n; i++) {
      m.applyBoneTransform(i, v.fromBufferAttribute(g.getAttribute('position'), i)).multiplyScalar(1000).toArray(pos, i * 3)
      let somme = 0
      for (let k = 0; k < 4; k++) { os[i * 4 + k] = numeros[joints.getComponent(i, k)]; somme += poids[i * 4 + k] = w.getComponent(i, k) }
      for (let k = 0; k < 4; k++) poids[i * 4 + k] /= somme || 1
    }
    const geometrie = new THREE.BufferGeometry()
    geometrie.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geometrie.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => g.getAttribute('normal').getComponent(Math.floor(i / 3), i % 3)), 3))
    geometrie.setAttribute('uv', g.getAttribute('uv'))
    geometrie.setIndex(g.index)
    const matiere = m.material as THREE.MeshStandardMaterial, nom = matiere.name
    if (nom === 'cheveux') Object.assign(matiere, { transparent: false, depthWrite: true, alphaTest: 0.35, alphaToCoverage: true, side: THREE.DoubleSide })
    else if (matiere.transparent) Object.assign(matiere, { depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
    if (matiere.map) matiere.map.anisotropy = 8
    res.push({ nom, geometrie, os, poids, matiere })
  })
  return res
}

export function modelePersonnage(corps: Corps) {
  let p = modeles.get(corps)
  if (!p) modeles.set(corps, (p = charger(corps).catch((e) => { modeles.delete(corps); throw e })))
  return p
}

/** Déforme une pièce selon la posture. */
function deformer(m: Morceau, pose: Pose, repos: THREE.Vector3[]): THREE.BufferGeometry {
  const g = m.geometrie.clone(), P = g.getAttribute('position') as THREE.BufferAttribute, N = g.getAttribute('normal') as THREE.BufferAttribute
  const p = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Vector3(), sp = new THREE.Vector3(), sn = new THREE.Vector3()
  const e = pose.etire.map((h) => new THREE.Vector3(pose.echelle, pose.echelle * h, pose.echelle))
  for (let i = 0; i < P.count; i++) {
    p.fromBufferAttribute(P, i); n.fromBufferAttribute(N, i); sp.set(0, 0, 0); sn.set(0, 0, 0)
    for (let k = i * 4; k < i * 4 + 4; k++) {
      const w = m.poids[k], o = m.os[k]
      if (!w) continue
      sp.addScaledVector(q.copy(p).sub(repos[o]).multiply(e[o]).applyQuaternion(pose.tourne[o]).add(pose.place[o]), w)
      sn.addScaledVector(q.copy(n).setY(n.y / pose.etire[o]).applyQuaternion(pose.tourne[o]), w)
    }
    P.setXYZ(i, sp.x, sp.y, sp.z)
    sn.normalize()
    N.setXYZ(i, sn.x, sn.y, sn.z)
  }
  return g
}

/** Personnage complet, en mm, origine selon sa posture. */
export async function groupePersonnage(g: Gabarit, posture: Posture, assise: number): Promise<THREE.Group> {
  const morceaux = await modelePersonnage(g.corps), pose = poser(g, posture, assise), repos = reposDe(g.corps), groupe = new THREE.Group()
  for (const m of morceaux) {
    // En chaussures debout et assis, pieds nus au lit.
    if (m.nom === (posture === 'allonge' ? 'chaussures' : 'pieds')) continue
    const mesh = new THREE.Mesh(deformer(m, pose, repos), m.matiere)
    mesh.name = m.nom
    groupe.add(mesh)
  }
  return groupe
}
