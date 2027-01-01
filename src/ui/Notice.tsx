import '../notice.css'
import { FileDown, Printer, TriangleAlert, Zap } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { dire, useEtat } from '../etat/etat'
import { nomFichier } from '../etat/fichiers'
import { adaptation, instancesReelles } from '../modele/adaptation'
import { cablage } from '../modele/cablage'
import { accorder, listeDebit, type Ligne } from '../modele/debit'
import { notice, seMonte, vissage, type EtapeNotice, type Notice as Montage } from '../modele/notice'
import type { Instance, Materiau, Piece, Quincaillerie } from '../modele/types'
import { axesPlan } from '../modele/types'
import { enLigne, pont } from '../plateforme'
import { dessinerNotice, FORMAT, type Dessin } from '../scene/dessins'
import { mm, Section } from './commun'
import { Precautions } from './Courses'
import { SchemaElectrique } from './Schema'
import { lettreDe, teinte } from './teintes'

const lettre = (n: Montage) => lettreDe(n.lignes[0].repere)
const Repere = ({ r }: { r: string }) => <i className="repere" style={{ background: teinte(r) }}>{r}</i>
/** Met en valeur les repères cités dans une phrase. */
const avecReperes = (t: string, connus: Set<string>): ReactNode => t.split(/\b([A-Z]+\d+)\b/).map((x, k) => (k % 2 && connus.has(x) ? <b key={k}>{x}</b> : x))

export function Notice() {
  const { projet, selection, schema } = useEtat()
  const [tous, setTous] = useState(false)
  const [prets, setPrets] = useState<ReadonlySet<string>>(new Set())
  const reelles = useMemo(() => instancesReelles(projet), [projet.instances, projet.vehicule])
  const meubles = reelles.flatMap((i, rang) => (seMonte(i.meuble) ? [{ i, rang }] : []))
  const appareils = reelles.filter((i) => !seMonte(i.meuble))
  const cables = useMemo(() => cablage(projet), [projet])
  const electrique = !!cables && (schema || !meubles.length)
  const choisi = meubles.find((x) => x.i.id === selection) ?? meubles[0]
  const montres = electrique ? [] : tous ? meubles : choisi ? [choisi] : []
  const pret = useCallback((id: string, oui: boolean) => setPrets((s) => { const n = new Set(s); if (oui) n.add(id); else n.delete(id); return n }), [])
  const complet = electrique || montres.length > 0 && montres.every((x) => prets.has(x.i.id))
  const titre = electrique ? `${nomFichier(projet.nom)} - schéma électrique` : `${nomFichier(projet.nom)} - montage${tous || !choisi ? '' : ` ${nomFichier(choisi.i.meuble.nom)}`}`

  if (!meubles.length && !cables) return <main className="debit notice"><div className="vide pleine"><h2>Rien à monter pour l’instant</h2>
    <p>Place un meuble dans ton véhicule : sa notice de montage apparaît ici. Le schéma électrique vient avec le premier appareil électrique.</p></div></main>
  return (
    <main className="debit notice">
      <aside className="panneau">
        <div className="defile">
          {cables && <Section titre="Électricité"><ul className="liste"><li aria-current={electrique || undefined}>
            <button onClick={() => useEtat.setState({ schema: true })}><Zap /><span>Schéma électrique</span></button></li></ul></Section>}
          {meubles.length > 0 && <Section titre="Meubles à monter">
            <ul className="liste">
              {meubles.map(({ i, rang }) => <li key={i.id} aria-current={(!electrique && !tous && i.id === choisi.i.id) || undefined}>
                <button onClick={() => { setTous(false); useEtat.setState({ selection: i.id, schema: false }) }}><LettreDe rang={rang} i={i} /><span>{i.meuble.nom}</span></button></li>)}
              {meubles.length > 1 && <li aria-current={(!electrique && tous) || undefined}><button onClick={() => { setTous(true); useEtat.setState({ schema: false }) }}><span>Tous les meubles à la suite</span></button></li>}
            </ul>
            <p className="aide">Les repères, comme A1 ou B3, sont ceux des plans de découpe.</p>
          </Section>}
          {appareils.length > 0 && <Section titre="Sans notice"><p className="aide">{[...new Set(appareils.map((i) => i.meuble.nom))].join(', ')} : suis la notice du fabricant.</p></Section>}
          <div className="actions">
            <button className="principal" disabled={!complet} onClick={() => void pont.pdf(titre).then((n) => { if (n) dire(`PDF enregistré : ${n}`) })}><FileDown />{enLigne ? 'Imprimer ou enregistrer en PDF' : 'Exporter en PDF'}</button>
            {!enLigne && <button disabled={!complet} onClick={() => window.print()}><Printer />Imprimer</button>}
          </div>
        </div>
      </aside>
      <div className="feuilles">
        {electrique && <SchemaElectrique c={cables} />}
        {montres.map(({ i, rang }) => <Document key={i.id} i={i} rang={rang} origine={projet.instances[rang]} pret={pret} />)}
      </div>
    </main>
  )
}

