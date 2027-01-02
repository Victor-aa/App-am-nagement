import { Box, Columns2, Merge, Rows2, X } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import { ajouterBlocContre, changerBloc, dire, garderMeuble, poserMatelas, sortieConseillee, useEtat } from '../etat/etat'
import { changerZone, COTES_BLOC, couperZone, estCoupe, noeudDe, NOMS_FACES, peigneDe, reglable, retirerZone, taillerZone, zoneDe, zonesVues, type Echec, type ZoneVue } from '../modele/bloc'
import { echecsBloc, reconstruireBloc } from '../modele/meublesPrets'
import type { CoteBloc, DessusBloc, FaceBloc, GenreZone, Instance, Materiau, ReglagesBloc, ZoneBloc } from '../modele/types'
import type { SceneAmenagement } from '../scene/SceneAmenagement'
import { Choix, Cote, nombre, Section } from './commun'
import { useEtroit } from './volet'

/** Petit dessin de façade : ce qu'on verra sur le meuble. */
const TRAITS: Record<string, string> = {
  panneau: 'M4 6h24v16H4z', tiroir: 'M4 6h24v16H4zM4 14h24M13 10h6M13 18h6', long: 'M4 11h24v11H4zM13 16.5h6M4 11l5-6h14l5 6', porte: 'M4 6h24v16H4zM16 6v16M13.5 12v4M18.5 12v4', vide: 'M4 6h24v16H4zM8 10h16v12M8 10v12',
  lattes: 'M4 8h24M4 12h24M4 16h24M4 20h24', couvercle: 'M4 13h24v9H4zM4 13l3-9h21', peigne: 'M4 7h14M10 11h18M4 15h14M10 19h18', matelas: 'M6 9h20a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-5a3 3 0 0 1 3-3zM3 14.5h26',
}
const Dessin = ({ de }: { de: string }) => <svg viewBox="0 0 32 28" aria-hidden="true"><path d={TRAITS[de]} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" /></svg>

const GENRES: { v: GenreZone; t: string }[] = [{ v: 'panneau', t: 'Fermée' }, { v: 'tiroir', t: 'Tiroir' }, { v: 'long', t: 'Grand tiroir' }, { v: 'porte', t: 'Placard' }, { v: 'vide', t: 'Enlever' }]
const DESSUS: { v: DessusBloc; t: string }[] = [{ v: 'panneau', t: 'Plein' }, { v: 'lattes', t: 'Lattes' }, { v: 'couvercle', t: 'Couvercle' }, { v: 'vide', t: 'Enlever' }]
const phrase = (t: string) => `${t.charAt(0).toUpperCase()}${t.slice(1)}.`

/** Ce qu'un changement empêcherait : la raison pour la zone choisie, et les autres zones qu'il refermerait. */
function essayer(i: Instance, bloc: ReglagesBloc, materiaux: Materiau[], cle: string): { refus?: string; autres: Echec[] } {
  const avant = new Set(echecsBloc(i.meuble, materiaux).map((e) => `${e.zone}|${e.raison}`)), apres = echecsBloc(reconstruireBloc(i.meuble, materiaux, bloc), materiaux)
  return { refus: apres.find((e) => e.zone === cle && !e.conseil && !e.raison.startsWith('une tablette'))?.raison, autres: apres.filter((e) => e.zone !== cle && !e.conseil && !avant.has(`${e.zone}|${e.raison}`)) }
}

function appliquer(i: Instance, bloc: ReglagesBloc, materiaux: Materiau[], cle: string) {
  const { refus, autres } = essayer(i, bloc, materiaux, cle)
  if (refus) { dire(`Impossible ici : ${refus}.`, true); return false }
  changerBloc(i.id, bloc)
  if (autres.length) dire(`${NOMS_FACES[autres[0].face]} : ${autres[0].raison}.`, true)
  return true
}

const choisir = (instance: string, face: FaceBloc, id: string) => useEtat.setState({ zone: { instance, face, id } })
const fermer = () => useEtat.setState({ zone: null })

