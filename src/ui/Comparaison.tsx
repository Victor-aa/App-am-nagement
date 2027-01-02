import '../comparaison.css'
import { ArrowLeft, Bed, DoorOpen, Sun } from 'lucide-react'
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { dire, octetsVehicule, ouvrirProjet, projetOuvert, useEtat, type ProjetRange } from '../etat/etat'
import { auMoment, couchages, meublesPropres, PASSAGE_MIN, placeAuSol, poidsAmenagement, reserves, type Moment, type PlaceAuSol } from '../modele/comparaison'
import { bilanEauGaz, texteJours, type NomReserve } from '../modele/eauGaz'
import { bilanElectrique } from '../modele/electricite'
import { bilanPoids } from '../modele/poids'
import { bilanRangement } from '../modele/rangement'
import { aRegler } from '../modele/verification'
import type { Projet, Vehicule } from '../modele/types'
import { SceneAmenagement } from '../scene/SceneAmenagement'
import type { NomVue } from '../scene/Vue3D'
import { dansUnChamp, nombre } from './commun'
import { Marche } from './Marche'
import { tactile } from '../scene/doigt'
import { jours } from './Electricite'
import { usePlans } from './plans'
import { nomVehicule } from './Vehicules'

const VUES: { v: NomVue; t: string }[] = [{ v: 'perspective', t: '3D' }, { v: 'interieur', t: 'Intérieur' }, { v: 'dessus', t: 'Dessus' }, { v: 'gauche', t: 'Gauche' }, { v: 'droite', t: 'Droite' }, { v: 'arriere', t: 'Arrière' }]
const MOMENTS: { v: Moment; t: string; aide: string; icone: ReactNode }[] = [
  { v: 'jour', t: 'Jour', aide: 'Lits repliés, meubles fermés', icone: <Sun /> },
  { v: 'nuit', t: 'Nuit', aide: 'Lits dépliés', icone: <Bed /> },
  { v: 'ouvert', t: 'Tout ouvert', aide: 'Portes, tiroirs et lits ouverts', icone: <DoorOpen /> },
]

/** Le dernier projet modifié, avec une autre version du même van s'il y en a une. */
export function paireProposee(projets: ProjetRange[]): [string, string] | null {
  const [a, ...autres] = projets
  const b = autres.find((p) => p.projet.vehicule.id === a.projet.vehicule.id) ?? autres[0]
  return b ? [a.id, b.id] : null
}

type Paire<T> = [T, T]

export function Comparaison({ retour }: { retour: () => void }) {
  const { projets, masses } = useEtat()
  const [ids, setIds] = useState(() => paireProposee(projets)!)
  const [moment, setMoment] = useState<Moment>('jour')
  const [vue, setVue] = useState<NomVue>('perspective')
  const lus = ids.map((id) => projets.find((p) => p.id === id)?.projet) as Paire<Projet | undefined>
  // Un projet supprimé pendant la comparaison laisse sa place à un autre.
  const manque = !lus[0] || !lus[1]
  useEffect(() => { if (manque) { const p = paireProposee(projets); if (p) setIds(p) } }, [manque, projets])
  // Des copies à jour, jamais enregistrées : les projets rangés restent tels quels.
  const a = useMemo(() => lus[0] && projetOuvert(lus[0]), [lus[0], masses])
  const b = useMemo(() => lus[1] && projetOuvert(lus[1]), [lus[1], masses])
  if (!a || !b) return null

  const choisir = (cote: 0 | 1, id: string) => setIds((l) => (l[1 - cote] === id ? [l[1], l[0]] : cote ? [l[0], id] : [id, l[1]]))
  const ouvrir = (id: string) => void ouvrirProjet(id).catch((e) => { console.error(e); dire('Ce projet n’a pas pu être ouvert.', true) })
  return (
    <main className="comparaison">
      <header>
        <button className="icone" aria-label="Retour aux projets" title="Retour aux projets" onClick={retour}><ArrowLeft /></button>
        <h1>Comparer</h1>
        <div className="groupe" role="group" aria-label="Point de vue">{VUES.map((x) => <button key={x.v} aria-pressed={vue === x.v} onClick={() => setVue(x.v)}>{x.t}</button>)}</div>
        <div className="groupe" role="group" aria-label="Moment">{MOMENTS.map((x) => <button key={x.v} title={x.aide} aria-pressed={moment === x.v} onClick={() => setMoment(x.v)}>{x.icone}{x.t}</button>)}</div>
      </header>
      <div className="comparaison-noms">
        {([a, b] as const).map((p, k) => <div key={k}>
          <label><span className="invisible">{k ? 'Projet de droite' : 'Projet de gauche'}</span>
            <select value={ids[k]} onChange={(e) => choisir(k as 0 | 1, e.target.value)}>{projets.map((x) => <option key={x.id} value={x.id}>{x.projet.nom}</option>)}</select></label>
          <span>{nomVehicule(p.vehicule)}</span>
          <button onClick={() => ouvrir(ids[k])}>Ouvrir</button>
        </div>)}
      </div>
      <Vues projets={[a, b]} moment={moment} vue={vue} />
      <Tableau a={a} b={b} />
    </main>
  )
}

