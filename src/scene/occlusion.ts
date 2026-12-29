import * as THREE from 'three'
import { decoupe } from './coupe'

/**
 * Ombre des creux : ce qui est coincé dans un angle, sous un plateau ou entre deux portes reçoit moins de lumière.
 * Calculée à partir de la profondeur de l'image, sans soleil ni ombre portée, puis posée par-dessus le rendu normal :
 * les couleurs des surfaces dégagées ne changent pas.
 */

const PLEIN = /* glsl */ `varying vec2 uv2; void main() { uv2 = uv; gl_Position = vec4(position.xy, 0., 1.); }`
const LIRE = /* glsl */ `
  varying vec2 uv2; uniform sampler2D profondeur; uniform mat4 inverse; uniform vec2 taille;
  vec3 point(vec2 u, float d) { vec4 p = inverse * vec4(vec3(u, d) * 2. - 1., 1.); return p.xyz / p.w; }
  vec3 point(vec2 u) { return point(u, texture2D(profondeur, u).x); }`

const CALCUL = /* glsl */ `${LIRE}
  uniform mat4 proj; uniform float rayon;
  const int N = 12;
  // Pente (sinus) vers un point voisin, au-dessus ou au-dessous du plan de la surface ; elle s'éteint avec la distance.
  float hauteur(vec2 u, vec3 p, vec3 n, float mm, float R) {
    // Rien n'est connu hors de l'image : sans cela, ses bords s'assombrissaient.
    if (u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) return 0.;
    vec3 v = point(u) - p;
    float vv = dot(v, v), vn = dot(v, n);
    vn = sign(vn) * max(abs(vn) - .6 * mm - .02 * sqrt(vv), 0.);
    return max(1. - vv / (R * R), 0.) * vn / sqrt(vv + mm * mm);
  }
  void main() {
    vec2 px = 1. / taille;
    // Centre d'un vrai pixel de profondeur, même quand l'ombre est calculée en plus petit.
    vec2 uv0 = (floor(uv2 * taille) + .5) * px;
    float d = texture2D(profondeur, uv0).x;
    if (d >= 1.) { gl_FragColor = vec4(1., 0., 0., 1.); return; }
    vec3 p = point(uv0, d);
    // Normale tirée des voisins, du côté où la surface continue.
    vec3 g = p - point(uv0 - vec2(px.x, 0.)), r = point(uv0 + vec2(px.x, 0.)) - p;
    vec3 b = p - point(uv0 - vec2(0., px.y)), h = point(uv0 + vec2(0., px.y)) - p;
    vec3 n = normalize(cross(abs(g.z) < abs(r.z) ? g : r, abs(b.z) < abs(h.z) ? b : h));
    float w = (proj * vec4(p, 1.)).w;
    float mm = 2. / (proj[1][1] * taille.y) * w;
    float ecran = min(rayon / mm, 150.);
    float R = ecran * mm;
    if (ecran < 1.5) { gl_FragColor = vec4(1., 0., 0., 1.); return; }
    vec2 c = floor(mod(gl_FragCoord.xy, 4.));
    float tour = (c.x * 4. + mod(c.y * 5. + c.x * 2., 16.)) / 16. * 6.2832;
    float s = 0.;
    for (int i = 0; i < N; i++) {
      float a = (float(i) + .5) / float(N), t = a * 6.2832 * 7. + tour;
      vec2 d2 = vec2(cos(t), sin(t)) * max(a * a * ecran, 1.2) * px;
      // Deux points opposés : ce qui monte d'un côté et descend de l'autre est une pente, pas un creux.
      // Sans cela, chaque facette d'une tôle bombée se verrait comme une rayure.
      float h1 = hauteur(uv0 + d2, p, n, mm, R), h2 = hauteur(uv0 - d2, p, n, mm, R);
      s += max(max(h1, h2) + max(min(h1, h2), -.3), 0.);
    }
    gl_FragColor = vec4(1. - clamp(s / float(2 * N) * 2.9, 0., 1.), 0., 0., 1.);
  }`

const POSE = /* glsl */ `${LIRE}
  uniform sampler2D ombre; uniform float force, pas;
  void main() {
    if (texture2D(profondeur, uv2).x >= 1.) discard;
    vec2 px = 1. / taille; float z = point(uv2).z, mm = length(point(uv2 + vec2(px.x, 0.)) - point(uv2)), s = 0., q = 0.;
    for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) {
      vec2 u = uv2 + (vec2(float(i), float(j)) - 1.5) * px * pas;
      float e = abs(point(u).z - z) / (8. * pas * max(mm, .3) + 3.), k = exp(-e * e) + 1e-4;
      s += texture2D(ombre, u).x * k; q += k;
    }
    float a = mix(1., s / q, force);
    // Une ombre dans un coin garde un peu de la chaleur du bois.
    gl_FragColor = vec4(mix(vec3(.13, .105, .095), vec3(1.), a), 1.);
  }`

const passe = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
  new THREE.ShaderMaterial({ vertexShader: PLEIN, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false })

