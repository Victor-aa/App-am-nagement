import { useEffect, useMemo, useRef, useState } from 'react'
import {
  changerInstance, dire, dupliquerInstance, meubleVierge, octetsVehicule, ouvrirAtelier, poserMeuble, reconstruire,
  supprimerDeBibliotheque, supprimerInstance, tailler, tournerInstance, useEtat,
} from '../etat/etat'
import { controler } from '../modele/controles'
import { poidsMeuble } from '../modele/debit'
import { construireMeuble, MODELES, modele } from '../modele/meublesPrets'
import type { ChoixMateriaux, Instance, Meuble, V3 } from '../modele/types'
import { vignette } from '../scene/pieces3d'
import { SceneAmenagement } from '../scene/SceneAmenagement'
import type { Porte } from '../scene/portes3d'
import { PAROIS, type ModeCarrosserie, type Paroi } from '../scene/vehicule3d'
import type { NomVue } from '../scene/Vue3D'
import { Choix, Cote, dansUnChamp, nombre, Section, Texte } from './commun'
import { Vehicules } from './Vehicules'

const VUES: { v: NomVue; t: string }[] = [
  { v: 'perspective', t: '3D' }, { v: 'interieur', t: 'Intérieur' }, { v: 'dessus', t: 'Dessus' }, { v: 'gauche', t: 'Gauche' }, { v: 'droite', t: 'Droite' }, { v: 'arriere', t: 'Arrière' },
]
const MODES: { v: ModeCarrosserie; t: string }[] = [
  { v: 'pleine', t: 'Pleine' }, { v: 'transparente', t: 'Transparente' }, { v: 'masquee', t: 'Aménagement seul' },
]
const NOMS_PAROIS: Record<Paroi, string> = { toit: 'Toit', gauche: 'Gauche', droite: 'Droite', arriere: 'Arrière' }
const PORTES: { v: Porte; t: string }[] = [{ v: 'laterale', t: 'Latérale' }, { v: 'arriere', t: 'Arrière' }]

