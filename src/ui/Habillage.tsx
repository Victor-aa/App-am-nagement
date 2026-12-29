import '../habillage.css'
import { Layers, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { avecHabillage, changerHabillage, dire, useEtat } from '../etat/etat'
import { listeCourses } from '../modele/courses'
import { achatsHabillage, CHUTES, coucheVide, ENTRAXE, epaisseurDe, ETAGES, habillageVide, NOMS_SURFACES, poidsHabillage, produitDe, resistance, surfaceDe, SURFACES, surfacesDe, vehiculeTole } from '../modele/habillage'
import type { Couche, Habillage, Projet, Surface, Vehicule } from '../modele/types'
import { euros } from './Courses'
import { Choix, Cote, Fenetre, mm, nombre } from './commun'
import { resumer } from './Mesure'

const EXEMPLE: Habillage = {
  parois: { isolant: 'mousse19', panneau: 'cp5' },
  plafond: { isolant: 'mousse19', panneau: 'lambris10' },
  plancher: { isolant: 'xps20', panneau: 'okoume15', revetement: 'vinyle' },
}

const prixDe = (p: Projet, v: Vehicule) => listeCourses([], achatsHabillage(v), [], p.prix)
const place = (v: Vehicule) => { const { longueur: l, largeur: w, hauteur: h } = v.chargement; return `${mm(l)} × ${mm(w)} × ${mm(h)} mm` }

function Chiffres({ p, v }: { p: Projet; v: Vehicule }) {
  const c = prixDe(p, v), h = v.habille!.choix
  return <dl className="equilibre">
    <dt>Place prise</dt><dd>{SURFACES.filter((s) => !coucheVide(h[s])).map((s) => `${s === 'parois' ? 'chaque paroi' : s} ${mm(epaisseurDe(h[s]))} mm`).join(', ')}</dd>
    <dt>Poids</dt><dd>{nombre(poidsHabillage(v)!)} kg</dd>
    <dt>Prix {c.indicatifs ? 'estimé' : ''}</dt><dd>{euros(c.total)}</dd>
  </dl>
}

/** Résumé dans le panneau du véhicule. */
export function ResumeHabillage() {
  const { projet } = useEtat()
  const [ouvert, setOuvert] = useState(false)
  const v = projet.vehicule
  return (
    <section className="section" data-guide="habillage">
      <header><h3>Isolation et habillage</h3></header>
      {v.habille ? <Chiffres p={projet} v={v} /> : <p className="aide">Choisis l’isolant, les panneaux et le sol : leur épaisseur est retirée de la place pour tes meubles.</p>}
      <button onClick={() => setOuvert(true)}><Layers />{v.habille ? 'Changer les matériaux' : 'Choisir les matériaux'}</button>
      {ouvert && <FenetreHabillage projet={projet} fermer={() => setOuvert(false)} />}
    </section>
  )
}

function FenetreHabillage({ projet, fermer }: { projet: Projet; fermer: () => void }) {
  const [h, setH] = useState<Habillage>(projet.vehicule.habille?.choix ?? {})
  const { projet: futur, bilan } = useMemo(() => avecHabillage(projet, h), [projet, h])
  const v = futur.vehicule, tole = vehiculeTole(v), m2 = useMemo(() => surfacesDe(v), [v])
  const vide = habillageVide(h), inchange = JSON.stringify(h) === JSON.stringify(projet.vehicule.habille?.choix ?? {})
  const maj = (s: Surface, c: Partial<Couche>) => setH((a) => ({ ...a, [s]: { ...a[s], ...c } }))
  const nom = (id: string) => projet.instances.find((i) => i.id === id)!.meuble.nom
  const redim = new Set(bilan.tailles.map((t) => t.id)), bouges = bilan.deplaces.filter((id) => !redim.has(id))
  const appliquer = () => { const b = changerHabillage(h); dire(`${vide ? 'L’isolation est retirée.' : 'L’isolation est posée.'}${resumer(b)}`); fermer() }
  return (
    <Fenetre titre="Isolation et habillage" fermer={fermer} large>
      <div className="colonnes habillage">
        <div>
          {vide && <button onClick={() => setH(EXEMPLE)}><Sparkles />Partir d’un exemple à modifier</button>}
          {SURFACES.map((s) => <Reglages key={s} s={s} c={h[s] ?? {}} m2={surfaceDe(v, h, s, m2)} maj={(c) => maj(s, c)}>
            {s === 'parois' && <label className="case"><input type="checkbox" checked={!!h.portes} onChange={(e) => setH({ ...h, portes: e.target.checked || undefined })} />Garnir aussi les portes ({nombre(m2.portes, 1)} m², non dessinés)</label>}
          </Reglages>)}
        </div>
        <div>
          <h4>Place pour tes meubles</h4>
          <p className="avant-apres"><span>Avant</span> {place(tole)}<br /><span>Après</span> <b>{place(v)}</b></p>
          {!vide && <>
            <Chiffres p={futur} v={v} />
            <h4>À acheter</h4>
            <ul className="achats-habillage">{prixDe(futur, v).rayons.flatMap((r) => r.lignes).map((l) => <li key={l.cle}><span><b>{l.quantite}</b> {l.nom}<small>{l.note}</small></span><span>{l.total === null ? 'prix à saisir' : euros(l.total)}</span></li>)}</ul>
            <p className="aide">{nombre(CHUTES * 100)} % de chutes compris. Colle, vis, adhésif et pare-vapeur ne sont pas comptés. Les prix se changent dans « Bois et découpe », où cette liste s’ajoute à tes achats.</p>
          </>}
          {(bouges.length > 0 || bilan.tailles.length > 0) && <><h4>Tes meubles</h4><ul className="notes">
            {bouges.length > 0 && <li>Replacé contre sa paroi ou son voisin : {bouges.map(nom).join(', ')}.</li>}
            {bilan.tailles.map((t) => <li key={t.id}>« {nom(t.id)} » passe de {t.avant.map(mm).join(' × ')} à {t.apres.map(mm).join(' × ')} mm.</li>)}
          </ul></>}
          {bilan.soucis.length > 0 && <div className="alertes">{bilan.soucis.map((x, k) => <p key={k}>À vérifier ensuite : « {nom(x.id)} » {x.texte}.</p>)}</div>}
        </div>
      </div>
      <footer>{!vide && <button onClick={() => setH({})}>Tout retirer</button>}<button onClick={fermer}>Annuler</button><button className="principal" disabled={inchange} onClick={appliquer}>Appliquer à mon van</button></footer>
    </Fenetre>
  )
}

function Reglages({ s, c, m2, maj, children }: { s: Surface; c: Couche; m2: number; maj: (c: Partial<Couche>) => void; children?: React.ReactNode }) {
  const vide = coucheVide(c), isolant = produitDe(c, 'isolant')
  return <section>
    <h4>{NOMS_SURFACES[s]}{!vide && <small>{mm(epaisseurDe(c))} mm{isolant && `, R ${nombre(resistance(c), 2)}`}</small>}</h4>
    <div className="grille2">
      {ETAGES.map((e) => <Choix key={e.cle} nom={e.cle === 'panneau' && s === 'plancher' ? 'Plancher' : e.nom} valeur={c[e.cle] ?? ''} surChange={(id) => maj({ [e.cle]: id || undefined })}
        options={[{ v: '', t: e.aucun }, ...e.liste.filter((p) => p.pour.includes(s)).map((p) => ({ v: p.id, t: p.nom }))]} />)}
    </div>
    {!vide && <>
      {isolant && <Cote nom="Creux de la tôle" valeur={c.creux ?? 0} min={0} max={150} pas={1} note={c.creux ? undefined : 'À mesurer : l’isolant s’y loge sans prendre de place.'} surChange={(creux) => maj({ creux: creux || undefined })} />}
      <Cote nom="Surface à couvrir" valeur={m2} unite="m²" min={0} max={100} pas={0.5} note={c.surface === undefined ? 'Calculée d’après les cotes du van' : 'Saisie par toi'} surChange={(surface) => maj({ surface })} />
      {c.surface !== undefined && <button className="lien" onClick={() => maj({ surface: undefined })}>Reprendre la surface calculée</button>}
      {c.tasseau && <p className="aide">Un tasseau tous les {nombre(ENTRAXE / 10)} cm. L’isolant se place entre eux.</p>}
    </>}
    {children}
  </section>
}
