import { Ruler, Upload } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { ajouterVehicule, choisirVehicule, corrigerVehicule, dire, supprimerVehicule, useEtat } from '../etat/etat'
import { vehiculeNu } from '../modele/habillage'
import type { Vehicule } from '../modele/types'
import { nouvelId } from '../modele/types'
import { choisirFichier } from '../plateforme'
import { Carrosserie, lireGLB, preparerModele } from '../scene/vehicule3d'
import { Vue3D } from '../scene/Vue3D'
import { Apercu } from './Apercu'
import { Choix, Cote, Fenetre, nombre, Texte } from './commun'
import { FormulaireMaquette } from './Maquette'
import { AssistantMesure, resumer } from './Mesure'

export const nomVehicule = (v: Vehicule) => `${v.marque} ${v.modele}`.trim()
const simplifier = (t: string) => t.toLocaleLowerCase('fr').normalize('NFD').replace(/\p{M}/gu, '')

/** Liste des véhicules, avec les deux issues quand le bon n'y est pas : importer un modèle 3D ou donner ses cotes. */
export function GrilleVehicules({ choisi, surChoix, surCorriger }: { choisi: string | null; surChoix: (v: Vehicule) => void; surCorriger?: () => void }) {
  const { catalogue, vehiculesPerso } = useEtat()
  const [cherche, setCherche] = useState('')
  const [importe, setImporte] = useState<{ octets: ArrayBuffer; nom: string } | null>(null)
  const [maquette, setMaquette] = useState<{ vehicule?: Vehicule } | null>(null)
  const mots = simplifier(cherche).split(/\s+/).filter(Boolean)
  const vus = [...vehiculesPerso, ...catalogue].filter((v) => { const t = simplifier(`${v.marque} ${v.modele} ${v.variante}`); return mots.every((m) => t.includes(m)) })
  const importer = async () => {
    const f = await choisirFichier('.glb')
    if (!f) return
    const octets = await f.arrayBuffer()
    if (octets.byteLength < 12 || new TextDecoder().decode(octets.slice(0, 4)) !== 'glTF') { dire(`« ${f.name} » n’est pas un fichier GLB.`, true); return }
    setImporte({ octets, nom: f.name.replace(/\.glb$/i, '') })
  }
  const fini = (v: Vehicule) => { setImporte(null); setMaquette(null); setCherche(''); surChoix(v) }
  return (
    <>
      <div className="recherche">
        <input type="search" autoFocus placeholder="Chercher une marque ou un modèle" aria-label="Chercher un véhicule" value={cherche} onChange={(e) => setCherche(e.target.value)} />
        <span>Ton van n’est pas dans la liste ?</span>
        <button onClick={() => setMaquette({})}><Ruler />Entrer mes cotes</button>
        <button onClick={() => void importer()}><Upload />Importer un modèle 3D</button>
      </div>
      <ul className="vehicules">
        {vus.map((v) => (
          <li key={v.id} aria-current={v.id === choisi || undefined}>
            <button onClick={() => surChoix(v)}>
              <Apercu sujet={v} />
              <b>{nomVehicule(v)}</b><span>{v.variante}{v.annees ? `, ${v.annees}` : ''}</span>
              <span className="plaque-cotes">{nombre(v.chargement.longueur)} × {nombre(v.chargement.largeur)} × {nombre(v.chargement.hauteur)} mm utiles</span>
              <small>{v.releve ? 'Mesuré par toi' : v.maquette ? '' : v.perso ? 'Importé par toi' : v.approximatif ? 'Certaines cotes sont estimées' : ''}</small>
            </button>
            <div className="carte-actions">
              {v.id === choisi && surCorriger && <button className="lien" onClick={surCorriger}>Corriger les cotes</button>}
              {!surCorriger && v.maquette && <button className="lien" onClick={() => setMaquette({ vehicule: v })}>Modifier les cotes</button>}
              {v.perso && v.id !== choisi && <button className="lien" onClick={() => { if (confirm(`Retirer « ${v.modele} » de tes véhicules ? Tes projets qui l’utilisent ne changent pas.`)) void supprimerVehicule(v.id) }}>Retirer</button>}
            </div>
          </li>
        ))}
        {!vus.length && <li className="aide">Aucun véhicule ne correspond. Entre les cotes du tien, ou importe son modèle 3D au format GLB.</li>}
      </ul>
      {importe && <ImportVehicule {...importe} fermer={() => setImporte(null)} fini={fini} />}
      {maquette && <FormulaireMaquette {...maquette} fermer={() => setMaquette(null)} fini={fini} />}
    </>
  )
}

