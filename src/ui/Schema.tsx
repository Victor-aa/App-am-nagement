import '../schema.css'
import { Plus } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { dire, poserMeuble, useEtat } from '../etat/etat'
import { etapesBranchement, type Bloc, type Cablage, type Fil, type Manque } from '../modele/cablage'
import { construireMeuble, modele } from '../modele/meublesPrets'
import { nombre } from './commun'

/** Un nombre reste avec son unité, et « barre » avec son signe. */
const insecable = (t: string) => t.replace(/(\d) (?=(?:Ah|W|A|V|L|kW|litres|kg)\b)/g, '$1\u00a0').replace(/(barre) (?=[+−])/gi, '$1\u00a0')
const dec = (n: number) => nombre(n, Math.abs(n * 10) % 10 >= 0.5 && Math.abs(n * 10) % 10 < 9.5 ? 1 : 0)
const cable = (f: Fil) => [f.section !== null && `${f.genre === '230V' ? '3 × ' : ''}${dec(f.section)} mm²`, f.metres !== null && `${dec(f.metres)} m`].filter(Boolean).join(', ')

/** Coupe un nom en lignes d'au plus `max` caractères. */
export function enLignes(t: string, max: number): string[] {
  const l: string[] = []
  for (const mot of insecable(t).split(' ')) {
    if (l.length && `${l[l.length - 1]} ${mot}`.length <= max) l[l.length - 1] += ` ${mot}`
    else l.push(mot)
  }
  return l
}

// Colonnes du dessin.
const X = { source: 16, appareil: 250, plus: 660, moins: 700, tableau: 850, bout: 1166 }
const L = { source: 170, appareil: 176, tableau: 166, bout: 218 }
/** Caractères par ligne dans une boîte : nom, puis précision. */
const place = (l: number) => [Math.floor((l - 12) / 8.6), Math.floor((l - 12) / 7.4)]
const ECART = 13

function Boite({ x, y, l, h, b, second }: { x: number; y: number; l: number; h: number; b: { nom: string; absent?: string }; second?: string }) {
  const [gros, petit] = place(l), nom = enLignes(b.nom, gros), sous = b.absent ? ['à ajouter'] : second ? enLignes(second, petit) : []
  const n = nom.length + sous.length, pas = 17.5
  return <g className={b.absent ? 'boite absent' : 'boite'}>
    <rect x={x} y={y - h / 2} width={l} height={h} rx={9} />
    {[...nom, ...sous].map((t, k) => <text key={k} className={k >= nom.length ? 'second' : undefined} x={x + l / 2} y={y + (k - (n - 1) / 2) * pas} dy="0.35em">{t}</text>)}
  </g>
}
const Fusible = ({ x, y, a }: { x: number; y: number; a: number }) => <g className="fusible"><rect x={x - 19} y={y - 7} width={38} height={14} rx={3} /><path d={`M${x - 19} ${y}h38`} /><text x={x} y={y - 12}>{dec(a)} A</text></g>
const Numero = ({ x, y, n }: { x: number; y: number; n: number }) => <><circle className="rond" cx={x} cy={y} r={11.5} /><text className="numero-fil" x={x} y={y}>{n}</text></>
/** Numéro posé sur le fil, câble écrit au-dessus. */
const Repere = ({ x, y, f }: { x: number; y: number; f: Fil }) => <><Numero x={x} y={y} n={f.numero} /><text className="cable" x={x + 17} y={y - 9}>{cable(f)}</text></>
const Point = ({ x, y, c }: { x: number; y: number; c: 'rouge' | 'noir' }) => <circle className={c} cx={x} cy={y} r={7.5} stroke="#fff" strokeWidth={2.5} />

/** Hauteur d'une rangée selon ce qui est écrit dans la boîte du bout. */
const hauteurBout = (b: Bloc) => { const [gros, petit] = place(L.bout); return Math.max(46, (enLignes(b.nom, gros).length + (b.absent ? 1 : b.branche ? enLignes(b.branche, petit).length : 0)) * 17.5 + 12) }

