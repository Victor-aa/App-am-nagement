import '../homologation.css'
import { Check, CircleHelp, ClipboardCheck, FileDown, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { changerHomologation, dire, useEtat } from '../etat/etat'
import { nomFichier } from '../etat/fichiers'
import { instancesReelles } from '../modele/adaptation'
import { controles, elementsPlan, equipementsRequis, ETAPES, piecesDossier, poidsHomologation, portesPlan, reglagesHomologation, RELEVE_LE, SOURCES_VASP, type ElementPlan, type Point } from '../modele/homologation'
import { toutMesure } from '../modele/mesures'
import { portesDe } from '../modele/passages'
import { chassis } from '../modele/poids'
import type { Projet } from '../modele/types'
import { pont } from '../plateforme'
import { Cote, Fenetre, insecables, mm, nombre, Section } from './commun'
import { nomVehicule } from './Vehicules'

const metres = (n: number) => `${nombre(n / 1000, 2)} m`
const ICONES = { oui: Check, voir: CircleHelp, non: X }
const ETATS = { oui: 'Bon', voir: 'À vérifier', non: 'Il manque quelque chose' }

function Points({ l }: { l: Point[] }) {
  return <ul className="vasp-points">{l.map((x) => {
    const Icone = ICONES[x.etat]
    return <li key={x.cle} className={x.etat}><Icone aria-hidden /><div><b>{insecables(x.nom)}<span className="invisible">, {ETATS[x.etat].toLowerCase()}</span></b><span>{insecables(x.texte)}</span></div></li>
  })}</ul>
}

/** Ce que l'état du projet veut dire pour le propriétaire du van. */
function conclusion(l: Point[]): string {
  const n = l.filter((x) => x.etat === 'non').length
  if (n) return `Il manque ${n === 1 ? 'un des quatre équipements' : `${n} des quatre équipements`} : tel quel, ton van n’est pas un camping-car pour l’administration. L’homologation n’est ni demandée, ni possible.`
  if (l.some((x) => x.etat === 'voir')) return 'Les quatre équipements sont presque réunis. S’ils sont tous fixés au van, l’homologation devient obligatoire.'
  return 'Ton projet réunit les quatre équipements. Fixés au van, ils rendent l’homologation obligatoire.'
}

/** Résumé dans le panneau du véhicule. */
export function ResumeHomologation() {
  const { projet } = useEtat()
  const [ouvert, setOuvert] = useState(false)
  const l = useMemo(() => equipementsRequis(projet), [projet])
  const la = l.filter((x) => x.etat !== 'non').length
  return (
    <Section titre="Homologation camping-car" guide="homologation">
      <p className="aide">{la === 4 ? insecables(conclusion(l)) : la ? `${la} des 4 équipements d’un camping-car sont dans ton projet.` : 'Pour passer ton van en camping-car sur la carte grise (VASP).'}</p>
      <button onClick={() => setOuvert(true)}><ClipboardCheck />Préparer mon dossier VASP</button>
      {ouvert && <FenetreHomologation projet={projet} fermer={() => setOuvert(false)} />}
    </Section>
  )
}

const Sources = () => <ul className="vasp-sources">{Object.values(SOURCES_VASP).map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.nom}</a></li>)}</ul>
const AVERTISSEMENT = `Règles françaises relevées le ${RELEVE_LE}. Cette fiche aide à préparer le dossier : seule la DREAL décide, et elle peut demander d’autres pièces.`