export class Occlusion {
  private commun = { profondeur: { value: null as THREE.Texture | null }, inverse: { value: new THREE.Matrix4() }, taille: { value: new THREE.Vector2(1, 1) } }
  private fond = new THREE.WebGLRenderTarget(1, 1, { depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
  private ombre = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false })
  private calcul = passe(CALCUL, { ...this.commun, proj: { value: new THREE.Matrix4() }, rayon: { value: 260 } })
  private pose = passe(POSE, { ...this.commun, ombre: { value: this.ombre.texture }, force: { value: 1 }, pas: { value: 1 } })
  private legeres = new Map<string, THREE.Material>()
  private ecran = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.calcul)
  private camera = new THREE.Camera()
  private rendu: THREE.WebGLRenderer

  constructor(rendu: THREE.WebGLRenderer) {
    this.rendu = rendu
    this.ecran.frustumCulled = false
    this.commun.profondeur.value = this.fond.depthTexture
    Object.assign(this.pose, {
      transparent: true, blending: THREE.CustomBlending,
      blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    })
  }

  /** Seule la profondeur compte pour l'ombre : une matière sans lumière suffit, avec les mêmes coupes et les mêmes faces. */
  private legere(m: THREE.Material): THREE.Material {
    if (!(m as THREE.MeshStandardMaterial).isMeshStandardMaterial || m.alphaTest || (m as THREE.MeshStandardMaterial).displacementMap) return m
    const plans = m.clippingPlanes, d = decoupe(m)
    const cle = [m.side, m.depthWrite, m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits, m.clipIntersection, plans?.length ?? 0, d?.cle].join()
    let l = this.legeres.get(cle)
    // Les coupes d'une même vue sont partagées ; si elles changent, la matière est refaite.
    if (!l || (plans ?? []).some((p, i) => p !== l!.clippingPlanes![i])) {
      l?.dispose()
      l = new THREE.MeshBasicMaterial({
        side: m.side, depthWrite: m.depthWrite, colorWrite: false, clippingPlanes: plans, clipIntersection: m.clipIntersection,
        polygonOffset: m.polygonOffset, polygonOffsetFactor: m.polygonOffsetFactor, polygonOffsetUnits: m.polygonOffsetUnits,
      })
      // Sans cela, une paroi retirée laisserait son ombre sur ce qui se voit derrière.
      d?.refaire(l)
      this.legeres.set(cle, l)
    }
    return l
  }

  /** Dessine la scène, puis l'ombre des creux. `leger` la calcule sur quatre fois moins de points, avec la même force. */
  rendre(scene: THREE.Scene, camera: THREE.PerspectiveCamera | THREE.OrthographicCamera, leger = false) {
    this.rendu.render(scene, camera)
    this.poser(scene, camera, leger)
  }

  private poser(scene: THREE.Scene, camera: THREE.PerspectiveCamera | THREE.OrthographicCamera, leger: boolean) {
    const r = this.rendu, t = r.getSize(this.commun.taille.value)
    this.fond.setSize(t.x, t.y)
    const pas = (this.pose.uniforms.pas.value = leger ? 2 : 1)
    this.ombre.setSize(Math.ceil(t.x / pas), Math.ceil(t.y / pas))
    this.commun.inverse.value.copy(camera.projectionMatrixInverse)
    this.calcul.uniforms.proj.value.copy(camera.projectionMatrix)
    // Traits, vitres et repères ne font d'ombre sur rien.
    const caches: THREE.Object3D[] = [], habits: [THREE.Mesh, THREE.Material | THREE.Material[]][] = []
    scene.traverseVisible((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined
      if (!m) return
      const un = Array.isArray(m) ? m[0] : m
      if (!(o as THREE.Mesh).isMesh || un.transparent || !un.depthTest) { caches.push(o); return }
      habits.push([o as THREE.Mesh, m])
    })
    const calques = caches.map((o) => o.layers.mask)
    for (const o of caches) o.layers.mask = 0
    for (const [o, m] of habits) o.material = Array.isArray(m) ? m.map((x) => this.legere(x)) : this.legere(m)
    const { background, matrixWorldAutoUpdate } = scene, cible = r.getRenderTarget(), auto = r.autoClear
    scene.background = null
    scene.matrixWorldAutoUpdate = false
    r.setRenderTarget(this.fond)
    r.clear()
    r.render(scene, camera)
    scene.background = background
    scene.matrixWorldAutoUpdate = matrixWorldAutoUpdate
    for (const [o, m] of habits) o.material = m
    caches.forEach((o, i) => { o.layers.mask = calques[i] })
    this.ecran.material = this.calcul
    r.setRenderTarget(this.ombre)
    r.render(this.ecran, this.camera)
    r.setRenderTarget(cible)
    this.ecran.material = this.pose
    r.autoClear = false
    r.render(this.ecran, this.camera)
    r.autoClear = auto
  }

  dispose() {
    this.fond.depthTexture?.dispose()
    for (const m of this.legeres.values()) m.dispose()
    for (const x of [this.fond, this.ombre, this.calcul, this.pose, this.ecran.geometry]) x.dispose()
  }
}