/** Deux scènes en lecture seule : tourner l'une fait tourner l'autre. */
function Vues({ projets: [a, b], moment, vue }: { projets: Paire<Projet>; moment: Moment; vue: NomVue }) {
  const hotes = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)]
  const scenes = useRef<Paire<SceneAmenagement> | null>(null)
  const charges = useRef<Paire<Vehicule | null>>([null, null])
  const enVue = useRef(vue)
  const [pret, setPret] = useState(false)
  const montres = useMemo(() => [auMoment(a, moment), auMoment(b, moment)] as const, [a, b, moment])

  /** Le plus grand des deux vans fixe le cadrage : l'échelle reste la même des deux côtés. */
  const regarder = () => {
    const s = scenes.current
    if (!s || !charges.current[0] || !charges.current[1]) return
    const [x, y] = charges.current.map((v) => v!.chargement.longueur * v!.chargement.hauteur)
    s[y > x ? 1 : 0].regarder(enVue.current)
    // Fermées, les portes arrière cacheraient tout à l'intérieur.
    for (const x of s) x.definirPorte('arriere', enVue.current === 'interieur')
  }

  useEffect(() => {
    const s = (scenes.current = hotes.map((h) => new SceneAmenagement(h.current!)) as Paire<SceneAmenagement>)
    charges.current = [null, null]
    let copie = false
    s.forEach((x, k) => x.vue.orbite.addEventListener('change', () => {
      if (copie) return
      copie = true
      try { s[1 - k].suivre(x) } finally { copie = false }
    }))
    return () => { scenes.current = null; s.forEach((x) => x.detruire()) }
  }, [])

  useEffect(() => { montres.forEach((p, k) => scenes.current?.[k].synchroniser(p, null)) }, [montres])

  useEffect(() => {
    let annule = false
    setPret(false)
    void Promise.all([a.vehicule, b.vehicule].map(async (v, k) => {
      const s = scenes.current![k]
      if (charges.current[k] === v) return
      const octets = await octetsVehicule(v).catch(() => null)
      if (annule) return
      if ((v.fichier || v.perso) && !v.maquette && !octets) dire('Le modèle 3D d’un des vans n’a pas pu être lu : une forme simplifiée le remplace.', true)
      await s.definirVehicule(v, octets)
      if (!annule) charges.current[k] = v
    })).then(() => { if (!annule) { regarder(); setPret(true) } }, (e) => { console.error(e); if (!annule) { dire('Un des vans n’a pas pu être affiché.', true); setPret(true) } })
    return () => { annule = true }
  }, [a.vehicule, b.vehicule])

  useEffect(() => { enVue.current = vue; regarder() }, [vue])

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const pas = { KeyW: [90, 0], KeyS: [-90, 0], KeyA: [0, -90], KeyD: [0, 90] }[e.code]
      if (pas && enVue.current === 'interieur' && !e.ctrlKey && !dansUnChamp(e)) scenes.current?.[0].marcher(pas[0], pas[1])
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [])

  return (
    <div className="comparaison-vues">
      {[a, b].map((p, k) => <div className="vue" key={k}>
        <div className="toile" ref={hotes[k]} role="img" aria-label={`Vue 3D de ${p.nom}`} />
        {!pret && <p className="comparaison-attente">Chargement du van…</p>}
      </div>)}
      {vue === 'interieur' && pret && (tactile ? <Marche marcher={(pas) => scenes.current?.[0].marcher(pas, 0)} /> : <p className="astuce">Glisse pour regarder autour de toi. Avance avec la molette ou Z Q S D.</p>)}
    </div>
  )
}

const euros = (n: number) => `${nombre(Math.round(n) || 0)} €`
const kg = (n: number) => `${nombre(Math.round(n) || 0)} kg`
const litres = (n: number) => `${nombre(n)} L`
const m2 = (n: number) => `${nombre(n, 2)} m²`
const pourcent = (n: number) => `${Math.round(n * 100)} %`
const espace = (p: PlaceAuSol) => (p.espace ? `${nombre(p.espace.longueur)} × ${nombre(p.espace.largeur)} mm` : `Moins de ${PASSAGE_MIN / 10} cm de large`)

interface Ligne {
  nom: string
  aide?: string
  valeurs: Paire<ReactNode>
  /** Nombres à comparer, et ce qui avantage un projet. Sans eux, aucun écart n'est affiché. */
  mesure?: { n: Paire<number>; mieux: 'moins' | 'plus'; ecrire: (n: number) => string; /** Arrondi de l'affichage. */ pas: number }
  fort?: boolean
}