export function Amenagement() {
  const { projet, selection } = useEtat()
  const hote = useRef<HTMLDivElement>(null)
  const scene = useRef<SceneAmenagement | null>(null)
  const [vue, setVue] = useState<NomVue>('perspective')
  const [mode, setMode] = useState<ModeCarrosserie>('pleine')
  /** null : les parois s'effacent toutes seules devant la caméra. */
  const [choix, setChoix] = useState<ReadonlySet<Paroi> | null>(null)
  const [autos, setAutos] = useState<ReadonlySet<Paroi>>(new Set())
  const [presentes, setPresentes] = useState<Porte[]>([])
  const [ouvertes, setOuvertes] = useState<Record<Porte, boolean>>({ laterale: false, arriere: false })
  const enVue = useRef<NomVue>('perspective')
  const [cotes, setCotes] = useState(true)
  const [choixVehicule, setChoixVehicule] = useState(false)
  const v = projet.vehicule

  useEffect(() => {
    const s = (scene.current = new SceneAmenagement(hote.current!, {
      selection: (id) => useEtat.setState({ selection: id }),
      deplacer: (id, pos) => changerInstance(id, { pos }),
      redimensionner: tailler,
      appliquerTaille: (id, meuble, pos) => changerInstance(id, { meuble, pos }),
      ouvrir: (id) => { const i = useEtat.getState().projet.instances.find((x) => x.id === id); if (i) ouvrirAtelier(i.meuble, id) },
      parois: setAutos,
      portes: setPresentes,
      basculerPorte: (p) => setOuvertes((o) => ({ ...o, [p]: !o[p] })),
    }))
    return () => { scene.current = null; s.detruire() }
  }, [])

  useEffect(() => {
    let annule = false
    void (async () => {
      const s = scene.current!
      let octets: ArrayBuffer | null = null
      try {
        octets = await octetsVehicule(v)
        if (v.perso && !octets) dire('Le modèle 3D de ce véhicule manque sur cet ordinateur : une forme simplifiée le remplace.', true)
      } catch { dire('Le modèle 3D du véhicule n’a pas pu être lu : une forme simplifiée le remplace.', true) }
      if (annule || scene.current !== s) return
      await s.definirVehicule(v, octets)
      if (annule || scene.current !== s) return
      regarder(enVue.current)
    })()
    return () => { annule = true }
  }, [v])

  useEffect(() => { if (scene.current) { scene.current.avecCotes = cotes; scene.current.synchroniser(projet, selection) } }, [projet, selection, cotes])

  useEffect(() => { scene.current?.definirParois(choix) }, [choix])
  useEffect(() => { for (const p of PORTES) scene.current?.definirPorte(p.v, ouvertes[p.v]) }, [ouvertes])

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (dansUnChamp(e)) return
      if (enVue.current === 'interieur' && !e.ctrlKey) {
        // Position physique des touches : ZQSD sur un clavier français, WASD sur un clavier anglais.
        const pas = { KeyW: [90, 0], KeyS: [-90, 0], KeyA: [0, -90], KeyD: [0, 90] }[e.code]
        if (pas) { scene.current?.marcher(pas[0], pas[1]); return }
      }
      const { selection: id, projet: p } = useEtat.getState()
      const i = p.instances.find((x) => x.id === id)
      if (!i) return
      const pas = e.shiftKey ? 1 : 10
      const decaler = (dx: number, dy: number, dz: number) => { e.preventDefault(); changerInstance(i.id, { pos: [i.pos[0] + dx, Math.max(0, i.pos[1] + dy), i.pos[2] + dz] }) }
      if (e.key === 'Delete' || e.key === 'Backspace') supprimerInstance(i.id)
      else if (e.key === 'Escape') useEtat.setState({ selection: null })
      else if (e.key.toLowerCase() === 'd' && e.ctrlKey) { e.preventDefault(); dupliquerInstance(i.id) }
      else if (e.key.toLowerCase() === 'r' && !e.ctrlKey) tournerInstance(i.id)
      else if (e.key === 'ArrowUp') decaler(0, 0, pas)
      else if (e.key === 'ArrowDown') decaler(0, 0, -pas)
      else if (e.key === 'ArrowLeft') decaler(pas, 0, 0)
      else if (e.key === 'ArrowRight') decaler(-pas, 0, 0)
      else if (e.key === 'PageUp') decaler(0, pas, 0)
      else if (e.key === 'PageDown') decaler(0, -pas, 0)
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [])

  const regarder = (x: NomVue) => { enVue.current = x; setVue(x); scene.current?.regarder(x) }
  const basculerParoi = (p: Paroi) => { const s = new Set(choix ?? autos); if (!s.delete(p)) s.add(p); setChoix(s) }
  const instance = projet.instances.find((i) => i.id === selection)

  return (
    <main className="trois">
      <Bibliotheque />
      <div className="vue">
        <div className="toile" ref={hote}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            const m = trouverMeuble(e.dataTransfer.getData('text/meuble'))
            const p = scene.current?.pointAuSol(e.nativeEvent)
            if (m) poserMeuble(m, p ?? undefined)
          }} />
        <div className="outils haut">
          <div className="groupe" role="group" aria-label="Point de vue">{VUES.map((x) => <button key={x.v} aria-pressed={vue === x.v} onClick={() => regarder(x.v)}>{x.t}</button>)}</div>
          <div className="groupe" role="group" aria-label="Parois masquées"><span>Masquer</span>
            <button aria-pressed={!choix} disabled={mode === 'masquee'} title="Les parois s’effacent devant la caméra" onClick={() => setChoix(choix ? null : new Set(autos))}>Auto</button>
            {PAROIS.map((p) => <button key={p} className={choix ? '' : 'auto'} disabled={mode === 'masquee'} aria-pressed={(choix ?? autos).has(p)} onClick={() => basculerParoi(p)}>{NOMS_PAROIS[p]}</button>)}</div>
          {presentes.length > 0 && <div className="groupe" role="group" aria-label="Portes ouvertes"><span>Ouvrir</span>
            {PORTES.filter((p) => presentes.includes(p.v)).map((p) => <button key={p.v} disabled={mode === 'masquee'} aria-pressed={ouvertes[p.v]} title={p.v === 'laterale' ? 'Porte latérale' : 'Portes arrière'} onClick={() => setOuvertes((o) => ({ ...o, [p.v]: !o[p.v] }))}>{p.t}</button>)}</div>}
          <div className="groupe" role="group" aria-label="Carrosserie">{MODES.map((x) => <button key={x.v} aria-pressed={mode === x.v} onClick={() => { setMode(x.v); scene.current?.definirMode(x.v) }}>{x.t}</button>)}</div>
          <div className="groupe"><button aria-pressed={cotes} onClick={() => setCotes(!cotes)}>Cotes</button></div>
        </div>
        {vue === 'interieur' && <p className="astuce">Glisse pour regarder autour de toi. Avance avec la molette ou Z Q S D.</p>}
        <button className="plaque" onClick={() => setChoixVehicule(true)}>
          <b>{v.marque} {v.modele}</b><span>{v.variante}</span>
          <span className="plaque-cotes">{nombre(v.chargement.longueur)} × {nombre(v.chargement.largeur)} × {nombre(v.chargement.hauteur)} mm</span>
          <u>Changer ou corriger les cotes</u>
        </button>
      </div>
      {instance ? <InspecteurMeuble key={instance.id} i={instance} /> : <Resume />}
      {choixVehicule && <Vehicules fermer={() => setChoixVehicule(false)} />}
    </main>
  )
}

