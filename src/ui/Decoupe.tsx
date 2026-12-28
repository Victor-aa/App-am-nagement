import { FileDown, Layers, Table } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { changerMateriau, changerMateriaux, dire, modifierProjet, useEtat } from '../etat/etat'
import { nomFichier } from '../etat/fichiers'
import { instancesReelles, paroiEstimee } from '../modele/adaptation'
import { listeCourses, type Courses } from '../modele/courses'
import { listeDebit, type Achat, type Ligne } from '../modele/debit'
import type { Materiau, Vehicule } from '../modele/types'
import { nouvelId } from '../modele/types'
import type { Panneau } from '../optim/decoupe'
import type { Demande, PlanMateriau } from '../optim/plan'
import { enOctets, pont } from '../plateforme'
import { ListeCourses, Precautions, PrixArticles, PrixMateriau } from './Courses'
import { Cote, Fenetre, mm, nombre, Section, Texte } from './commun'

const TEINTES = ['#cfe0d5', '#f2dcc4', '#d3e0ea', '#efe3b8', '#e9d5dc', '#dbe0c2', '#dcd8ea', '#f0d0c4']
const lettreDe = (repere: string) => repere.replace(/\d+$/, '')
const teinte = (repere: string) => TEINTES[(lettreDe(repere).charCodeAt(0) - 65 + TEINTES.length) % TEINTES.length]

