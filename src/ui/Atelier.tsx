import { Box, Copy, CopyPlus, FlipHorizontal2, Hand, Library, Move, MoveDiagonal2, PanelLeft, RectangleHorizontal, RectangleVertical, RotateCw, Ruler, Square, Trash2, Truck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  avecMateriau, detacher, enregistrerDansBibliotheque, meubleVierge, modifierAtelier, modifierPieces, ouvrirAtelier, remplacerPieces, selectionnerPieces,
  dire, tailler, useEtat, validerAtelier,
} from '../etat/etat'
import { contenance, contenanceMeuble } from '../modele/contenance'
import { poidsMeuble, poidsPiece } from '../modele/debit'
import { decaler, recadrer } from '../modele/etirer'
import { bornesTaille, modele } from '../modele/meublesPrets'
import { APPUI_PEIGNE, faceDe, glisserVers, ouvertureSimple, peigneSimple, reglerCourse, type SensOuverture } from '../modele/ouvertures'
import type { Axe, CoteBloc, Decoupe, Materiau, Meuble, Ouverture, Piece, V3 } from '../modele/types'
import { axesPlan, nouvelId } from '../modele/types'
import { redimensionnerPiece, SceneEditeur, tournerPiece, type Outil } from '../scene/SceneEditeur'
import type { NomVue } from '../scene/Vue3D'
import { taillerJusquA } from './tailler'
import { tactile } from '../scene/doigt'
import { BarreVolets } from './BarreVolets'
import { SoliditeMeuble } from './Solidite'
import { ouvrirVolet, useEtroit, useVolet } from './volet'
import { Matrix4 } from 'three'
import { calculer, Choix, Cote, cotesPermises, dansUnChamp, mm, nombre, REFUS_ETIRER, Section, Texte } from './commun'

const AXES = ['X', 'Y', 'Z']
const NOMS_AXES = ['Largeur (X)', 'Hauteur (Y)', 'Profondeur (Z)']
const COULEURS = ['#cf5a48', '#4c8f5c', '#4a76b8']
const VUES: { v: NomVue; t: string }[] = [{ v: 'perspective', t: '3D' }, { v: 'avant', t: 'Face' }, { v: 'gauche', t: 'Côté' }, { v: 'dessus', t: 'Dessus' }]
const OUTILS: { v: Outil; t: string; k: string; icone: typeof Box }[] = [
  { v: 'deplacer', t: 'Déplacer', k: 'G', icone: Move }, { v: 'tourner', t: 'Tourner', k: 'R', icone: RotateCw }, { v: 'taille', t: 'Étirer', k: 'S', icone: MoveDiagonal2 },
]

type Ajout = 'cote' | 'tablette' | 'facade' | 'barre' | 'equipement'
const AJOUTS: { v: Ajout; t: string; icone: typeof Box }[] = [
  { v: 'cote', t: 'Côté', icone: PanelLeft }, { v: 'tablette', t: 'Tablette', icone: RectangleHorizontal }, { v: 'facade', t: 'Façade, fond', icone: Square },
  { v: 'barre', t: 'Tasseau', icone: RectangleVertical }, { v: 'equipement', t: 'Équipement', icone: Box },
]