function trouverMeuble(cle: string): Meuble | null {
  const { projet, meublesPerso } = useEtat.getState()
  const perso = meublesPerso.find((m) => m.id === cle)
  if (perso) return perso
  const mod = MODELES.find((m) => m.id === cle)
  return mod ? construireMeuble(mod, projet.materiaux) : null
}

function Bibliotheque() {
  const { projet, meublesPerso } = useEtat()
  const [cherche, setCherche] = useState('')
  const prets = useMemo(() => MODELES.map((m) => ({ mod: m, meuble: construireMeuble(m, projet.materiaux) })), [projet.materiaux])
  const garde = (t: string) => t.toLocaleLowerCase('fr').includes(cherche.trim().toLocaleLowerCase('fr'))
  const categories = [...new Set(MODELES.map((m) => m.categorie))]
  const miens = meublesPerso.filter((m) => garde(m.nom))

  const carte = (cle: string, m: Meuble, titre: string, perso = false) => (
    <li key={cle}>
      <button className="carte" draggable title={titre} onDragStart={(e) => e.dataTransfer.setData('text/meuble', cle)} onClick={() => poserMeuble(m)}>
        <img src={vignette(m, [...projet.materiaux, ...(m.materiauxInclus ?? [])])} alt="" draggable={false} />
        <b>{m.nom}</b>
        <span>{m.taille.map((t) => nombre(t)).join(' × ')}</span>
      </button>
      {perso && <div className="carte-actions">
        <button className="lien" onClick={() => ouvrirAtelier(m)}>Modifier</button>
        <button className="lien" onClick={() => { if (confirm(`Retirer « ${m.nom} » de ta bibliothèque ?`)) void supprimerDeBibliotheque(m.id) }}>Retirer</button>
      </div>}
    </li>
  )
  return (
    <aside className="panneau">
      <div className="panneau-tete">
        <button className="principal" onClick={() => ouvrirAtelier(meubleVierge())}>Créer un meuble</button>
        <input type="search" placeholder="Chercher un meuble" aria-label="Chercher un meuble" value={cherche} onChange={(e) => setCherche(e.target.value)} />
      </div>
      <div className="defile">
        <Section titre="Mes meubles">
          {miens.length ? <ul className="cartes">{miens.map((m) => carte(m.id, m, m.nom, true))}</ul>
            : <p className="aide">{cherche ? 'Aucun de tes meubles ne correspond.' : 'Les meubles que tu enregistres depuis l’atelier apparaissent ici.'}</p>}
        </Section>
        {categories.map((c) => {
          const l = prets.filter((x) => x.mod.categorie === c && garde(x.mod.nom))
          return l.length > 0 && <Section key={c} titre={c}><ul className="cartes">{l.map((x) => carte(x.mod.id, x.meuble, x.mod.description))}</ul></Section>
        })}
      </div>
    </aside>
  )
}

function Resume() {
  const { projet } = useEtat()
  const alertes = useMemo(() => controler(projet.instances, projet.vehicule), [projet.instances, projet.vehicule])
  const poids = projet.instances.reduce((s, i) => s + poidsMeuble(i.meuble, projet.materiaux), 0)
  return (
    <aside className="panneau droite">
      <div className="defile">
        <Section titre="Aménagement">
          {!projet.instances.length ? <p className="aide">Clique sur un meuble de la bibliothèque ou fais-le glisser dans le véhicule. Il se colle tout seul aux parois et aux autres meubles.</p> : <>
            <ul className="liste">
              {projet.instances.map((i) => {
                const n = alertes.filter((a) => a.instance === i.id).length
                return <li key={i.id}><button onClick={() => useEtat.setState({ selection: i.id })}><span>{i.meuble.nom}</span>{n > 0 && <em className="alerte-puce">à vérifier</em>}<small>{nombre(poidsMeuble(i.meuble, projet.materiaux), 1)} kg</small></button></li>
              })}
            </ul>
            <p className="total"><span>Poids estimé</span><b>{nombre(poids, 1)} kg</b></p>
          </>}
        </Section>
        {alertes.length > 0 && <Section titre="À vérifier"><ul className="alertes">{alertes.map((a, k) => {
          const nom = projet.instances.find((i) => i.id === a.instance)!.meuble.nom
          return <li key={k}><button onClick={() => useEtat.setState({ selection: a.instance })}>« {nom} » {a.texte}</button></li>
        })}</ul></Section>}
        <Section titre="Raccourcis">
          <dl className="touches">
            <dt>Glisser</dt><dd>déplacer un meuble</dd><dt>Alt</dt><dd>sans aimantation</dd><dt>R</dt><dd>tourner de 90°</dd>
            <dt>Flèches</dt><dd>décaler de 10 mm</dd><dt>Maj</dt><dd>décaler de 1 mm</dd><dt>Ctrl D</dt><dd>dupliquer</dd><dt>Double-clic</dt><dd>ouvrir dans l’atelier</dd>
          </dl>
        </Section>
      </div>
    </aside>
  )
}