function FenetreHomologation({ projet, fermer }: { projet: Projet; fermer: () => void }) {
  const [imprime, setImprime] = useState(false)
  const r = reglagesHomologation(projet), requis = equipementsRequis(projet), pieces = piecesDossier(projet)
  const aFournir = pieces.filter((x) => x.requise), pretes = aFournir.filter((x) => r.pretes.includes(x.numero)).length
  const cocher = (n: number, oui: boolean) => changerHomologation({ pretes: oui ? [...r.pretes, n] : r.pretes.filter((x) => x !== n) })
  return (
    <Fenetre titre="Homologation en camping-car (VASP)" fermer={fermer} large>
      <div className="colonnes vasp">
        <div>
          <h4>Ton van est-il concerné ?</h4>
          <p>{insecables(conclusion(requis))}</p>
          <Points l={requis} />

          <h4>Ce que l’application ne peut pas deviner</h4>
          <Cote nom="Places assises en roulant" valeur={r.places} unite="" min={1} max={9} pas={1} note={projet.homologation?.places === undefined ? 'Conducteur compris : ligne S.1 de la carte grise, plus les places ajoutées' : undefined} surChange={(x) => changerHomologation({ places: Math.round(x) })} />
          <label className="case"><input type="checkbox" checked={r.sieges} onChange={(e) => changerHomologation({ sieges: e.target.checked })} />J’ajoute ou je modifie un siège utilisé en roulant (banquette, embase tournante)</label>
          <label className="case"><input type="checkbox" checked={r.structure} onChange={(e) => changerHomologation({ structure: e.target.checked })} />Je touche à la structure (montant, traverse, cloison de cabine, toit relevable) ou à la suspension</label>

          <h4>Ce qui sera contrôlé</h4>
          <Points l={controles(projet)} />
        </div>
        <div>
          <h4>Les pièces du dossier<small>{pretes} sur {aFournir.length} prêtes</small></h4>
          <p className="aide">Numéros de la fiche nationale. Coche une pièce quand tu l’as.</p>
          <ul className="vasp-pieces">{aFournir.map((x) => <li key={x.numero}><label>
            <input type="checkbox" checked={r.pretes.includes(x.numero)} onChange={(e) => cocher(x.numero, e.target.checked)} />
            <span><b>{x.numero}. {insecables(x.nom)}</b>{x.jointe && <em>dans le PDF</em>}<small>{insecables(x.texte)}</small></span>
          </label></li>)}</ul>
          <details className="vasp-inutiles"><summary>Pas demandées pour ton projet ({pieces.length - aFournir.length})</summary>
            <ul>{pieces.filter((x) => !x.requise).map((x) => <li key={x.numero}><b>{x.numero}. {insecables(x.nom)}</b><small>{insecables(x.texte)}</small></li>)}</ul></details>

          <h4>Dans quel ordre</h4>
          <ol className="vasp-etapes">{ETAPES.map((e) => <li key={e.titre}><b>{e.titre}{'\u00a0'}:</b> {insecables(e.texte)}</li>)}</ol>
          <h4>Sources</h4>
          <Sources />
          <p className="aide">{insecables(AVERTISSEMENT)}</p>
        </div>
      </div>
      <footer><button disabled={imprime} onClick={() => setImprime(true)}><FileDown />{imprime ? 'Préparation…' : 'Fiche et plan coté (PDF)'}</button><button className="principal" onClick={fermer}>Terminé</button></footer>
      {imprime && <Impression projet={projet} fini={() => setImprime(false)} />}
    </Fenetre>
  )
}

/** Met la fiche dans la page le temps de l'imprimer. */
function Impression({ projet, fini }: { projet: Projet; fini: () => void }) {
  const lance = useRef(false)
  useEffect(() => {
    if (lance.current) return
    lance.current = true
    // Deux images : la fiche doit être mise en page avant l'export.
    requestAnimationFrame(() => requestAnimationFrame(() => void document.fonts.ready.then(() => pont.pdf(`${nomFichier(projet.nom)} - dossier VASP`))
      .then((n) => { if (n) dire(`Fiche enregistrée : ${n}`) }, (e) => { console.error(e); dire('La fiche n’a pas pu être enregistrée. Si un PDF du même nom est ouvert, ferme-le et recommence.', true) }).finally(fini)))
  }, [])
  return createPortal(<FicheHomologation projet={projet} />, document.body)
}