function nouvellePiece(genre: Ajout, m: Meuble, mat: Materiau[]): Piece {
  // Un meuble à peine commencé n'a pas encore de vraies dimensions : on prend alors des valeurs usuelles.
  const [L, H, P] = [600, 700, 400].map((d, a) => (m.pieces.length && m.taille[a] >= 100 ? m.taille[a] : d))
  const panneau = mat.find((x) => x.genre === 'panneau')!, barre = mat.find((x) => x.genre === 'barre') ?? panneau
  // La nouvelle pièce se place à droite de ce qui existe (une tablette, contre le dernier côté), sans rien chevaucher.
  const x = m.pieces.length ? Math.max(...m.pieces.map((p) => p.pos[0] + p.taille[0])) + (genre === 'tablette' ? 0 : 40) : 0
  const commun = { id: nouvelId('p'), rot: [0, 0, 0] as V3, fil: 'libre' as const, decoupes: [], pos: [x, 0, 0] as V3 }
  const e = panneau.epaisseur
  switch (genre) {
    case 'cote': return { ...commun, nom: 'Côté', genre: 'panneau', materiau: panneau.id, taille: [e, H, P], axe: 0 }
    case 'tablette': return { ...commun, nom: 'Tablette', genre: 'panneau', materiau: panneau.id, taille: [L, e, P], axe: 1 }
    case 'facade': return { ...commun, nom: 'Façade', genre: 'panneau', materiau: panneau.id, taille: [L, H, e], axe: 2 }
    case 'barre': return avecMateriau({ ...commun, nom: 'Tasseau', genre: 'barre', materiau: barre.id, taille: [barre.epaisseur, H, barre.largeur], axe: 1 }, barre)
    case 'equipement': return { ...commun, nom: 'Équipement', genre: 'equipement', materiau: '', taille: [300, 300, 300], axe: 1, couleur: '#6b7c80', poids: 0 }
  }
}

interface Saisie { outil: Outil; axe: Axe | null; texte: string }