/** Changer le véhicule du projet ouvert, ou corriger ses cotes. */
export function Vehicules({ fermer, ouvre = 'choisir' }: { fermer: () => void; ouvre?: 'choisir' | 'corriger' | 'mesurer' }) {
  const fini = useEtat((e) => e.projet.vehicule)
  // Les cotes se corrigent sans l'isolation du projet, qui en est déduite ensuite.
  const vehicule = useMemo(() => vehiculeNu(fini), [fini])
  const [ecran, setEcran] = useState(ouvre)
  const retour = () => (ouvre === 'choisir' ? setEcran('choisir') : fermer())
  const mesurer = () => setEcran('mesurer')
  // Un van déjà mesuré se corrige mesure par mesure, pour ne pas perdre le relevé.
  if (ecran === 'mesurer' || (ecran === 'corriger' && vehicule.releve && !vehicule.maquette)) return <AssistantMesure vehicule={vehicule} fermer={fermer} />
  if (ecran === 'corriger' && vehicule.maquette) return <FormulaireMaquette vehicule={vehicule} fermer={retour} fini={fermer} />
  if (ecran === 'corriger') return <CorrigerCotes vehicule={vehicule} isole={!!fini.habille} fermer={retour} fini={fermer} mesurer={mesurer} />
  return (
    <Fenetre titre="Changer de véhicule" fermer={fermer} large>
      <GrilleVehicules choisi={vehicule.id} surChoix={(v) => { choisirVehicule(v); fermer() }} surCorriger={() => setEcran('corriger')} />
    </Fenetre>
  )
}

function ChampsChargement({ v, surChange }: { v: Vehicule; surChange: (v: Vehicule) => void }) {
  const c = v.chargement, r = v.passagesRoue
  const entre = c.largeur - 2 * (r?.largeur ?? 0)
  return (
    <>
      <h4>Zone de chargement</h4>
      <Cote nom="Longueur utile" valeur={c.longueur} min={300} surChange={(x) => surChange({ ...v, chargement: { ...c, longueur: x } })} />
      <Cote nom="Largeur maximale" valeur={c.largeur} min={300} surChange={(x) => surChange({
        ...v, chargement: { ...c, largeur: x, profil: c.profil?.map((p) => ({ ...p, largeur: Math.round((p.largeur * x) / c.largeur) })) },
        passagesRoue: r && { ...r, largeur: Math.max(0, (x - entre) / 2) },
      })} />
      <Cote nom="Hauteur utile" valeur={c.hauteur} min={300} surChange={(x) => surChange({ ...v, chargement: { ...c, hauteur: x, profil: c.profil?.map((p) => ({ ...p, hauteur: Math.round((p.hauteur * x) / c.hauteur) })), ...(c.recul && { recul: c.recul.map((p) => ({ ...p, hauteur: Math.round((p.hauteur * x) / c.hauteur) })) }) } })} />
      <label className="case"><input type="checkbox" checked={!!r} onChange={(e) => surChange({ ...v, passagesRoue: e.target.checked ? { longueur: 800, largeur: 200, hauteur: 300, z: Math.round(-c.longueur / 6) } : null })} />Passages de roue</label>
      {r && <>
        <Cote nom="Largeur entre passages" valeur={entre} min={200} max={c.largeur} surChange={(x) => surChange({ ...v, passagesRoue: { ...r, largeur: (c.largeur - x) / 2 } })} />
        <Cote nom="Longueur d’un passage" valeur={r.longueur} min={50} surChange={(x) => surChange({ ...v, passagesRoue: { ...r, longueur: x } })} />
        <Cote nom="Hauteur d’un passage" valeur={r.hauteur} min={20} surChange={(x) => surChange({ ...v, passagesRoue: { ...r, hauteur: x } })} />
        <Cote nom="Des portes arrière au passage" valeur={r.z - r.longueur / 2 + c.longueur / 2} surChange={(x) => surChange({ ...v, passagesRoue: { ...r, z: x + r.longueur / 2 - c.longueur / 2 } })} />
      </>}
    </>
  )
}

