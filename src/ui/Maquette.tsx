import { useDeferredValue, useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { ajouterVehicule, corrigerVehicule, dire } from '../etat/etat'
import { largeurA } from '../modele/controles'
import { COTES_DE_DEPART, exterieur, limites, SILHOUETTES, vehiculeDepuisCotes, type CotesMaquette } from '../modele/maquette'
import type { Silhouette, Vehicule } from '../modele/types'
import { Carrosserie, modeleVehicule } from '../scene/vehicule3d'
import { liberer, Vue3D } from '../scene/Vue3D'
import { resumer } from './Mesure'
import { Choix, Cote, Fenetre, nombre, Texte } from './commun'

type Passages = NonNullable<CotesMaquette['passages']>

/** Van créé à partir de ses cotes. Avec `vehicule`, corrige une maquette déjà créée. */
export function FormulaireMaquette({ vehicule, fermer, fini }: { vehicule?: Vehicule; fermer: () => void; fini: (v: Vehicule) => void }) {
  const [c, setC] = useState<CotesMaquette>(vehicule?.maquette ?? COTES_DE_DEPART)
  const [transparente, setTransparente] = useState(true)
  const maj = (x: Partial<CotesMaquette>) => setC((avant) => {
    const n = { ...avant, ...x }
    // Une cote dont la limite vient de bouger la suit, pour que l'ensemble reste possible.
    const p = n.passages
    if (p) {
      const longueur = Math.min(p.longueur, n.longueur), arriere = Math.min(p.arriere, n.longueur - longueur)
      n.passages = { ...p, longueur, arriere, entre: Math.min(p.entre, n.largeur), hauteur: Math.min(p.hauteur, n.hauteur - 100) }
    }
    if (n.porteLaterale) n.porteLaterale = Math.min(n.porteLaterale, limites(n).porteLaterale)
    return n
  })
  const passages = (x: Partial<Passages>) => c.passages && maj({ passages: { ...c.passages, ...x } })
  const silhouette = (s: Silhouette) => maj({ silhouette: s, ...(c.porteLaterale && { porteLaterale: SILHOUETTES[s].porte }) })
  const l = limites(c), e = exterieur(c)
  const deduit = 'Déduite de l’intérieur. Corrige-la si tu la connais.'
  const p = c.passages

  /** Les mesures relevées ne valent plus si l'intérieur est changé ici. */
  const interieur = (x: CotesMaquette) => JSON.stringify([x.longueur, x.largeur, x.largeurHaut, x.hauteur, x.passages])
  const releve = vehicule?.releve && interieur(vehicule.maquette!) === interieur(c) ? vehicule.releve : undefined
  const valider = async () => {
    let v = vehiculeDepuisCotes({ ...c, longueurHors: c.longueurHors && e.longueurHors, largeurHors: c.largeurHors && e.largeurHors, hauteurHors: c.hauteurHors && e.hauteurHors }, vehicule?.id)
    if (releve) v = { ...v, releve, passagesRoue: vehicule!.passagesRoue, chargement: { ...v.chargement, largeur: vehicule!.chargement.largeur, profil: vehicule!.chargement.profil } }
    try {
      const bilan = vehicule ? await corrigerVehicule(v) : null
      if (!vehicule) await ajouterVehicule(v, null)
      dire(vehicule ? `Les cotes de « ${c.nom} » sont à jour.${resumer(bilan)}` : `« ${c.nom} » est ajouté à tes véhicules.`)
      fini(v)
    } catch { dire('Le véhicule n’a pas pu être enregistré. Vérifie l’espace libre sur ton disque.', true) }
  }

  return (
    <Fenetre titre={vehicule ? `Cotes de « ${vehicule.modele} »` : 'Créer mon van avec mes cotes'} fermer={fermer} large>
      <div className="import">
        <div className="import-vue"><VueMaquette c={c} transparente={transparente} />
          <div className="outils"><div className="groupe">
            <button aria-pressed={transparente} onClick={() => setTransparente(true)}>Voir l’intérieur</button>
            <button aria-pressed={!transparente} onClick={() => setTransparente(false)}>Voir l’extérieur</button>
          </div></div>
        </div>
        <div className="import-champs">
          <Texte nom="Nom du véhicule" valeur={c.nom} surChange={(nom) => maj({ nom })} />
          <Choix nom="Type de véhicule" valeur={c.silhouette} options={(Object.keys(SILHOUETTES) as Silhouette[]).map((s) => ({ v: s, t: `${SILHOUETTES[s].nom} (${SILHOUETTES[s].exemple})` }))} surChange={silhouette} />
          <h4>Intérieur</h4>
          <p className="aide">Mesure l’espace que tu veux aménager, isolation et habillage posés si tu en as.</p>
          {vehicule?.releve && !releve && <p className="cote-refus">Ces cotes remplaceront les mesures que tu as relevées. Pour les garder, corrige-les plutôt avec « Mesurer mon van ».</p>}
          <Cote nom="Longueur" note="De la cloison ou des sièges aux portes arrière" valeur={c.longueur} min={600} max={6000} surChange={(longueur) => maj({ longueur })} />
          <Cote nom="Largeur en bas" note="D’une paroi à l’autre, hors passages de roue" valeur={c.largeur} min={700} max={2400} surChange={(largeur) => maj({ largeur })} />
          <Cote nom="Largeur en haut" note="Au ras du plafond, souvent plus étroite" valeur={c.largeurHaut} min={500} max={2400} surChange={(largeurHaut) => maj({ largeurHaut })} />
          <Cote nom="Hauteur" valeur={c.hauteur} min={600} max={2600} surChange={(hauteur) => maj({ hauteur })} />
          <label className="case"><input type="checkbox" checked={!!p} onChange={(x) => maj({ passages: x.target.checked ? COTES_DE_DEPART.passages : null })} />Passages de roue</label>
          {p && <>
            <Cote nom="Largeur entre les deux" valeur={p.entre} min={200} max={c.largeur} raisonMax="c’est la largeur en bas" surChange={(entre) => passages({ entre })} />
            <Cote nom="Longueur d’un passage" valeur={p.longueur} min={50} max={c.longueur - p.arriere} raisonMax="il dépasserait de la zone de chargement" surChange={(longueur) => passages({ longueur })} />
            <Cote nom="Hauteur d’un passage" valeur={p.hauteur} min={20} max={c.hauteur - 100} surChange={(hauteur) => passages({ hauteur })} />
            <Cote nom="Des portes arrière au passage" valeur={p.arriere} min={0} max={c.longueur - p.longueur} raisonMax="il dépasserait de la zone de chargement" surChange={(arriere) => passages({ arriere })} />
          </>}
          <label className="case"><input type="checkbox" checked={!!c.porteLaterale} onChange={(x) => maj({ porteLaterale: x.target.checked ? SILHOUETTES[c.silhouette].porte : null })} />Porte latérale coulissante, à droite</label>
          {c.porteLaterale && <Cote nom="Largeur de la porte" valeur={c.porteLaterale} min={300} max={l.porteLaterale} raisonMax={p ? 'elle buterait sur le passage de roue' : 'elle dépasserait de la zone de chargement'} surChange={(porteLaterale) => maj({ porteLaterale })} />}
          <h4>Extérieur</h4>
          <p className="aide">Facultatif : ces cotes ne changent que l’aspect du van, pas la place pour tes meubles.</p>
          <Cote nom="Longueur hors tout" note={c.longueurHors ? undefined : deduit} valeur={e.longueurHors} min={l.longueurHors} max={9000} raisonMin="il faut la place de la cabine" surChange={(longueurHors) => maj({ longueurHors })} />
          <Cote nom="Largeur sans rétroviseurs" note={c.largeurHors ? undefined : deduit} valeur={e.largeurHors} min={l.largeurHors} max={3000} raisonMin="l’intérieur ne tiendrait plus" surChange={(largeurHors) => maj({ largeurHors })} />
          <Cote nom="Hauteur hors tout" note={c.hauteurHors ? undefined : deduit} valeur={e.hauteurHors} min={l.hauteurHors} max={4000} raisonMin="l’intérieur ne tiendrait plus" surChange={(hauteurHors) => maj({ hauteurHors })} />
          <Cote nom="Hauteur du plancher" note={c.plancher ? 'Du sol au plancher' : 'Du sol au plancher, valeur courante'} valeur={e.plancher} min={300} max={1200} surChange={(plancher) => maj({ plancher })} />
        </div>
      </div>
      <footer>
        <span className="aide pied-texte">Place pour tes meubles : {nombre(c.longueur)} × {nombre(Math.max(c.largeur, c.largeurHaut))} × {nombre(c.hauteur)} mm</span>
        <button onClick={fermer}>Annuler</button><button className="principal" onClick={() => void valider()}>{vehicule ? 'Appliquer mes cotes' : 'Créer ce van'}</button>
      </footer>
    </Fenetre>
  )
}

function VueMaquette({ c, transparente }: { c: CotesMaquette; transparente: boolean }) {
  const hote = useRef<HTMLDivElement>(null)
  const vue = useRef<Vue3D | null>(null)
  const premiere = useRef(true)
  const cotes = useDeferredValue(c)
  useEffect(() => {
    const x = (vue.current = new Vue3D(hote.current!))
    const grille = new THREE.GridHelper(12000, 24, '#b3ac9e', '#cfc9bc')
    Object.assign(grille.material, { transparent: true, opacity: 0.35 })
    x.scene.add(grille)
    premiere.current = true
    return () => { vue.current = null; x.detruire() }
  }, [])
  useEffect(() => {
    let annule = false
    const v = vehiculeDepuisCotes(cotes, 'apercu'), d = v.dimensions, ch = v.chargement
    const g = new THREE.Group()
    void modeleVehicule(v, null).then((modele) => {
      const x = vue.current
      if (annule || !x) return
      g.add(modele)
      new Carrosserie(g, v).appliquer(transparente ? 'transparente' : 'pleine')
      if (transparente) {
        const tour = [cotes.largeur, largeurA(v, ch.hauteur / 2), cotes.largeurHaut].map((l, i) => new THREE.Vector2(l / 2, (ch.hauteur * i) / 2))
        const forme = new THREE.ExtrudeGeometry(new THREE.Shape([...tour, ...tour.map((p) => new THREE.Vector2(-p.x, p.y)).reverse()]), { depth: ch.longueur, bevelEnabled: false })
        const traits = new THREE.LineSegments(new THREE.EdgesGeometry(forme, 20), new THREE.LineBasicMaterial({ color: '#c0562a' }))
        forme.dispose()
        traits.position.set(0, ch.position.y, ch.position.z - ch.longueur / 2)
        g.add(traits)
      }
      x.scene.add(g)
      x.viser(new THREE.Box3(new THREE.Vector3(-d.largeur / 2, 0, -d.longueur / 2), new THREE.Vector3(d.largeur / 2, d.hauteur, d.longueur / 2)))
      if (premiere.current) { premiere.current = false; x.regarder('perspective', new THREE.Vector3(-1.1, 0.55, 0.95)) }
      x.demander()
    })
    return () => { annule = true; vue.current?.scene.remove(g); liberer(g) }
  }, [cotes, transparente])
  return <div className="toile" ref={hote} />
}