export function Atelier() {
  const { projet, atelier } = useEtat()
  const { meuble, selection, instance } = atelier!
  const hote = useRef<HTMLDivElement>(null)
  const scene = useRef<SceneEditeur | null>(null)
  const [vue, setVue] = useState<NomVue>('perspective')
  const [outil, setOutil] = useState<Outil>('deplacer')
  const [cotes, setCotes] = useState(true)
  const [main, setMain] = useState(false)
  const [eclate, setEclate] = useState(0)
  const [ouverture, setOuverture] = useState(0)
  const [saisie, setSaisie] = useState<Saisie | null>(null)
  const saisieRef = useRef(saisie)
  const volet = useVolet((v) => v.volet), etroit = useEtroit()
  /** Sans Ctrl, sur un écran tactile : chaque appui ajoute une pièce au choix. */
  const [plusieurs, setPlusieurs] = useState(false)
  useEffect(() => { if (scene.current) scene.current.plusieurs = plusieurs }, [plusieurs])
  saisieRef.current = saisie

  useEffect(() => {
    let butee: string | null = null
    const s = (scene.current = new SceneEditeur(hote.current!, {
      selection: (id, ajouter) => {
        const sel = useEtat.getState().atelier?.selection ?? []
        selectionnerPieces(!id ? [] : ajouter ? (sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]) : [id])
      },
      modifier: remplacerPieces,
      redimensionner: (taille) => {
        // Un modèle part toujours de l'origine ; un meuble libre y est ramené le temps du calcul, puis remis où il était.
        const m = useEtat.getState().atelier!.meuble, r = m.modele ? { meuble: m, decalage: [0, 0, 0] as V3 } : recadrer(m), n = taillerJusquA(r.meuble, taille)
        butee = n.butee
        return { ...n, meuble: decaler(n.meuble, r.decalage) }
      },
      appliquerTaille: (n) => { modifierAtelier(() => n, []); if (butee) dire(butee) },
    }))
    s.vue.suivreForme = true
    return () => { scene.current = null; s.detruire() }
  }, [])
  useEffect(() => { if (scene.current) { scene.current.avecCotes = cotes; scene.current.synchroniser(meuble, projet.materiaux, selection) } }, [meuble, projet.materiaux, selection, cotes])
  useEffect(() => { scene.current?.definirOutil(outil) }, [outil])
  useEffect(() => { if (scene.current) scene.current.vue.deplacement.main = main }, [main])
  useEffect(() => { scene.current?.definirEclate(eclate) }, [eclate])
  const ouvrable = !!meuble.ouvertures?.length
  useEffect(() => { scene.current?.definirOuverture(ouvrable ? ouverture : 0) }, [ouverture, ouvrable])

  const ajouter = (g: Ajout) => { const p = nouvellePiece(g, meuble, projet.materiaux); modifierPieces((l) => [...l, p], [p.id]); ouvrirVolet(null) }

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (dansUnChamp(e)) return
      const a = useEtat.getState().atelier
      if (!a) return
      const k = e.key.toLowerCase()
      const s = saisieRef.current
      if (e.ctrlKey || e.metaKey) {
        if (k === 'd' && a.selection.length) { e.preventDefault(); dupliquer() }
        if (k === 'a') { e.preventDefault(); selectionnerPieces(a.meuble.pieces.map((p) => p.id)) }
        return
      }
      const choix = OUTILS.find((o) => o.k.toLowerCase() === k)
      if (choix && a.selection.length) { setOutil(choix.v); setSaisie({ outil: choix.v, axe: null, texte: '' }); return }
      if (choix?.v === 'taille' && !s) { setOutil('taille'); return }
      if (s) {
        if ('xyz'.includes(k) && k.length === 1) setSaisie({ ...s, axe: 'xyz'.indexOf(k) as Axe })
        else if (/^[\d.,+\-*/()]$/.test(e.key)) { e.preventDefault(); setSaisie({ ...s, texte: s.texte + e.key }) }
        else if (e.key === 'Backspace') setSaisie({ ...s, texte: s.texte.slice(0, -1) })
        else if (e.key === 'Escape') setSaisie(null)
        else if (e.key === 'Enter') { e.preventDefault(); appliquerSaisie(s); setSaisie(null) }
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') supprimer()
      else if (e.key === 'Escape') selectionnerPieces([])
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [])

  const regarder = (x: NomVue) => { setVue(x); scene.current?.recadrer(x) }
  const retirer = !meuble.pieces.length && projet.instances.some((i) => i.id === instance)
  const choisies = meuble.pieces.filter((p) => selection.includes(p.id))

  return (
    <main className="trois" data-volet={volet ?? undefined}>
      <aside className="panneau">
        <div className="panneau-tete">
          <h3>Ajouter une pièce</h3>
          <div className="ajouts">{AJOUTS.map((a) => <button key={a.v} onClick={() => ajouter(a.v)}><a.icone />{a.t}</button>)}</div>
        </div>
        <div className="defile">
          <Section titre={`Pièces (${meuble.pieces.length})`} action={meuble.pieces.length > 0 && <button className="lien" onClick={() => selectionnerPieces(meuble.pieces.map((p) => p.id))}>Tout choisir</button>}>
            {meuble.pieces.length ? <ul className="liste">{meuble.pieces.map((p) => (
              <li key={p.id} aria-current={selection.includes(p.id) || undefined}>
                <button onClick={(e) => selectionnerPieces(e.ctrlKey || e.shiftKey || plusieurs ? (selection.includes(p.id) ? selection.filter((x) => x !== p.id) : [...selection, p.id]) : [p.id])}>
                  <span>{p.nom}</span><small>{[...p.taille].sort((a, b) => b - a).map(mm).join(' × ')}</small>
                </button>
              </li>))}</ul>
              : <p className="aide">Commence par un côté, puis ajoute les tablettes et la façade. Les pièces se collent bord à bord quand tu les approches.</p>}
          </Section>
        </div>
      </aside>
      <div className="vue">
        <div className="toile" ref={hote} />
        <div className="outils haut">
          <div className="groupe" role="group" aria-label="Outil">{OUTILS.map((o) => <button key={o.v} aria-pressed={outil === o.v} title={`Touche ${o.k}`} onClick={() => setOutil(o.v)}><o.icone />{o.t}<kbd>{o.k}</kbd></button>)}</div>
          <div className="groupe" role="group" aria-label="Point de vue">{VUES.map((x) => <button key={x.v} aria-pressed={vue === x.v} onClick={() => regarder(x.v)}>{x.t}</button>)}<button className="main" aria-label="Déplacer la vue" aria-pressed={main} title="Déplacer la vue avec la souris. Sans ce bouton : garde Espace appuyé et bouge la souris." onClick={() => setMain(!main)}><Hand /></button></div>
          <div className="groupe"><button aria-pressed={cotes} onClick={() => setCotes(!cotes)}><Ruler />Cotes</button>
            <label className="eclate">Éclater<input type="range" min={0} max={1} step={0.05} value={eclate} onChange={(e) => setEclate(Number(e.target.value))} /></label>
            {ouvrable && <label className="eclate">Ouvrir<input type="range" min={0} max={1} step={0.02} value={ouverture} onChange={(e) => setOuverture(Number(e.target.value))} /></label>}</div>
          {main && <p className="astuce haute">Glisse pour déplacer la vue. Plus rapide : garde Espace appuyé et bouge la souris.</p>}
        </div>
        {outil === 'taille' && !saisie && !main && selection.length !== 1 && meuble.pieces.length > 1 && <p className="astuce">{!selection.length || selection.length === meuble.pieces.length ? 'Tire une poignée pour changer la taille du meuble entier. Pour une seule pièce, clique dessus.' : 'Choisis une seule pièce pour l’étirer, ou aucune pour étirer le meuble entier.'}</p>}
        {saisie && <div className="saisie" role="status">
          <b>{OUTILS.find((o) => o.v === saisie.outil)!.t}</b>
          <span>{saisie.axe === null ? 'choisis un axe : X, Y ou Z' : <>sur <i style={{ color: COULEURS[saisie.axe] }}>{AXES[saisie.axe]}</i> {saisie.outil === 'taille' ? 'à' : 'de'} <strong>{saisie.texte || '…'}</strong> {saisie.outil === 'tourner' ? '°' : 'mm'}</>}</span>
          <small>Entrée pour valider, Échap pour annuler</small>
        </div>}
        {(tactile || etroit) && <div className="battants"><button aria-pressed={plusieurs} onClick={() => setPlusieurs(!plusieurs)}><CopyPlus />Choisir plusieurs pièces</button></div>}
      </div>
      <BarreVolets gauche="Pièces" droite={choisies.length ? 'Réglages' : 'Meuble'}>
        {choisies.length > 0 && <>
          <button aria-label="Dupliquer" onClick={dupliquer}><Copy /></button>
          <button className="danger" aria-label="Supprimer" onClick={supprimer}><Trash2 /></button>
        </>}
      </BarreVolets>
      <aside className="panneau droite">
        <div className="defile">
          {choisies.length === 1 ? <InspecteurPiece key={choisies[0].id} p={choisies[0]} materiaux={projet.materiaux} />
            : choisies.length > 1 ? <><Section titre={`${choisies.length} pièces choisies`}>
              <ActionsPieces />
            </Section><OuvertureChoisie /></>
            : <InspecteurAtelier m={meuble} />}
        </div>
        <div className="pied">
          {projet.instances.find((i) => i.id === instance)?.adapte && <p className="aide">Ce meuble est adapté à la paroi. Tu le vois entier ici ; il sera recoupé à nouveau dans le véhicule.</p>}
          <button className="principal" onClick={validerAtelier}>{retirer ? <Trash2 /> : <Truck />}{retirer ? 'Retirer du véhicule' : instance ? 'Mettre à jour dans le véhicule' : 'Placer dans le véhicule'}</button>
          <button onClick={() => void enregistrerDansBibliotheque()}><Library />Enregistrer dans ma bibliothèque</button>
        </div>
      </aside>
    </main>
  )
}

