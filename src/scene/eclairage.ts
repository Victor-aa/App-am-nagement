import * as THREE from 'three'

/** Force de l'environnement, seule source de lumière des vues 3D : il n'y a ni soleil ni ombre portée. */
export const INTENSITE = 0.86

/**
 * Studio photo : un grand plafond lumineux, deux panneaux latéraux et un sol clair.
 * Tout est éclairé sans point ni rayon, donc rien ne « traverse » le véhicule, et la peinture a quelque chose à refléter.
 */
export function studio(rendu: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene()
  const jetables: { dispose(): void }[] = []
  const dome = new THREE.SphereGeometry(20, 48, 32)
  const teintes = new Float32Array(dome.attributes.position.count * 3)
  const bas = new THREE.Color(0.5, 0.49, 0.47), horizon = new THREE.Color(0.36, 0.37, 0.39), haut = new THREE.Color(0.78, 0.8, 0.84), c = new THREE.Color()
  for (let i = 0; i < dome.attributes.position.count; i++) {
    const y = dome.attributes.position.getY(i) / 20
    c.copy(horizon).lerp(y > 0 ? haut : bas, Math.min(1, Math.abs(y) * (y > 0 ? 1.4 : 5)))
    c.toArray(teintes, i * 3)
  }
  dome.setAttribute('color', new THREE.BufferAttribute(teintes, 3))
  const fond = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })
  scene.add(new THREE.Mesh(dome, fond))
  jetables.push(dome, fond)
  const panneau = (l: number, h: number, pos: [number, number, number], force: number, teinte = '#ffffff') => {
    const g = new THREE.PlaneGeometry(l, h)
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(teinte).multiplyScalar(force), side: THREE.DoubleSide })
    const o = new THREE.Mesh(g, m)
    o.position.set(...pos)
    o.lookAt(0, 0, 0)
    scene.add(o)
    jetables.push(g, m)
  }
  panneau(9, 14, [1.5, 11, 1], 4.6, '#fffaf2')
  panneau(17, 1.7, [13, 5, 3], 7, '#fff6ea')
  panneau(17, 1.4, [-13, 5.5, -2], 5.5, '#eef4ff')
  panneau(9, 2.2, [-3, 4.5, 14], 3)
  panneau(9, 2.2, [2, 5, -14], 3)
  const pmrem = new THREE.PMREMGenerator(rendu)
  const texture = pmrem.fromScene(scene, 0.015).texture
  pmrem.dispose()
  for (const j of jetables) j.dispose()
  return texture
}

/** Ombre de contact : un rectangle au bord fondu posé sur le sol, sans calcul de lumière. */
export function ombreContact(largeur: number, profondeur: number, flou: number, force: number, plans: THREE.Plane[] = []): THREE.Mesh {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, clipping: true, clippingPlanes: plans,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { demi: { value: new THREE.Vector2(largeur / 2, profondeur / 2) }, flou: { value: flou }, force: { value: force } },
    vertexShader: `varying vec2 p;
      #include <clipping_planes_pars_vertex>
      void main() { p = position.xy;
        #include <begin_vertex>
        #include <project_vertex>
        #include <clipping_planes_vertex>
      }`,
    fragmentShader: `varying vec2 p; uniform vec2 demi; uniform float flou, force;
      #include <clipping_planes_pars_fragment>
      void main() {
        #include <clipping_planes_fragment>
        vec2 q = abs(p) - demi + flou * .6;
        float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - flou * .6;
        float a = 1. - smoothstep(-flou, flou, d);
        gl_FragColor = vec4(.03, .032, .035, pow(a, 1.3) * force);
      }`,
  })
  const o = new THREE.Mesh(new THREE.PlaneGeometry(largeur + flou * 2, profondeur + flou * 2), m)
  o.rotation.x = -Math.PI / 2
  o.name = 'ombre'
  o.raycast = () => {}
  return o
}

/** Transparence en dégradé, pour que le sol se fonde dans l'arrière-plan. */
export function fonduRond(): THREE.Texture {
  const t = 256, c = document.createElement('canvas')
  c.width = c.height = t
  const x = c.getContext('2d')!, g = x.createRadialGradient(t / 2, t / 2, t * 0.12, t / 2, t / 2, t / 2)
  g.addColorStop(0, '#fff')
  g.addColorStop(1, '#000')
  x.fillStyle = g
  x.fillRect(0, 0, t, t)
  return new THREE.CanvasTexture(c)
}