const ESTIMEES: Record<string, string> = {
  profil_parois: 'largeur selon la hauteur', passage_roue_longueur: 'longueur des passages de roue', passage_roue_hauteur: 'hauteur des passages de roue',
  hauteur_plancher: 'hauteur du plancher',
}

function CorrigerCotes({ vehicule, isole, fermer, fini, mesurer }: { vehicule: Vehicule; isole: boolean; fermer: () => void; fini: () => void; mesurer: () => void }) {
  const [v, setV] = useState(vehicule)
  const c = v.chargement
  const profil = c.profil ?? []
  const aMesurer = v.approximatif ? (v.cotes_estimees ?? []).map((x) => ESTIMEES[x]).filter(Boolean) : []
  const majProfil = (k: number, x: Partial<{ hauteur: number; largeur: number }>) => setV({ ...v, chargement: { ...c, profil: profil.map((p, i) => (i === k ? { ...p, ...x } : p)) } })
  return (
    <Fenetre titre={`Cotes du ${nomVehicule(v)}`} fermer={fermer}>
      <p className="aide">{isole ? 'Donne les cotes de ton véhicule avant isolation : celle que tu as choisie dans ce projet en est retirée ensuite.' : 'Mesure l’intérieur de ton véhicule tel qu’il est, puis reporte tes cotes. L’isolation à venir se choisit dans « Isolation et habillage ».'} L’application s’en sert pour coller les meubles aux parois et signaler ce qui ne rentre pas. <button className="lien" onClick={mesurer}>Me guider mesure par mesure</button></p>
      {aMesurer.length > 0 && <p className="aide"><b>À mesurer en priorité, car estimées :</b> {aMesurer.join(', ')}.</p>}
      {v.notes && <p className="aide">{[v.notes].flat().join(' ')}</p>}
      <div className="colonnes">
        <div><ChampsChargement v={v} surChange={setV} /></div>
        <div>
          <h4>Largeur selon la hauteur</h4>
          <p className="aide">Pour des parois inclinées, donne la largeur à plusieurs hauteurs.</p>
          {profil.map((p, k) => (
            <div className="profil" key={k}>
              <Cote nom="À" valeur={p.hauteur} min={0} surChange={(x) => majProfil(k, { hauteur: x })} />
              <Cote nom="Largeur" valeur={p.largeur} min={100} surChange={(x) => majProfil(k, { largeur: x })} />
              <button className="lien" onClick={() => setV({ ...v, chargement: { ...c, profil: profil.filter((_, i) => i !== k) } })}>Retirer</button>
            </div>
          ))}
          <button onClick={() => setV({ ...v, chargement: { ...c, profil: profil.length ? [...profil, { hauteur: c.hauteur, largeur: profil.at(-1)!.largeur }] : [{ hauteur: 0, largeur: c.largeur }, { hauteur: c.hauteur, largeur: c.largeur }] } })}>Ajouter une hauteur</button>
        </div>
      </div>
      <footer><button onClick={fermer}>Annuler</button><button className="principal" onClick={() => { void corrigerVehicule({ ...v, approximatif: false }).then((b) => dire(`Tes cotes sont appliquées.${resumer(b)}`)); fini() }}>Appliquer mes cotes</button></footer>
    </Fenetre>
  )
}