const selectionActuelle = () => {
  const a = useEtat.getState().atelier!
  return a.meuble.pieces.filter((p) => a.selection.includes(p.id))
}

function dupliquer() {
  const copies = selectionActuelle().map((p): Piece => ({ ...structuredClone(p), id: nouvelId('p'), pos: [p.pos[0] + (p.axe === 0 ? 100 : 0), p.pos[1] + (p.axe === 1 ? 100 : 0), p.pos[2] + (p.axe === 2 ? 100 : 0)] }))
  modifierPieces((l) => [...l, ...copies], copies.map((c) => c.id))
}

/** Copie symétrique par rapport au milieu du meuble, dans la largeur. */
function miroir() {
  const { meuble: m } = useEtat.getState().atelier!
  const g = Math.min(...m.pieces.map((p) => p.pos[0])), d = Math.max(...m.pieces.map((p) => p.pos[0] + p.taille[0]))
  const copies = selectionActuelle().map((p): Piece => {
    const [u] = axesPlan(p.axe)
    return {
      ...structuredClone(p), id: nouvelId('p'), nom: p.nom.replace(/gauche|droite?/, (x) => (x === 'gauche' ? 'droit' : 'gauche')),
      pos: [g + d - p.pos[0] - p.taille[0], p.pos[1], p.pos[2]], rot: [p.rot[0], 0 - p.rot[1], 0 - p.rot[2]],
      decoupes: u === 0 ? p.decoupes.map((o) => ({ ...o, id: nouvelId('d'), u: p.taille[0] - o.u - (o.forme === 'rect' ? o.l : 0) })) : p.decoupes,
    }
  })
  modifierPieces((l) => [...l, ...copies], copies.map((c) => c.id))
}