const ROLES: { cle: keyof ChoixMateriaux; nom: string }[] = [{ cle: 'structure', nom: 'Structure' }, { cle: 'facade', nom: 'Façades' }, { cle: 'fond', nom: 'Fonds' }]

function InspecteurMeuble({ i }: { i: Instance }) {
  const { projet } = useEtat()
  const m = i.meuble
  const mod = modele(m.modele)
  const alertes = useMemo(() => controler(projet.instances, projet.vehicule).filter((a) => a.instance === i.id), [projet, i.id])
  const taille = (a: number, v: number) => {
    const t: V3 = [...m.taille]
    t[a] = v
    const n = tailler(m, t)
    if (n.taille[a] !== v) dire(`Cette dimension est limitée à ${nombre(n.taille[a])} mm pour ce meuble.`)
    changerInstance(i.id, { meuble: n })
  }
  const position = (a: number, v: number) => { const pos: V3 = [...i.pos]; pos[a] = v; changerInstance(i.id, { pos }) }
  const panneaux = projet.materiaux.filter((x) => x.genre === 'panneau')
  const equipement = m.pieces.every((p) => p.genre === 'equipement')
  return (
    <aside className="panneau droite">
      <div className="defile">
        <Section titre="Meuble" action={<button className="lien" onClick={() => useEtat.setState({ selection: null })}>Fermer</button>}>
          <Texte nom="Nom" valeur={m.nom} surChange={(nom) => changerInstance(i.id, { meuble: { ...m, nom } })} />
          {alertes.length > 0 && <ul className="alertes">{alertes.map((a, k) => <li key={k}>Ce meuble {a.texte}.</li>)}</ul>}
        </Section>
        <Section titre="Dimensions">
          {['Largeur', 'Hauteur', 'Profondeur'].map((n, a) => <Cote key={n} nom={n} valeur={m.taille[a]} min={mod?.min[a] ?? 5} max={mod?.max[a] ?? 5000} surChange={(v) => taille(a, v)} />)}
        </Section>
        {mod && mod.params.length > 0 && <Section titre="Options">
          {mod.params.map((q) => <Cote key={q.cle} nom={q.nom} valeur={m.params?.[q.cle] ?? q.defaut} min={q.min} max={q.max} pas={q.pas} unite={q.unite ?? ''}
            surChange={(v) => changerInstance(i.id, { meuble: reconstruire(m, { params: { [q.cle]: q.unite ? v : Math.round(v) } }) })} />)}
        </Section>}
        {mod && !equipement && <Section titre="Matériaux">
          {ROLES.map((r) => <Choix key={r.cle} nom={r.nom} valeur={m.materiaux![r.cle]} options={panneaux.map((x) => ({ v: x.id, t: x.nom }))}
            surChange={(id) => changerInstance(i.id, { meuble: reconstruire(m, { materiaux: { ...m.materiaux!, [r.cle]: id } }) })} />)}
        </Section>}
        <Section titre="Position">
          <Cote nom="Décalage à gauche" valeur={i.pos[0]} surChange={(v) => position(0, v)} />
          <Cote nom="Hauteur de pose" valeur={i.pos[1]} min={0} surChange={(v) => position(1, v)} />
          <Cote nom="Vers l’avant" valeur={i.pos[2]} surChange={(v) => position(2, v)} />
          <Cote nom="Rotation" valeur={i.rotY} unite="°" pas={15} surChange={(v) => changerInstance(i.id, { rotY: ((v % 360) + 360) % 360 })} />
          <button onClick={() => tournerInstance(i.id)}>Tourner de 90°</button>
        </Section>
        <div className="actions">
          <button className="principal" onClick={() => ouvrirAtelier(m, i.id)}>Modifier les pièces dans l’atelier</button>
          <button onClick={() => dupliquerInstance(i.id)}>Dupliquer</button>
          <button className="danger" onClick={() => supprimerInstance(i.id)}>Supprimer</button>
        </div>
      </div>
    </aside>
  )
}
