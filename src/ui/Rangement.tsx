import '../poids.css'
import { Archive } from 'lucide-react'
import { useDeferredValue, useMemo, useState } from 'react'
import { changerInstance, useEtat } from '../etat/etat'
import { AU_DESSUS, bilanRangement, type BilanRangement, type GenreCase } from '../modele/rangement'
import { Fenetre, nombre, Section } from './commun'

const litres = (n: number) => `${nombre(n)} L`
const GENRES: { v: GenreCase; t: string }[] = [{ v: 'tiroir', t: 'Tiroirs' }, { v: 'ferme', t: 'Placards et coffres' }, { v: 'ouvert', t: 'Étagères et soutes ouvertes' }]

/** Le calcul attend la fin d'un geste : il ne ralentit pas un meuble qu'on déplace. */
function useRangement(): BilanRangement {
  const { projet: { instances, vehicule } } = useEtat()
  const i = useDeferredValue(instances), v = useDeferredValue(vehicule)
  return useMemo(() => bilanRangement({ instances: i, vehicule: v }), [i, v])
}

function Chiffres({ b }: { b: BilanRangement }) {
  const frais = b.frais.reduce((s, f) => s + f.litres, 0)
  return <>
    <p className="total"><span>En tout</span><b>{litres(b.total)}</b></p>
    <dl className="equilibre">
      {GENRES.filter((g) => b.parGenre[g.v] > 0).map((g) => <div key={g.v} style={{ display: 'contents' }}><dt>{g.t}</dt><dd>{litres(b.parGenre[g.v])}</dd></div>)}
      {frais > 0 && <><dt>Frigo et glacière, en plus</dt><dd>{litres(frais)}</dd></>}
    </dl>
  </>
}

/** Résumé dans le panneau du véhicule. */
export function ResumeRangement() {
  const [ouvert, setOuvert] = useState(false)
  const b = useRangement()
  return (
    <section className="section" data-guide="rangement">
      <header><h3>Volume de rangement</h3></header>
      {b.meubles.length || b.frais.length ? <><Chiffres b={b} /><button onClick={() => setOuvert(true)}><Archive />Voir meuble par meuble</button></>
        : <p className="aide">Place un meuble avec des tiroirs, des portes ou un coffre pour savoir combien de litres tu peux ranger.</p>}
      {ouvert && <FenetreRangement b={b} fermer={() => setOuvert(false)} />}
    </section>
  )
}

function FenetreRangement({ b, fermer }: { b: BilanRangement; fermer: () => void }) {
  return (
    <Fenetre titre="Volume de rangement" fermer={fermer} large>
      <div className="colonnes rangement">
        <div>
          {b.meubles.map((m) => <table key={m.id} className={m.exclu ? 'exclu' : undefined}>
            <thead><tr>
              <th><label className="case"><input type="checkbox" checked={!m.exclu} onChange={() => changerInstance(m.id, { horsRangement: !m.exclu || undefined })} />{m.nom}</label></th>
              <th className="n">{litres(m.litres)}</th>
            </tr></thead>
            <tbody>
              {m.cases.map((c) => <tr key={`${c.genre} ${c.nom}`}><td>{c.nom}</td><td className="n">{litres(c.litres)}</td></tr>)}
              {m.perdu > 0 && <tr className="perdu"><td>Fermé sans accès, non compté</td><td className="n">{litres(m.perdu)}</td></tr>}
            </tbody>
          </table>)}
          {b.frais.length > 0 && <table><thead><tr><th>Au frais, compté à part</th><th /></tr></thead>
            <tbody>{b.frais.map((f) => <tr key={f.id}><td>{f.nom}</td><td className="n">{litres(f.litres)}</td></tr>)}</tbody></table>}
        </div>
        <div>
          <Chiffres b={b} />
          <h4>Ce qui est compté</h4>
          <p className="aide">La place vide à l’intérieur des meubles, planches, appareils et passages de roue retirés, meubles fermés et lits repliés.</p>
          <p className="aide">Un tiroir compte jusqu’à ses bords. S’il reste au moins {AU_DESSUS / 10} cm au-dessus, il compte jusqu’en haut.</p>
          <p className="aide">Décoche un meuble pour ne pas le compter, par exemple une soute que tu gardes libre pour tes pieds ou ton vélo.</p>
          <h4>Bon à savoir</h4>
          <p className="aide">C’est un maximum : des sacs et des boîtes laissent toujours des vides. Les tuyaux, le siphon de l’évier et les câbles ne sont pas retirés.</p>
          {b.perdu > 0 && <p className="aide">« Fermé sans accès » : de la place qu’aucune porte ni aucun tiroir n’atteint, souvent derrière ou au-dessus des tiroirs.</p>}
        </div>
      </div>
      <footer><button className="principal" onClick={fermer}>Terminé</button></footer>
    </Fenetre>
  )
}

/** Dans les réglages d'un meuble posé. */
export function RangementInstance({ id }: { id: string }) {
  const m = useRangement().meubles.find((x) => x.id === id)
  if (!m) return null
  return (
    <Section titre="Volume de rangement">
      <p className="total"><span>{m.exclu ? 'Non compté dans le total' : 'Dans ce meuble'}</span><b>{litres(m.litres)}</b></p>
      {m.cases.length > 1 && <dl className="equilibre">{m.cases.map((c) => <div key={`${c.genre} ${c.nom}`} style={{ display: 'contents' }}><dt>{c.nom}</dt><dd>{litres(c.litres)}</dd></div>)}</dl>}
      {m.perdu > 0 && <p className="aide">{litres(m.perdu)} de plus sont fermés de tous les côtés : aucune porte ni aucun tiroir ne les atteint.</p>}
    </Section>
  )
}