function supprimer() {
  const ids = selectionActuelle().map((p) => p.id)
  if (ids.length) modifierPieces((l) => l.filter((p) => !ids.includes(p.id)), [])
}

function appliquerSaisie(s: Saisie) {
  const v = calculer(s.texte)
  if (s.axe === null || v === null) return
  const a = s.axe
  remplacerPieces(selectionActuelle().map((p) => {
    if (s.outil === 'deplacer') { const pos: V3 = [...p.pos]; pos[a] += v; return { ...p, pos } }
    if (s.outil === 'taille') return etirable(p, a) && v >= 1 ? redimensionnerPiece(p, a, v) : p
    const r = (v * Math.PI) / 180
    const c = p.pos.map((x, k) => x + p.taille[k] / 2) as V3
    const rot = a === 0 ? new Matrix4().makeRotationX(r) : a === 1 ? new Matrix4().makeRotationY(r) : new Matrix4().makeRotationZ(r)
    return tournerPiece(p, new Matrix4().makeTranslation(...c).multiply(rot).multiply(new Matrix4().makeTranslation(-c[0], -c[1], -c[2])))
  }))
}

/** L'épaisseur d'un panneau et la section d'une barre viennent du matériau. */
const etirable = (p: Piece, a: number) => p.genre === 'equipement' || (p.genre === 'panneau' ? a !== p.axe : a === p.axe)

const SENS: { v: SensOuverture; t: string }[] = [
  { v: 'gauche', t: 'Porte, charnière à gauche' }, { v: 'droite', t: 'Porte, charnière à droite' }, { v: 'haut', t: 'S’ouvre vers le haut' },
  { v: 'bas', t: 'S’ouvre vers le bas' }, { v: 'tiroir', t: 'Glisse vers l’avant, comme un tiroir' }, { v: 'tiroirgauche', t: 'Glisse vers la gauche' },
  { v: 'tiroirdroite', t: 'Glisse vers la droite' }, { v: 'tiroirarriere', t: 'Glisse vers l’arrière' },
]
const VERS: { v: CoteBloc; t: string }[] = [{ v: 'avant', t: 'L’avant' }, { v: 'arriere', t: 'L’arrière' }, { v: 'gauche', t: 'La gauche' }, { v: 'droite', t: 'La droite' }]