export function FicheHomologation({ projet }: { projet: Projet }) {
  const v = projet.vehicule, r = reglagesHomologation(projet), pieces = piecesDossier(projet), m = poidsHomologation(projet)
  const elements = elementsPlan(projet), portes = portesPlan(projet)
  return (
    <div className="fiche-vasp">
      <header><h1>Dossier d’homologation en camping-car</h1><p>{projet.nom}. {nomVehicule(v)}{v.variante ? `, ${v.variante}` : ''}.</p></header>
      <section>
        <h2>Les quatre équipements obligatoires</h2>
        <p>{insecables(conclusion(equipementsRequis(projet)))}</p>
        <Points l={equipementsRequis(projet)} />
      </section>
      <section><h2>Ce qui sera contrôlé</h2><Points l={controles(projet)} /></section>
      <section>
        <h2>Pièces à réunir</h2>
        <ul className="vasp-pieces">{pieces.filter((x) => x.requise).map((x) => <li key={x.numero}><i className={r.pretes.includes(x.numero) ? 'cochee' : undefined}>{r.pretes.includes(x.numero) && <Check />}</i>
          <span><b>{x.numero}. {insecables(x.nom)}</b><small>{insecables(x.texte)}</small></span></li>)}</ul>
        <p>Pas demandées pour ce projet : {pieces.filter((x) => !x.requise).map((x) => `${x.numero}. ${x.nom.toLowerCase()}`).join(' ; ') || 'aucune'}.</p>
      </section>
      <section><h2>Dans quel ordre</h2><ol className="vasp-etapes">{ETAPES.map((e) => <li key={e.titre}><b>{e.titre}{'\u00a0'}:</b> {insecables(e.texte)}</li>)}</ol></section>
      <section><h2>Sources</h2><Sources /><p>{insecables(AVERTISSEMENT)}</p></section>

      <section className="vasp-plan">
        <h1>Plan coté de l’aménagement</h1>
        <p>{nomVehicule(v)}. Vue de dessus, avant du van en haut, cotes en millimètres. Longueur hors tout : {mm(v.dimensions.longueur)}. Hauteur utile : {mm(v.chargement.hauteur)}.</p>
        <Plan projet={projet} l={elements} />
        <table>
          <thead><tr><th>N°</th><th>Élément</th><th className="n">Largeur × hauteur × profondeur</th><th className="n">Dessous à</th><th className="n">Volume d’eau</th><th className="n">À l’essieu avant</th></tr></thead>
          <tbody>
            {elements.map((e) => <tr key={e.id}><td>{e.numero}</td><td>{e.nom}{e.toit ? ', sur le toit' : e.flanc && ', à l’extérieur'}</td><td className="n">{e.taille.map(mm).join(' × ')}</td><td className="n">{e.toit ? '' : mm(Math.round(e.pose))}</td><td className="n">{e.litres === null ? '' : `${e.litres} L`}</td><td className="n">{metres(e.essieu)}</td></tr>)}
            {portes.map((d) => <tr key={d.nom}><td /><td>{d.nom}</td><td className="n">{mm(Math.round(d.largeur))} × {mm(Math.round(d.hauteur))}</td><td /><td /><td className="n">{metres(d.essieu)}</td></tr>)}
            {['Sièges avant', ...(r.sieges ? ['Sièges ajoutés, utilisés en roulant'] : [])].map((n) => <tr key={n}><td /><td>{n}</td><td className="n">à mesurer</td><td /><td /><td className="n">à mesurer</td></tr>)}
          </tbody>
        </table>
        <p>Places assises en roulant : {r.places}. Distances prises au milieu de chaque élément. {m.ordre !== null && `Van aménagé, pleins faits et sans personne : environ ${nombre(Math.round(m.ordre))} kg${m.estime ? ', d’après un poids à vide estimé' : ''}. La pesée fait foi.`}</p>
        {(!toutMesure(v) || !v.empattement) && <p><b>À corriger avant l’envoi :</b> les cotes du van n’ont pas toutes été relevées sur le tien{!v.empattement && ', et la place de ses essieux est estimée'}.</p>}
      </section>
    </div>
  )
}

