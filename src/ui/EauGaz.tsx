import '../electricite.css'
import { Droplets, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { changerEauGaz, changerPoids, dire, poserMeuble, useEtat } from '../etat/etat'
import { bilanEauGaz, reglagesEauGaz, texteJours, textePersonnes, type BilanEauGaz, type LigneEau, type LigneGaz, type NomReserve } from '../modele/eauGaz'
import { construireMeuble, modele, varianteQuiSuffit } from '../modele/meublesPrets'
import type { Projet } from '../modele/types'
import { nouvelId } from '../modele/types'
import { Cote, Fenetre, insecables, nombre, Texte } from './commun'

const dixieme = (n: number) => { const x = Math.round(n * 10) / 10; return nombre(x, x % 1 ? 1 : 0) }
const litres = (n: number) => `${dixieme(n)} L`
const masse = (g: number) => (g < 1000 ? `${nombre(Math.round(g))} g` : `${nombre(g / 1000, g % 1000 ? 2 : 0)} kg`)
const NOMS: Record<NomReserve, { nom: string; fin: string; ecrire: (n: number) => string }> = {
  propre: { nom: 'Eau propre', fin: 'l’eau propre manque', ecrire: litres }, usee: { nom: 'Eaux usées', fin: 'les eaux usées sont pleines', ecrire: litres }, gaz: { nom: 'Gaz', fin: 'le gaz manque', ecrire: masse },
}
const CLES = Object.keys(NOMS) as NomReserve[]

const Alertes = ({ b }: { b: BilanEauGaz }) => b.alertes.length > 0 && <ul className="alertes">{b.alertes.map((a) => <li key={a.cle} className={a.grave ? 'grave' : undefined}>{insecables(a.texte)}</li>)}</ul>

function Chiffres({ b }: { b: BilanEauGaz }) {
  const placees = CLES.filter((k) => b.reserves[k].nombre)
  if (!placees.length) return null
  return <>
    {b.premiere && <p className="total"><span>{b.personnes > 1 ? 'Vous tenez' : 'Tu tiens'}, à {textePersonnes(b.personnes)}</span><b>{texteJours(b.reserves[b.premiere].jours)}</b></p>}
    <dl className="equilibre">{placees.map((k) => <div key={k} style={{ display: 'contents' }}><dt>{NOMS[k].nom}, {NOMS[k].ecrire(b.reserves[k].quantite)}</dt><dd>{texteJours(b.reserves[k].jours)}</dd></div>)}</dl>
    {b.premiere && placees.length > 1 && <p className="aide">Au bout de ce temps, {NOMS[b.premiere].fin}.</p>}
  </>
}

/** Résumé dans le panneau du véhicule. */
export function ResumeEauGaz() {
  const { projet } = useEtat()
  const [ouvert, setOuvert] = useState(false)
  const b = useMemo(() => bilanEauGaz(projet), [projet])
  return (
    <section className="section" data-guide="eaugaz">
      <header><h3>Eau et gaz</h3></header>
      {b.vide ? <p className="aide">Place un jerrican, un réservoir ou une bouteille de gaz pour savoir combien de jours tu tiens.</p> : <><Chiffres b={b} /><Alertes b={b} /></>}
      <button onClick={() => setOuvert(true)}><Droplets />{b.vide ? 'Prévoir mon eau et mon gaz' : 'Régler et voir le détail'}</button>
      {ouvert && <FenetreEauGaz projet={projet} b={b} fermer={() => setOuvert(false)} />}
    </section>
  )
}

function FenetreEauGaz({ projet, b, fermer }: { projet: Projet; b: BilanEauGaz; fermer: () => void }) {
  const r = reglagesEauGaz(projet)
  const reglerEau = (l: LigneEau, c: { litres?: number; usee?: boolean }) => {
    if (l.libre) { changerEauGaz({ eauAutres: r.eauAutres.map((a) => (a.id === l.cle ? { ...a, ...c } : a)) }); return }
    const usages: Record<string, { litres?: number; usee?: boolean }> = r.usages
    changerEauGaz({ usages: { ...usages, [l.cle]: { ...usages[l.cle], ...c } } })
  }
  const reglerGaz = (l: LigneGaz, c: { grammes?: number; heures?: number }) => changerEauGaz(l.libre
    ? { gazAutres: r.gazAutres.map((a) => (a.id === l.cle ? { ...a, ...c } : a)) }
    : { cuisson: { ...r.cuisson, ...(c.grammes !== undefined && { grammes: c.grammes }), ...(c.heures !== undefined && { minutes: c.heures * 60 }) } })
  const jours = `${nombre(r.jours, r.jours % 1 ? 1 : 0)} jour${r.jours >= 2 ? 's' : ''}`

  /** Ce qu'il faut pour tenir, et de quoi l'ajouter quand un seul modèle vendu suffit. */
  const conseil = (k: NomReserve, id: string, cle: string, unite: number, quoi: string) => {
    const { quantite, conseil: faut, nombre: n } = b.reserves[k], { ecrire } = NOMS[k], manque = Math.max(0, faut - quantite)
    if (!faut) return null
    const v = varianteQuiSuffit(modele(id)!, { [cle]: manque / unite })!, suffit = v.params[cle] * unite >= manque
    const ajouter = () => {
      fermer()
      poserMeuble(construireMeuble(modele(id)!, projet.materiaux, { params: { [cle]: v.params[cle] } }))
      dire(`${quoi[0].toUpperCase()}${quoi.slice(1)} dans le van et dans la liste de courses. Vérifie sa place.`)
    }
    return <div className="conseil">
      <p>{manque ? <><b>{ecrire(faut)}</b> au total{n > 0 && `, soit ${ecrire(manque)} de plus qu’aujourd’hui`}.</> : <>Tes <b>{ecrire(quantite)}</b> suffisent : il en faut {ecrire(faut)}.</>}</p>
      {manque > 0 && (suffit ? <button onClick={ajouter}><Plus />Ajouter {quoi} de {ecrire(v.params[cle] * unite)}</button> : <p>C’est plus que le plus grand modèle de la bibliothèque : prévois-en plusieurs, ou remplis plus souvent.</p>)}
      {k === 'gaz' && manque > 0 && !b.plaque && <p>En cartouches de 450 g, compte-en {Math.ceil(manque / 450)}, si ton réchaud les accepte.</p>}
      {k === 'propre' && <p className="aide">Un litre d’eau pèse un kilo : c’est compté dans « Poids et équilibre ».</p>}
    </div>
  }
  const retirer = (nom: string, action: () => void) => <button className="icone" aria-label={`Retirer ${nom}`} title="Retirer" onClick={action}><Trash2 /></button>

  return (
    <Fenetre titre="Autonomie en eau et en gaz" fermer={fermer} large>
      <div className="colonnes electricite">
        <div>
          <h4>Ton voyage</h4>
          <Cote nom="Personnes" valeur={b.personnes} unite="" min={1} max={9} pas={1} note={`Toi compris. ${projet.poids?.passagers === undefined ? '2 au départ : mets 1 si tu voyages sans passager. ' : ''}Le même nombre sert au calcul du poids.`} surChange={(n) => changerPoids({ passagers: Math.round(n) - 1 })} />
          <Cote nom="Douches par personne et par semaine" valeur={r.douches} unite="" min={0} max={21} pas={1} surChange={(douches) => changerEauGaz({ douches })} />
          <Cote nom="Jours à tenir" valeur={r.jours} unite="" min={0.5} max={30} pas={0.5} note="Sans remplir, vider ni changer de bouteille." surChange={(j) => changerEauGaz({ jours: j })} />

          <h4>L’eau que tu utilises</h4>
          <div className="conso"><table>
            <thead><tr><th>Usage</th><th>Quantité</th><th>Va aux eaux usées</th><th className="n">Par jour,<br />{textePersonnes(b.personnes)}</th></tr></thead>
            <tbody>{b.eau.map((l) => <tr key={l.cle}>
              <td>{l.libre ? <Texte cache nom="Nom de l’usage" valeur={l.nom} surChange={(nom) => changerEauGaz({ eauAutres: r.eauAutres.map((a) => (a.id === l.cle ? { ...a, nom } : a)) })} /> : <>{l.nom}<small>{l.calcul!.replace(/ (L|personnes?)(?![a-z])/g, '\u00a0$1')}{l.note && <><br />{l.note}</>}</small></>}</td>
              <td><Cote nom={`Litres, ${l.nom}`} valeur={l.litres} unite="L" min={0} max={200} pas={0.5} surChange={(n) => reglerEau(l, { litres: n })} /></td>
              <td><input type="checkbox" aria-label={`${l.nom} : va aux eaux usées`} checked={l.usee} onChange={(e) => reglerEau(l, { usee: e.target.checked })} /></td>
              <td className="n">{litres(l.parJour)}{l.libre && retirer(l.nom, () => changerEauGaz({ eauAutres: r.eauAutres.filter((a) => a.id !== l.cle) }))}</td>
            </tr>)}
              <tr><td colSpan={3}><b>Total</b></td><td className="n"><b>{litres(b.reserves.propre.parJour)}</b></td></tr></tbody>
          </table></div>
          <button onClick={() => changerEauGaz({ eauAutres: [...r.eauAutres, { id: nouvelId('w'), nom: 'Autre usage', litres: 2, usee: false }] })}><Plus />Ajouter un usage</button>

          <h4>Le gaz que tu utilises</h4>
          {b.gaz.length ? <div className="conso"><table>
            <thead><tr><th>Appareil</th><th>Par heure</th><th>Marche par jour</th><th className="n">Par jour</th></tr></thead>
            <tbody>{b.gaz.map((l) => <tr key={l.cle}>
              <td>{l.libre ? <Texte cache nom="Nom de l’appareil" valeur={l.nom} surChange={(nom) => changerEauGaz({ gazAutres: r.gazAutres.map((a) => (a.id === l.cle ? { ...a, nom } : a)) })} /> : <>{l.nom}<small>Pour un feu à fond. Deux feux allumés comptent double.</small></>}</td>
              <td><Cote nom={`Gaz par heure, ${l.nom}`} valeur={l.grammes} unite="g" min={0} max={2000} pas={10} surChange={(grammes) => reglerGaz(l, { grammes })} /></td>
              <td>{l.libre ? <Cote nom={`Heures par jour, ${l.nom}`} valeur={l.heures} unite="h" min={0} max={24} pas={0.5} surChange={(heures) => reglerGaz(l, { heures })} />
                : <Cote nom={`Minutes par jour, ${l.nom}`} valeur={Math.round(l.heures * 60)} unite="min" min={0} max={600} pas={5} surChange={(m) => reglerGaz(l, { heures: m / 60 })} />}</td>
              <td className="n">{masse(l.parJour)}{l.libre && retirer(l.nom, () => changerEauGaz({ gazAutres: r.gazAutres.filter((a) => a.id !== l.cle) }))}</td>
            </tr>)}</tbody>
          </table></div> : <p className="aide">Aucun réchaud ni plaque de cuisson dans le van.</p>}
          <button onClick={() => changerEauGaz({ gazAutres: [...r.gazAutres, { id: nouvelId('g'), nom: 'Chauffage au gaz', grammes: 160, heures: 4 }] })}><Plus />Ajouter un appareil à gaz</button>
          <p className="aide">Quantités de départ estimées : remplace-les par les tiennes. La consommation de gaz est écrite sur la fiche de l’appareil ; un chauffage Truma Combi 4 brûle 160 à 320 g par heure.</p>
        </div>
        <div>
          <Chiffres b={b} />
          <Alertes b={b} />
          <h4>Eau propre pour {jours}</h4>
          {conseil('propre', 'eqeau', 'litres', 1, 'un réservoir d’eau propre') ?? <p className="aide">Tu n’utilises pas d’eau.</p>}
          <h4>Eaux usées pour {jours}</h4>
          {conseil('usee', 'eqeausale', 'litres', 1, 'un réservoir d’eaux usées') ?? <p className="aide">Aucune eau à récupérer.</p>}
          <h4>Gaz pour {jours}</h4>
          {conseil('gaz', 'eqgaz', 'gaz', 1000, 'une bouteille de gaz') ?? <p className="aide">Tu n’utilises pas de gaz.</p>}

          <h4>Bon à savoir</h4>
          <p className="aide">Le calcul part de réserves pleines et d’un réservoir d’eaux usées vide. L’eau restée dans un chauffe-eau n’est pas comptée : elle n’en sort que poussée par celle du réservoir.</p>
          <p className="aide">Le butane ne donne plus de gaz en dessous de 0 °C. Pour l’hiver, demande à un professionnel une installation au propane, avec le détendeur qui va avec.</p>
          <p className="aide">Vide les eaux usées seulement dans une aire de service ou un point prévu pour cela. Fais contrôler l’installation de gaz avant de t’en servir.</p>
        </div>
      </div>
      <footer><button className="principal" onClick={fermer}>Terminé</button></footer>
    </Fenetre>
  )
}
