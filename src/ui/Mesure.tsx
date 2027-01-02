import '../mesure.css'
import { tactile } from '../scene/doigt'
import { Check, FileDown, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { avecCotes, corrigerVehicule, dire, projetsAvec, useEtat } from '../etat/etat'
import { nomFichier } from '../etat/fichiers'
import { cleLargeur, cotesRelevees, douter, mesures, releveVide, toutMesure, vehiculeMesure, type Mesure } from '../modele/mesures'
import type { Recalage } from '../modele/recaler'
import type { Releve, Vehicule } from '../modele/types'
import { ecrireJson, lireJson, pont } from '../plateforme'
import { calculer, Cote, Fenetre, mm } from './commun'
import { SchemaMesure } from './SchemaMesure'

type Saisie = Pick<Releve, 'valeurs' | 'hauteurs' | 'habillage'>
const BROUILLON = 'mesures.json'
const OUTILS = 'un mètre ruban, une règle ou un niveau, du ruban de masquage et un crayon'
const nomDe = (v: Vehicule) => `${v.marque} ${v.modele}`.trim()
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`

/** Phrase qui dit ce que de nouvelles cotes ont changé dans les meubles ; vide si rien n'a bougé. */
export function resumer(b: Recalage | null): string {
  if (!b) return ''
  const tailles = new Set(b.tailles.map((t) => t.id)), seuls = b.deplaces.filter((id) => !tailles.has(id)).length, soucis = new Set(b.soucis.map((s) => s.id)).size
  const l = [seuls && pluriel(seuls, 'meuble') + ` ${seuls > 1 ? 'replacés' : 'replacé'}`, tailles.size && `${pluriel(tailles.size, 'meuble')} mis à la nouvelle taille`, soucis && `${soucis} à vérifier`].filter(Boolean)
  return l.length ? ` ${l.join(', ')}.` : ''
}

/** Relevé des cotes du vrai véhicule, une mesure à la fois, puis correction du projet. */
export function AssistantMesure({ vehicule, fermer }: { vehicule: Vehicule; fermer: () => void }) {
  const [r, setR] = useState<Releve | null>(null)
  useEffect(() => {
    void lireJson<Record<string, Saisie>>(BROUILLON, {}).then((b) => setR({ ...releveVide(vehicule), ...vehicule.releve, ...b[vehicule.id] }))
  }, [])
  const maj = (x: Partial<Saisie>) => setR((avant) => {
    const n = { ...avant!, ...x }
    // Le relevé en cours est gardé : on peut fermer, retourner au van et reprendre.
    void lireJson<Record<string, Saisie>>(BROUILLON, {}).then((b) => ecrireJson(BROUILLON, { ...b, [vehicule.id]: { valeurs: n.valeurs, hauteurs: n.hauteurs, habillage: n.habillage } }))
    return n
  })
  return <Fenetre titre="Mesurer mon van" fermer={fermer} large>{r ? <Etapes v={vehicule} r={r} maj={maj} fermer={fermer} /> : <p className="aide">Ouverture…</p>}</Fenetre>
}

function Etapes({ v, r, maj, fermer }: { v: Vehicule; r: Releve; maj: (x: Partial<Saisie>) => void; fermer: () => void }) {
  const liste = mesures(v, r), faites = liste.filter((m) => r.valeurs[m.cle] !== undefined).length
  const HABILLAGE = liste.length, RESULTAT = HABILLAGE + 1
  const manque = liste.findIndex((m) => r.valeurs[m.cle] === undefined)
  /** -1 : présentation. */
  const [etape, setEtape] = useState(faites ? (manque < 0 ? RESULTAT : manque) : -1)
  const [imprime, setImprime] = useState(false)
  const m = liste[etape]
  const fiche = <button onClick={() => setImprime(true)} disabled={imprime}><FileDown />{imprime ? 'Préparation…' : 'Fiche à emporter (PDF)'}</button>
  return (
    <>
      {etape >= 0 && <ol className="etapes" aria-label="Mesures">
        {liste.map((x, k) => <li key={x.cle}><button aria-current={k === etape ? 'step' : undefined} className={r.valeurs[x.cle] !== undefined ? 'faite' : undefined} title={x.nom} aria-label={`${x.numero}. ${x.nom}${r.valeurs[x.cle] !== undefined ? ', faite' : ''}`} onClick={() => setEtape(k)}>{x.numero}</button></li>)}
        <li><button aria-current={etape === HABILLAGE ? 'step' : undefined} onClick={() => setEtape(HABILLAGE)}>Habillage</button></li>
        <li><button aria-current={etape === RESULTAT ? 'step' : undefined} onClick={() => setEtape(RESULTAT)}>Résultat</button></li>
      </ol>}
      {etape < 0 && <Presentation v={v} liste={liste} r={r} />}
      {m && <EtapeMesure key={m.cle} m={m} v={v} r={r} maj={maj} suivant={() => setEtape(etape + 1)} precedent={() => setEtape(etape - 1)} />}
      {etape === HABILLAGE && <Habillage r={r} maj={maj} />}
      {etape === RESULTAT && <Resultat v={v} r={r} liste={liste} aller={setEtape} fermer={fermer} fiche={fiche} />}
      {etape < 0 && <footer>{fiche}<button className="principal" onClick={() => setEtape(0)}>Entrer mes mesures</button></footer>}
      {etape === HABILLAGE && <footer><button onClick={() => setEtape(etape - 1)}>Précédent</button><button className="principal" onClick={() => setEtape(RESULTAT)}>Voir le résultat</button></footer>}
      {imprime && <Impression v={v} r={r} fini={() => setImprime(false)} />}
    </>
  )
}

function Presentation({ v, liste, r }: { v: Vehicule; liste: Mesure[]; r: Releve }) {
  return (
    <div className="mesure">
      <div className="mesure-dessin"><SchemaMesure v={v} schema="arriere" montrees={liste.filter((m) => m.schema === 'arriere')} /></div>
      <div className="mesure-texte">
        <h3>{liste.length} mesures pour que tes meubles tombent juste</h3>
        <p>La maquette du {nomDe(v)} part de cotes publiées, et certaines sont estimées : la forme des parois et les passages de roue surtout. Avec tes mesures, la maquette, les meubles et les plans de découpe se corrigent.</p>
        <p><b>Prends avec toi :</b> {OUTILS}.</p>
        {tactile ? <p><b>Mesure directement dans ton van,</b> le téléphone en main. Tu préfères le papier ? La fiche montre chaque mesure, avec des cases à remplir.</p>
          : <p><b>Ton van est loin de l’ordinateur ?</b> Emporte la fiche : elle montre chaque mesure, avec des cases à remplir. Imprime-la, ou envoie le PDF sur ton téléphone.</p>}
        <p className="aide">Tu peux t’arrêter et reprendre quand tu veux. Une mesure passée garde sa valeur estimée.</p>
        {v.notes && <p className="aide">{[v.notes].flat().join(' ')}</p>}
      </div>
    </div>
  )
}

function EtapeMesure({ m, v, r, maj, suivant, precedent }: { m: Mesure; v: Vehicule; r: Releve; maj: (x: Partial<Saisie>) => void; suivant: () => void; precedent: () => void }) {
  const gardee = r.valeurs[m.cle]
  const [texte, setTexte] = useState(gardee === undefined ? '' : mm(gardee))
  /** Valeur dont l'avertissement a déjà été montré : la valider à nouveau la confirme. */
  const [vue, setVue] = useState<number | null>(gardee ?? null)
  const [quitte, setQuitte] = useState(false)
  const lue = texte.trim() ? calculer(texte) : null
  const illisible = !!texte.trim() && lue === null
  const doute = lue === null ? null : douter(m, v, r, lue)
  const montre = illisible ? quitte : !!doute && (quitte || vue === lue)
  const attendu = cotesRelevees(v, { ...r, valeurs: {} })[m.cle]
  const ecrire = (t: string) => {
    setTexte(t)
    setQuitte(false)
    const n = t.trim() ? calculer(t) : null, valeurs = { ...r.valeurs }
    if (n === null || douter(m, v, r, n)?.bloque) delete valeurs[m.cle]
    else valeurs[m.cle] = Math.round(n * 10) / 10
    maj({ valeurs })
  }
  const valider = () => {
    if (illisible || doute?.bloque || (doute && vue !== lue)) { setQuitte(true); setVue(lue); return }
    suivant()
  }
  const dessin = vehiculeMesure(v, { ...r, habillage: { parois: 0, plancher: 0, plafond: 0 } })
  return (
    <>
      <div className="mesure">
        <div className="mesure-dessin"><SchemaMesure v={dessin} schema={m.schema} montrees={[m]} valeur={gardee} /></div>
        <form className="mesure-texte" id="mesure" onSubmit={(e) => { e.preventDefault(); valider() }}>
          <h3>{m.numero}. {m.nom}</h3>
          <p>{m.geste}</p>
          <p className="aide">{m.piege}</p>
          <label className="mesure-champ">
            <span>Ta mesure</span>
            <span className="cote-saisie"><input autoFocus inputMode="decimal" autoComplete="off" value={texte} aria-invalid={montre} aria-describedby="mesure-aide" onFocus={(e) => e.target.select()} onBlur={() => setQuitte(true)} onChange={(e) => ecrire(e.target.value)} /><em>mm</em></span>
          </label>
          <p id="mesure-aide" className="aide">Cote attendue : {mm(attendu)} mm.</p>
          {montre && <div className={doute?.bloque || illisible ? 'mesure-doute refus' : 'mesure-doute'} role="alert"><TriangleAlert /><p>{illisible ? 'Écris un nombre en millimètres, par exemple 1473.' : doute!.texte}</p>
            {doute?.enCm && <button type="button" onClick={() => { const n = Math.round(lue! * 10); ecrire(String(n)); setVue(n) }}>Mettre {mm(lue! * 10)} mm</button>}</div>}
          {m.hauteur !== undefined && <AjoutHauteur r={r} max={cotesRelevees(v, r).hauteur} maj={maj} retirable={typeof m.hauteur === 'number' && !releveVide(v).hauteurs.includes(m.hauteur) ? m.hauteur : null} />}
        </form>
      </div>
      <footer>
        <button disabled={m.numero === 1} onClick={precedent}>Précédent</button>
        <button className={texte.trim() ? 'principal' : undefined} form="mesure" type="submit">{!texte.trim() ? 'Passer cette mesure' : montre && doute && !doute.bloque ? 'Garder cette valeur' : 'Suivant'}</button>
      </footer>
    </>
  )
}

/** Une paroi très courbe demande plus de points. */
function AjoutHauteur({ r, max, maj, retirable }: { r: Releve; max: number; maj: (x: Partial<Saisie>) => void; retirable: number | null }) {
  const [ouvert, setOuvert] = useState(false)
  const [h, setH] = useState(450)
  const pris = r.hauteurs.some((x) => Math.abs(x - h) < 30)
  if (retirable !== null) return <button type="button" className="lien" onClick={() => { const valeurs = { ...r.valeurs }; delete valeurs[cleLargeur(retirable)]; maj({ valeurs, hauteurs: r.hauteurs.filter((x) => x !== retirable) }) }}>Retirer cette hauteur</button>
  if (!ouvert) return <button type="button" className="lien" onClick={() => setOuvert(true)}>Ta paroi est très courbe ? Ajoute une hauteur</button>
  return (
    <div className="mesure-ajout">
      <Cote nom="Hauteur à ajouter" valeur={h} min={30} max={Math.floor(max - 60)} raisonMax="plus haut, c’est la largeur au plafond" surChange={setH} />
      <button type="button" disabled={pris} onClick={() => { maj({ hauteurs: [...r.hauteurs, h].sort((a, b) => a - b) }); setOuvert(false) }}>Ajouter</button>
      {pris && <small className="aide">Il y a déjà une mesure à cette hauteur.</small>}
    </div>
  )
}

function Habillage({ r, maj }: { r: Releve; maj: (x: Partial<Saisie>) => void }) {
  const h = r.habillage, change = (x: Partial<Releve['habillage']>) => maj({ habillage: { ...h, ...x } })
  return (
    <div className="mesure">
      <div className="mesure-texte seul">
        <h3>Isolation et habillage encore à poser</h3>
        <p>Si tu as mesuré la tôle nue, indique l’épaisseur de ce que tu vas ajouter. L’application la retire de tes mesures, pour que les meubles tiennent dans le van fini.</p>
        <p className="aide">Laisse 0 si tout est déjà posé, ou si tu n’ajoutes rien. Compte les tasseaux, l’isolant et le panneau. Si tu choisis tes matériaux dans « Isolation et habillage », leur épaisseur remplace celle notée ici.</p>
        <Cote nom="Sur chaque paroi" valeur={h.parois} min={0} max={150} pas={1} surChange={(parois) => change({ parois })} />
        <Cote nom="Au plancher" valeur={h.plancher} min={0} max={150} pas={1} surChange={(plancher) => change({ plancher })} />
        <Cote nom="Au plafond" valeur={h.plafond} min={0} max={150} pas={1} surChange={(plafond) => change({ plafond })} />
        <p className="aide">Les passages de roue gardent la largeur et la longueur que tu as mesurées.</p>
      </div>
    </div>
  )
}

function Resultat({ v, r, liste, aller, fermer, fiche }: { v: Vehicule; r: Releve; liste: Mesure[]; aller: (k: number) => void; fermer: () => void; fiche: React.ReactNode }) {
  const projet = useEtat((e) => e.projet)
  const autres = projetsAvec(v.id).length
  const [tous, setTous] = useState(true)
  const [enCours, setEnCours] = useState(false)
  const attendues = cotesRelevees(v, { ...r, valeurs: {} }), retenues = cotesRelevees(v, r)
  const nouveau = useMemo(() => vehiculeMesure(v, r), [v, r])
  const { bilan, projet: futur } = useMemo(() => avecCotes(projet, nouveau), [projet, nouveau])
  const rien = !Object.keys(r.valeurs).length
  const complet = toutMesure({ ...v, releve: r })
  const c = futur.vehicule.chargement, habille = !!futur.vehicule.habille || r.habillage.parois + r.habillage.plancher + r.habillage.plafond > 0
  const nom = (id: string) => projet.instances.find((i) => i.id === id)!.meuble.nom
  const redim = new Set(bilan.tailles.map((t) => t.id)), bouges = bilan.deplaces.filter((id) => !redim.has(id))
  const appliquer = async () => {
    setEnCours(true)
    try {
      const b = await corrigerVehicule({ ...nouveau, releve: { ...r, date: Date.now() } }, tous)
      const { [v.id]: _, ...reste } = await lireJson<Record<string, Saisie>>(BROUILLON, {})
      await ecrireJson(BROUILLON, reste)
      dire(`Tes mesures sont appliquées.${resumer(b)}`)
      fermer()
    } catch (e) { console.error(e); setEnCours(false); dire('Tes mesures n’ont pas pu être enregistrées. Vérifie l’espace libre sur ton disque.', true) }
  }
  return (
    <>
      <div className="mesure resultat">
        <div>
          <table>
            <thead><tr><th>Mesure</th><th className="n">Attendue</th><th className="n">Ton van</th><th className="n">Écart</th></tr></thead>
            <tbody>{liste.map((m, k) => {
              const x = r.valeurs[m.cle], e = x === undefined ? 0 : Math.round((x - attendues[m.cle]) * 10) / 10
              return <tr key={m.cle}><td><button className="lien" onClick={() => aller(k)}>{m.numero}. {m.nom}</button></td><td className="n">{mm(attendues[m.cle])}</td>
                <td className="n">{x === undefined ? <em title="Estimée à partir du modèle et de tes autres mesures">estimée, {mm(retenues[m.cle])}</em> : <b>{mm(x)}</b>}</td><td className="n">{x === undefined ? '' : e ? `${e > 0 ? '+' : '−'}${mm(Math.abs(e))}` : '0'}</td></tr>
            })}</tbody>
          </table>
        </div>
        <div className="mesure-texte">
          <div><h3>Place pour tes meubles</h3><p>{mm(c.longueur)} × {mm(c.largeur)} × {mm(c.hauteur)} mm{habille ? ', habillage déduit' : ''}</p></div>
          {!complet && <p className="aide">{pluriel(liste.filter((m) => r.valeurs[m.cle] === undefined).length, 'mesure')} encore à prendre. Tu peux appliquer celles que tu as et compléter plus tard.</p>}
          {!rien && projet.instances.length > 0 && <div>
            <h3>Dans ce projet</h3>
            {!bilan.deplaces.length && !bilan.soucis.length && <p><Check />Tes meubles gardent leur place et leur taille.</p>}
            <ul className="notes">
              {bouges.length > 0 && <li>Replacé contre sa paroi ou son voisin : {bouges.map(nom).join(', ')}.</li>}
              {bilan.tailles.map((t) => <li key={t.id}>« {nom(t.id)} » passe de {t.avant.map(mm).join(' × ')} à {t.apres.map(mm).join(' × ')} mm.</li>)}
            </ul>
            {bilan.soucis.length > 0 && <div className="alertes">{bilan.soucis.map((s, k) => <p key={k}>À vérifier ensuite : « {nom(s.id)} » {s.texte}.</p>)}</div>}
            {projet.instances.some((i) => i.adapte) && <p className="aide">Les meubles adaptés à la paroi sont recoupés à la nouvelle forme.</p>}
          </div>}
          {autres > 0 && <label className="case"><input type="checkbox" checked={tous} onChange={(e) => setTous(e.target.checked)} />{autres > 1 ? `Corriger aussi mes ${autres} autres projets avec ce van` : 'Corriger aussi mon autre projet avec ce van'}</label>}
        </div>
      </div>
      <footer>{fiche}<button className="principal" disabled={rien || enCours} title={rien ? 'Entre au moins une mesure' : undefined} onClick={() => void appliquer()}>Appliquer à mon van</button></footer>
    </>
  )
}

/** Met la fiche dans la page le temps de l'imprimer. */
function Impression({ v, r, fini }: { v: Vehicule; r: Releve; fini: () => void }) {
  const lance = useRef(false)
  useEffect(() => {
    if (lance.current) return
    lance.current = true
    // Deux images : la fiche doit être mise en page avant l'export.
    requestAnimationFrame(() => requestAnimationFrame(() => void document.fonts.ready.then(() => pont.pdf(`${nomFichier(nomDe(v))} - fiche de mesure`))
      .then((n) => { if (n) dire(`Fiche enregistrée : ${n}`) }, (e) => { console.error(e); dire('La fiche n’a pas pu être enregistrée. Si un PDF du même nom est ouvert, ferme-le et recommence.', true) }).finally(fini)))
  }, [])
  return createPortal(<FicheMesure v={v} r={r} />, document.body)
}

export function FicheMesure({ v, r }: { v: Vehicule; r: Releve }) {
  const liste = mesures(v, r), attendues = cotesRelevees(v, { ...r, valeurs: {} })
  const base: Vehicule = { ...v, chargement: r.base.chargement, passagesRoue: r.base.passagesRoue }
  const partie = (titre: string, schema: Mesure['schema']) => {
    const l = liste.filter((m) => m.schema === schema)
    return l.length > 0 && <section className={`fiche-${schema}`}>
      <h2>{titre}</h2>
      <SchemaMesure v={base} schema={schema} montrees={l} />
      <table>
        <thead><tr><th>Mesure</th><th className="n">Attendue</th><th>1re prise</th><th>2e prise</th><th>À garder</th></tr></thead>
        <tbody>{l.map((m) => <tr key={m.cle}><td><b>{m.numero}. {m.nom}</b><span>{m.geste}</span><small>{m.piege}</small></td><td className="n">{mm(attendues[m.cle])}</td>{[0, 1, 2].map((k) => <td key={k} className={k === 2 ? 'case-vide garder' : 'case-vide'}><i /></td>)}</tr>)}</tbody>
      </table>
    </section>
  }
  return (
    <div className="fiche-mesure">
      <header><h1>Fiche de mesure</h1><p>{nomDe(v)}{v.variante ? `, ${v.variante}` : ''}</p><p>Prends avec toi {OUTILS}. Note tout en millimètres : 147,3 cm s’écrit 1473.</p></header>
      {partie('De côté', 'cote')}
      {partie('De dessus', 'dessus')}
      {partie('De l’arrière', 'arriere')}
      <section className="fiche-fin">
        <h2>Isolation et habillage encore à poser</h2>
        <p>Si tu mesures la tôle nue, note l’épaisseur prévue. Sinon, laisse vide.</p>
        <p className="fiche-epaisseurs"><span>Chaque paroi<i /></span><span>Plancher<i /></span><span>Plafond<i /></span></p>
        <p>De retour à l’ordinateur : ouvre ton projet dans Atelier Van, clique sur « Mesurer mon van » et recopie la colonne « À garder ».</p>
      </section>
    </div>
  )
}
