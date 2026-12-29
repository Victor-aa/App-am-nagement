import '../verification.css'
import { CircleCheck, ListChecks, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import { dire, mettreDeCote, poserMeuble, useEtat } from '../etat/etat'
import { construireMeuble, modele } from '../modele/meublesPrets'
import type { Projet } from '../modele/types'
import { approximations, NOMS_THEMES, verifier, type Constat, type Niveau } from '../modele/verification'
import { Fenetre, insecables, Section } from './commun'

const NIVEAUX: { v: Niveau; titre: string; aide: string }[] = [
  { v: 'grave', titre: 'À corriger', aide: 'avant de couper ou d’acheter' }, { v: 'attention', titre: 'À regarder', aide: 'gênant ou risqué' }, { v: 'conseil', titre: 'Conseils', aide: 'bon à savoir' },
]
const pluriel = (n: number, un: string, des: string) => `${n} ${n > 1 ? des : un}`

/** Phrase d'état : ce qu'il reste à faire, sans compter les conseils. */
function Etat({ l }: { l: Constat[] }) {
  const graves = l.filter((c) => c.niveau === 'grave').length, autres = l.filter((c) => c.niveau === 'attention').length
  if (!graves && !autres) return <p className="verif-etat bon"><CircleCheck />Aucun problème trouvé</p>
  return <p className={`verif-etat ${graves ? 'grave' : 'attention'}`}><TriangleAlert />{[graves && pluriel(graves, 'point à corriger', 'points à corriger'), autres && pluriel(autres, 'point à regarder', 'points à regarder')].filter(Boolean).join(', ')}</p>
}

const MONTRES = 3
/** Résumé dans le panneau du véhicule. Le poids et l'électricité ont leur propre section juste dessous. */
export function ResumeVerification({ mesurer }: { mesurer: () => void }) {
  const { projet } = useEtat()
  const [ouvert, setOuvert] = useState(false)
  const tous = useMemo(() => verifier(projet), [projet])
  if (!projet.instances.length) return <Section titre="Vérification" guide="verification"><p className="aide">Place des meubles : l’application te dira ici ce qui coince.</p></Section>
  const l = tous.filter((c) => !projet.vus?.includes(c.cle)), ici = l.filter((c) => c.niveau !== 'conseil' && c.theme !== 'poids' && c.theme !== 'electricite')
  return (
    <Section titre="Vérification" guide="verification">
      <Etat l={l} />
      {ici.length > 0 && <ul className="alertes">{ici.slice(0, MONTRES).map((c) => <li key={c.cle} className={c.niveau === 'grave' ? 'grave' : undefined}>
        {c.instance ? <button onClick={() => useEtat.setState({ selection: c.instance! })}>{insecables(c.texte)}</button> : insecables(c.texte)}</li>)}</ul>}
      <button onClick={() => setOuvert(true)}><ListChecks />Voir toute la vérification</button>
      {ouvert && <FenetreVerification projet={projet} l={l} mesurer={mesurer} fermer={() => setOuvert(false)} />}
    </Section>
  )
}

function FenetreVerification({ projet, l, mesurer, fermer }: { projet: Projet; l: Constat[]; mesurer: () => void; fermer: () => void }) {
  // Un point corrigé disparaît de lui-même : seuls ceux qui existent encore restent dans la liste mise de côté.
  const vus = verifier(projet).filter((c) => projet.vus?.includes(c.cle)), flous = approximations(projet)
  const voir = (id: string) => { fermer(); useEtat.setState({ selection: id }) }
  const ajouter = (id: string) => {
    const m = modele(id)!
    fermer()
    poserMeuble(construireMeuble(m, projet.materiaux))
    dire(`« ${m.nom} » est dans le van et dans la liste de courses. Vérifie sa place.`)
  }
  return (
    <Fenetre titre="Vérification du projet" fermer={fermer} large>
      <div className="verif">
        <Etat l={l} />
        {NIVEAUX.map((n) => {
          const ici = l.filter((c) => c.niveau === n.v)
          return ici.length > 0 && <section key={n.v}>
            <h4>{n.titre}<small>{n.aide}</small></h4>
            <ul className="verif-liste">{ici.map((c) => <li key={c.cle} className={c.niveau}>
              <span className="verif-theme">{NOMS_THEMES[c.theme]}</span>
              <b>{insecables(c.texte)}</b>
              {c.aide && <span>{insecables(c.aide)}</span>}
              {c.estime && <small>{insecables(c.estime)}</small>}
              <span className="verif-actions">
                {c.instance && <button className="lien" onClick={() => voir(c.instance!)}>Voir le meuble</button>}
                {c.ajouter?.map((id) => <button className="lien" key={id} onClick={() => ajouter(id)}>Ajouter : {modele(id)!.nom}</button>)}
                <button className="lien" title="Le point quitte la liste. Tu peux le remettre plus bas." onClick={() => mettreDeCote(c.cle, true)}>Mettre de côté</button>
              </span>
            </li>)}</ul>
          </section>
        })}
        {vus.length > 0 && <details className="verif-cote"><summary>{pluriel(vus.length, 'point mis de côté', 'points mis de côté')}</summary>
          <ul className="verif-liste">{vus.map((c) => <li key={c.cle}><span>{insecables(c.texte)}</span><span className="verif-actions"><button className="lien" onClick={() => mettreDeCote(c.cle, false)}>Remettre dans la liste</button></span></li>)}</ul>
        </details>}
        {flous.length > 0 && <section>
          <h4>Ce qui est estimé<small>la vérification dépend de ces chiffres</small></h4>
          <ul className="verif-liste">{flous.map((f) => <li key={f.texte}><span>{insecables(f.texte)}</span>
            {f.quoi === 'mesurer' && <span className="verif-actions"><button className="lien" onClick={() => { fermer(); mesurer() }}>Mesurer mon van</button></span>}</li>)}</ul>
        </section>}
        <p className="aide">L’application contrôle la place des meubles, les ouvertures, les portes du van, les passages, la solidité des planches, l’aération, la cuisson, l’eau, l’électricité et le poids. Elle ne voit pas la qualité du montage, la fixation au van ni les fuites : fais contrôler une installation de gaz par un professionnel avant de t’en servir.</p>
      </div>
      <footer><button className="principal" onClick={fermer}>Terminé</button></footer>
    </Fenetre>
  )
}