export function Decoupe() {
  const { projet } = useEtat()
  const { lignes, achats } = useMemo(() => listeDebit(instancesReelles(projet)), [projet.instances, projet.vehicule])
  const [plans, setPlans] = useState<PlanMateriau[] | null>(null)
  const [materiaux, setMateriaux] = useState<'prix' | 'formats' | null>(null)

  // Changer un prix ne change pas les plans : inutile de relancer le calcul.
  const sansPrix = JSON.stringify(projet.materiaux.map((m) => ({ ...m, prix: null })))
  useEffect(() => {
    setPlans(lignes.length ? null : [])
    if (!lignes.length) return
    const w = new Worker(new URL('../optim/travailleur.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<PlanMateriau[]>) => { setPlans(e.data); w.terminate() }
    w.onerror = () => { dire('Le calcul des découpes a échoué. Change une cote puis reviens ici pour le relancer.', true); w.terminate() }
    w.postMessage({ lignes, materiaux: projet.materiaux, reglages: projet.reglages, dureeMs: 2500 } satisfies Demande)
    return () => w.terminate()
  }, [lignes, sansPrix, projet.reglages])
  const courses = useMemo(() => plans && listeCourses(plans, achats, projet.materiaux, projet.prix), [plans, achats, projet.materiaux, projet.prix])
  const vide = !lignes.length && !achats.length

  const reglage = (cle: 'trait' | 'bord', v: number) => modifierProjet((p) => ({ ...p, reglages: { ...p.reglages, [cle]: v } }))
  const csv = async () => {
    const cel = (x: string | number) => { const s = typeof x === 'number' ? String(x).replace('.', ',') : /^[=+\-@]/.test(x) ? `'${x}` : x; return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
    const nomMat = (id: string) => projet.materiaux.find((m) => m.id === id)?.nom ?? id
    const t: (string | number)[][] = [['Repère', 'Meuble', 'Pièce', 'Quantité', 'Matériau', 'Longueur mm', 'Largeur mm', 'Découpes', 'Forme, points depuis le coin bas gauche'],
      ...lignes.map((l) => [l.repere, l.meuble, l.nom, l.quantite, nomMat(l.materiau), l.l, l.h || '', texteDecoupes(l), l.contour?.map(([u, v]) => `${mm(u)} / ${mm(v)}`).join(', ') ?? '']), [], ['Liste de courses', 'Rayon', 'Quantité', 'Remarque', 'Prix unitaire ou du lot', 'Total', 'Origine du prix'],
      ...(courses?.rayons.flatMap((r) => r.lignes.map((l) => [l.nom, r.nom, l.quantite, l.note, l.prix ?? '', l.total === null ? '' : Math.round(l.total * 100) / 100, l.prix === null ? 'à saisir' : l.saisi ? 'saisi' : 'indicatif'])) ?? []),
      ['Total estimé', '', '', '', '', Math.round((courses?.total ?? 0) * 100) / 100]]
    const nom = await pont.enregistrerSous(`${nomFichier(projet.nom)} - débit`, 'csv', enOctets('\ufeff' + t.map((r) => r.map(cel).join(';')).join('\r\n')))
    if (nom) dire(`Liste enregistrée : ${nom}`)
  }

  return (
    <main className="debit">
      <aside className="panneau">
        <div className="defile">
          {courses && !vide && <Section titre="À acheter"><ListeCourses courses={courses} modifier={() => setMateriaux('prix')} /></Section>}
          <Section titre="Réglages de coupe">
            <Cote nom="Trait de scie" valeur={projet.reglages.trait} min={0} max={10} pas={0.5} surChange={(v) => reglage('trait', v)} />
            <Cote nom="Bord à retirer" valeur={projet.reglages.bord} min={0} max={50} pas={5} surChange={(v) => reglage('bord', v)} />
            <p className="aide">Le trait de scie est l’épaisseur de ta lame. Retire les bords si tes panneaux sont abîmés.</p>
            <button onClick={() => setMateriaux('formats')}><Layers />Matériaux, formats et prix</button>
          </Section>
          <div className="actions">
            <button className="principal" disabled={!courses || vide} onClick={() => void pont.pdf(`${nomFichier(projet.nom)} - découpe`).then((n) => { if (n) dire(`PDF enregistré : ${n}`) })}><FileDown />Exporter en PDF</button>
            <button disabled={!courses || vide} onClick={() => void csv()}><Table />Exporter la liste en CSV</button>
          </div>
        </div>
      </aside>
      <div className="feuilles">
        {vide ? <div className="vide"><h2>Rien à découper pour l’instant</h2><p>Place des meubles dans ton véhicule : le bois nécessaire et les plans de découpe apparaissent ici.</p></div>
          : !plans || !courses ? <div className="vide"><h2>Recherche du meilleur découpage…</h2><p>{lignes.reduce((s, l) => s + l.quantite, 0)} pièces à placer.</p></div>
            : <Document plans={plans} lignes={lignes} achats={achats} courses={courses} nom={projet.nom} trait={projet.reglages.trait} vehicule={projet.vehicule} />}
      </div>
      {materiaux && <Materiaux achats={achats} articlesDabord={materiaux === 'prix'} fermer={() => setMateriaux(null)} />}
    </main>
  )
}

const texteDecoupes = (l: Ligne) => l.decoupes.map((d) => (d.forme === 'rond' ? `trou Ø ${mm(d.l)} à ${mm(d.u)} / ${mm(d.v)}` : `ouverture ${mm(d.l)} × ${mm(d.h)} à ${mm(d.u)} / ${mm(d.v)}`)).join(', ')

function Document({ plans, lignes, achats, courses, nom, trait, vehicule }: { plans: PlanMateriau[]; lignes: Ligne[]; achats: Achat[]; courses: Courses; nom: string; trait: number; vehicule: Vehicule }) {
  const meubles = [...new Map(lignes.map((l) => [lettreDe(l.repere), l.meuble]))]
  const formes = lignes.filter((l) => l.contour)
  const impossibles = plans.flatMap((p) => (p.panneaux ?? p.barres)!.impossibles.map((r) => ({ r, m: p.materiau })))
  return (
    <article className="document">
      <header className="doc-titre"><h1>{nom}</h1><p>Plan de découpe, trait de scie {mm(trait)} mm</p></header>
      <p className="legende">{meubles.map(([l, m]) => <span key={l}><i style={{ background: teinte(l) }}>{l}</i>{m}</span>)}</p>
      <div className="achats-imprimes"><h2>À acheter</h2><ListeCourses courses={courses} /></div>
      <Precautions achats={achats} />
      {impossibles.length > 0 && <div className="alerte-bloc"><b>Pièces plus grandes que le matériau vendu</b>
        <ul>{[...new Set(impossibles.map((x) => `${x.r}, ${lignes.find((l) => l.repere === x.r)?.nom} : ne rentre pas dans ${x.m.nom} (${nombre(x.m.longueur)}${x.m.genre === 'panneau' ? ` × ${nombre(x.m.largeur)}` : ''} mm)`))].map((t) => <li key={t}>{t}</li>)}</ul></div>}
      {formes.length > 0 && paroiEstimee(vehicule) && <div className="alerte-bloc"><b>Avant de couper, mesure ta paroi</b>
        <p>La forme des parois du {vehicule.marque} {vehicule.modele} est estimée. Reporte tes mesures dans « Corriger les cotes », puis essaie un gabarit en carton pour {formes.map((l) => l.repere).join(', ')}.</p></div>}
      {plans.map((p) => p.panneaux ? p.panneaux.panneaux.map((f, k) => <Feuille key={p.materiau.id + k} f={f} p={p} k={k} lignes={lignes} />)
        : <section className="feuille" key={p.materiau.id}>
          <h2>{p.materiau.nom}<small>{p.nombre} × {nombre(p.materiau.longueur)} mm</small></h2>
          <div className="barres">{p.barres!.barres.map((b, i) => <div className="barre-ligne" key={i}><em>{i + 1}</em><div className="barre-dessin">
            {b.morceaux.map((m, j) => <span key={j} style={{ left: `${(m.debut / p.materiau.longueur) * 100}%`, width: `${(m.longueur / p.materiau.longueur) * 100}%`, background: teinte(m.cle) }} title={`${m.cle} : ${mm(m.longueur)} mm`}>{m.longueur / p.materiau.longueur > 0.07 && <><b>{m.cle}</b> {mm(m.longueur)}</>}</span>)}
          </div><small>reste {mm(b.reste)}</small></div>)}</div>
        </section>)}
      {formes.length > 0 && <section className="feuille gabarits-feuille">
        <h2>Pièces recoupées selon la paroi</h2>
        <p className="aide">Coupe d’abord le rectangle, puis reporte les points depuis le coin repéré en noir, le même que sur les plans, et relie-les.</p>
        <div className="gabarits">{formes.map((l) => <Gabarit key={l.repere} l={l} />)}</div>
      </section>}
      {!lignes.length && <p className="aide">Aucune pièce de bois à découper dans ce projet.</p>}
      {lignes.length > 0 && <section className="feuille liste-debit">
        <h2>Liste des pièces</h2>
        <table><thead><tr><th>Repère</th><th>Meuble</th><th>Pièce</th><th className="n">Qté</th><th>Matériau</th><th className="n">Longueur</th><th className="n">Largeur</th></tr></thead>
          <tbody>{lignes.map((l) => <tr key={l.repere}><td><i style={{ background: teinte(l.repere) }}>{l.repere}</i></td><td>{l.meuble}</td><td>{l.nom}{l.decoupes.length > 0 && <small>{texteDecoupes(l)}</small>}{l.contour && <small>recoupée selon la paroi</small>}</td><td className="n">{l.quantite}</td>
            <td>{plans.find((p) => p.materiau.id === l.materiau)?.materiau.nom}</td><td className="n">{mm(l.l)}</td><td className="n">{l.h ? mm(l.h) : ''}</td></tr>)}</tbody></table>
      </section>}
    </article>
  )
}

const COINS = ['arrière et bas du meuble', 'gauche et arrière du meuble', 'gauche et bas du meuble, vu de face']

/** Dessin coté d'une pièce qui n'est plus un rectangle. */
function Gabarit({ l }: { l: Ligne }) {
  const c = l.contour!
  const t = Math.max(l.l, l.h) / 22
  const cu = c.reduce((s, p) => s + p[0], 0) / c.length, cv = c.reduce((s, p) => s + p[1], 0) / c.length
  return (
    <figure className="gabarit">
      <figcaption><b><i style={{ background: teinte(l.repere) }}>{l.repere}</i> {l.nom}</b><span>{mm(l.l)} × {mm(l.h)} mm{l.quantite > 1 && `, ${l.quantite} pièces`}</span></figcaption>
      <svg viewBox={`${-t * 2} ${-t * 2} ${l.l + t * 4} ${l.h + t * 4}`} role="img" aria-label={`Forme de la pièce ${l.repere}`}>
        <rect width={l.l} height={l.h} fill="none" stroke="#a39c8f" strokeWidth={t / 12} strokeDasharray={t / 2} />
        <polygon points={c.map(([u, v]) => `${u},${l.h - v}`).join(' ')} fill={teinte(l.repere)} stroke="#c0562a" strokeWidth={t / 6} strokeLinejoin="round" />
        {l.decoupes.map((d) => d.forme === 'rond' ? <circle key={d.id} cx={d.u} cy={l.h - d.v} r={d.l / 2} fill="#fff" stroke="#c0562a" strokeWidth={t / 9} />
          : <rect key={d.id} x={d.u} y={l.h - d.v - d.h} width={d.l} height={d.h} fill="#fff" stroke="#c0562a" strokeWidth={t / 9} />)}
        <circle cx={0} cy={l.h} r={t * 0.35} fill="#24211c" />
        {c.map(([u, v], k) => {
          const d = Math.hypot(u - cu, v - cv) || 1
          return <text key={k} x={u + ((u - cu) / d) * t * 1.1} y={l.h - v - ((v - cv) / d) * t * 1.1} fontSize={t * 1.2} fontWeight="600" textAnchor="middle" dominantBaseline="central" fill="#24211c">{k + 1}</text>
        })}
      </svg>
      <table><thead><tr><th>Point</th><th className="n">Vers la droite</th><th className="n">Vers le haut</th></tr></thead>
        <tbody>{c.map(([u, v], k) => <tr key={k}><td>{k + 1}</td><td className="n">{mm(u)}</td><td className="n">{mm(v)}</td></tr>)}</tbody></table>
      <small>Coin noir : {COINS[l.axe!]}.</small>
    </figure>
  )
}

function Feuille({ f, p, k, lignes }: { f: Panneau; p: PlanMateriau; k: number; lignes: Ligne[] }) {
  const m = p.materiau, W = m.longueur, H = m.largeur
  const occupe = f.placees.reduce((s, x) => s + x.l * x.h, 0) / (W * H)
  const t = W / 95
  const restes = f.libres.filter((z) => Math.min(z.l, z.h) >= 150 && z.l * z.h >= 90000).sort((a, b) => b.l * b.h - a.l * a.h)
  return (
    <section className="feuille">
      <h2>{m.nom}<small>panneau {k + 1} sur {p.nombre}, {nombre(W)} × {nombre(H)} mm, {nombre(occupe * 100)} % utilisé</small></h2>
      <svg viewBox={`${-t * 2.4} ${-t * 2.4} ${W + t * 3} ${H + t * 3}`} role="img" aria-label={`Plan de découpe du panneau ${k + 1}`}>
        <defs><pattern id="hachure" width="36" height="36" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="36" height="36" fill="#fff" /><path d="M0 0V36" stroke="#d8d2c6" strokeWidth="5" /></pattern></defs>
        <rect width={W} height={H} fill="url(#hachure)" stroke="#2b2721" strokeWidth={t / 8} />
        <text x={W / 2} y={-t * 0.8} fontSize={t * 1.1} textAnchor="middle" fill="#6b655a">{nombre(W)}</text>
        <text transform={`translate(${-t * 0.8} ${H / 2}) rotate(-90)`} fontSize={t * 1.1} textAnchor="middle" fill="#6b655a">{nombre(H)}</text>
        {restes.map((z, i) => <text key={i} x={z.x + z.l / 2} y={z.y + z.h / 2} fontSize={t} textAnchor="middle" dominantBaseline="middle" fill="#6b655a" stroke="#fff" strokeWidth={t / 2.5} paintOrder="stroke">{z.l < t * 9 ? mm(Math.floor(z.l)) : `chute ${mm(Math.floor(z.l))} × ${mm(Math.floor(z.h))}`}</text>)}
        {f.placees.map((x, i) => {
          const l = lignes.find((q) => q.repere === x.cle)!
          const petit = Math.min(x.l, x.h)
          const debout = x.h > x.l * 1.3 && x.l < t * 9
          const [lg, ht] = debout ? [x.h, x.l] : [x.l, x.h]
          const c = Math.min(t * 1.5, petit * 0.42, lg / 6)
          // Une pièce couchée sur le panneau voit ses découpes tourner avec elle.
          const couche = (l.fil === 'v') !== x.tournee
          return <g key={i}>
            <rect x={x.x} y={x.y} width={x.l} height={x.h} fill={teinte(x.cle)} stroke="#2b2721" strokeWidth={t / 14} />
            {/* Le dessin garde le même endroit que les gabarits : le coin d'origine est en bas à gauche, ou en haut à gauche pour une pièce couchée. */}
            {l.contour && <polygon points={l.contour.map(([u, v]) => (couche ? `${x.x + v},${x.y + u}` : `${x.x + u},${x.y + x.h - v}`)).join(' ')} fill="none" stroke="#c0562a" strokeWidth={t / 7} strokeLinejoin="round" />}
            {l.contour && <circle cx={x.x} cy={couche ? x.y : x.y + x.h} r={t / 3} fill="#24211c" />}
            {l.decoupes.map((d) => { const [a, b, w, h] = couche ? [d.v, d.u, d.h, d.l] : [d.u, x.h - d.v - (d.forme === 'rond' ? 0 : d.h), d.l, d.h]
              return d.forme === 'rond' ? <circle key={d.id} cx={x.x + a} cy={x.y + b} r={d.l / 2} fill="none" stroke="#c0562a" strokeWidth={t / 9} strokeDasharray={t / 2} />
                : <rect key={d.id} x={x.x + a} y={x.y + b} width={w} height={h} fill="none" stroke="#c0562a" strokeWidth={t / 9} strokeDasharray={t / 2} /> })}
            <g transform={`translate(${x.x + x.l / 2} ${x.y + x.h / 2})${debout ? ' rotate(-90)' : ''}`} textAnchor="middle" fill="#24211c">
              {ht > c * 2.6 ? <><text fontSize={c * 1.15} fontWeight="600" y={-c * 0.15}>{x.cle}</text><text fontSize={c * 0.85} y={c * 0.95}>{mm(debout ? x.h : x.l)} × {mm(debout ? x.l : x.h)}</text></>
                : <text fontSize={Math.min(c, ht * 0.6)} dominantBaseline="middle"><tspan fontWeight="600">{x.cle}</tspan> {lg > t * 9 && `${mm(lg)} × ${mm(ht)}`}</text>}
            </g></g>
        })}
        {f.coupes.map((c, i) => {
          const [x, y] = c.sens === 'x' ? [c.pos, c.de] : [c.de, c.pos]
          const [bx, by] = c.sens === 'x' ? [x, y + Math.min(t * 0.9, (c.a - c.de) / 2)] : [x + Math.min(t * 0.9, (c.a - c.de) / 2), y]
          return <g key={i}>
            <line x1={x} y1={y} x2={c.sens === 'x' ? x : c.a} y2={c.sens === 'x' ? c.a : y} stroke="#2c5f4c" strokeWidth={t / 9} />
            <circle cx={bx} cy={by} r={t * 0.62} fill="#2c5f4c" /><text x={bx} y={by} fontSize={t * 0.72} fill="#fff" textAnchor="middle" dominantBaseline="central">{i + 1}</text>
          </g>
        })}
      </svg>
      <details><summary>Ordre des coupes ({f.coupes.length})</summary>
        <p className="aide">Pose le trait de scie juste après la cote, côté chute.</p>
        <ol className="coupes">{f.coupes.map((c, i) => <li key={i}>Morceau {mm(c.morceau.l)} × {mm(c.morceau.h)} : <b>{mm(c.cote)} mm</b> du bord {c.sens === 'x' ? 'gauche' : 'haut'}.</li>)}</ol>
      </details>
      {restes.length > 0 && <p className="aide">Chutes réutilisables : {restes.map((z) => `${mm(Math.floor(z.l))} × ${mm(Math.floor(z.h))} mm`).join(', ')}.</p>}
    </section>
  )
}

function Materiaux({ achats, articlesDabord, fermer }: { achats: Achat[]; articlesDabord: boolean; fermer: () => void }) {
  const { projet } = useEtat()
  const utilises = new Set(projet.instances.flatMap((i) => i.meuble.pieces.map((p) => p.materiau)))
  const ajouter = (genre: Materiau['genre']) => changerMateriaux([...projet.materiaux, genre === 'panneau'
    ? { id: nouvelId('mat'), nom: 'Nouveau panneau', genre, epaisseur: 18, longueur: 2500, largeur: 1220, densite: 550, prix: null, couleur: '#d2b48a', fil: false }
    : { id: nouvelId('mat'), nom: 'Nouvelle barre', genre, epaisseur: 30, longueur: 2400, largeur: 30, densite: 450, prix: null, couleur: '#dcbc86', fil: false }])
  return (
    <Fenetre titre="Matériaux, formats et prix" fermer={fermer} large>
      <p className="aide">Reporte les formats et les prix de ton magasin, ou 0 € pour ce que tu as déjà. Changer une épaisseur recalcule les meubles qui utilisent ce matériau.</p>
      <div className="tableau-mat">
        {articlesDabord && <PrixArticles achats={achats} />}
        <table><thead><tr><th>Matériau</th><th>Épaisseur</th><th>Longueur</th><th>Largeur</th><th>Densité</th><th>Prix unitaire</th><th>Veiné</th><th /></tr></thead>
          <tbody>{projet.materiaux.map((m) => <tr key={m.id}>
            <td><div className="mat-nom"><input type="color" aria-label="Couleur" value={m.couleur} onChange={(e) => changerMateriau({ ...m, couleur: e.target.value })} /><Texte cache nom="Nom" valeur={m.nom} surChange={(nom) => changerMateriau({ ...m, nom })} /></div></td>
            <td><Cote nom="" valeur={m.epaisseur} min={1} max={100} pas={1} surChange={(epaisseur) => changerMateriau({ ...m, epaisseur })} /></td>
            <td><Cote nom="" valeur={m.longueur} min={100} surChange={(longueur) => changerMateriau({ ...m, longueur })} /></td>
            <td><Cote nom="" valeur={m.largeur} min={1} surChange={(largeur) => changerMateriau({ ...m, largeur })} /></td>
            <td><Cote nom="" valeur={m.densite} unite="kg/m³" min={1} surChange={(densite) => changerMateriau({ ...m, densite })} /></td>
            <td><PrixMateriau m={m} /></td>
            <td>{m.genre === 'panneau' && <input type="checkbox" aria-label="Veiné" checked={m.fil} onChange={(e) => changerMateriau({ ...m, fil: e.target.checked })} />}</td>
            <td>{m.id.startsWith('mat') && !utilises.has(m.id) && <button className="lien" onClick={() => changerMateriaux(projet.materiaux.filter((x) => x.id !== m.id))}>Retirer</button>}</td>
          </tr>)}</tbody></table>
        {!articlesDabord && <PrixArticles achats={achats} />}
      </div>
      <footer><button onClick={() => ajouter('panneau')}>Ajouter un panneau</button><button onClick={() => ajouter('barre')}>Ajouter une barre</button><button className="principal" onClick={fermer}>Terminé</button></footer>
    </Fenetre>
  )
}