/** Rend mobiles les pièces choisies : elles s'ouvriront ensemble. */
function OuvertureChoisie() {
  const { meuble: m, selection } = useEtat().atelier!
  const o = m.ouvertures?.find((x) => x.etapes.some((e) => e.pieces.some((id) => selection.includes(id))))
  const retirer = (x: Meuble) => x.ouvertures?.filter((y) => y.id !== o?.id) ?? []
  const libre = (x: Meuble) => detacher(x)
  const e = o?.etapes.length === 1 ? o.etapes[0] : undefined, peigne = o?.genre === 'lit'
  const changer = (f: (y: Ouverture) => Ouverture) => modifierAtelier((x) => ({ ...libre(x), ouvertures: x.ouvertures!.map((y) => (y.id === o!.id ? f(y) : y)) }))
  // Une latte qui sort trop loin ne repose plus sur rien.
  const lattes = e && peigne ? m.pieces.filter((p) => e.pieces.includes(p.id) && p.taille[e.axe] > 1.5 * p.taille[2 - e.axe] && p.taille[e.axe] > p.taille[1]) : []
  const max = lattes.length ? Math.floor(Math.min(...lattes.map((p) => p.taille[e!.axe])) - APPUI_PEIGNE) : 3000
  return <Section titre="Ouverture">
    {o ? <>
      <Texte nom="S’ouvre avec" valeur={o.nom} surChange={(nom) => modifierAtelier((x) => ({ ...libre(x), ouvertures: x.ouvertures!.map((y) => (y.id === o.id ? { ...y, nom } : y)) }))} />
      {e?.type === 'glisser' && e.axe !== 1 && <Choix nom="Glisse vers" valeur={faceDe(m, o)} options={peigne ? VERS.filter((v) => (v.v === 'avant' || v.v === 'arriere') === (e.axe === 2)) : VERS} surChange={(v) => changer((y) => glisserVers(y, v))} />}
      {e?.type === 'glisser' && <Cote nom="Distance" valeur={Math.abs(e.valeur)} min={10} max={max} raisonMax={peigne ? `les lattes doivent garder ${APPUI_PEIGNE} mm d’appui` : undefined} surChange={(v) => changer((y) => reglerCourse(y, v))} />}
      {e?.type === 'tourner' && <Cote nom="Angle" valeur={Math.abs(e.valeur)} unite="°" pas={5} min={5} max={180} surChange={(v) => changer((y) => reglerCourse(y, v))} />}
      <div className="actions">
        <button onClick={() => selectionnerPieces([...new Set(o.etapes.flatMap((e) => e.pieces))])}>Choisir toutes ses pièces</button>
        <button onClick={() => modifierAtelier((x) => ({ ...libre(x), ouvertures: retirer(x) }))}>Ne plus l’ouvrir</button>
      </div>
    </> : <>
      <Choix nom="Ces pièces" valeur="" options={[{ v: '', t: 'Restent fixes' }, ...SENS, { v: 'peigne', t: 'Lit peigne, une latte sur deux coulisse' }]} surChange={(sens) => {
        if (!sens) return
        const pieces = selectionActuelle()
        const u = sens === 'peigne' ? peigneSimple(pieces) : ouvertureSimple(pieces, sens as SensOuverture, pieces.length === 1 ? pieces[0].nom : undefined)
        if (typeof u === 'string') return dire(u, true)
        modifierAtelier((x) => ({ ...libre(x), ouvertures: [...(x.ouvertures ?? []), u] }))
      }} />
      <p className="aide">Pour un tiroir, choisis d’abord toutes ses pièces {tactile ? 'avec « Choisir plusieurs pièces »' : 'avec Ctrl'}. Pour un lit peigne, choisis toutes les lattes, plus la traverse et les pieds qui doivent sortir avec elles. Le curseur « Ouvrir » en haut montre le résultat.</p>
    </>}
  </Section>
}

function ActionsPieces() {
  return <div className="actions">
    <button onClick={dupliquer}><Copy />Dupliquer</button>
    <button onClick={miroir}><FlipHorizontal2 />Copie en miroir</button>
    <button className="danger" onClick={supprimer}><Trash2 />Supprimer</button>
  </div>
}

