import { ArrowDown, ArrowUp, Bed, DoorClosed, DoorOpen, List, Pencil, Sun, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { chargerCatalogue, octetsVehicule } from '../etat/etat'
import { instancesReelles } from '../modele/adaptation'
import { auMoment, type Moment } from '../modele/comparaison'
import { lireLien } from '../modele/partage'
import { nomsPortes } from '../modele/passages'
import type { Projet, Vehicule } from '../modele/types'
import { nouvelId } from '../modele/types'
import { ecrireJson, lireJson } from '../plateforme'
import type { Porte } from '../scene/portes3d'
import { SceneAmenagement } from '../scene/SceneAmenagement'
import type { NomVue } from '../scene/Vue3D'
import { nombre } from './commun'
import { Logo } from './Logo'
import { LienMentions } from './Mentions'
import { nomVehicule } from './Vehicules'

const VUES: { v: NomVue; t: string }[] = [{ v: 'perspective', t: '3D' }, { v: 'interieur', t: 'Intérieur' }, { v: 'exterieur', t: 'Extérieur' }, { v: 'dessus', t: 'Dessus' }]
const MOMENTS: { v: Moment; t: string; icone: ReactNode }[] = [{ v: 'jour', t: 'Jour', icone: <Sun /> }, { v: 'nuit', t: 'Nuit', icone: <Bed /> }, { v: 'ouvert', t: 'Tout ouvert', icone: <DoorOpen /> }]
const accueil = () => location.pathname + location.search

/** Range une copie dans les projets du visiteur, puis ouvre l'atelier dessus. */
async function copier(p: Projet) {
  const id = nouvelId('p'), v = p.vehicule
  if (v.perso) {
    const l = await lireJson<Vehicule[]>('vehicules.json', [])
    if (!l.some((x) => x.id === v.id)) await ecrireJson('vehicules.json', [...l, v])
  }
  await ecrireJson(`projets/${id}.json`, { id, modifie: Date.now(), projet: p })
  history.replaceState({ projet: id }, '', accueil())
  location.reload()
}

/** Van partagé par lien : on en fait le tour, sans rien modifier. */
export function Visite({ texte }: { texte: string }) {
  const [projet, setProjet] = useState<Projet | null>(null)
  const [echec, setEchec] = useState<'lien' | 'reseau' | null>(null)
  useEffect(() => {
    void (async () => {
      if (!await chargerCatalogue()) { setEchec('reseau'); return }
      try { const p = await lireLien(texte); document.title = `${p.nom} - Atelier Van`; setProjet(p) } catch (e) { console.error(e); setEchec('lien') }
    })()
  }, [texte])
  if (echec) return (
    <main className="seul"><Logo />
      <h1>Cette visite ne s’ouvre pas</h1>
      <p>{echec === 'reseau' ? 'Les véhicules n’ont pas pu être chargés. Vérifie ta connexion à Internet.' : 'Le lien est peut-être incomplet : certaines messageries coupent les adresses longues. Demande à la personne de te le renvoyer.'}</p>
      {echec === 'reseau' ? <button className="principal" onClick={() => location.reload()}>Réessayer</button> : <a className="bouton" href={accueil()}>Découvrir Atelier Van</a>}
    </main>
  )
  return projet ? <Van projet={projet} /> : <div className="chargement">Ouverture de la visite…</div>
}

function Van({ projet }: { projet: Projet }) {
  const hote = useRef<HTMLDivElement>(null)
  const scene = useRef<SceneAmenagement | null>(null)
  const [vue, setVue] = useState<NomVue>('perspective')
  const [moment, setMoment] = useState<Moment>('jour')
  const [presentes, setPresentes] = useState<Porte[]>([])
  const [ouvertes, setOuvertes] = useState<Record<Porte, boolean>>({ laterale: false, arriere: false })
  const [pret, setPret] = useState(false)
  const [note, setNote] = useState('')
  const [liste, setListe] = useState(false)
  const montre = useMemo(() => auMoment(projet, moment), [projet, moment])
  const meubles = useMemo(() => instancesReelles(projet).map((i) => i.meuble), [projet])
  const v = projet.vehicule, ouvrables = projet.instances.some((i) => i.meuble.ouvertures?.length)

  useEffect(() => {
    let s: SceneAmenagement
    try { s = scene.current = new SceneAmenagement(hote.current!) } catch (e) { console.error(e); setNote('Ce navigateur n’arrive pas à afficher la 3D.'); return }
    s.avecCotes = false
    s.surPortes = setPresentes
    void (async () => {
      const octets = await octetsVehicule(v).catch(() => null)
      if (scene.current !== s) return
      if (v.fichier && !octets) setNote('Le véhicule n’a pas pu être chargé : une forme simplifiée le remplace.')
      await s.definirVehicule(v, octets)
      if (scene.current !== s) return
      s.regarder('perspective')
      setPret(true)
    })().catch((e) => { console.error(e); setNote('Ce van n’a pas pu être affiché.') })
    return () => { scene.current = null; s.detruire() }
  }, [v])
  useEffect(() => { scene.current?.synchroniser(montre, null) }, [montre])
  useEffect(() => { for (const p of ['laterale', 'arriere'] as const) scene.current?.definirPorte(p, ouvertes[p]) }, [ouvertes])
  useEffect(() => {
    if (vue !== 'interieur') return
    const f = (e: KeyboardEvent) => {
      const pas = { KeyW: [90, 0], KeyS: [-90, 0], KeyA: [0, -90], KeyD: [0, 90], ArrowUp: [90, 0], ArrowDown: [-90, 0] }[e.code]
      if (pas && !e.ctrlKey && !e.metaKey) { e.preventDefault(); scene.current?.marcher(pas[0], pas[1]) }
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [vue])

  const regarder = (x: NomVue) => {
    // De l'intérieur, des portes arrière fermées cacheraient tout.
    if (x === 'interieur') setOuvertes((o) => ({ ...o, arriere: true }))
    else if (vue === 'interieur') setOuvertes((o) => ({ ...o, arriere: false }))
    scene.current?.definirParois(x === 'exterieur' ? new Set() : null)
    setVue(x)
    scene.current?.regarder(x)
  }
  return (
    <div className="visite">
      <header>
        <a href={accueil()} title="Atelier Van" aria-label="Atelier Van"><Logo /></a>
        <div><h1>{projet.nom}</h1><p>{nomVehicule(v)}</p></div>
        <button className="principal" onClick={() => copier(projet).catch((e) => { console.error(e); setNote('La copie n’a pas pu être enregistrée dans ce navigateur.') })}><Pencil />Faire ma version</button>
      </header>
      <main className="vue">
        <div className="toile" ref={hote} />
        {!pret && !note && <p className="visite-attente">Chargement du van…</p>}
        <div className="visite-haut">
          <div className="groupe" role="group" aria-label="Point de vue">{VUES.map((x) => <button key={x.v} aria-pressed={vue === x.v} onClick={() => regarder(x.v)}>{x.t}</button>)}</div>
          {ouvrables && <div className="groupe" role="group" aria-label="Moment">{MOMENTS.map((x) => <button key={x.v} aria-pressed={moment === x.v} onClick={() => setMoment(x.v)}>{x.icone}{x.t}</button>)}</div>}
        </div>
        {note && <p role="alert" className="astuce haute visite-note">{note}</p>}
        {vue === 'interieur' && <div className="groupe visite-pas" role="group" aria-label="Marcher">
          <button aria-label="Avancer" onClick={() => scene.current?.marcher(250, 0)}><ArrowUp /></button><button aria-label="Reculer" onClick={() => scene.current?.marcher(-250, 0)}><ArrowDown /></button></div>}
        <div className="visite-bas">
          {meubles.length > 0 && <button aria-expanded={liste} onClick={() => setListe(!liste)}><List />{meubles.length} élément{meubles.length > 1 ? 's' : ''}</button>}
          {presentes.map((p) => <button key={p} aria-pressed={ouvertes[p]} onClick={() => setOuvertes({ ...ouvertes, [p]: !ouvertes[p] })}>{ouvertes[p] ? <DoorOpen /> : <DoorClosed />}{ouvertes[p] ? 'Fermer' : 'Ouvrir'} {nomsPortes(v)[p].nom}</button>)}
        </div>
        {liste && <aside className="visite-liste">
          <header><h2>Dans ce van</h2><button className="icone" aria-label="Fermer" onClick={() => setListe(false)}><X /></button></header>
          <p className="aide">Place utile : {nombre(v.chargement.longueur)} × {nombre(v.chargement.largeur)} × {nombre(v.chargement.hauteur)} mm</p>
          <ul>{meubles.map((m, k) => <li key={k}><b>{m.nom}</b><small>{m.taille.map((t) => nombre(t)).join(' × ')} mm</small></li>)}</ul>
        </aside>}
      </main>
      <footer><LienMentions /></footer>
    </div>
  )
}
