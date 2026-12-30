import '../poids.css'
import { Scale } from 'lucide-react'
import { useMemo, useState } from 'react'
import { changerInstance, changerMasses, changerPoids, useEtat } from '../etat/etat'
import { instancesReelles } from '../modele/adaptation'
import { avantMinimal, publiee } from '../modele/masses'
import { dehors } from '../modele/exterieur'
import { bilanPoids, chassis, NOMS_CHARGES, reglagesPoids, type AlertePoids, type BilanPoids } from '../modele/poids'
import type { Masses, Projet } from '../modele/types'
import { Cote, Fenetre, nombre } from './commun'

/** Équipements dans lesquels on range quelque chose. */
export const RANGE = new Set(['eqfrigo', 'eqglaciere', 'eqglacieretiroir'])

const kg = (n: number) => `${nombre(Math.round(n) || 0)} kg`
const pourcent = (n: number) => `${Math.round(n * 100)} %`

function Jauge({ b }: { b: BilanPoids }) {
  if (b.limite === null || b.limite <= 0) return null
  const part = b.ajoute / b.limite
  return <div className={part > 1 ? 'jauge trop' : part > 0.9 ? 'jauge juste' : 'jauge'} role="img" aria-label={`${pourcent(part)} de la charge utile`}><i style={{ width: `${Math.min(100, part * 100)}%` }} /></div>
}

const Alertes = ({ l }: { l: AlertePoids[] }) => l.length > 0 && <ul className="alertes">{l.map((a) => <li key={a.texte} className={a.grave ? 'grave' : undefined}>{a.texte}</li>)}</ul>

const cote = (ecart: number) => (Math.abs(ecart) < 1 ? 'équilibré' : `+${kg(Math.abs(ecart))} à ${ecart > 0 ? 'gauche' : 'droite'}`)
const estime = (b: BilanPoids) => b.masses.ptacEstime || b.masses.videEstime

function Chiffres({ b }: { b: BilanPoids }) {
  return <>
    <p className="total"><span>Ajouté au van</span><b>{kg(b.ajoute)}{b.limite !== null && b.limite > 0 && <small> sur {kg(b.limite)}{estime(b) && ' estimés'}</small>}</b></p>
    <Jauge b={b} />
    <dl className="equilibre">
      {b.essieux && <><dt>Avant, arrière</dt><dd>{pourcent(b.essieux.avant / (b.essieux.avant + b.essieux.arriere))}, {pourcent(b.essieux.arriere / (b.essieux.avant + b.essieux.arriere))}</dd></>}
      <dt>Gauche, droite</dt><dd>{cote(b.ecart)}</dd>
    </dl>
  </>
}

/** Résumé dans le panneau du véhicule. */
export function ResumePoids() {
  const { projet } = useEtat()
  const [ouvert, setOuvert] = useState(false)
  const b = useMemo(() => bilanPoids(projet), [projet])
  return (
    <section className="section" data-guide="poids">
      <header><h3>Poids et équilibre</h3></header>
      <Chiffres b={b} />
      <Alertes l={b.alertes} />
      {estime(b) && <p className="aide">{b.limite === null ? 'Donne les deux chiffres de ta carte grise pour savoir ce que ton van peut porter.' : 'Charge maximale estimée : remplace-la par les chiffres de ta carte grise.'}</p>}
      <button onClick={() => setOuvert(true)}><Scale />{estime(b) ? 'Saisir ma carte grise' : 'Voir le détail'}</button>
      {ouvert && <FenetrePoids projet={projet} b={b} fermer={() => setOuvert(false)} />}
    </section>
  )
}