function Dessin({ c }: { c: Cablage }) {
  const fils: ReactNode[] = [], boites: ReactNode[] = [], points: ReactNode[] = []
  const HAUT = 44
  let k = 0
  const cle = () => k++

  /* À gauche : ce qui donne du courant. */
  let y = HAUT + 40
  /** Hauteurs où un fil noir passe d'une barre à l'autre : un fil rouge de droite n'y passe pas. */
  const noirs: number[] = []
  const degage = (yy: number) => { while (noirs.some((n) => Math.abs(n - (yy - ECART)) < 15)) yy += 3; return yy }
  const versBarre = (b: Bloc, yy: number) => {
    noirs.push(yy + ECART)
    const d = X.appareil + L.appareil, h = yy - ECART, f = b.fil!
    fils.push(<path key={cle()} className="plus" d={`M${d} ${h}H${X.plus}`} />, <path key={cle()} className="moins" d={`M${d} ${yy + ECART}H${X.moins}`} />)
    points.push(<Point key={cle()} x={X.plus} y={h} c="rouge" />, <Point key={cle()} x={X.moins} y={yy + ECART} c="noir" />, <Repere key={cle()} x={d + 18} y={h} f={f} />)
    points.push(<Fusible key={cle()} x={X.plus - 38} y={h} a={f.fusibles[f.fusibles.length - 1]} />)
  }
  const deux = (x1: number, x2: number, yy: number, genre: 'plus' | 'secteur') => {
    if (genre === 'secteur') { fils.push(<path key={cle()} className="secteur" d={`M${x1} ${yy}H${x2}`} />); return }
    fils.push(<path key={cle()} className="plus" d={`M${x1} ${yy - ECART}H${x2}`} />, <path key={cle()} className="moins" d={`M${x1} ${yy + ECART}H${x2}`} />)
  }
  const gauche = 98, fs = X.source + L.source
  for (const b of c.batteries) {
    versBarre(b, y)
    // Le fusible reste contre la batterie, avant le coupe-batterie.
    points.pop()
    const h = y - ECART
    points.push(<Fusible key={cle()} x={X.plus - 92} y={h} a={b.fil!.fusibles[0]} />,
      <g key={cle()}><circle className="coupe" cx={X.plus - 44} cy={h} r={13} /><path className="moins" d={`M${X.plus - 53} ${h}l16 -8`} /><text className="cable" x={X.plus - 16} y={y + ECART + 18} textAnchor="end">coupe-batterie</text></g>)
    boites.push(<Boite key={cle()} x={X.appareil} y={y} l={L.appareil} h={62} b={b} />)
    y += gauche
  }
  for (const b of c.route) {
    versBarre(b, y)
    deux(fs, X.appareil, y, 'plus')
    points.push(<Fusible key={cle()} x={fs + 38} y={y - ECART} a={b.fil!.fusibles[0]} />)
    boites.push(<Boite key={cle()} x={X.source} y={y} l={L.source} h={62} b={{ nom: 'Batterie du véhicule' }} second="d’origine" />, <Boite key={cle()} x={X.appareil} y={y} l={L.appareil} h={62} b={b} />)
    y += gauche
  }
  for (const b of c.solaires) {
    versBarre(b, y)
    boites.push(<Boite key={cle()} x={X.appareil} y={y} l={L.appareil} h={62} b={b} />)
    b.enfants.forEach((q, n) => {
      const yy = y + n * gauche
      if (!n) deux(fs, X.appareil, yy, 'plus')
      else for (const [s, x] of [[-1, X.appareil - 26], [1, X.appareil - 14]] as const) {
        fils.push(<path key={cle()} className={s < 0 ? 'plus' : 'moins'} d={`M${fs} ${yy + s * ECART}H${x}V${y + s * ECART}`} />)
        points.push(<circle key={cle()} className={s < 0 ? 'rouge' : 'noir'} cx={x} cy={y + s * ECART} r={4} />)
      }
      points.push(<Numero key={cle()} x={fs + 17} y={yy - ECART} n={q.fil!.numero} />)
      boites.push(<Boite key={cle()} x={X.source} y={yy} l={L.source} h={62} b={q} second={cable(q.fil!)} />)
    })
    y += gauche * Math.max(1, b.enfants.length)
  }
  for (const b of c.bornes) {
    versBarre(b, y)
    deux(fs, X.appareil, y, 'secteur')
    boites.push(<Boite key={cle()} x={X.source} y={y} l={L.source} h={66} b={{ nom: 'Prise extérieure 230 V' }} second="et différentiel 30 mA" />, <Boite key={cle()} x={X.appareil} y={y} l={L.appareil} h={62} b={b} />)
    y += gauche
  }
  const basGauche = y - 40

  /* À droite : ce qui en consomme. */
  y = HAUT + 40
  const deBarre = (b: Bloc, yy: number, xx: number) => {
    const h = yy - ECART, f = b.fil!
    fils.push(<path key={cle()} className="plus" d={`M${X.plus} ${h}H${xx}`} />, <path key={cle()} className="moins" d={`M${X.moins} ${yy + ECART}H${xx}`} />)
    points.push(<Point key={cle()} x={X.plus} y={h} c="rouge" />, <Point key={cle()} x={X.moins} y={yy + ECART} c="noir" />, <Fusible key={cle()} x={X.moins + 40} y={h} a={f.fusibles[0]} />)
    points.push(xx - X.moins > 200 ? <Repere key={cle()} x={X.moins + 84} y={h} f={f} />
      : <g key={cle()}><Numero x={X.moins + 84} y={h} n={f.numero} /><text className="cable" x={X.moins + 22} y={yy + ECART + 19}>{cable(f)}</text></g>)
  }
  for (const t of c.tableaux) {
    const hs = t.enfants.map((e) => hauteurBout(e) + 14), h = Math.max(96, hs.reduce((s, x) => s + x, 0) + 6), haut = y - 32, cy = degage(haut + h / 2), vide = !t.enfants.length
    deBarre(t, cy, X.tableau)
    const droite = X.tableau + L.tableau
    boites.push(<g key={cle()} className={t.absent ? 'boite absent' : 'boite'}><rect x={X.tableau} y={haut} width={L.tableau} height={h} rx={9} />
      {[...enLignes('Tableau 12 V', vide ? 18 : 12), ...enLignes('et boîte à fusibles', vide ? 20 : 13), ...(t.absent ? ['à ajouter'] : [])].map((x, n, l) =>
        <text key={n} className={n >= enLignes('Tableau 12 V', vide ? 18 : 12).length ? 'second' : undefined} x={X.tableau + (vide ? L.tableau / 2 : 52)} y={cy + (n - (l.length - 1) / 2) * 17.5} dy="0.35em">{x}</text>)}</g>)
    let yy = haut + 3
    t.enfants.forEach((e, n) => {
      const m = yy + hs[n] / 2
      fils.push(<path key={cle()} className="plus" d={`M${droite - 20} ${m - 8}H${X.bout}`} />, <path key={cle()} className="moins" d={`M${droite} ${m + 12}H${X.bout}`} />)
      points.push(<g key={cle()} className="fusible"><rect x={droite - 62} y={m - 19} width={54} height={22} rx={4} /><text x={droite - 35} y={m - 3}>{dec(e.fil!.fusibles[0])} A</text></g>, <Repere key={cle()} x={droite + 16} y={m - 8} f={e.fil!} />)
      boites.push(<Boite key={cle()} x={X.bout} y={m} l={L.bout} h={hs[n] - 12} b={e} second={e.branche} />)
      yy += hs[n]
    })
    y = haut + h + 58
  }
  for (const b of c.directs) {
    y = degage(y)
    deBarre(b, y, X.bout)
    boites.push(<Boite key={cle()} x={X.bout} y={y} l={L.bout} h={hauteurBout(b)} b={b} />)
    y += 84
  }
  for (const b of c.convertisseurs) {
    y = degage(y + 4)
    deBarre(b, y, X.tableau)
    boites.push(<Boite key={cle()} x={X.tableau} y={y} l={L.tableau} h={62} b={b} />)
    const d = X.tableau + L.tableau
    b.enfants.forEach((q, n) => {
      const yy = y + n * 62
      fils.push(<path key={cle()} className="secteur" d={n ? `M${d - 26} ${y + 31}V${yy}H${X.bout}` : `M${d} ${yy}H${X.bout}`} />)
      points.push(<Repere key={cle()} x={d + 16} y={yy} f={q.fil!} />)
      boites.push(<Boite key={cle()} x={X.bout} y={yy} l={L.bout} h={44} b={q} />)
    })
    y += Math.max(100, b.enfants.length * 62 + 40)
  }
  const bas = Math.max(basGauche, y - 40, HAUT + 90), masse = c.fils.find((f) => f.genre === 'masse')!
  const H = bas + 84
  return <svg className="schema-elec" viewBox={`0 0 1400 ${H}`} role="img" aria-label="Schéma électrique : les liaisons sont reprises dans le tableau des câbles, plus bas.">
    {fils}
    <rect className="barre-plus" x={X.plus - 6} y={HAUT} width={12} height={bas - HAUT} rx={4} />
    <rect className="barre-moins" x={X.moins - 6} y={HAUT} width={12} height={bas - HAUT} rx={4} />
    <text className="nom-barre rouge" x={X.plus - 6} y={HAUT - 14}>Barre +</text><text className="nom-barre" x={X.moins + 34} y={HAUT - 14}>Barre −</text>
    <path className="moins" d={`M${X.moins} ${bas}v40m-20 0h40m-32 8h24m-16 8h8`} />
    <Numero x={X.moins} y={bas + 20} n={masse.numero} /><text className="cable" x={X.moins + 20} y={bas + 25}>{cable(masse)}</text><text className="cable" x={X.moins + 30} y={bas + 50}>masse : carrosserie du van</text>
    {boites}{points}
  </svg>
}