function LettreDe({ rang, i }: { rang: number; i: Instance }) {
  const r = useMemo(() => notice(i.meuble, rang).lignes[0].repere, [i.meuble, rang])
  return <i className="repere" style={{ background: teinte(r) }}>{lettreDe(r)}</i>
}

function Document({ i, rang, origine, pret }: { i: Instance; rang: number; origine: Instance; pret: (id: string, oui: boolean) => void }) {
  const { projet } = useEtat()
  const m = i.meuble
  const adapte = adaptation(origine, projet.vehicule)
  const n = useMemo(() => notice(m, rang, { recoupe: adapte?.changees }), [m, rang, adapte])
  const [dessins, setDessins] = useState<Dessin[] | null>(null)
  useEffect(() => {
    let fini = false
    setDessins(null)
    pret(i.id, false)
    dessinerNotice(m, n.etapes, n.reperes).then((d) => { if (!fini) { setDessins(d); pret(i.id, true) } })
      .catch((e) => { console.error(e); if (!fini) { pret(i.id, true); dire('Les dessins de la notice n’ont pas pu être faits. Le texte reste utilisable.', true) } })
    return () => { fini = true }
  }, [m, n, i.id, pret])
  const connus = new Set(n.reperes.values())
  const hauteur = i.pos[1]
  return (
    <article className="document">
      <header className="doc-titre"><h1><i className="repere" style={{ background: teinte(n.lignes[0].repere) }}>{lettre(n)}</i>{m.nom}</h1>
        <p>Notice de montage, {n.etapes.length} étapes. Meuble fini : {m.taille.map(mm).join(' × ')} mm (largeur, hauteur, profondeur).</p></header>
      <section className="feuille">
        <h2>Avant de commencer</h2>
        <div className="avant">
          <div><h3>Pièces de bois</h3><Pieces lignes={n.lignes} materiaux={projet.materiaux} /></div>
          <div>
            <h3>Quincaillerie</h3>
            {m.quincaillerie.length ? <ListeQuincaillerie l={m.quincaillerie} /> : <p className="aide">Ta liste de courses n’a aucune quincaillerie pour ce meuble.</p>}
            {n.aPrevoir.length > 0 && <div className="alerte-bloc"><b>À ajouter à ta liste de courses</b><p>Ce meuble en a besoin, mais sa quincaillerie ne les compte pas. Ajoute-les dans l’atelier.</p><ListeQuincaillerie l={n.aPrevoir} environ /></div>}
            {n.enTrop.length > 0 && <><h3>Sans emploi dans cette notice</h3><p className="aide">Dans la liste de courses, mais plus utile à ce meuble tel qu’il est dessiné.</p><ListeQuincaillerie l={n.enTrop} /></>}
            <h3>Outils</h3><p>{n.outils.join(', ')}.</p>
            <Precautions achats={listeDebit([i]).achats} />
            <h3>Préparation</h3><ul className="puces-texte">{n.preparation.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
        </div>
        {!!adapte?.notes.length && <><h3>Adaptation à la paroi</h3><ul className="puces-texte">{adapte.notes.map((t) => <li key={t}>{t}</li>)}</ul></>}
      </section>
      <div className="etapes">{n.etapes.map((e, k) => <Etape key={k} e={e} k={k} n={n} pieces={m.pieces} dessin={dessins?.[k]} connus={connus}
        precision={e.cle === 'fixation' && hauteur > 0 ? `Dans ton projet, le dessous du meuble est à ${mm(hauteur)} mm du plancher.` : undefined} />)}</div>
      <section className="feuille controles"><h2>Contrôle avant de rouler</h2><ul className="puces-texte">{n.controles.map((t) => <li key={t}>{t}</li>)}</ul></section>
    </article>
  )
}

const dimensions = (l: Ligne, materiaux: Materiau[]) => (l.h ? `${mm(l.l)} × ${mm(l.h)}` : `${mm(l.l)}`) + ` mm${materiaux.length ? `, ${materiaux.find((m) => m.id === l.materiau)?.nom ?? ''}` : ''}`
const Pieces = ({ lignes, materiaux }: { lignes: Ligne[]; materiaux: Materiau[] }) => <ul className="pieces">{lignes.map((l) =>
  <li key={l.repere}><b>{l.quantite} ×</b><Repere r={l.repere} /><span>{l.nom}<small>{dimensions(l, materiaux)}</small></span></li>)}</ul>
const ListeQuincaillerie = ({ l, environ }: { l: Quincaillerie[]; environ?: boolean }) => <ul className="quincaillerie">{l.map((q) =>
  <li key={q.nom}><b>{environ && 'environ '}{q.quantite}</b> {accorder(q.nom, q.quantite)}</li>)}</ul>

function Etape({ e, k, n, pieces, dessin, connus, precision }: { e: EtapeNotice; k: number; n: Montage; pieces: Piece[]; dessin?: Dessin; connus: Set<string>; precision?: string }) {
  const parId = new Map(pieces.map((p) => [p.id, p]))
  const compte = new Map<string, number>()
  for (const id of e.pieces) { const r = n.reperes.get(id); if (r) compte.set(r, (compte.get(r) ?? 0) + 1) }
  const entier = e.blocs.some((b) => b.pieces.length > 1)
  const nomDe = (r: string) => [...new Set(e.pieces.filter((id) => n.reperes.get(id) === r).map((id) => parId.get(id)!.nom.replace(/^Tiroir[^,]*, /i, '')))]
  const lignes = entier || e.cle === 'percage' ? [] : n.lignes.filter((l) => compte.has(l.repere)).map((l) => {
    const noms = nomDe(l.repere)
    const nom = noms.length > 3 && /\d$/.test(noms.at(-1)!) ? `${noms[0]} à ${noms.at(-1)!.replace(/^\D+/, '')}` : noms.map((x, i) => (i ? x.charAt(0).toLowerCase() + x.slice(1) : x)).join(', ')
    return { ...l, quantite: compte.get(l.repere)! * e.fois, nom: nom.charAt(0).toUpperCase() + nom.slice(1) }
  })
  const achetes = e.pieces.map((id) => parId.get(id)!).filter((p) => p.genre === 'equipement')
  const cotes = new Map<string, string[]>()
  for (const c of e.cotes) {
    // Une partie entière est nommée dans son texte ; une pièce seule est donnée par son repère.
    const r = [...new Set(c.pieces.map((id) => n.reperes.get(id)!))], 
      // Un repère commun à plusieurs pièces de l’étape ne dit pas laquelle : on ajoute son nom.
      flou = !entier && c.pieces.length === 1 && (compte.get(r[0]) ?? 0) > 1 ? ` (${parId.get(c.pieces[0])!.nom.replace(/^Tiroir[^,]*, /i, '').toLowerCase()})` : '',
      qui = r.length > 1 && entier ? '' : r.join(', ') + flou
    cotes.set(qui, [...new Set([...(cotes.get(qui) ?? []), c.texte])])
  }
  return (
    <section className="feuille etape">
      <h2><span className="numero">{k + 1}</span>{e.titre}{e.fois > 1 && <small>à faire {e.fois} fois</small>}</h2>
      {e.cle === 'percage' ? <div className="percages">{e.percages.map((p, i) => <Percage key={i} p={p} piece={parId.get(p.piece)!} r={n.reperes.get(p.piece)!} />)}</div> : <Figure d={dessin} titre={e.titre} />}
      {lignes.length > 0 && <Pieces lignes={lignes} materiaux={[]} />}
      {achetes.length > 0 && <ul className="quincaillerie">{achetes.map((p) => <li key={p.id}><b>1</b> {p.nom}</li>)}</ul>}
      {e.quincaillerie.length > 0 && <ListeQuincaillerie l={e.quincaillerie} />}
      <ul className="puces-texte">
        {e.consignes.map((t) => <li key={t}>{avecReperes(t, connus)}</li>)}
        {vissage(e, n.reperes).map((t) => <li key={t}>{avecReperes(t, connus)}</li>)}
        {[...cotes].map(([r, t]) => <li key={r}>{r && <><b>{r}</b> : </>}{t.join(' ; ')}.</li>)}
        {precision && <li>{precision}</li>}
      </ul>
      {e.alertes.map((t) => <p className="alerte-etape" key={t}><TriangleAlert />{t}</p>)}
    </section>
  )
}

const LARGEUR = 1000
function Figure({ d, titre }: { d?: Dessin; titre: string }) {
  const H = LARGEUR / FORMAT
  if (!d) return <div className="dessin attente" style={{ aspectRatio: FORMAT }}>Dessin en cours…</div>
  return <figure className="dessin">
    <svg viewBox={`0 0 ${LARGEUR} ${H}`} role="img" aria-label={`Dessin : ${titre}`}>
      <image href={d.image} width={LARGEUR} height={H} />
      {d.etiquettes.map((x, k) => {
        const [ax, ay, bx, by] = [x.px * LARGEUR, x.py * H, (x.fleche?.[0] ?? 0) * LARGEUR, (x.fleche?.[1] ?? 0) * H]
        const t = Math.hypot(bx - ax, by - ay) || 1, [ux, uy] = [(bx - ax) / t, (by - ay) / t]
        return x.fleche && t > 30 && <g key={k} className="fleche"><path d={`M${ax} ${ay}L${bx - ux * 14} ${by - uy * 14}`} />
          <polygon points={`${bx},${by} ${bx - ux * 22 - uy * 11},${by - uy * 22 + ux * 11} ${bx - ux * 22 + uy * 11},${by - uy * 22 - ux * 11}`} /></g>
      })}
      {d.etiquettes.map((x, k) => {
        const [cx, cy] = [x.x * LARGEUR, x.y * H], l = Math.max(54, x.texte.length * 16.5 + 24)
        return <g key={k} className={x.nouvelle ? 'etiquette' : 'etiquette deja'}>
          {(x.x !== x.px || x.y !== x.py) && <><path d={`M${cx} ${cy}L${x.px * LARGEUR} ${x.py * H}`} /><circle cx={x.px * LARGEUR} cy={x.py * H} r={5} /></>}
          <rect x={cx - l / 2} y={cy - 24} width={l} height={48} rx={24} /><text x={cx} y={cy} dy="0.36em">{x.texte}</text>
        </g>
      })}
    </svg>
    {d.dos && <figcaption>Vu de l’arrière</figcaption>}
  </figure>
}

/** Panneau à plat, avec ses trous et ses ouvertures. */
function Percage({ p, piece, r }: { p: EtapeNotice['percages'][number]; piece: Piece; r: string }) {
  const [au, av] = axesPlan(piece.axe), l = piece.taille[au], h = piece.taille[av], t = Math.max(l, h) / 60
  const x = (u: number) => (p.retourne ? l - u : u)
  const contour = piece.contour ?? [[0, 0], [l, 0], [l, h], [0, h]]
  return <figure className="percage">
    <svg viewBox={`${-t} ${-t} ${l + 2 * t} ${h + 2 * t}`} role="img" aria-label={`Perçages de ${r}`}>
      <polygon points={contour.map(([u, v]) => `${x(u)},${h - v}`).join(' ')} fill={teinte(r)} stroke="#24211c" strokeWidth={t / 4} />
      {piece.decoupes.map((d) => d.forme === 'rond' ? <circle key={d.id} cx={x(d.u)} cy={h - d.v} r={d.l / 2} fill="#fff" stroke="#c0562a" strokeWidth={t / 3} />
        : <rect key={d.id} x={p.retourne ? l - d.u - d.l : d.u} y={h - d.v - d.h} width={d.l} height={d.h} fill="#fff" stroke="#c0562a" strokeWidth={t / 3} />)}
      {p.trous.map((q, k) => <circle key={k} cx={x(q.u)} cy={h - q.v} r={Math.max(q.d / 2, t * 0.6)} fill="#c0562a" />)}
    </svg>
    <figcaption><b>{r}</b> {piece.nom} : {p.texte}{p.trous.length > 0 && ', vu de la face intérieure'}.</figcaption>
  </figure>
}
