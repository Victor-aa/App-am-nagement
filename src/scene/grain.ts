import * as THREE from 'three'

/**
 * Grain des matières de la bibliothèque, calculé dans l'espace de l'objet : ni image à charger, ni coordonnées de texture dans le GLB.
 * `relief` incline la normale, `teinte` fait varier la couleur, `pas` est la taille du motif en mètres (x, y, z).
 */
interface Matiere { relief: number; teinte: number; pas: [number, number, number]; trame?: boolean }

const MATIERES: Record<string, Matiere> = {
  garniture: { relief: 0.2, teinte: 0.05, pas: [0.0014, 0.0014, 0.0014] },
  garniture_grise: { relief: 0.18, teinte: 0.04, pas: [0.0014, 0.0014, 0.0014] },
  garniture_claire: { relief: 0.12, teinte: 0.05, pas: [0.002, 0.002, 0.002] },
  plastique: { relief: 0.16, teinte: 0.03, pas: [0.0016, 0.0016, 0.0016] },
  cuir: { relief: 0.3, teinte: 0.06, pas: [0.002, 0.002, 0.002] },
  siege: { relief: 0.35, teinte: 0.28, pas: [0.0022, 0.0022, 0.0022] },
  siege_centre: { relief: 0.35, teinte: 0.38, pas: [0.003, 0.003, 0.003], trame: true },
  moquette: { relief: 0.5, teinte: 0.6, pas: [0.003, 0.003, 0.003] },
  plancher: { relief: 0, teinte: 0.22, pas: [0.006, 0.02, 0.16] },
}

const BRUIT = `
  varying vec3 vMatiere;
  float hacher(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
  float bruit(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(mix(hacher(i), hacher(i + vec3(1,0,0)), f.x), mix(hacher(i + vec3(0,1,0)), hacher(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hacher(i + vec3(0,0,1)), hacher(i + vec3(1,0,1)), f.x), mix(hacher(i + vec3(0,1,1)), hacher(i + vec3(1,1,1)), f.x), f.y), f.z); }
  float grain(vec3 p) {
    #ifdef TRAME
      return .5 + .25 * (sin(p.x * 3.14159) * sin((p.y + p.z) * 3.14159)) + .5 * (bruit(p * .8) - .5);
    #else
      return bruit(p);
    #endif
  }`

/** Donne son grain à une matière de la bibliothèque. Les autres matières ne changent pas. */
export function grainer(m: THREE.Material): void {
  const g = MATIERES[m.name]
  if (!g || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return
  m.onBeforeCompile = (s) => {
    s.uniforms.pasMatiere = { value: new THREE.Vector3(...g.pas) }
    s.uniforms.forceMatiere = { value: new THREE.Vector2(g.relief, g.teinte) }
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMatiere;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMatiere = position;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 pasMatiere; uniform vec2 forceMatiere; uniform mat3 normalMatrix;${g.trame ? '\n#define TRAME' : ''}${BRUIT}`)
      // De loin, le motif devient plus fin qu'un pixel : il s'efface au lieu de scintiller.
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 pM = vMatiere / pasMatiere; vec3 fM = fwidth(pM);
        float netM = 1. - smoothstep(.25, .75, max(fM.x, max(fM.y, fM.z)));
        float hM = netM > 0. ? grain(pM) : .5;
        diffuseColor.rgb *= 1. + (hM - .5) * 2. * forceMatiere.y * netM;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (netM > 0. && forceMatiere.x > 0.) {
          vec3 dM = vec3(grain(pM + vec3(.35, 0., 0.)), grain(pM + vec3(0., .35, 0.)), grain(pM + vec3(0., 0., .35))) - hM;
          dM = normalMatrix * dM; dM -= dot(dM, normal) * normal;
          normal = normalize(normal - dM * forceMatiere.x * 2. * netM);
        }`)
  }
  m.customProgramCacheKey = () => `matiere-${g.trame ? 'trame' : 'grain'}`
}