/** Le van vu de dessus, l'avant en haut, avec les numéros du tableau et les cotes principales. */
function Plan({ projet, l }: { projet: Projet; l: ElementPlan[] }) {
  const v = projet.vehicule, d = v.dimensions, c = v.chargement, ch = chassis(v), demi = d.largeur / 2
  const avant = d.longueur / 2 - c.position.z, arriere = -d.longueur / 2 - c.position.z
  const reelles = new Map(instancesReelles(projet).map((i) => [i.id, i])), R = 78
  // Deux éléments l'un au-dessus de l'autre ont le même centre : leurs numéros s'écartent.
  const pastilles = l.map((e) => { const i = reelles.get(e.id)!; return { e, x: -i.pos[0], y: -i.pos[2] } })
  for (let tour = 0; tour < 80; tour++) for (let a = 0; a < pastilles.length; a++) for (let b = a + 1; b < pastilles.length; b++) {
    const p = pastilles[a], q = pastilles[b], dx = q.x - p.x || 1, dy = q.y - p.y, t = Math.hypot(dx, dy), manque = (2 * R + 14 - t) / 2
    if (manque > 0) { p.x -= (dx / t) * manque; q.x += (dx / t) * manque; p.y -= (dy / t) * manque; q.y += (dy / t) * manque }
  }
  const vertical = (x: number, z1: number, z2: number, t: string) => <g className="cotation"><path d={`M${x - 50} ${-z1}h100M${x - 50} ${-z2}h100M${x} ${-z1}V${-z2}`} /><text transform={`translate(${x - 40} ${-(z1 + z2) / 2}) rotate(-90)`}>{t}</text></g>
  const horizontal = (y: number, w: number, t: string) => <g className="cotation"><path d={`M${-w / 2} ${y - 50}v100M${w / 2} ${y - 50}v100M${-w / 2} ${y}H${w / 2}`} /><text x={0} y={y - 40}>{t}</text></g>
  const portes = portesDe(v)
  return (
    <svg viewBox={`${-demi - 900} ${-avant - 60} ${2 * demi + 1800} ${d.longueur + 620}`} role="img" aria-label="Plan coté du van, vu de dessus">
      {[ch.avant, ch.arriere].flatMap((z) => [-1, 1].map((s) => <rect key={`${s} ${z}`} className="roue" x={s * d.largeur * 0.46 - 95} y={-z - 320} width={190} height={640} rx={60} />))}
      <rect className="caisse" x={-demi} y={-avant} width={d.largeur} height={avant - arriere} rx={220} />
      <rect className="plancher" x={-c.largeur / 2} y={-c.longueur / 2} width={c.largeur} height={c.longueur} />
      {l.map((e) => { const i = reelles.get(e.id)!; return <rect key={e.id} className={e.toit || e.flanc ? 'meuble toit' : 'meuble'} x={-e.taille[0] / 2} y={-e.taille[2] / 2} width={e.taille[0]} height={e.taille[2]} transform={`translate(${-i.pos[0]} ${-i.pos[2]}) rotate(${-i.rotY})`} /> })}
      {portes?.laterale && <path className="porte" d={`M${(portes.laterale.cote === 'droite' ? 1 : -1) * demi} ${-portes.laterale.z - portes.laterale.largeur / 2}v${portes.laterale.largeur}`} />}
      {portes?.arriere && <path className="porte" d={`M${-portes.arriere.largeur / 2} ${-arriere}h${portes.arriere.largeur}`} />}
      {[ch.avant, ch.arriere].map((z) => <line key={z} className="axe" x1={-demi - 560} x2={demi + 120} y1={-z} y2={-z} />)}
      {vertical(-demi - 460, ch.avant, ch.arriere, `Entre essieux ${mm(ch.avant - ch.arriere)}`)}
      {vertical(demi + 330, c.longueur / 2, -c.longueur / 2, `Longueur utile ${mm(c.longueur)}`)}
      {horizontal(-arriere + 240, c.largeur, `Largeur utile ${mm(c.largeur)}`)}
      {horizontal(-arriere + 480, d.largeur, `Largeur hors tout ${mm(d.largeur)}`)}
      {pastilles.map(({ e, x, y }) => <g key={e.id} className="pastille"><circle cx={x} cy={y} r={R} /><text x={x} y={y + 36}>{e.numero}</text></g>)}
    </svg>
  )
}
