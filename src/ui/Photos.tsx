import '../photos.css'
import { tactile } from '../scene/doigt'
import { Copy, Download, Images } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { octetsVehicule, useEtat } from '../etat/etat'
import { auMoment, type Moment } from '../modele/comparaison'
import { AMBIANCES, FORMATS, pixels, nommerPrise, PRISES, type Ambiance, type Carrosserie, type Format, type Porte, type Prise } from '../modele/photos'
import { nomsPortes } from '../modele/passages'
import type { Projet } from '../modele/types'
import { pont } from '../plateforme'
import { StudioPhoto } from '../scene/StudioPhoto'
import { Choix, Fenetre } from './commun'
import { nomVehicule } from './Vehicules'

const VANS: { v: Carrosserie; t: string }[] = [{ v: 'entier', t: 'Entier' }, { v: 'ouvert', t: 'Parois ouvertes' }, { v: 'meubles', t: 'Sans van' }]
const PORTES: Porte[] = ['laterale', 'arriere']
const MOMENTS: { v: Moment | 'actuel'; t: string }[] = [{ v: 'actuel', t: 'Comme dans le projet' }, { v: 'jour', t: 'Rangés et fermés' }, { v: 'nuit', t: 'Lits dépliés' }, { v: 'ouvert', t: 'Tout ouvert' }]
const TAILLES = [{ v: '1920', t: 'Normale, pour partager' }, { v: '3840', t: 'Très grande, pour imprimer' }]

/** Ajoute le nom du projet et du van en haut de l'image, là où les vues laissent de la place. */
function signer(image: HTMLCanvasElement, p: Projet, a: Ambiance) {
  const c = image.getContext('2d')!, u = Math.min(image.width, image.height) / 100
  c.fillStyle = a.clair ? '#f7f4ee' : '#24211c'
  c.textBaseline = 'alphabetic'
  // Un halo de la couleur du fond garde le texte lisible sur le van.
  c.shadowColor = a.mur
  c.shadowBlur = 2.5 * u
  c.font = `500 ${4.4 * u}px "Newsreader Variable", Georgia, serif`
  c.fillText(p.nom, 5 * u, 8.6 * u, image.width - 10 * u)
  c.font = `500 ${2.1 * u}px "Hanken Grotesk Variable", "Segoe UI", sans-serif`
  c.globalAlpha = 0.75
  c.fillText(nomVehicule(p.vehicule), 5 * u, 12.2 * u, image.width - 10 * u)
  c.globalAlpha = 1
}

const enBlob = (c: HTMLCanvasElement, type: string) => new Promise<Blob>((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('Image vide'))), type, 0.93))
const nomFichier = (t: string) => t.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Mon van'