type Reglage = { longueur: number; rotX: number; rotY: number; y: number; z: number }

function ImportVehicule({ octets, nom, fermer, fini }: { octets: ArrayBuffer; nom: string; fermer: () => void; fini: (v: Vehicule) => void }) {
  const [modele, setModele] = useState<THREE.Group | null>(null)
  const [erreur, setErreur] = useState(false)
  const [r, setR] = useState<Reglage | null>(null)
  const [v, setV] = useState<Vehicule>(() => ({
    id: nouvelId('v'), marque: '', modele: nom, variante: '', fichier: null, perso: true,
    dimensions: { longueur: 0, largeur: 0, hauteur: 0 },
    chargement: { longueur: 2000, largeur: 1400, hauteur: 1200, position: { x: 0, y: 0, z: 0 } }, passagesRoue: null,
  }))
  const hote = useRef<HTMLDivElement>(null)
  const vue = useRef<Vue3D | null>(null)

  /** Boîte du modèle brut après orientation, avant mise à l'échelle. */
  const brute = (g: THREE.Group, rotX: number, rotY: number) => {
    const p = preparerModele(g, { ...v, ajustement: { echelle: 1, rotX, rotY, decalage: [0, 0, 0] } })
    p.updateMatrixWorld(true)
    return new THREE.Box3().setFromObject(p)
  }

  useEffect(() => {
    let annule = false
    lireGLB(octets.slice(0)).then((g) => {
      if (annule) return
      const t = brute(g, 0, 0).getSize(new THREE.Vector3())
      const rotY = t.x > t.z ? 90 : 0
      const L = Math.max(t.x, t.z)
      // Un véhicule mesure de 3 à 8 m : on en déduit si le fichier est en mètres, en centimètres ou en millimètres.
      const reel = [1000, 10, 1].map((k) => L * k).find((x) => x > 2800 && x < 8500) ?? 5000
      const longueur = Math.round(reel), k = longueur / L
      const larg = Math.min(t.x, t.z) * k, haut = t.y * k
      setModele(g)
      setR({ longueur, rotX: 0, rotY, y: Math.round(haut * 0.27), z: Math.round(-longueur * 0.2) })
      setV((x) => ({ ...x, chargement: { ...x.chargement, longueur: Math.round((longueur * 0.5) / 10) * 10, largeur: Math.round((larg * 0.72) / 10) * 10, hauteur: Math.round((haut * 0.62) / 10) * 10 } }))
    }).catch(() => setErreur(true))
    return () => { annule = true }
  }, [octets])

  const complet = useMemo<Vehicule | null>(() => {
    if (!modele || !r) return null
    const b = brute(modele, r.rotX, r.rotY)
    const t = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3())
    const k = r.longueur / t.z
    return {
      ...v, ajustement: { echelle: k, rotX: r.rotX, rotY: r.rotY, decalage: [-c.x * k, -b.min.y * k, -c.z * k] },
      dimensions: { longueur: r.longueur, largeur: Math.round(t.x * k), hauteur: Math.round(t.y * k) },
      chargement: { ...v.chargement, position: { x: 0, y: r.y, z: r.z } },
    }
  }, [modele, r, v])

  useEffect(() => {
    const x = (vue.current = new Vue3D(hote.current!))
    const grille = new THREE.GridHelper(10000, 20, '#b3ac9e', '#cfc9bc')
    Object.assign(grille.material, { transparent: true, opacity: 0.35 })
    x.scene.add(grille)
    return () => { vue.current = null; x.detruire() }
  }, [])

  const premiere = useRef(true)
  useEffect(() => {
    const x = vue.current
    if (!x || !complet || !modele) return
    const g = preparerModele(modele, complet)
    const enveloppe = new THREE.Group().add(g)
    const peau = new Carrosserie(enveloppe, complet)
    peau.appliquer('transparente')
    const c = complet.chargement
    const boite = new THREE.Mesh(new THREE.BoxGeometry(c.largeur, c.hauteur, c.longueur), new THREE.MeshBasicMaterial({ color: '#c0562a', transparent: true, opacity: 0.28, depthTest: false }))
    boite.position.set(0, c.position.y + c.hauteur / 2, c.position.z)
    boite.add(new THREE.LineSegments(new THREE.EdgesGeometry(boite.geometry), new THREE.LineBasicMaterial({ color: '#c0562a', depthTest: false })))
    const d = complet.dimensions
    const fleche = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 20, d.longueur / 2 + 100), 700, '#2c5f4c', 220, 160)
    x.scene.add(enveloppe, boite, fleche)
    x.viser(new THREE.Box3(new THREE.Vector3(-d.largeur / 2, 0, -d.longueur / 2), new THREE.Vector3(d.largeur / 2, d.hauteur, d.longueur / 2)))
    if (premiere.current) { premiere.current = false; x.regarder('perspective') }
    x.demander()
    // Les géométries appartiennent au modèle importé : elles servent encore au prochain réglage.
    return () => { x.scene.remove(enveloppe, boite, fleche); boite.geometry.dispose() }
  }, [complet, modele])

  const tourner = (c: Partial<Reglage>) => r && setR({ ...r, ...c })
  return (
    <Fenetre titre="Importer un véhicule" fermer={fermer} large>
      <div className="import">
        <div className="import-vue"><div className="toile" ref={hote} />{!modele && <p className="import-attente">{erreur ? 'Ce fichier GLB ne peut pas être lu. Exporte-le à nouveau depuis ton logiciel 3D, au format glTF binaire.' : 'Lecture du modèle…'}</p>}</div>
        {r && complet && <div className="import-champs">
          <Texte nom="Nom du véhicule" valeur={v.modele} surChange={(m) => setV({ ...v, modele: m })} />
          <h4>Modèle 3D</h4>
          <Cote nom="Longueur réelle" valeur={r.longueur} min={1000} max={15000} surChange={(x) => tourner({ longueur: x })} />
          <p className="aide">Ce qui donne {nombre(complet.dimensions.largeur)} mm de large et {nombre(complet.dimensions.hauteur)} mm de haut.</p>
          <Choix nom="Avant du véhicule" valeur={String(r.rotY)} options={[{ v: '0', t: 'Correct' }, { v: '180', t: 'Retourner' }, { v: '90', t: 'Quart de tour' }, { v: '270', t: 'Quart de tour inverse' }]} surChange={(x) => tourner({ rotY: Number(x) })} />
          <Choix nom="Haut du véhicule" valeur={String(r.rotX)} options={[{ v: '0', t: 'Correct' }, { v: '-90', t: 'Relever' }, { v: '90', t: 'Relever, autre sens' }, { v: '180', t: 'À l’envers' }]} surChange={(x) => tourner({ rotX: Number(x) })} />
          <p className="aide">La flèche bleue doit pointer vers l’avant.</p>
          <ChampsChargement v={v} surChange={setV} />
          <Cote nom="Hauteur du plancher" valeur={r.y} surChange={(x) => tourner({ y: x })} />
          <Cote nom="Position vers l’avant" valeur={r.z} surChange={(x) => tourner({ z: x })} />
          <p className="aide">Cale le volume orange sur l’intérieur du véhicule.</p>
        </div>}
      </div>
      <footer><button onClick={fermer}>Annuler</button>
        <button className="principal" disabled={!complet} onClick={() => void (async () => {
          try { await ajouterVehicule(complet!, octets); dire(`« ${complet!.modele} » est ajouté à tes véhicules.`); fini(complet!) } catch { dire('Le véhicule n’a pas pu être enregistré. Vérifie l’espace libre sur ton disque.', true) }
        })()}>Ajouter ce véhicule</button></footer>
    </Fenetre>
  )
}