function InspecteurAtelier({ m }: { m: Meuble }) {
  const { projet } = useEtat()
  const net = recadrer(m).meuble
  const mod = modele(m.modele)
  const limites = mod && bornesTaille(mod, m, projet.materiaux)
  const maj = (q: Meuble['quincaillerie']) => modifierAtelier((x) => ({ ...x, quincaillerie: q }))
  return (
    <>
      <Section titre="Meuble" action={<button className="lien" onClick={() => ouvrirAtelier(meubleVierge())}>Nouveau</button>}>
        <Texte nom="Nom" valeur={m.nom} surChange={(nom) => modifierAtelier((x) => ({ ...x, nom }))} />
      </Section>
      {m.pieces.length > 0 && <Section titre="Dimensions hors tout">
        {NOMS_AXES.map((n, a) => <Cote key={n} nom={n} couleur={COULEURS[a]} valeur={net.taille[a]} {...cotesPermises(limites, a)}
          surChange={(v) => {
            const y = m.modele ? m : net
            const t: V3 = [...y.taille]
            t[a] = v
            const n = tailler(y, t)
            if (n.taille[a] === y.taille[a]) return REFUS_ETIRER
            modifierAtelier(() => n, [])
          }} />)}
        {contenanceMeuble(m) !== null && <p className="total"><span>Contenance estimée</span><b>{mm(contenanceMeuble(m)!)} L</b></p>}
        <p className="aide">Les panneaux s’allongent, les épaisseurs et les assemblages restent en place.</p>
        <p className="total"><span>Poids estimé</span><b>{nombre(poidsMeuble(m, projet.materiaux), 1)} kg</b></p>
      </Section>}
      <SoliditeMeuble m={m} materiaux={projet.materiaux} />
      <Section titre="Quincaillerie">
        {m.quincaillerie.map((q, k) => <div className="quinc" key={k}>
          <Texte cache nom="Article" valeur={q.nom} surChange={(nom) => maj(m.quincaillerie.map((x, i) => (i === k ? { ...x, nom } : x)))} />
          <Cote nom="" valeur={q.quantite} unite="" pas={1} min={0} surChange={(v) => maj(v ? m.quincaillerie.map((x, i) => (i === k ? { ...x, quantite: Math.round(v) } : x)) : m.quincaillerie.filter((_, i) => i !== k))} />
        </div>)}
        <button className="lien" onClick={() => maj([...m.quincaillerie, { nom: 'Vis 4 × 40 mm', quantite: 10 }])}>Ajouter un article</button>
      </Section>
    </>
  )
}