/** La zone choisie d'un bloc, si elle existe encore. */
export function useZone(i: Instance | undefined): ZoneVue | null {
  const { zone, projet: { materiaux } } = useEtat()
  return useMemo(() => (i && zone?.instance === i.id && i.meuble.modele === 'bloc' ? zonesVues(i.meuble, materiaux).find((z) => z.face === zone.face && z.id === zone.id) ?? null : null), [i, zone, materiaux])
}

/** Bulle posée à côté de la façade cliquée : ce qu'on peut y mettre. */
export function BulleZone({ i, z, scene }: { i: Instance; z: ZoneVue; scene: SceneAmenagement }) {
  const { projet: { materiaux, instances } } = useEtat()
  const ref = useRef<HTMLDivElement>(null)
  const etroit = useEtroit(), montree = useRef('')
  useEffect(() => {
    const placer = () => {
      const el = ref.current, r = scene.zoneEcran()
      if (!el) return
      el.style.visibility = r ? 'visible' : 'hidden'
      if (!r) return
      if (etroit) {
        // La bulle est posée en bas : la vue remonte une fois si elle y cache le bloc.
        const cle = `${z.face}|${z.id}`, cache = r.bloc.y1 - (el.offsetParent!.clientHeight - el.offsetHeight - 20)
        if (montree.current === cle) return
        montree.current = cle
        if (cache > 0) scene.vue.glisser(0, -Math.min(cache, Math.max(0, r.bloc.y0 - 110)))
        return
      }
      const L = el.offsetParent!.clientWidth, H = el.offsetParent!.clientHeight, l = el.offsetWidth, h = el.offsetHeight, HAUT = 58, BAS = 100, E = 20
      const dans = (v: number, a: number, b: number) => Math.max(a, Math.min(Math.max(a, b), v)), { zone, bloc: c } = r
      const cache = (x: number, y: number, q: typeof zone) => Math.max(0, Math.min(x + l, q.x1) - Math.max(x, q.x0)) * Math.max(0, Math.min(y + h, q.y1) - Math.max(y, q.y0))
      // En haut à droite si elle n'y cache pas le bloc ; sinon tout autour de lui, puis là où elle gêne le moins.
      const X = L - l - 12, milieu = (c.y0 + c.y1 - h) / 2, places = [[X, HAUT], [c.x1 + E, milieu], [c.x0 - E - l, milieu], [X, c.y0 - E - h], [(c.x0 + c.x1 - l) / 2, c.y0 - E - h], [(c.x0 + c.x1 - l) / 2, c.y1 + E], [X, H - h - BAS], [12, HAUT + 50]]
        .map(([x, y]) => [Math.round(dans(x, 12, X)), Math.round(dans(y, HAUT, H - h - BAS))])
      const gene = places.map(([x, y]) => cache(x, y, c) + 20 * cache(x, y, zone)), [x, y] = places[gene.indexOf(Math.min(...gene))]
      el.style.transform = `translate(${x}px, ${y}px)`
    }
    placer()
    scene.vue.avantRendu.push(placer)
    scene.vue.demander()
    return () => { scene.vue.avantRendu = scene.vue.avantRendu.filter((f) => f !== placer) }
  }, [scene, z, i, etroit])
  const b = i.meuble.bloc ?? {}, face = z.face, pg = b.peigne
  const mettre = (genre: GenreZone) => changerZone(b, face as CoteBloc, z.id, { genre, ...(genre === 'porte' && z.genre !== 'porte' && { tablettes: z.h > 350 ? 1 : 0, battants: z.l > 600 ? 2 as const : 1 as const }) })
  const refus = useMemo(() => new Map(face === 'dessus' ? [] : GENRES.map((g) => [g.v, essayer(i, mettre(g.v), materiaux, z.id).refus])), [i, z, materiaux])
  const peigner = (f: CoteBloc): ReglagesBloc => ({ ...b, peigne: { face: f, sortie: sortieConseillee(i.meuble, f) } })
  const bouton = (cle: string, dessin: string, t: string, actif: boolean, faire: () => void, non?: string) =>
    <button key={cle} aria-pressed={actif} className={non ? 'non' : undefined} title={non && phrase(non)} onClick={faire}><Dessin de={dessin} />{t}</button>
  const coupe = face !== 'dessus' && estCoupe(noeudDe(b, face))
  const matelas = instances.some((x) => x.sur?.id === i.id)
  return (
    <div className="bulle-zone" ref={ref} role="dialog" aria-label={NOMS_FACES[face]} style={{ visibility: 'hidden' }}>
      <header><b>{NOMS_FACES[face]}</b><span>{nombre(z.l)} × {nombre(z.h)} mm</span><button className="icone" aria-label="Fermer" onClick={fermer}><X /></button></header>
      {face === 'dessus' ? <>
        {!pg && <div className="choix-zone">{DESSUS.map((d) => bouton(d.v, d.v, d.t, (b.dessus ?? 'panneau') === d.v, () => appliquer(i, { ...b, dessus: d.v }, materiaux, 'dessus')))}</div>}
        <h4>Lit peigne{pg ? '' : ' : il s’allonge vers…'}</h4>
        <div className="puces">{COTES_BLOC.map((f) => <button key={f} aria-pressed={pg?.face === f} onClick={() => appliquer(i, peigner(f), materiaux, 'peigne')}>{NOMS_COURTS[f]}</button>)}{pg && <button onClick={() => changerBloc(i.id, { ...b, peigne: undefined })}>Pas de lit</button>}</div>
        {!matelas && <button className="principal" onClick={() => poserMatelas(i.id)}><Dessin de="matelas" />Poser un matelas</button>}
      </> : <>
        <div className="choix-zone">{GENRES.map((g) => bouton(g.v, g.v, g.t, z.genre === g.v, () => appliquer(i, mettre(g.v), materiaux, z.id), z.genre === g.v ? undefined : refus.get(g.v)))}</div>
        <div className="puces">
          <button disabled={z.l < 240} onClick={() => changerBloc(i.id, couperZone(b, face, z.id, 'colonnes'))} title="Deux parties côte à côte"><Columns2 />En 2 colonnes</button>
          <button disabled={z.h < 120} onClick={() => changerBloc(i.id, couperZone(b, face, z.id, 'rangs'))} title="Deux parties l’une sur l’autre"><Rows2 />En 2 étages</button>
          {coupe && <button onClick={() => { changerBloc(i.id, retirerZone(b, face, z.id)); fermer() }} title="Les parties voisines prennent sa place"><Merge />Retirer</button>}
          <button aria-pressed={pg?.face === face} onClick={() => { if (pg?.face === face) changerBloc(i.id, { ...b, peigne: undefined }); else appliquer(i, peigner(face), materiaux, 'peigne') }} title="Une latte sur deux du dessus sort de ce côté"><Dessin de="peigne" />Lit peigne</button>
          <button onClick={() => ajouterBlocContre(i.id, face)} title="Un second bloc collé de ce côté, pour faire une forme en L ou plus longue"><Box />Coller un bloc</button>
        </div>
      </>}
    </div>
  )
}
const NOMS_COURTS: Record<CoteBloc, string> = { avant: 'L’avant', arriere: 'L’arrière', gauche: 'La gauche', droite: 'La droite' }
const NOMS_LISTE: Record<FaceBloc, string> = { avant: 'Avant', arriere: 'Arrière', gauche: 'Gauche', droite: 'Droite', dessus: 'Dessus' }