function FenetrePoids({ projet, b, fermer }: { projet: Projet; b: BilanPoids; fermer: () => void }) {
  const v = projet.vehicule, m = b.masses, r = reglagesPoids(projet), saisies: Masses = projet.masses?.[v.id] ?? {}, p = publiee(v)
  const masse = (cle: keyof Masses, nom: string, valeur: number | null, note?: string) =>
    <Cote nom={nom} valeur={valeur ?? 0} unite="kg" min={0} max={7500} note={saisies[cle] === undefined ? note : undefined} surChange={(x) => changerMasses({ [cle]: x || undefined })} />
  const rangements = projet.instances.filter((i) => i.meuble.pieces.some((q) => q.genre !== 'equipement') || RANGE.has(i.meuble.modele ?? ''))
  return (
    <Fenetre titre="Poids et équilibre" fermer={fermer} large>
      <div className="colonnes poids">
        <div>
          <h4>Ta carte grise</h4>
          {masse('ptac', 'Poids maximal, ligne F.2', m.ptac, m.ptac === null ? 'À saisir' : 'Estimé, à remplacer')}
          {masse('vide', 'Poids à vide, ligne G.1', m.vide, m.vide === null ? 'À saisir' : 'Estimé, à remplacer')}
          <p className="aide">{p && (m.ptacEstime || m.videEstime) ? `${p.note}. ` : ''}Le poids à vide compte le plein de carburant, mais pas le conducteur. Si l’aménagement est déjà en partie dans le van, fais plutôt peser le van et mets ce poids.</p>

          <h4>En voyage</h4>
          <Cote nom="Passagers, sans le conducteur" valeur={r.passagers} unite="" min={0} max={8} pas={1} surChange={(x) => changerPoids({ passagers: Math.round(x) })} />
          <Cote nom="Poids par personne" valeur={r.personne} unite="kg" min={0} max={200} pas={5} surChange={(personne) => changerPoids({ personne })} />
          <Cote nom="Eau propre, remplissage" valeur={r.eauPropre} unite="%" min={0} max={100} surChange={(eauPropre) => changerPoids({ eauPropre })} />
          <Cote nom="Eaux usées, remplissage" valeur={r.eauUsee} unite="%" min={0} max={100} surChange={(eauUsee) => changerPoids({ eauUsee })} />
          <Cote nom="Bagages posés au sol" valeur={r.affaires} unite="kg" min={0} max={1000} pas={5} note={projet.poids?.affaires === undefined ? 'Valeur de départ, à ajuster' : undefined} surChange={(affaires) => changerPoids({ affaires })} />
          <Cote nom="Isolation et habillage" valeur={r.habillage} unite="kg" min={0} max={1000} pas={5} note={projet.poids?.habillage === undefined ? v.habille ? 'D’après les matériaux choisis, sans la colle ni les vis.' : 'Estimé à 5 kg par m². Mets 0 si c’est déjà posé et compté à vide.' : undefined} surChange={(habillage) => changerPoids({ habillage })} />

          {rangements.length > 0 && <><h4>Rangé dans les meubles</h4>
            <p className="aide">Vaisselle, provisions, vêtements, outils : c’est souvent ce qu’on oublie.</p>
            {rangements.map((i) => <Cote key={i.id} nom={i.meuble.nom} valeur={i.contenu ?? 0} unite="kg" min={0} max={500} pas={1} surChange={(x) => changerInstance(i.id, { contenu: x || undefined })} />)}</>}

          <details className="essieux"><summary>Limites des essieux et pesée</summary>
            <p className="aide">La plaque du constructeur, souvent dans l’entrée d’une porte avant, donne le maximum de l’essieu avant (ligne 1) et de l’essieu arrière (ligne 2).</p>
            {masse('essieuAvant', 'Maximum à l’avant', m.essieuAvant, 'Non saisi : pas de contrôle')}
            {masse('essieuArriere', 'Maximum à l’arrière', m.essieuArriere, 'Non saisi : pas de contrôle')}
            {masse('videAvant', 'À vide, sous les roues avant', m.videAvant, m.videAvant === null ? 'Demande d’abord le poids à vide' : 'Estimé. Une bascule le donne en y posant seulement l’avant.')}
          </details>
        </div>
        <div>
          <Chiffres b={b} />
          <Alertes l={b.alertes} />
          <Schema projet={projet} b={b} />
          <p className="aide">Le repère rond est le centre de tout ce qui est ajouté.{b.essieux && m.videAvantEstime && ' La part de l’avant et de l’arrière est estimée tant que le van vide n’a pas été pesé.'}</p>
          <table><tbody>
            {b.parGenre.map((g) => <tr key={g.genre}><td>{NOMS_CHARGES[g.genre]}</td><td className="n">{kg(g.kg)}</td></tr>)}
            {b.total !== null && <tr><td>Van chargé, au total</td><td className="n"><b>{kg(b.total)}</b>{b.masses.ptac !== null && ` sur ${kg(b.masses.ptac)}`}</td></tr>}
          </tbody></table>
          <p className="aide">
            Calcul indicatif, à confirmer sur une bascule avant de partir chargé. Les ferrures sont comptées pour 10 % du bois.
            {' '}L’application prévient si l’avant porte moins de {pourcent(avantMinimal(v))} du total (repère d’un guide Volkswagen pour les aménageurs) ou si un côté porte 5 % du total de plus que l’autre (repère choisi ici).
          </p>
        </div>
      </div>
      <footer><button className="principal" onClick={fermer}>Terminé</button></footer>
    </Fenetre>
  )
}

