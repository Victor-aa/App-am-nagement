import { Check, PersonStanding, Plus, RotateCw, Trash2, X } from 'lucide-react'
import { useDeferredValue, useMemo, useState } from 'react'
import { changerGabarit, changerPersonnage, installerPersonnage, supprimerPersonnage, useEtat } from '../etat/etat'
import { decorDe, placer, POSTURES, reponse, reposer, tailleDeDepart, TAILLE_MAX, TAILLE_MIN, verifier } from '../modele/personnage'
import type { Corps, Personnage, Posture } from '../modele/types'
import { Cote, nombre, Section, Texte } from './commun'

const CORPS: { v: Corps; t: string }[] = [{ v: 'femme', t: 'Femme' }, { v: 'homme', t: 'Homme' }]
const metres = (mm: number) => `${nombre(mm / 1000, 2)} m`
const accord = (t: string, c: Corps) => (c === 'femme' && t !== 'Debout' ? (t === 'Assis' ? 'Assise' : 'Allongée') : t)

/** Corps et taille d'une personne. */
function Gabarit({ corps, taille, changer }: { corps: Corps; taille: number; changer: (g: { corps: Corps; taille: number }) => void }) {
  return <>
    <div className="segments" role="group" aria-label="Corps">{CORPS.map((c) => <button key={c.v} aria-pressed={corps === c.v}
      // Une taille encore jamais touchée suit le corps choisi.
      onClick={() => changer({ corps: c.v, taille: taille === tailleDeDepart(corps) ? tailleDeDepart(c.v) : taille })}>{c.t}</button>)}</div>
    <Cote nom="Taille" valeur={taille / 10} unite="cm" pas={1} min={TAILLE_MIN / 10} max={TAILLE_MAX / 10} surChange={(cm) => changer({ corps, taille: Math.round(cm * 10) })} />
  </>
}

/** Debout, assis, allongé : la réponse pour chacun, à la meilleure place du van. Un clic y installe le personnage. */
function Tenir({ corps, taille, id, actuelle }: { corps: Corps; taille: number; id?: string; actuelle?: Posture }) {
  const projet = useEtat((e) => e.projet)
  const { instances, vehicule } = projet
  // Le calcul passe après l'affichage : déplacer un meuble reste fluide.
  const demande = useDeferredValue(useMemo(() => ({ projet, corps, taille }), [instances, vehicule, corps, taille]))
  const places = useMemo(() => POSTURES.map((p) => ({ ...p, place: placer(demande, p.v, demande.projet) })), [demande])
  return (
    <ul className="postures">{places.map(({ v, t, place }) => (
      <li key={v}><button aria-pressed={actuelle === v} title="Montrer dans le van" onClick={() => installerPersonnage(v, place, id)}>
        <i className={place.verdict.ok ? 'oui' : 'non'}>{place.verdict.ok ? <Check /> : <X />}</i>
        <span><b>{accord(t, corps)} : {place.verdict.ok ? 'oui' : 'non'}</b>
          <small>{reponse(v, place.verdict, place.sur)}{place.lits && (place.lits.etat ? ', lit déplié' : ', lit replié')}.{place.sol && ` Au sol, tu tiens${v === 'assis' ? ' : ' + nombre(Math.max(0, place.sol.verdict.marge)) + ' mm au-dessus de la tête' : ''}.`}</small></span>
      </button></li>))}
    </ul>
  )
}

/** Dans le résumé : la question tant que personne n'est posé, puis la liste des personnes. */
export function ResumePersonnages() {
  const { projet, gabarit } = useEtat()
  const [ajout, setAjout] = useState(false)
  const gens = projet.personnages ?? []
  const verdicts = useMemo(() => {
    if (!gens.length) return []
    const d = decorDe(projet)
    return gens.map((p) => verifier(reposer(p, d), d))
  }, [projet.personnages, projet.instances, projet.vehicule])
  const nouveau = !gens.length || ajout
  return (
    <Section titre="Est-ce que tu tiens ?" guide="personnages" action={gens.length > 0 && ajout && <button className="lien" onClick={() => setAjout(false)}>Annuler</button>}>
      {gens.length > 0 && <ul className="liste">{gens.map((p, k) => <li key={p.id}><button onClick={() => useEtat.setState({ selection: p.id })}>
        <PersonStanding className="gens" /><span>{p.nom}, {metres(p.taille)}</span><small className={verdicts[k].ok ? 'tient' : 'gene'}>{accord(POSTURES.find((x) => x.v === p.posture)!.t, p.corps)}{verdicts[k].ok ? '' : ', gêne'}</small></button></li>)}</ul>}
      {nouveau ? <>
        <Gabarit {...gabarit} changer={changerGabarit} />
        <Tenir {...gabarit} />
        <p className="aide">Clique sur une posture pour voir la personne dans le van, à taille réelle.</p>
      </> : <button onClick={() => setAjout(true)}><Plus />Ajouter une personne</button>}
    </Section>
  )
}

export function InspecteurPersonnage({ p }: { p: Personnage }) {
  const projet = useEtat((e) => e.projet)
  const verdict = useMemo(() => { const d = decorDe(projet); return verifier(reposer(p, d), d) }, [p, projet.instances, projet.vehicule])
  const changer = (c: Partial<Personnage>) => changerPersonnage(p.id, c)
  return (
    <aside className="panneau droite">
      <div className="defile">
        <Section titre="Personnage" action={<button className="lien" onClick={() => useEtat.setState({ selection: null })}>Fermer</button>}>
          <Texte nom="Nom" valeur={p.nom} surChange={(nom) => changer({ nom })} />
          <Gabarit corps={p.corps} taille={p.taille} changer={(g) => { changer({ ...g, ...(CORPS.some((c) => c.t === p.nom) && { nom: CORPS.find((c) => c.v === g.corps)!.t }) }); changerGabarit(g) }} />
          <p className="aide">Pieds nus. Debout et assis, le personnage porte des chaussures : compte 2 cm de plus.</p>
        </Section>
        <Section titre="Ici">
          {verdict.ok ? <p className="tient"><b><Check />{accord(POSTURES.find((x) => x.v === p.posture)!.t, p.corps)}, ça passe.</b> {reponse(p.posture, verdict, '').replace(/^Au sol, /, '')}.</p>
            : <ul className="alertes">{verdict.genes.map((g) => <li key={g}>{g[0].toUpperCase() + g.slice(1)}.</li>)}</ul>}
          <p className="aide">Fais glisser le personnage dans le van : il se pose sur ce qu’il trouve, siège, lit ou plancher.</p>
        </Section>
        <Section titre="À la meilleure place"><Tenir corps={p.corps} taille={p.taille} id={p.id} actuelle={p.posture} /></Section>
        <Section titre="Position">
          <Cote nom="Décalage à gauche" valeur={p.pos[0]} surChange={(x) => changer({ pos: [x, p.pos[1], p.pos[2]] })} />
          <Cote nom="Vers l’avant" valeur={p.pos[2]} surChange={(z) => changer({ pos: [p.pos[0], p.pos[1], z] })} />
          <Cote nom="Rotation" valeur={p.rotY} unite="°" pas={15} surChange={(r) => changer({ rotY: ((r % 360) + 360) % 360 })} />
          <button onClick={() => changer({ rotY: (p.rotY + 90) % 360 })}><RotateCw />Tourner de 90°</button>
        </Section>
        <div className="actions"><button className="danger" onClick={() => supprimerPersonnage(p.id)}><Trash2 />Retirer du van</button></div>
      </div>
    </aside>
  )
}
