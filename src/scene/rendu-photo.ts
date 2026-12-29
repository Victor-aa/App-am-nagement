// Rendu soigné d'une image fixe : plusieurs passages légèrement décalés sont additionnés. Les bords deviennent lisses,
// et chaque creux (sous un meuble, au fond d'un placard) s'assombrit doucement, sans soleil ni ombre portée.
import * as THREE from 'three'

export interface Decor {
  /** Couleurs du fond, du sol vers le haut. */
  sol: string
  mur: string
  /** Éclat du sol autour du van. */
  halo: number
}

const PLEIN = `varying vec2 uv2; void main() { uv2 = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`

const COMPOSER = `
varying vec2 uv2;
uniform sampler2D image, profondeur;
uniform mat4 projection, inverse, monde;
uniform vec3 oeil, sol, mur;
uniform float hauteurSol, halo, passage;
const int PAS = 14;
const float RAYON = 620.;

vec3 lieu(vec2 q, float z) { vec4 v = inverse * vec4(vec3(q, z) * 2. - 1., 1.); return v.xyz / v.w; }
vec3 lieu(vec2 q) { return lieu(q, texture2D(profondeur, q).r); }

/** Normale déduite de la profondeur, du côté où la surface est continue. */
vec3 normale(vec3 p) {
  vec2 t = 1. / vec2(textureSize(profondeur, 0));
  vec3 g = p - lieu(uv2 - vec2(t.x, 0.)), d = lieu(uv2 + vec2(t.x, 0.)) - p;
  vec3 b = p - lieu(uv2 - vec2(0., t.y)), h = lieu(uv2 + vec2(0., t.y)) - p;
  vec3 n = normalize(cross(abs(g.z) < abs(d.z) ? g : d, abs(b.z) < abs(h.z) ? b : h));
  return dot(n, p) > 0. ? -n : n;
}

float hasard(vec2 q) { return fract(52.9829189 * fract(dot(q, vec2(.06711056, .00583715)))); }

/** Part de lumière qui arrive au point p, de 0 à 1. */
float lumiere(vec3 p) {
  vec3 n = normale(p), a = normalize(abs(n.z) < .9 ? cross(n, vec3(0., 0., 1.)) : cross(n, vec3(1., 0., 0.))), c = cross(n, a);
  vec2 q = gl_FragCoord.xy + passage * 5.588238;
  float r1 = hasard(q), r2 = hasard(q.yx + 47.), cache = 0., marge = 2. - p.z * .0015;
  for (int i = 0; i < PAS; i++) {
    float k = float(i), u = fract(k * .7548777 + r1), v = fract(k * .5698403 + r2), l = RAYON * pow((k + fract(r1 + r2)) / float(PAS), 1.7);
    vec3 s = p + n * marge + (a * cos(6.2831853 * v) * sqrt(u) + c * sin(6.2831853 * v) * sqrt(u) + n * sqrt(1. - u)) * l;
    vec4 e = projection * vec4(s, 1.);
    vec2 w = e.xy / e.w * .5 + .5;
    if (w.x < 0. || w.y < 0. || w.x > 1. || w.y > 1.) continue;
    float ecart = lieu(w).z - s.z;
    if (ecart > marge) cache += 1. - smoothstep(l + 60., l * 2.5 + 260., ecart);
  }
  return 1. - cache / float(PAS);
}

/** Même rendu des couleurs que les vues 3D (« Neutral » de Khronos). */
vec3 tons(vec3 c) {
  float x = min(c.r, min(c.g, c.b)), o = x < .08 ? x - 6.25 * x * x : .04;
  c -= o;
  float m = max(c.r, max(c.g, c.b));
  if (m < .76) return c;
  float n = 1. - .0576 / (m - .52);
  c *= n / m;
  return mix(c, vec3(n), 1. - 1. / (.15 * (m - n) + 1.));
}

vec3 fond() {
  vec3 v = normalize((monde * vec4(lieu(uv2, .5), 0.)).xyz);
  vec3 c = mix(sol, mur, smoothstep(-.3, .4, v.y));
  if (v.y < -.001) {
    vec2 q = oeil.xz + v.xz * (hauteurSol - oeil.y) / v.y;
    c += c * halo * exp(-dot(q, q) / 1.4e7) * smoothstep(0., .12, -v.y);
  }
  return c;
}

void main() {
  vec4 c = texture2D(image, uv2);
  float z = texture2D(profondeur, uv2).r;
  vec3 teinte = max(c.rgb, 0.);
  if (z < 1.) {
    float j = lumiere(lieu(uv2, z));
    // La lumière rebondit davantage sur les matières claires : leurs creux s'assombrissent moins.
    vec3 m = min(teinte, 1.);
    teinte *= max(vec3(j), ((j * (2.0404 * m - .3324) + (-4.7951 * m + .6417)) * j + (2.7552 * m + .6903)) * j);
  }
  gl_FragColor = vec4(tons(teinte) + fond() * (1. - clamp(c.a, 0., 1.)), 1.);
}`