function InspecteurPiece({ p, materiaux }: { p: Piece; materiaux: Materiau[] }) {
  const maj = (c: Partial<Piece>) => remplacerPieces([{ ...p, ...c }])
  const [u, v] = axesPlan(p.axe)
  const majDecoupe = (id: string, c: Partial<Decoupe>) => maj({ decoupes: p.decoupes.map((d) => (d.id === id ? { ...d, ...c } : d)) })
  const possibles = materiaux.filter((m) => m.genre === (p.genre === 'barre' ? 'barre' : 'panneau'))
  const n = ['droite', 'haut', 'avant']
  return (
    <>
      <Section titre="Pièce" action={<button className="lien" onClick={() => selectionnerPieces([])}>Fermer</button>}>
        <Texte nom="Nom" valeur={p.nom} surChange={(nom) => maj({ nom })} />
        {p.genre !== 'equipement' && <Choix nom="Matériau" valeur={p.materiau} options={possibles.map((m) => ({ v: m.id, t: m.nom }))}
          surChange={(id) => remplacerPieces([avecMateriau(p, materiaux.find((m) => m.id === id)!)])} />}
      </Section>
      <OuvertureChoisie />
      <Section titre="Dimensions">
        {NOMS_AXES.map((nom, a) => <Cote key={nom} nom={nom} couleur={COULEURS[a]} valeur={p.taille[a]} min={5} max={5000} inactif={!etirable(p, a)}
          surChange={(x) => remplacerPieces([redimensionnerPiece(p, a as Axe, x)])} />)}
        {p.genre === 'equipement' && <Cote nom="Poids" valeur={p.poids ?? 0} unite="kg" pas={1} min={0} surChange={(poids) => maj({ poids })} />}
        {contenance(p) !== null && <p className="total"><span>Contenance estimée</span><b>{mm(contenance(p)!)} L</b></p>}
        {p.genre !== 'equipement' && <p className="aide">L’épaisseur vient du matériau. Poids : {nombre(poidsPiece(p, materiaux), 2)} kg.</p>}
      </Section>
      <Section titre="Position">
        {NOMS_AXES.map((nom, a) => <Cote key={nom} nom={nom} couleur={COULEURS[a]} valeur={p.pos[a]} surChange={(x) => { const pos: V3 = [...p.pos]; pos[a] = x; maj({ pos }) }} />)}
      </Section>
      <Section titre="Rotation">
        {AXES.map((nom, a) => <Cote key={nom} nom={`Autour de ${nom}`} couleur={COULEURS[a]} unite="°" pas={5} valeur={p.rot[a]} surChange={(x) => { const rot: V3 = [...p.rot]; rot[a] = x; maj({ rot }) }} />)}
      </Section>
      {p.genre === 'panneau' && <>
        <Section titre="Sens du fil">
          <Choix nom="Veinage" valeur={p.fil} options={[{ v: 'libre', t: 'Libre, pour perdre moins de bois' }, { v: 'u', t: `Dans les ${mm(p.taille[u])} mm` }, { v: 'v', t: `Dans les ${mm(p.taille[v])} mm` }]} surChange={(fil) => maj({ fil })} />
        </Section>
        <Section titre="Découpes et trous">
          {p.decoupes.map((d) => <div className="decoupe" key={d.id}>
            <div className="ligne"><b>{d.forme === 'rond' ? 'Trou rond' : 'Découpe rectangulaire'}</b><button className="lien" onClick={() => maj({ decoupes: p.decoupes.filter((x) => x.id !== d.id) })}>Retirer</button></div>
            {d.forme === 'rond' ? <Cote nom="Diamètre" valeur={d.l} min={2} surChange={(l) => majDecoupe(d.id, { l, h: l })} /> : <>
              <Cote nom={`Taille sur ${AXES[u]}`} valeur={d.l} min={2} surChange={(l) => majDecoupe(d.id, { l })} />
              <Cote nom={`Taille sur ${AXES[v]}`} valeur={d.h} min={2} surChange={(h) => majDecoupe(d.id, { h })} /></>}
            <Cote nom={`Départ sur ${AXES[u]} (vers ${n[u]})`} valeur={d.u} surChange={(x) => majDecoupe(d.id, { u: x })} />
            <Cote nom={`Départ sur ${AXES[v]} (vers ${n[v]})`} valeur={d.v} surChange={(x) => majDecoupe(d.id, { v: x })} />
          </div>)}
          <div className="grille2">
            <button onClick={() => maj({ decoupes: [...p.decoupes, { id: nouvelId('d'), forme: 'rect', u: Math.round(p.taille[u] / 4), v: Math.round(p.taille[v] / 4), l: Math.round(p.taille[u] / 2), h: Math.round(p.taille[v] / 2) }] })}>Rectangle</button>
            <button onClick={() => { const l = Math.round(Math.min(60, p.taille[u] / 2, p.taille[v] / 2)); maj({ decoupes: [...p.decoupes, { id: nouvelId('d'), forme: 'rond', u: Math.round(p.taille[u] / 2), v: Math.round(p.taille[v] / 2), l, h: l }] }) }}>Rond</button>
          </div>
        </Section>
      </>}
      <ActionsPieces />
    </>
  )
}