/** Le van vu de dessus, l'avant en haut : meubles, essieux et centre de ce qui est ajouté. */
function Schema({ projet, b }: { projet: Projet; b: BilanPoids }) {
  const v = projet.vehicule, d = v.dimensions, ch = chassis(v), c = v.chargement
  // Repère de l'écran : la gauche du van à gauche, l'avant en haut.
  const X = (x: number) => -x, Y = (z: number) => -z
  const demi = d.largeur / 2, avant = d.longueur / 2 - c.position.z, arriere = -d.longueur / 2 - c.position.z
  const marge = 1500, t = 230
  const roue = (x: number, z: number) => <rect key={`${x} ${z}`} className="roue" x={X(x) - 95} y={Y(z) - 320} width={190} height={640} rx={60} />
  const cotes = b.total === null ? null : { gauche: (b.total + b.ecart) / 2, droite: (b.total - b.ecart) / 2 }
  return (
    <svg className="schema-poids" viewBox={`${-demi - marge} ${Y(avant) - 60} ${2 * (demi + marge)} ${d.longueur + 120}`} role="img"
      aria-label={`Van vu de dessus. ${b.essieux ? `Roues avant ${kg(b.essieux.avant)}, roues arrière ${kg(b.essieux.arriere)}. ` : ''}${cote(b.ecart)}.`}>
      {[ch.avant, ch.arriere].flatMap((z) => [1, -1].map((s) => roue((s * d.largeur * 0.95) / 2, z)))}
      <rect className="caisse" x={-demi} y={Y(avant)} width={d.largeur} height={avant - arriere} rx={260} />
      <rect className="plancher" x={-c.largeur / 2} y={Y(c.longueur / 2)} width={c.largeur} height={c.longueur} rx={30} />
      {instancesReelles(projet).map((i) => <rect key={i.id} className={dehors(i.meuble) ? 'meuble toit' : 'meuble'} x={-i.meuble.taille[0] / 2} y={-i.meuble.taille[2] / 2} width={i.meuble.taille[0]} height={i.meuble.taille[2]} rx={20}
        transform={`translate(${X(i.pos[0])} ${Y(i.pos[2])}) rotate(${-i.rotY})`} />)}
      {([['avant', ch.avant], ['arriere', ch.arriere]] as const).map(([nom, z]) => <g key={nom}>
        <line className="axe" x1={-demi} x2={demi} y1={Y(z)} y2={Y(z)} />
        <text x={demi + 170} y={Y(z) - 30} fontSize={t}>{nom === 'avant' ? 'Avant' : 'Arrière'}</text>
        <text x={demi + 170} y={Y(z) + 230} fontSize={t} className="fort">{b.essieux ? kg(b.essieux[nom]) : 'inconnu'}</text>
      </g>)}
      {cotes && [['Gauche', cotes.gauche, -demi - 170, 'end'], ['Droite', cotes.droite, demi + 170, 'start']].map(([nom, n, x, ancre]) => <g key={nom} textAnchor={ancre as 'end'}>
        <text x={x} y={Y((ch.avant + ch.arriere) / 2) - 30} fontSize={t}>{nom}</text>
        <text x={x} y={Y((ch.avant + ch.arriere) / 2) + 230} fontSize={t} className="fort">{kg(n as number)}</text>
      </g>)}
      {b.ajoute > 0 && <g className="centre" transform={`translate(${X(b.centre.x)} ${Y(b.centre.z)})`}><circle r={110} /><path d="M-190 0H190M0 -190V190" /></g>}
    </svg>
  )
}