const TIRER = `
varying vec2 uv2;
uniform sampler2D somme;
uniform float passages;
void main() {
  vec3 c = clamp(texture2D(somme, uv2).rgb / passages, 0., 1.);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
  // Un grain invisible évite les bandes dans les dégradés du fond.
  float g = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5;
  gl_FragColor = vec4(c + g / 255., 1.);
}`

/** Suite régulière de décalages, en fraction de pixel. */
const halton = (i: number, b: number) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b) } return r }

export class RenduPhoto {
  private scene: THREE.Scene
  private rendu: THREE.WebGLRenderer
  private image: THREE.WebGLRenderTarget
  private somme: THREE.WebGLRenderTarget
  private composer = new THREE.ShaderMaterial({
    vertexShader: PLEIN, fragmentShader: COMPOSER, depthTest: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending,
    uniforms: Object.fromEntries(['image', 'profondeur', 'projection', 'inverse', 'monde', 'oeil', 'sol', 'mur', 'hauteurSol', 'halo', 'passage'].map((n) => [n, { value: null as unknown }])),
  })
  private tirer = new THREE.ShaderMaterial({ vertexShader: PLEIN, fragmentShader: TIRER, depthTest: false, depthWrite: false, uniforms: { somme: { value: null }, passages: { value: 1 } } })
  private feuille = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.composer)
  private objectif = new THREE.Camera()
  faits = 0

  constructor(rendu: THREE.WebGLRenderer, scene: THREE.Scene, l: number, h: number, lissage = 0) {
    this.rendu = rendu
    this.scene = scene
    this.image = new THREE.WebGLRenderTarget(l, h, { type: THREE.HalfFloatType, samples: lissage, depthTexture: new THREE.DepthTexture(l, h, THREE.UnsignedIntType) })
    this.somme = new THREE.WebGLRenderTarget(l, h, { type: THREE.HalfFloatType, depthBuffer: false })
    this.feuille.frustumCulled = false
  }

  taille(l: number, h: number) {
    if (this.image.width === l && this.image.height === h) return
    this.image.setSize(l, h)
    this.somme.setSize(l, h)
    this.faits = 0
  }

  /** Ajoute un passage, d'un trait. */
  passer(camera: THREE.PerspectiveCamera, decor: Decor, hauteurSol: number) {
    this.dessiner(camera, decor, hauteurSol)
    this.additionner(0, this.somme.height)
    this.faits++
  }

  /** Même chose par petits morceaux : Windows interrompt une carte graphique occupée trop longtemps d'affilée. */
  async passerDoucement(camera: THREE.PerspectiveCamera, decor: Decor, hauteurSol: number) {
    const { width: l, height: h } = this.somme, bande = Math.max(16, Math.ceil(500000 / l))
    this.dessiner(camera, decor, hauteurSol)
    await this.attendre()
    for (let y = 0; y < h; y += bande) {
      this.additionner(y, Math.min(bande, h - y))
      await this.attendre()
    }
    this.faits++
  }

  /** Dessine la scène, un peu décalée à chaque passage. */
  private dessiner(camera: THREE.PerspectiveCamera, decor: Decor, hauteurSol: number) {
    const { rendu, scene } = this, { width: l, height: h } = this.image, k = this.faits
    const avant = { fond: scene.background, cible: rendu.getRenderTarget(), auto: rendu.autoClear, couleur: rendu.getClearColor(new THREE.Color()), alpha: rendu.getClearAlpha() }
    try {
      camera.setViewOffset(l, h, halton(k, 2) - (k ? 0.5 : 0), halton(k, 3) - (k ? 0.5 : 0), l, h)
      scene.background = null
      rendu.autoClear = true
      rendu.setClearColor(0, 0)
      rendu.setRenderTarget(this.image)
      rendu.render(scene, camera)
      if (!k) { rendu.setRenderTarget(this.somme); rendu.clear() }
      const u = this.composer.uniforms
      u.image.value = this.image.texture
      u.profondeur.value = this.image.depthTexture
      u.projection.value = camera.projectionMatrix.clone()
      u.inverse.value = camera.projectionMatrixInverse.clone()
      u.monde.value = camera.matrixWorld.clone()
      u.oeil.value = camera.getWorldPosition(new THREE.Vector3())
      u.sol.value = new THREE.Color(decor.sol)
      u.mur.value = new THREE.Color(decor.mur)
      u.halo.value = decor.halo
      u.hauteurSol.value = hauteurSol
      u.passage.value = k
    } finally {
      camera.clearViewOffset()
      scene.background = avant.fond
      rendu.autoClear = avant.auto
      rendu.setClearColor(avant.couleur, avant.alpha)
      rendu.setRenderTarget(avant.cible)
    }
  }

  /** Ajoute au total les lignes `y` à `y + n` de l'image dessinée. */
  private additionner(y: number, n: number) {
    const { rendu, somme } = this, cible = rendu.getRenderTarget(), auto = rendu.autoClear
    this.feuille.material = this.composer
    somme.scissorTest = true
    somme.scissor.set(0, y, somme.width, n)
    rendu.autoClear = false
    rendu.setRenderTarget(somme)
    rendu.render(this.feuille, this.objectif)
    somme.scissorTest = false
    rendu.autoClear = auto
    rendu.setRenderTarget(cible)
  }

  /** Attend que la carte graphique ait fini : sans cela, les passages s'empilent et elle peut décrocher. */
  async attendre() { await this.rendu.readRenderTargetPixelsAsync(this.somme, 0, 0, 1, 1, new Uint16Array(4)) }

  /** Dessine le résultat sur la toile de la vue, ou dans `cible`. */
  montrer(cible: THREE.WebGLRenderTarget | null = null) {
    this.tirer.uniforms.somme.value = this.somme.texture
    this.tirer.uniforms.passages.value = Math.max(1, this.faits)
    this.feuille.material = this.tirer
    const avant = this.rendu.getRenderTarget()
    this.rendu.setRenderTarget(cible)
    this.rendu.render(this.feuille, this.objectif)
    this.rendu.setRenderTarget(avant)
  }

  /** Recopie le résultat dans une image ordinaire, prête à enregistrer. */
  async copier(): Promise<HTMLCanvasElement> {
    const { width: l, height: h } = this.somme
    const cible = new THREE.WebGLRenderTarget(l, h, { depthBuffer: false })
    try {
      this.montrer(cible)
      const octets = new Uint8Array(l * h * 4)
      await this.rendu.readRenderTargetPixelsAsync(cible, 0, 0, l, h, octets)
      const toile = Object.assign(document.createElement('canvas'), { width: l, height: h })
      const image = new ImageData(l, h)
      // WebGL range les lignes de bas en haut.
      for (let y = 0; y < h; y++) image.data.set(octets.subarray((h - 1 - y) * l * 4, (h - y) * l * 4), y * l * 4)
      toile.getContext('2d')!.putImageData(image, 0, 0)
      return toile
    } finally { cible.dispose() }
  }

  liberer() {
    this.image.depthTexture?.dispose()
    this.image.dispose()
    this.somme.dispose()
    this.composer.dispose()
    this.tirer.dispose()
    this.feuille.geometry.dispose()
  }
}
