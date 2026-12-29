import '../solidite.css'
import { useMemo, useState } from 'react'
import { changerInstance, useEtat } from '../etat/etat'
import { constatsMeuble, modeleRenforce, soliditeMeuble, verifierSolidite } from '../modele/solidite'
import type { Materiau, Meuble } from '../modele/types'
import type { Constat } from '../modele/verification'
import { insecables, Section } from './commun'

const LIMITES = 'Estimation. L’application regarde si les planches et les lattes plient trop. Elle ne vérifie ni les vis, ni les colles, ni les pieds, ni les pièces inclinées, ni la fixation au van.'

function Constats({ l }: { l: Constat[] }) {
  const [tout, setTout] = useState(false)
  const estimes = [...new Set(l.flatMap((c) => c.estime ?? []))]
  return <>
    <ul className="alertes solidite">{(tout ? l : l.slice(0, 4)).map((c) => <li key={c.cle} className={c.niveau}><span>{insecables(c.texte)}</span>{c.aide && <small>{insecables(c.aide)}</small>}</li>)}</ul>
    {l.length > 4 && <button className="lien" onClick={() => setTout(!tout)}>{tout ? 'Voir moins' : `Voir les ${l.length - 4} autres`}</button>}
    <details className="solidite-calcul"><summary>Comment c’est calculé</summary>{estimes.map((e) => <p className="aide" key={e}>{e}</p>)}<p className="aide">{LIMITES}</p></details>
  </>
}

/** Pour un meuble posé, avec ce qu'il porte. */
export function SoliditeInstance({ id }: { id: string }) {
  const { projet } = useEtat()
  const l = useMemo(() => verifierSolidite(projet).filter((c) => c.instance === id && !projet.vus?.includes(c.cle)), [projet.vus, projet.instances, projet.materiaux, projet.vehicule, id])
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
