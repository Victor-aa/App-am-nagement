import '../electricite.css'
import { Cable, PackagePlus, Plus, Trash2, Zap } from 'lucide-react'
import { useMemo, useState } from 'react'
import { changerElectricite, dire, poserMeuble, useEtat } from '../etat/etat'
import { APPAREILS, appareilDe, usageDe, bilanElectrique, cleReglage, MOIS, moisCouverts, REGIONS, reglagesElectricite, type AlerteElectrique, type BilanElectrique, type LigneConso, type Region } from '../modele/electricite'
import { construireMeuble, modele, varianteQuiSuffit } from '../modele/meublesPrets'
import type { Projet } from '../modele/types'
import { nouvelId } from '../modele/types'
import { Choix, Cote, Fenetre, nombre, Texte } from './commun'

const COURTS = ['janv.', 'févr.', 'mars', 'avril', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
const wh = (n: number) => `${nombre(Math.round(n) || 0)} Wh`
const duree = (h: number) => (h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : `${nombre(h, h < 10 && Math.round(h * 10) % 10 ? 1 : 0)} h`)
export function jours(n: number) {
  if (n === Infinity) return 'rechargée chaque jour'
  if (n < 1) return `${Math.floor(n * 24)} h`
  if (n > 30) return 'plus d’un mois'
  const x = Math.floor(n * 10) / 10
  return `${nombre(x, x % 1 ? 1 : 0)} jour${x >= 2 ? 's' : ''}`
}

const Alertes = ({ l }: { l: AlerteElectrique[] }) => l.length > 0 && <ul className="alertes">{l.map((a) => <li key={a.texte} className={a.grave ? 'grave' : undefined}>{a.texte}</li>)}</ul>

function Chiffres({ b, mois }: { b: BilanElectrique; mois: number }) {
  return <>
    <p className="total"><span>Consommation</span><b>{wh(b.conso)}<small> par jour</small></b></p>
    {b.batterie.ah > 0 && b.conso > 0 && <dl className="equilibre">
      <dt>Batterie seule</dt><dd>{jours(b.sansRecharge)}</dd>
      {b.soleil + b.route > 0 && <><dt>{b.route ? b.soleil ? 'Avec soleil et route' : 'Avec la route' : 'Avec le soleil'}, en {MOIS[mois - 1]}</dt><dd>{jours(b.avecRecharge)}</dd></>}
    </dl>}
  </>
}

/** Résumé dans le panneau du véhicule. */
export function ResumeElectricite() {
  const { projet } = useEtat()
  const [ouvert, setOuvert] = useState(false)
  const b = useMemo(() => bilanElectrique(projet), [projet])
  const vide = !b.lignes.length && !b.batterie.ah && !b.panneaux
  return (
    <section className="section" data-guide="electricite">
      <header><h3>Autonomie électrique</h3></header>
      {vide ? <p className="aide">Place une batterie et tes appareils électriques pour savoir combien de temps tu tiens.</p> : <>
        <Chiffres b={b} mois={reglagesElectricite(projet).mois} />
        <Alertes l={b.alertes} />
      </>}
      <button onClick={() => setOuvert(true)}><Zap />{vide ? 'Prévoir mon électricité' : 'Régler et voir le détail'}</button>
      {!vide && <button onClick={() => useEtat.setState({ onglet: 'notice', schema: true })}><Cable />Voir le schéma électrique</button>}
      {ouvert && <FenetreElectricite projet={projet} b={b} fermer={() => setOuvert(false)} />}
    </section>
  )
}

function FenetreElectricite({ projet, b, fermer }: { projet: Projet; b: BilanElectrique; fermer: () => void }) {
  const r = reglagesElectricite(projet)
  const regler = (l: LigneConso, c: { watts?: number; heures?: number }) => {
    if (l.libre) { changerElectricite({ autres: r.autres.map((a) => (a.id === l.cle ? { ...a, ...c } : a)) }); return }
    const cle = cleReglage(l.cle, r.mois), appareils: Record<string, { watts?: number; heures?: number }> = r.appareils
    changerElectricite({ appareils: { ...appareils, [cle]: { ...appareils[cle], ...c } } })
  }
  const poser = (id: string, params: Record<string, number>) => poserMeuble(construireMeuble(modele(id)!, projet.materiaux, { params }))
  const manque = Math.max(0, b.conseilPanneaux - b.panneaux), aPoser = Math.max(100, manque)
  const regulateur = projet.instances.some((i) => i.meuble.pieces.some((p) => /^régulateur solaire/i.test(p.nom)))
  /** Valeur du plus petit modèle vendu qui suffit. */
  const vendu = (id: string, cle: string, n: number) => varianteQuiSuffit(modele(id)!, { [cle]: n })!.params[cle]
  const capacite = vendu('eqbatterie', 'capacite', b.conseilBatterie)
  const ajouterPanneau = () => {
    fermer()
    const puissance = vendu('eqsolaire', 'puissance', aPoser)
    if (!regulateur) poser('eqmppt', { puissance: vendu('eqmppt', 'puissance', puissance + b.panneaux) })
    poser('eqsolaire', { puissance })
    dire(`Panneau solaire${regulateur ? '' : ' et régulateur'} dans le van et dans la liste de courses. Vérifie leur place.`)
  }
  const ajouterBatterie = () => {
    fermer()
    poser('eqbatterie', { capacite })
    dire('Batterie dans le van et dans la liste de courses. Vérifie sa place.')
  }
  const ajouter = (choix: string) => {
    if (choix.startsWith('usage.')) { changerElectricite({ prevus: [...r.prevus, choix.slice(6)] }); return }
    const { nom, watts, heures, secteur } = appareilDe(choix) ?? { nom: 'Autre appareil', watts: 20, heures: 1, secteur: undefined }
    changerElectricite({ autres: [...r.autres, { id: nouvelId('e'), nom, watts, heures, ...(appareilDe(choix) && { type: choix, secteur: !!secteur }) }] })
  }
  const retirer = (l: LigneConso) => changerElectricite(l.libre ? { autres: r.autres.filter((a) => a.id !== l.cle) } : { prevus: r.prevus.filter((x) => x !== l.cle) })
  const placer = (l: LigneConso) => {
    retirer(l)
    poser(l.aPlacer!, {})
    // Aucun meuble choisi : cette fenêtre reste ouverte.
    useEtat.setState({ selection: null })
    dire(`« ${l.nom} » est dans le van et dans la liste de courses. Vérifie sa place.`)
  }
  const tension = (l: LigneConso, v: string) => changerElectricite({ autres: r.autres.map((a) => (a.id === l.cle ? { ...a, secteur: v ? v === '230' : undefined } : a)) })
  const tropGrand = b.surface > b.surfaceToit
  const mois = MOIS[r.mois - 1], couverts = moisCouverts(b)
  return (
    <Fenetre titre="Autonomie électrique" fermer={fermer} large>
      <div className="colonnes electricite">
        <div>
          <h4>Ton voyage</h4>
          <Choix nom="Mois" valeur={String(r.mois)} options={MOIS.map((t, k) => ({ v: String(k + 1), t: t[0].toUpperCase() + t.slice(1) }))} surChange={(m) => changerElectricite({ mois: Number(m) })} />
          <Choix nom="Région" valeur={r.region} options={(Object.keys(REGIONS) as Region[]).map((v) => ({ v, t: REGIONS[v].nom }))} surChange={(region) => changerElectricite({ region })} />
          <Cote nom="Route par jour" valeur={r.route} unite="h" min={0} max={24} pas={0.5} note={b.rechargeRoute === null ? 'Compte seulement avec un chargeur en roulant et une batterie' : undefined} surChange={(route) => changerElectricite({ route })} />

          <h4>Ce que tu utilises par jour</h4>
          {b.lignes.length ? <div className="conso"><table>
            <thead><tr><th>Appareil</th><th>Puissance</th><th>Marche</th><th className="n">Par jour</th></tr></thead>
            <tbody>{b.lignes.map((l) => <tr key={`${l.cle} ${r.mois}`}>
              <td>{l.libre ? <Texte cache nom="Nom de l’appareil" valeur={l.nom} surChange={(nom) => changerElectricite({ autres: r.autres.map((a) => (a.id === l.cle ? { ...a, nom } : a)) })} />
                : <>{l.nom}{l.nombre > 1 && ` × ${l.nombre}`}</>}
                {l.libre && (r.autres.find((a) => a.id === l.cle)?.type ? l.secteur && <small>En 230 V, par le convertisseur.</small>
                  : <select aria-label={`Tension, ${l.nom}`} value={l.secteur === undefined ? '' : l.secteur ? '230' : '12'} onChange={(e) => tension(l, e.target.value)}><option value="">12 V ou 230 V ?</option><option value="12">12 V</option><option value="230">230 V</option></select>)}
                {l.note && <small>{l.note}</small>}
                {l.aPlacer && <button className="lien" onClick={() => placer(l)}><PackagePlus />Placer dans le van</button>}</td>
              <td><Cote nom={`Puissance, ${l.nom}`} valeur={l.watts} unite="W" min={0} max={3000} pas={5} surChange={(watts) => regler(l, { watts })} /></td>
              <td><Cote nom={`Heures par jour, ${l.nom}`} valeur={l.heures} unite="h" min={0} max={24} pas={0.5} surChange={(heures) => regler(l, { heures })} /></td>
              <td className="n">{wh(l.wh)}{(l.libre || l.aPlacer) && <button className="icone" aria-label={`Retirer ${l.nom}`} title="Retirer" onClick={() => retirer(l)}><Trash2 /></button>}</td>
            </tr>)}</tbody>
          </table></div> : <p className="aide">Aucun appareil pour l’instant. Ceux que tu places dans le van arrivent ici tout seuls ; ajoute les autres avec la liste ci-dessous.</p>}
          <select className="ajout-appareil" aria-label="Ajouter un appareil" value="" onChange={(e) => ajouter(e.target.value)}>
            <option value="" disabled hidden>+ Ajouter un appareil</option>
            {APPAREILS.map((g) => <optgroup key={g.groupe} label={g.groupe}>
              {g.usages?.map((cle) => { const u = usageDe(cle), deja = b.lignes.some((l) => l.cle === cle); return <option key={cle} value={`usage.${cle}`} disabled={deja}>{u.nom}, {deja ? 'déjà compté' : `${u.watts} W`}</option> })}
              {g.appareils.map((a) => <option key={a.type} value={a.type}>{a.nom}, {nombre(a.watts)} W</option>)}
            </optgroup>)}
            <optgroup label="Pas dans la liste"><option value="autre">Autre appareil, à remplir</option></optgroup>
          </select>
          <p className="aide">Puissances et durées de départ estimées : remplace-les par celles de tes appareils. « Marche » est le temps où l’appareil tire vraiment du courant.</p>

          <details className="essieux"><summary>Réglages du calcul</summary>
            <Cote nom="Soleil vraiment récupéré" valeur={r.rendement} unite="%" min={5} max={100} pas={5} note="70 % : panneau à plat, un peu sale, chaud, et pertes de la batterie. À l’ombre, baisse beaucoup." surChange={(rendement) => changerElectricite({ rendement })} />
            <Cote nom="Batterie utilisable" valeur={r.utile} unite="%" min={10} max={100} pas={5} note="80 % pour du lithium. Compte 50 % pour une batterie au plomb, AGM ou gel." surChange={(utile) => changerElectricite({ utile })} />
          </details>
        </div>
        <div>
          <Chiffres b={b} mois={r.mois} />
          <Alertes l={b.alertes} />
          {b.conso > 0 && <>
            <h4>Panneau solaire à prévoir</h4>
            <div className="conseil">
              {!b.conseilPanneaux ? <p>Ta route quotidienne suffit à recharger la batterie.</p>
                : !manque ? <p>Tes <b>{b.panneaux} W</b> suffisent en {mois} : il en faut {b.conseilPanneaux} W.</p>
                  : <p><b>{nombre(b.conseilPanneaux)} W</b> au total pour ne rien vider en {mois}{b.panneaux ? `, soit ${nombre(manque)} W de plus que les tiens` : ''}. Environ {nombre(b.surface, 1)} m² de panneaux rigides.</p>}
              {manque > 0 && !tropGrand && b.panneaux > 0 && <p>Augmente la puissance dans les options de ton panneau{manque >= 100 ? ', ou ajoutes-en un' : ''}.</p>}
              {manque > 0 && (tropGrand ? <p>C’est plus que la place estimée sur ton toit ({nombre(b.surfaceToit, 1)} m²) : complète avec la route ou une borne, ou consomme moins.</p>
                : (!b.panneaux || manque >= 100) && aPoser <= 300 && aPoser + b.panneaux <= 440 && <button onClick={ajouterPanneau}><Plus />Ajouter un panneau de {aPoser} W{!regulateur && ' et son régulateur'}</button>)}
            </div>
            {b.panneaux > 0 && <><Annee b={b} mois={r.mois} />
              <p className="aide">{couverts ? `En moyenne, tes panneaux couvrent ta consommation ${/^(de |d’|toute)/.test(couverts) ? couverts : `en ${couverts}`}.` : 'Tes panneaux ne couvrent ta consommation aucun mois de l’année.'}</p></>}

            <h4>Batterie à prévoir</h4>
            <Cote nom="Jours à tenir sans recharge" valeur={r.jours} unite="" min={0.5} max={14} pas={0.5} surChange={(j) => changerElectricite({ jours: j })} />
            <div className="conseil">
              <p>{b.batterie.ah >= b.conseilBatterie ? <>Tes <b>{b.batterie.ah} Ah</b> suffisent : il en faut {b.conseilBatterie} Ah.</> : <><b>{nombre(b.conseilBatterie)} Ah</b> en 12 V{b.batterie.ah ? `, pour ${b.batterie.ah} Ah aujourd’hui. Choisis un modèle plus grand dans les options de ta batterie, ou ajoutes-en une.` : '.'}</>}</p>
              {!b.batterie.ah && b.conseilBatterie <= 300 && <button onClick={ajouterBatterie}><Plus />Ajouter une batterie de {capacite} Ah</button>}
            </div>
          </>}
          {(b.rechargeRoute !== null || b.rechargeBorne !== null) && <p className="aide">Pour remplir la batterie : {[b.rechargeRoute !== null && `environ ${duree(b.rechargeRoute)} de route`, b.rechargeBorne !== null && `environ ${duree(b.rechargeBorne)} sur une borne`].filter(Boolean).join(', ou ')}, sans rien utiliser pendant ce temps.</p>}

          <h4>Sécurité</h4>
          <p className="aide">Ce calcul sert à choisir la taille du matériel, pas à le brancher. Fais vérifier les câbles, les fusibles et tout ce qui est en 230 V par un électricien : une erreur peut provoquer un incendie ou une électrocution. Mets un fusible au plus près de la batterie, et vérifie sur sa fiche le courant qu’elle accepte.</p>
          <p className="aide">Une batterie lithium ne se recharge pas par grand froid : la fiche des batteries Victron demande au moins 5 °C. Lis celle de la tienne.</p>
          <p className="aide">Soleil : moyennes mensuelles de la NASA de 2001 à 2025, sur un panneau à plat. Une semaine de pluie donne bien moins.</p>
        </div>
      </div>
      <footer><button className="principal" onClick={fermer}>Terminé</button></footer>
    </Fenetre>
  )
}

/** Ce que donnent les panneaux mois par mois, comparé à ce qui est consommé. */
function Annee({ b, mois }: { b: BilanElectrique; mois: number }) {
  const L = 38, H = 120, haut = Math.max(...b.annee.flatMap((m) => [m.soleil, m.conso])) || 1
  const y = (n: number) => H - (n / haut) * (H - 8)
  return <>
    <svg className="annee" viewBox={`0 0 ${12 * L} ${H + 20}`} role="img" aria-label={`Par jour, de janvier à décembre. ${b.annee.map((m, k) => `${MOIS[k]} : ${wh(m.soleil)} de soleil pour ${wh(m.conso)} consommés`).join(' ; ')}.`}>
      {b.annee.map((m, k) => <g key={k}>
        <title>{`${MOIS[k]} : ${wh(m.soleil)} de soleil, ${wh(m.conso)} consommés par jour`}</title>
        <rect className="zone" x={k * L} y={0} width={L} height={H + 20} />
        <path className={m.soleil >= m.conso ? 'mois' : 'manque'} d={`M${k * L + 9} ${H}V${Math.min(H, y(m.soleil) + 4)}q0 -4 4 -4h12q4 0 4 4V${H}z`} />
        <line className="besoin" x1={k * L + 3} x2={(k + 1) * L - 3} y1={y(m.conso)} y2={y(m.conso)} />
        <text x={(k + 0.5) * L} y={H + 14} className={k + 1 === mois ? 'choisi' : undefined}>{COURTS[k]}</text>
      </g>)}
    </svg>
    <p className="legende" aria-hidden><span><i />Soleil suffisant</span><span><i className="manque" />Soleil insuffisant</span><span><i className="besoin" />Consommation par jour</span></p>
  </>
}