/** Réglages précis des façades, dans la colonne de droite. */
export function FacadesBloc({ i }: { i: Instance }) {
  const { projet: { materiaux } } = useEtat()
  const z = useZone(i), b = i.meuble.bloc ?? {}, vues = useMemo(() => zonesVues(i.meuble, materiaux), [i.meuble, materiaux]), echecs = useMemo(() => echecsBloc(i.meuble, materiaux), [i.meuble, materiaux])
  const face = z?.face, zone = z && face !== 'dessus' ? zoneDe(b, face as CoteBloc, z.id) : undefined
  const regler = (c: Partial<ZoneBloc>) => appliquer(i, changerZone(b, face as CoteBloc, z!.id, c), materiaux, z!.id)
  const cote = (nom: string, sens: 'colonnes' | 'rangs', valeur: number) => {
    if (!reglable(b, face as CoteBloc, z!.id, sens)) return null
    return <Cote key={nom} nom={nom} valeur={valeur} min={30} surChange={(v) => {
      const n = taillerZone(b, face as CoteBloc, z!.id, sens, valeur, v)
      if (!n) return 'Les autres parties de la façade doivent garder 30 mm chacune.'
      changerBloc(i.id, n)
    }} />
  }
  const pg = b.peigne, sortie = peigneDe(i.meuble)?.sortie, P = pg && i.meuble.taille[pg.face === 'avant' || pg.face === 'arriere' ? 2 : 0]
  const listes = vues.filter((x) => x.face === face)
  return (
    <Section titre="Façades" guide="facades">
      <div className="puces" role="group" aria-label="Façade">{([...COTES_BLOC, 'dessus'] as FaceBloc[]).map((f) => <button key={f} aria-pressed={face === f} onClick={() => choisir(i.id, f, vues.find((x) => x.face === f)!.id)}>{NOMS_LISTE[f]}</button>)}</div>
      {!z && <p className="aide">Clique sur une façade du bloc, dans le van, pour y mettre un tiroir ou un placard, la couper en plusieurs parties ou l’enlever.</p>}
      {listes.length > 1 && <div className="puces" role="group" aria-label="Partie de la façade">{listes.map((x, k) => <button key={x.id} aria-pressed={x.id === z!.id} onClick={() => choisir(i.id, x.face, x.id)}>Partie {k + 1}</button>)}</div>}
      {zone && <>
        <Choix nom="Ce qu’on y met" valeur={zone.genre} options={GENRES.map((g) => ({ v: g.v, t: g.v === 'vide' ? 'Rien, façade enlevée' : g.v === 'panneau' ? 'Façade fermée' : g.v === 'long' ? 'Grand tiroir, sur toute la longueur' : g.t }))} surChange={(genre) => regler({ genre })} />
        {cote('Largeur de cette partie', 'colonnes', z!.l)}
        {cote('Hauteur de cette partie', 'rangs', z!.h)}
        {zone.genre === 'tiroir' && <Cote nom="Profondeur du tiroir" valeur={zone.profondeur ?? 500} min={200} max={2000} pas={50} surChange={(v) => { regler({ profondeur: Math.round(v / 50) * 50 }) }} />}
        {(zone.genre === 'porte' || zone.genre === 'vide') && <Cote nom="Tablettes" valeur={zone.tablettes ?? 0} unite="" min={0} max={6} pas={1} surChange={(v) => { regler({ tablettes: Math.round(v) }) }} />}
        {zone.genre === 'porte' && <Choix nom="Portes" valeur={zone.battants === 2 ? '2' : zone.charniere ?? 'gauche'} options={[{ v: 'gauche', t: 'Une, s’ouvre à gauche' }, { v: 'droite', t: 'Une, s’ouvre à droite' }, { v: '2', t: 'Deux battants' }, { v: 'haut', t: 'Une, se relève' }, { v: 'bas', t: 'Une, s’abaisse' }]}
          surChange={(v) => { regler(v === '2' ? { battants: 2 } : { battants: 1, charniere: v as ZoneBloc['charniere'] }) }} />}
      </>}
      {pg && sortie !== undefined && <Cote nom="Rallonge du lit peigne" valeur={sortie} min={100} max={P! - 150} raisonMax="les lattes doivent garder 150 mm d’appui" surChange={(v) => { changerBloc(i.id, { ...b, peigne: { ...pg, sortie: v } }) }} />}
      {echecs.length > 0 && <ul className="alertes">{echecs.map((e) => <li key={e.zone + e.raison}>{NOMS_FACES[e.face]} : {e.raison}.</li>)}</ul>}
      <button onClick={() => void garderMeuble(i.meuble)}>Garder ce bloc dans mes meubles</button>
    </Section>
  )
}