const Trait = ({ c }: { c: string }) => <svg viewBox="0 0 28 16" aria-hidden><g className="schema-elec"><path className={c} d="M0 8h28" /></g></svg>

export function SchemaElectrique({ c }: { c: Cablage }) {
  const { projet } = useEtat()
  const etapes = useMemo(() => etapesBranchement(c), [c])
  const secteur = c.bornes.length + c.convertisseurs.length > 0, suppose = c.fils.some((f) => f.suppose)
  const ajouter = (m: Manque) => { poserMeuble(construireMeuble(modele(m.modele)!, projet.materiaux, { params: m.params })); dire(`${m.nom} dans le van et dans la liste de courses. Vérifie sa place.`) }
  return (
    <article className="document schema-doc">
      <header className="doc-titre"><h1>Schéma électrique</h1><p>{projet.nom}, {projet.vehicule.marque} {projet.vehicule.modele}. Tout ce qui est placé dans le van, et comment le brancher.</p></header>
      <section className="feuille">
        <div className="schema-cadre"><Dessin c={c} /></div>
        <p className="schema-legende"><span><Trait c="plus" />+ (câble rouge)</span><span><Trait c="moins" />− (câble noir)</span>{secteur && <span><Trait c="secteur" />230 V, danger</span>}
          <span>Un point : les fils se touchent. Sans point, ils se croisent seulement.</span><span>Un numéro vert : la ligne du tableau des câbles.</span></p>
      </section>
      {(c.manque.length > 0 || c.alertes.length > 0) && <div className="alerte-bloc a-corriger">
        {c.manque.length > 0 && <><b>Il manque {c.manque.length > 1 ? 'des éléments' : 'un élément'}, en pointillés sur le schéma</b>
          <ul className="a-ajouter">{c.manque.map((m, k) => <li key={k}><span><b>{m.nom}</b> : {m.raison}</span><button onClick={() => ajouter(m)}><Plus />Ajouter</button></li>)}</ul></>}
        {c.alertes.length > 0 && <><b>À corriger avant d’acheter</b><ul>{c.alertes.map((a) => <li key={a.texte}>{a.texte}</li>)}</ul></>}
      </div>}
      <div className="alerte-bloc garde"><b>Schéma estimé, à faire vérifier avant de brancher</b><ul>
        <li>Les courants sont ceux d’appareils courants, pas des tiens : la notice de chaque appareil passe avant ce schéma pour le câble et le fusible.</li>
        <li>Fais contrôler le tout par une personne compétente : un câble trop fin ou un fusible trop gros peut mettre le feu.</li>
        {secteur && <li>Le 230 V peut tuer : confie cette partie à un électricien, différentiel et terre compris.{c.convertisseurs.length > 0 && ' La sortie du convertisseur ne doit jamais toucher l’arrivée de la borne.'}</li>}
      </ul></div>
      <section className="feuille saut">
        <h2>Les câbles<small>longueur aller ; il en faut autant en rouge et en noir</small></h2>
        <table className="fils"><thead><tr><th>N°</th><th>De</th><th>Vers</th><th className="n">Longueur</th><th>Câble</th><th>Fusible</th><th className="n">Courant</th><th className="n">Perte</th></tr></thead>
          <tbody>{c.fils.map((f) => <tr key={f.numero}>
            <td><span className="numero-ligne">{f.numero}</span></td><td>{insecable(f.de)}</td><td>{insecable(f.vers)}</td>
            <td className="n">{f.metres === null ? 'à mesurer' : `${f.suppose ? 'environ ' : ''}${dec(f.metres)} m`}{f.minimum && <small className="court">au moins {dec(f.minimum)} m</small>}</td>
            <td>{f.genre === '230V' ? `3 × ${dec(f.section!)} mm², 230 V` : `${dec(f.section!)} mm²${f.genre === 'masse' ? ', noir' : ''}`}</td>
            <td>{f.fusibles.length > 1 ? `${f.fusibles.length} × ${dec(f.fusibles[0])} A, un à chaque bout` : f.fusibles.length ? `${dec(f.fusibles[0])} A` : ''}</td>
            <td className="n">{f.amperes === null ? '' : `${dec(f.amperes)} A`}</td><td className="n">{f.chute === null ? '' : `${nombre(f.chute, 1)} %`}</td>
          </tr>)}</tbody></table>
        <p className="aide">Chaque fusible protège son câble : pose-le sur le rouge, au plus près de la batterie ou de la barre +. {suppose && '« Environ » : longueur supposée d’après la place de l’appareil. '}Les longueurs suivent « Longueur du câble » dans les options des appareils : mesure le vrai trajet avant d’acheter.</p>
        {c.horsSchema.length > 0 && <><h3>Pas sur ce schéma</h3><ul className="puces-texte">{c.horsSchema.map((t) => <li key={t}>{t}</li>)}</ul></>}
      </section>
      <section className="feuille garde">
        <h2>À acheter en plus<small>pas encore dans ta liste de courses</small></h2>
        <ul className="puces-texte">{c.aPrevoir.map((a) => <li key={a.nom}>{a.quantite !== null && <b>{a.quantite}{a.nom.startsWith('Câble souple') ? ' m' : ''} </b>}{a.nom}{a.note && ` : ${a.note}`}.</li>)}</ul>
      </section>
      <section className="feuille garde">
        <h2>Dans quel ordre brancher</h2>
        <ol className="etapes-elec">{etapes.map((t) => <li key={t}>{t}</li>)}</ol>
      </section>
    </article>
  )
}
