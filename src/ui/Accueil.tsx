import { useState } from 'react'
import { creerProjet, dire, dupliquerProjet, ouvrirProjet, supprimerProjet, useEtat, type ProjetRange } from '../etat/etat'
import { ouvrirFichierProjet } from '../etat/fichiers'
import type { Vehicule } from '../modele/types'
import { Apercu } from './Apercu'
import { nombre } from './commun'
import { GrilleVehicules, nomVehicule } from './Vehicules'

const relatif = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' })
/** « il y a 5 minutes », « hier », puis la date. */
export function quand(t: number, maintenant = Date.now()) {
  const minutes = Math.round((maintenant - t) / 60000)
  if (minutes < 1) return 'à l’instant'
  if (minutes < 60) return relatif.format(-minutes, 'minute')
  const minuit = (x: number) => new Date(x).setHours(0, 0, 0, 0)
  const jours = Math.round((minuit(maintenant) - minuit(t)) / 86400000)
  if (jours === 0) return relatif.format(-Math.max(1, Math.floor(minutes / 60)), 'hour')
  return jours < 7 ? relatif.format(-jours, 'day') : `le ${new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`
}

const essayer = (f: () => Promise<unknown>, echec: string) => void f().catch((e) => { console.error(e); dire(echec, true) })

export function Accueil() {
  const projets = useEtat((e) => e.projets)
  const [nouveau, setNouveau] = useState(false)
  if (nouveau) return <NouveauProjet retour={() => setNouveau(false)} />
  return (
    <main className="accueil">
      <aside>
        <button className="principal" onClick={() => setNouveau(true)}>Nouveau projet</button>
        <button onClick={() => void ouvrirFichierProjet()} title="Ctrl+O">Ouvrir un fichier</button>
        <p className="aide">Tes projets s’enregistrent tout seuls sur cet ordinateur.</p>
      </aside>
      <section>
        <h1>{projets.length ? 'Tes projets' : 'Bienvenue dans Atelier Van'}</h1>
        {projets.length ? <ul className="projets">{projets.map((p) => <Carte key={p.id} p={p} />)}</ul> : (
          <div className="premier">
            <p>Choisis ton van, place des meubles prêts ou crée les tiens, puis récupère les quantités de bois et les plans de découpe.</p>
            <button className="principal" onClick={() => setNouveau(true)}>Créer mon premier projet</button>
          </div>
        )}
      </section>
    </main>
  )
}

function Carte({ p }: { p: ProjetRange }) {
  const { projet } = p, n = projet.instances.length
  return (
    <li>
      <button className="projet" onClick={() => essayer(() => ouvrirProjet(p.id), 'Ce projet n’a pas pu être ouvert.')}>
        <Apercu sujet={projet} />
        <b>{projet.nom}</b>
        <span>{nomVehicule(projet.vehicule)}</span>
        <small>{n ? `${n} meuble${n > 1 ? 's' : ''}` : 'Aucun meuble'}, modifié {quand(p.modifie)}</small>
      </button>
      <div className="carte-actions">
        <button className="lien" onClick={() => essayer(() => dupliquerProjet(p.id), 'Le projet n’a pas pu être dupliqué.')}>Dupliquer</button>
        <button className="lien danger" onClick={() => { if (confirm(`Supprimer définitivement le projet « ${projet.nom} » ?`)) essayer(() => supprimerProjet(p.id), 'Le projet n’a pas pu être supprimé.') }}>Supprimer</button>
      </div>
    </li>
  )
}

function NouveauProjet({ retour }: { retour: () => void }) {
  const [v, setV] = useState<Vehicule | null>(null)
  const [nom, setNom] = useState<string | null>(null)
  const [cree, setCree] = useState(false)
  const propose = v ? `Aménagement ${v.maquette ? v.modele : nomVehicule(v)}` : ''
  const c = v?.chargement
  const creer = () => {
    if (!v || cree) return
    setCree(true)
    essayer(() => creerProjet(nom?.trim() || propose, v).catch((e) => { setCree(false); throw e }), 'Le projet n’a pas pu être créé. Vérifie l’espace libre sur ton disque.')
  }
  return (
    <main className="nouveau">
      <section>
        <header><button onClick={retour}>Retour</button><h1>Choisis ton van</h1></header>
        <GrilleVehicules choisi={v?.id ?? null} surChoix={setV} />
      </section>
      <form className="fiche" onSubmit={(e) => { e.preventDefault(); creer() }}>
        <h2>Nouveau projet</h2>
        {v && c ? <>
          <Apercu sujet={v} />
          <div><b>{nomVehicule(v)}</b><p className="aide">{v.variante}</p></div>
          <dl className="touches">
            <dt>Longueur utile</dt><dd>{nombre(c.longueur)} mm</dd>
            <dt>Largeur utile</dt><dd>{nombre(c.largeur)} mm</dd>
            <dt>Hauteur utile</dt><dd>{nombre(c.hauteur)} mm</dd>
          </dl>
          {v.approximatif && <p className="aide">Certaines cotes sont estimées. Tu pourras les corriger dans le projet, après avoir mesuré ton van.</p>}
          <label className="champ"><span>Nom du projet</span><input value={nom ?? propose} maxLength={80} onFocus={(e) => e.target.select()} onChange={(e) => setNom(e.target.value)} /></label>
        </> : <p className="aide">Clique sur ton véhicule dans la liste. S’il n’y est pas, entre ses cotes ou importe son modèle 3D.</p>}
        <button className="principal" disabled={!v || cree}>Créer le projet</button>
      </form>
    </main>
  )
}
