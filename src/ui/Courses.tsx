import '../courses.css'
import { changerMateriau, changerPrix, useEtat } from '../etat/etat'
import type { Courses, LigneCourse } from '../modele/courses'
import type { Achat } from '../modele/debit'
import { article, notePrixMateriau, prixIndicatifMateriau, prixMateriau, RELEVE } from '../modele/prix'
import type { Materiau } from '../modele/types'
import { Cote } from './commun'

/** Au centime pour les petits prix ; à l'euro au-delà, puisque ce sont des estimations. */
export const euros = (v: number) => v.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: v >= 20 ? 0 : 2, minimumFractionDigits: v >= 20 ? 0 : 2 })

export function ListeCourses({ courses, modifier }: { courses: Courses; modifier?: () => void }) {
  const { rayons, total, sansPrix, indicatifs } = courses
  return <div className="courses">
    <p className="total"><span>{indicatifs ? 'Total estimé' : 'Total'}</span><b>{euros(total)}</b></p>
    <p className="aide">
      {indicatifs > 0 && `Prix indicatifs relevés en ligne en ${RELEVE}, à remplacer par les tiens. `}
      {sansPrix > 0 && `${sansPrix} article${sansPrix > 1 ? 's' : ''} sans prix, non compté${sansPrix > 1 ? 's' : ''}.`}
    </p>
    {modifier && <button onClick={modifier}>Changer les prix</button>}
    {rayons.map((r) => <section key={r.nom}>
      <h4><span>{r.nom}</span><span>{r.total > 0 && euros(r.total)}</span></h4>
      <ul>{r.lignes.map((l) => <Ligne key={l.cle} l={l} />)}</ul>
    </section>)}
  </div>
}

const Ligne = ({ l }: { l: LigneCourse }) => <li>
  <span><b>{l.quantite}</b> {l.nom}{l.note && <small>{l.note}</small>}</span>
  <span className="n">{l.total === null ? <small>prix à saisir</small> : euros(l.total)}</span>
</li>

/** Prix d'un matériau dans le tableau des matériaux. */
export function PrixMateriau({ m }: { m: Materiau }) {
  return <Prix valeur={prixMateriau(m)} saisi={m.prix !== null} indicatif={prixIndicatifMateriau(m)} note={notePrixMateriau(m)} changer={(prix) => changerMateriau({ ...m, prix })} />
}

function Prix({ valeur, saisi, indicatif, note, changer }: { valeur: number | null; saisi: boolean; indicatif: number | null; note?: string; changer: (v: number | null) => void }) {
  return <div className="prix">
    <Cote nom="" valeur={valeur ?? 0} unite="€" min={0} pas={1} surChange={changer} />
    {saisi ? <button className="lien" onClick={() => changer(null)}>{indicatif === null ? 'Effacer' : `Remettre ${euros(indicatif)}`}</button>
      : <small>{valeur === null ? 'à saisir' : ['indicatif', note].filter(Boolean).join(', ')}</small>}
  </div>
}

/** Prix de la quincaillerie et des équipements du projet. */
export function PrixArticles({ achats }: { achats: Achat[] }) {
  const { projet } = useEtat()
  if (!achats.length) return null
  return <table>
    <thead><tr><th>Quincaillerie et équipements</th><th>Vendu</th><th>Prix</th></tr></thead>
    <tbody>{achats.map((a) => {
      const x = article(a.nom, a.equipement), perso = projet.prix?.[a.nom]
      return <tr key={a.nom}><td>{a.nom}{x.note && <small className="discrete">{x.note}</small>}</td><td>{x.surface ? (x.lot === 1 ? 'au m²' : `par ${x.surface} de ${x.lot.toLocaleString('fr-FR')} m²`) : x.metre ? 'au mètre' : x.lot > 1 ? `par ${x.lot}` : 'à la pièce'}</td>
        <td><Prix valeur={perso ?? x.prix} saisi={perso !== undefined} indicatif={x.prix} changer={(v) => changerPrix(a.nom, v)} /></td></tr>
    })}</tbody>
  </table>
}

/** Ce que les câbles, les fusibles et le gaz supposent. */
export function Precautions({ achats }: { achats: Achat[] }) {
  const elec = achats.some((a) => a.nom.startsWith('Câble souple 12 V') || a.nom.startsWith('Fusible'))
  const secteur = achats.some((a) => /230 V|^Convertisseur/.test(a.nom))
  const gaz = achats.some((a) => /gaz|^Réchaud/i.test(a.nom) && !a.nom.startsWith('Vérins'))
  if (!elec && !gaz) return null
  return <div className="alerte-bloc">
    <b>À faire vérifier avant d’acheter et de brancher</b>
    <ul>
      {elec && <li>Les câbles et fusibles sont estimés à partir de la puissance courante de chaque appareil et de la longueur indiquée dans ses options, en cuivre, avec 2,5 % de perte au plus. Le départ de la batterie est compté pour 100 A au plus, tous appareils réunis. Remplace-les par ceux des notices de tes appareils, et fais contrôler le schéma par une personne compétente. Les cosses, gaines et raccords ne sont pas comptés.</li>}
      {secteur && <li>Le 230 V peut tuer : confie cette partie à un électricien.</li>}
      {gaz && <li>Le gaz demande une aération basse, un logement ventilé pour la bouteille et un contrôle d’étanchéité par un professionnel.</li>}
    </ul>
  </div>
}
