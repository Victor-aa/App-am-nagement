import '../solidite.css'
import { useMemo, useState } from 'react'
import { changerInstance, useEtat } from '../etat/etat'
import { constatsMeuble, modeleRenforce, soliditeMeuble, verifierSolidite, type Constat } from '../modele/solidite'
import type { Materiau, Meuble } from '../modele/types'
import { Section } from './commun'

const LIMITES = 'Estimation. L’application regarde si les planches et les lattes plient trop. Elle ne vérifie ni les vis, ni les colles, ni les pieds, ni les pièces inclinées, ni la fixation au van.'

function Constats({ l, nom, choisir }: { l: Constat[]; nom?: (c: Constat) => string; choisir?: (c: Constat) => void }) {
  const [tout, setTout] = useState(false)
  const estimes = [...new Set(l.flatMap((c) => c.estime ?? []))]
  return <>
    <ul className="alertes solidite">{(tout ? l : l.slice(0, 4)).map((c) => {
      const texte = <>{nom && <b>{nom(c)}</b>}<span>{c.texte}</span>{c.aide && <small>{c.aide}</small>}</>
      return <li key={c.cle} className={c.niveau}>{choisir ? <button onClick={() => choisir(c)}>{texte}</button> : texte}</li>
    })}</ul>
    {l.length > 4 && <button className="lien" onClick={() => setTout(!tout)}>{tout ? 'Voir moins' : `Voir les ${l.length - 4} autres`}</button>}
    <details className="solidite-calcul"><summary>Comment c’est calculé</summary>{estimes.map((e) => <p className="aide" key={e}>{e}</p>)}<p className="aide">{LIMITES}</p></details>
  </>
}

/** Pour tout le projet : rien ne s'affiche si rien n'est trop faible. */
export function SoliditeProjet() {
  const { projet } = useEtat()
  const l = useMemo(() => verifierSolidite(projet), [projet.instances, projet.materiaux, projet.vehicule])
  if (!l.length) return null
  return <Section titre="Solidité"><Constats l={l} nom={(c) => projet.instances.find((i) => i.id === c.instance)?.meuble.nom ?? ''} choisir={(c) => useEtat.setState({ selection: c.instance })} /></Section>
}

/** Pour un meuble posé, avec ce qu'il porte. */
export function SoliditeInstance({ id }: { id: string }) {
  const { projet } = useEtat()
  const l = useMemo(() => verifierSolidite(projet).filter((c) => c.instance === id), [projet.instances, projet.materiaux, projet.vehicule, id])
  const pose = projet.instances.find((i) => i.id === id)?.meuble
  const neuf = useMemo(() => (l.length && pose ? modeleRenforce(pose, projet.materiaux) : null), [l, pose, projet.materiaux])
  if (!l.length) return null
  return <Section titre="Solidité"><Constats l={l} />{neuf && <button className="principal" onClick={() => changerInstance(id, { meuble: neuf })}>Refaire avec le modèle renforcé</button>}</Section>
}

/** Dans l'atelier, pendant qu'on le dessine. */
export function SoliditeMeuble({ m, materiaux }: { m: Meuble; materiaux: Materiau[] }) {
  const { l, vues } = useMemo(() => { const b = soliditeMeuble(m, materiaux); return { l: constatsMeuble(m, materiaux, b), vues: b.verifiees.length } }, [m, materiaux])
  if (!l.length && !vues) return null
  return <Section titre="Solidité">{l.length ? <Constats l={l} /> : <p className="aide">Aucune planche ne paraît trop fine pour sa portée. {LIMITES}</p>}</Section>
}