function Tableau({ a, b }: { a: Projet; b: Projet }) {
  const pa = usePlans(a), pb = usePlans(b)
  const fixes = useMemo(() => [a, b].map((p) => {
    const poids = bilanPoids(p)
    return { poids, elec: bilanElectrique(p), eauGaz: bilanEauGaz(p), rangement: bilanRangement(p).total, amenagement: poidsAmenagement(poids), jour: placeAuSol(auMoment(p, 'jour')), nuit: placeAuSol(auMoment(p, 'nuit')), lits: couchages(p),
      alertes: aRegler(p).map((x) => x.texte) }
  }), [a, b])
  const propres = useMemo<Paire<string[]>>(() => [meublesPropres(a, b), meublesPropres(b, a)], [a, b])
  const ca = pa.courses, cb = pb.courses
  const notes = useMemo(() => reserves(a, b, ca && cb ? [ca, cb] : undefined), [a, b, ca, cb])
  const [x, y] = fixes
  const deux = <T,>(f: (d: (typeof fixes)[number]) => T): Paire<T> => [f(x), f(y)]
  const liste = (l: string[], vide: string) => (l.length ? <ul>{l.map((t, k) => <li key={k}>{t}</li>)}</ul> : vide)

  const attente = (p: typeof pa) => (p.echec ? 'Calcul impossible' : 'Calcul…')
  const rayons = [...new Set([ca, cb].flatMap((c) => c?.rayons.map((r) => r.nom) ?? []))]
  const total: Ligne = { nom: 'À acheter, au total', fort: true,
      valeurs: [ca ? <>{euros(ca.total)}{ca.sansPrix > 0 && <small>sans compter {ca.sansPrix} article{ca.sansPrix > 1 && 's'} sans prix</small>}</> : attente(pa), cb ? <>{euros(cb.total)}{cb.sansPrix > 0 && <small>sans compter {cb.sansPrix} article{cb.sansPrix > 1 && 's'} sans prix</small>}</> : attente(pb)],
      mesure: ca && cb ? { n: [ca.total, cb.total], mieux: 'moins', ecrire: euros, pas: 1 } : undefined }
  const prix: Ligne[] = ca && cb ? rayons.map((nom): Ligne => ({ nom, valeurs: [ca, cb].map((c) => euros(c.rayons.find((r) => r.nom === nom)?.total ?? 0)) as Paire<string> })) : []
  const reste = deux((d) => d.poids.reste)
  const masse: Ligne = { nom: 'Poids de l’aménagement', aide: 'Meubles et équipements, vides', fort: true, valeurs: deux((d) => kg(d.amenagement)), mesure: { n: deux((d) => d.amenagement), mieux: 'moins', ecrire: kg, pas: 1 } }
  const poids: Ligne[] = [
    { nom: 'Charge encore possible', aide: 'Une fois comptés l’eau, les personnes et les bagages',
      valeurs: deux((d) => (d.poids.reste === null ? 'Carte grise à saisir' : <>{d.poids.reste < 0 ? `Dépassée de ${kg(-d.poids.reste)}` : kg(d.poids.reste)}{(d.poids.masses.ptacEstime || d.poids.masses.videEstime) && <small>estimée sans ta carte grise</small>}</>)),
      mesure: reste[0] !== null && reste[1] !== null ? { n: [reste[0], reste[1]], mieux: 'plus', ecrire: kg, pas: 1 } : undefined },
    { nom: 'Avant, arrière', valeurs: deux(({ poids: { essieux: e } }) => (e ? `${pourcent(e.avant / (e.avant + e.arriere))}, ${pourcent(e.arriere / (e.avant + e.arriere))}` : 'Inconnu')) },
    { nom: 'Gauche, droite', valeurs: deux(({ poids: { ecart } }) => (Math.abs(ecart) < 1 ? 'Équilibré' : `+${kg(Math.abs(ecart))} à ${ecart > 0 ? 'gauche' : 'droite'}`)) },
  ]
  const lignePlace = (nom: string, m: 'jour' | 'nuit', fort?: boolean): Ligne => ({
    nom, fort, valeurs: deux((d) => `${m2(d[m].libre)} sur ${m2(d[m].total)}`), mesure: { n: deux((d) => d[m].libre), mieux: 'plus', ecrire: m2, pas: 0.01 },
  })
  const couchage: Ligne = { nom: 'Couchage, lit déplié', fort: true, valeurs: deux((d) => (d.lits.length ? <ul>{d.lits.map((l, k) => <li key={k}>{nombre(l.longueur)} × {nombre(l.largeur)} mm<small>dans la {l.enLongueur ? 'longueur' : 'largeur'} du van</small></li>)}</ul> : 'Aucun lit')) }
  const place: Ligne[] = [
    { nom: 'Plus grand espace le jour', valeurs: deux((d) => espace(d.jour)) },
    { nom: 'Volume de rangement', aide: 'Tiroirs, placards, coffres et soutes', valeurs: deux((d) => litres(d.rangement)), mesure: { n: deux((d) => d.rangement), mieux: 'plus', ecrire: litres, pas: 1 } },
    lignePlace('Plancher libre la nuit', 'nuit'),
    { nom: 'Plus grand espace la nuit', valeurs: deux((d) => espace(d.nuit)) },
  ]
  const autonomie = (f: (e: ReturnType<typeof bilanElectrique>) => string) => deux(({ elec: e }) => (!e.batterie.ah ? 'Pas de batterie' : e.conso ? f(e) : 'Aucun appareil'))
  const electricite: Ligne[] = x.elec.batterie.ah || y.elec.batterie.ah || x.elec.conso || y.elec.conso ? [
    { nom: 'Consommation par jour', valeurs: deux((d) => `${nombre(Math.round(d.elec.conso) || 0)} Wh`) },
    { nom: 'Autonomie sur la batterie', valeurs: autonomie((e) => jours(e.sansRecharge)) },
    { nom: 'Autonomie avec soleil et route', valeurs: autonomie((e) => (e.soleil + e.route > 0 ? jours(e.avecRecharge) : 'Aucune recharge')) },
  ] : []
  const tenue = (nom: string, k: NomReserve, unite: (n: number) => string): Ligne[] => (x.eauGaz.reserves[k].nombre || y.eauGaz.reserves[k].nombre ? [{
    nom, valeurs: deux(({ eauGaz: { reserves: { [k]: r } } }) => (!r.nombre ? 'Aucune réserve' : r.jours === Infinity ? unite(r.quantite) : `${texteJours(r.jours)}, pour ${unite(r.quantite)}`)),
  }] : [])
  const eauGaz = [...tenue('Eau propre', 'propre', (n) => `${nombre(n)} L`), ...tenue('Eaux usées', 'usee', (n) => `${nombre(n)} L`), ...tenue('Gaz', 'gaz', (n) => `${nombre(n / 1000, 2)} kg`)]
  const meubles: Ligne[] = [
    { nom: 'Seulement dans ce projet', valeurs: [liste(propres[0], 'Rien de particulier'), liste(propres[1], 'Rien de particulier')] },
    { nom: 'À vérifier', valeurs: deux((d) => (d.alertes.length ? <details><summary>{d.alertes.length} point{d.alertes.length > 1 && 's'} à vérifier</summary>{liste(d.alertes, '')}</details> : 'Rien à signaler')) },
  ]
  const groupes: [string, Ligne[]][] = [['En bref', [total, masse, lignePlace('Plancher libre le jour', 'jour', true), couchage]], ['Meubles', meubles], ['Place', place], ['Poids', poids], ['Électricité', electricite], ['Eau et gaz', eauGaz], ['Prix par rayon', prix]]
  return (
    <div className="comparaison-chiffres">
      {notes.length > 0 && <ul className="alertes">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      <table>
        <colgroup><col /><col className="critere" /><col /></colgroup>
        <thead className="invisible"><tr><th>{a.nom}</th><th>Critère</th><th>{b.nom}</th></tr></thead>
        <tbody>
          {groupes.filter(([, l]) => l.length).map(([titre, lignes]) => <Fragment key={titre}>
            <tr className="titre"><th colSpan={3} scope="rowgroup">{titre}</th></tr>
            {lignes.map((l) => <Rangee key={l.nom} l={l} />)}
          </Fragment>)}
        </tbody>
      </table>
      <p className="aide">Prix indicatifs, poids calculés et place mesurée sur la maquette : des estimations, à égalité pour les deux projets. Le plancher libre est vu de dessus : les placards accrochés en hauteur ne sont pas comptés.</p>
    </div>
  )
}

function Rangee({ l }: { l: Ligne }) {
  // Écart entre les valeurs telles qu'elles s'affichent, pour que la soustraction tombe juste.
  const m = l.mesure, arrondi = (n: number) => Math.round(n / m!.pas) * m!.pas, ecart = m ? arrondi(m.n[0]) - arrondi(m.n[1]) : 0
  const gagnant = m && Math.abs(ecart) > m.pas / 2 ? (ecart > 0 === (m.mieux === 'plus') ? 0 : 1) : null
  const cellule = (k: 0 | 1) => <td>{l.valeurs[k]}{gagnant === k && <em className="avantage">{m!.ecrire(Math.abs(ecart))} de {m!.mieux}</em>}</td>
  return <tr className={l.fort ? 'fort' : undefined}>{cellule(0)}<th scope="row">{l.nom}{l.aide && <small>{l.aide}</small>}</th>{cellule(1)}</tr>
}