export function Photos({ fermer }: { fermer: () => void }) {
  const { projet } = useEtat()
  const hote = useRef<HTMLDivElement>(null), studio = useRef<StudioPhoto | null>(null)
  const arret = useRef<AbortController | null>(null)
  const [prise, setPrise] = useState<Prise>(PRISES[0])
  const [bouge, setBouge] = useState(false)
  const [van, setVan] = useState<Carrosserie>(PRISES[0].van)
  const [portes, setPortes] = useState<Porte[]>([])
  /** Portes du van gardées ouvertes parce qu'un meuble en sort. */
  const [forcees, setForcees] = useState<Porte[]>([])
  const [moment, setMoment] = useState<Moment | 'actuel'>('actuel')
  const [ambiance, setAmbiance] = useState(AMBIANCES[0])
  const [format, setFormat] = useState<Format>(FORMATS[0])
  const [taille, setTaille] = useState('1920')
  const [titre, setTitre] = useState(false)
  const [pret, setPret] = useState(false)
  /** Ce que montrent les petites images une fois toutes faites. */
  const aJour = useRef<{ montre: Projet; ambiance: Ambiance } | null>(null)
  const [vignettes, setVignettes] = useState<Record<string, string>>({})
  const [travail, setTravail] = useState<{ texte: string; part: number } | null>(null)
  const [message, setMessage] = useState<{ texte: string; erreur?: boolean } | null>(null)
  const montre = useMemo(() => (moment === 'actuel' ? projet : auMoment(projet, moment)), [projet, moment])
  const lits = projet.instances.some((i) => i.meuble.ouvertures?.some((o) => o.genre === 'lit'))
  const prises = PRISES.filter((p) => p.id !== 'meubles' || projet.instances.length).map((p) => nommerPrise(p, projet.vehicule))

  useEffect(() => {
    let annule = false
    const s = (studio.current = new StudioPhoto(hote.current!, () => setBouge(true)))
    s.regler(prise)
    void octetsVehicule(projet.vehicule).catch(() => null).then((o) => (annule ? undefined : s.charger(projet.vehicule, o))).then(() => {
      if (annule) return
      s.viser(prise.id)
      setPret(true)
    }).catch((e) => { console.error(e); if (!annule) setMessage({ texte: 'Le van n’a pas pu être affiché.', erreur: true }) })
    return () => { annule = true; arret.current?.abort(); studio.current = null; s.detruire() }
  }, [])

  useEffect(() => { setForcees(studio.current?.meubler(montre) ?? []); if (pret && !bouge) studio.current?.viser(prise.id) }, [montre])
  useEffect(() => { studio.current?.eclairer(ambiance) }, [ambiance])
  useEffect(() => { studio.current?.regler({ van, portes }) }, [van, portes])
  // Le cadre change de forme avant que la vue ne se recadre dedans.
  useEffect(() => {
    if (!pret) return
    const t = requestAnimationFrame(() => requestAnimationFrame(() => { if (!bouge) studio.current?.viser(prise.id) }))
    return () => cancelAnimationFrame(t)
  }, [format])

  // Petites images des points de vue, refaites quand les meubles ou l'ambiance changent.
  useEffect(() => {
    if (!pret || travail || (aJour.current?.montre === montre && aJour.current.ambiance === ambiance)) return
    let annule = false
    const t = setTimeout(async () => {
      try {
        for (const p of prises) {
          const image = await studio.current?.vignette(p, 264, 176)
          if (annule || !image) return
          const u = image.toDataURL('image/webp', 0.85)
          setVignettes((v) => ({ ...v, [p.id]: u }))
          await new Promise((ok) => setTimeout(ok, 30))
          if (annule) return
        }
        aJour.current = { montre, ambiance }
      } catch (e) { if (!annule) console.error(e) }
    }, 350)
    return () => { annule = true; clearTimeout(t) }
  }, [pret, montre, ambiance, !travail])

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.ctrlKey || (e.target as HTMLElement).matches?.('input, select')) return
      const pas = { KeyW: [90, 0], KeyS: [-90, 0], KeyA: [0, -90], KeyD: [0, 90] }[e.code]
      if (pas) { studio.current?.marcher(pas[0], pas[1]); setBouge(true) }
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [])

  const choisir = (p: Prise) => {
    setPrise(p); setBouge(false); setVan(p.van); setPortes(p.portes)
    studio.current?.regler(p)
    studio.current?.viser(p.id)
  }

  const [l, h] = pixels(format, Number(taille))
  const finir = (c: HTMLCanvasElement) => { if (titre) signer(c, projet, ambiance); return c }
  const travailler = async (texte: string, f: (s: StudioPhoto, suivi: (part: number) => void, stop: AbortSignal) => Promise<string | null>) => {
    if (!studio.current || travail) return
    const stop = (arret.current = new AbortController())
    setMessage(null)
    setTravail({ texte, part: 0 })
    try {
      const r = await f(studio.current, (part) => setTravail({ texte, part }), stop.signal)
      if (r) setMessage({ texte: r })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') { console.error(e); setMessage({ texte: taille === '1920' ? 'L’image n’a pas pu être enregistrée.' : 'L’image n’a pas pu être enregistrée. Essaie la taille normale.', erreur: true }) }
    } finally { arret.current = null; setTravail(null) }
  }
  const nom = nomFichier(projet.nom)
  const enregistrer = () => travailler('Préparation de l’image…', async (s, suivi, stop) => {
    const b = await enBlob(finir(await s.photographier(l, h, suivi, stop)), 'image/jpeg')
    const f = await pont.enregistrerSous(bouge ? nom : `${nom} - ${prise.nom}`, 'jpg', await b.arrayBuffer())
    return f && `Image enregistrée : ${f}`
  })
  const copier = () => travailler('Préparation de l’image…', async (s, suivi, stop) => {
    const b = await enBlob(finir(await s.photographier(l, h, suivi, stop)), 'image/png')
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })])
    return 'Image copiée. Colle-la dans un message avec Ctrl+V.'
  })
  const toutes = () => travailler(`Préparation des ${prises.length} images…`, async (s, suivi, stop) => {
    const fichiers: { nom: string; octets: ArrayBuffer }[] = []
    await s.serie(prises, l, h, async (p, c) => { fichiers.push({ nom: `${nom} - ${p.nom}.jpg`, octets: await (await enBlob(finir(c), 'image/jpeg')).arrayBuffer() }) }, suivi, stop)
    const d = await pont.enregistrerPlusieurs(fichiers)
    return d && `${fichiers.length} images enregistrées : ${d}`
  })

  return (
    <Fenetre titre="Images de ton van" fermer={fermer} large>
      <div className="photos">
        <div className="photos-scene">
          <div className="photos-cadre-zone">
            <div className={`photos-cadre${ambiance.clair ? ' clair' : ''}`} style={{ '--l': format.l, '--h': format.h, '--halo': ambiance.mur } as React.CSSProperties}>
              <div className="toile" ref={hote} role="img" aria-label="Aperçu de l’image" />
              {titre && <p className="photos-titre"><b>{projet.nom}</b><span>{nomVehicule(projet.vehicule)}</span></p>}
              {!pret && !message && <p className="photos-attente">Chargement du van…</p>}
              {travail && <div className="photos-attente travail"><p>{travail.texte}</p><progress value={travail.part} /><button onClick={() => arret.current?.abort()}>Arrêter</button></div>}
            </div>
          </div>
          <p className="aide">Glisse dans l’image pour tourner, {tactile ? 'écarte deux doigts pour t’approcher' : 'molette pour avancer ou reculer'}.</p>
          <div className="photos-prises" role="group" aria-label="Point de vue">
            {prises.map((p) => <button key={p.id} aria-pressed={!bouge && prise.id === p.id} disabled={!pret || !!travail} onClick={() => choisir(p)}>
              {vignettes[p.id] ? <img src={vignettes[p.id]} alt="" draggable={false} /> : <i />}<span>{p.nom}</span>
            </button>)}
          </div>
        </div>
        <fieldset className="photos-reglages" disabled={!!travail}>
          <div className="photos-choix">
          <h4>Ambiance</h4>
          <div className="photos-ambiances" role="group" aria-label="Ambiance">{AMBIANCES.map((a) => <button key={a.id} aria-pressed={ambiance === a} onClick={() => setAmbiance(a)}><i style={{ background: `linear-gradient(${a.mur}, ${a.sol})` }} />{a.nom}</button>)}</div>
          <h4>Van</h4>
          <div className="segments" role="group" aria-label="Van">{VANS.map((x) => <button key={x.v} aria-pressed={van === x.v} onClick={() => setVan(x.v)}>{x.t}</button>)}</div>
          {PORTES.map((p) => <label className="case" key={p}><input type="checkbox" disabled={van === 'meubles' || forcees.includes(p)} checked={portes.includes(p) || forcees.includes(p)} onChange={() => setPortes(portes.includes(p) ? portes.filter((x) => x !== p) : [...portes, p])} />{nomsPortes(projet.vehicule)[p].ouverte}</label>)}
          {forcees.length > 0 && van !== 'meubles' && <p className="aide">Un meuble ouvert passe par là : la porte reste ouverte.</p>}
          {projet.instances.length > 0 && <Choix nom="Meubles" valeur={moment} options={MOMENTS.filter((m) => m.v !== 'nuit' || lits)} surChange={setMoment} />}
          <h4>Image</h4>
          <div className="segments" role="group" aria-label="Format">{FORMATS.map((f) => <button key={f.id} title={f.aide} aria-pressed={format === f} onClick={() => setFormat(f)}>{f.nom}</button>)}</div>
          <Choix nom="Taille" valeur={taille} options={TAILLES} surChange={setTaille} />
          <label className="case"><input type="checkbox" checked={titre} onChange={() => setTitre(!titre)} />Écrire le nom du projet sur l’image</label>
          </div>
          <div className="photos-actions">
            {message && <p role="status" className={message.erreur ? 'photos-message erreur' : 'photos-message'}>{message.texte}</p>}
            <button className="principal" disabled={!pret} onClick={() => void enregistrer()}><Download />Enregistrer l’image</button>
            <div className="grille2">
              <button disabled={!pret} onClick={() => void copier()}><Copy />Copier</button>
              <button disabled={!pret} onClick={() => void toutes()} title="Une image par point de vue, avec ces réglages"><Images />Les {prises.length} vues</button>
            </div>
          </div>
        </fieldset>
      </div>
    </Fenetre>
  )
}
