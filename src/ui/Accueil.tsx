import { ArrowLeft, Columns2, Copy, FolderOpen, Pencil, Play, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { creerProjet, dire, dupliquerProjet, ouvrirProjet, projetVide, renommerProjet, supprimerProjet, useEtat, type ProjetRange } from '../etat/etat'
import { ouvrirFichierProjet } from '../etat/fichiers'
import { useGuide } from '../etat/guide'
import { amenagerExemple, estExemple, vehiculeExemple } from '../modele/exemple'
import { originaux } from '../modele/originaux'
import type { Vehicule } from '../modele/types'
import { Apercu } from './Apercu'
import { Comparaison, paireProposee } from './Comparaison'
import { nombre } from './commun'
import { ConseilIPhone, PiedDuSite } from './Site'
import { enLigne } from '../plateforme'
import { lancerVisite } from './Guide'
import { GrilleVehicules, nomVehicule } from './Vehicules'

const relatif = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' })
/** « il y a 5 minutes », « hier », puis la date. */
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
  const [nouveau, setNouveau] = useState(useGuide.getState().creer)
  useEffect(() => useGuide.setState({ creer: false }), [])
  const [renomme, setRenomme] = useState<string | null>(null)
  const [comparer, setComparer] = useState(false)
  if (comparer && paireProposee(projets)) return <Comparaison retour={() => setComparer(false)} />
  if (nouveau) return <NouveauProjet retour={() => setNouveau(false)} />
  return (
    <main className="accueil">
      <section>
        <header>
          <h1>{projets.length ? 'Tes projets' : 'Bienvenue dans Atelier Van'}</h1>
          {projets.length > 1 && <button onClick={() => setComparer(true)} title="Deux projets côte à côte : prix, poids et place"><Columns2 />Comparer</button>}
          <button onClick={() => void ouvrirFichierProjet()} title="Un fichier .van est une copie d’un projet, à garder ailleurs ou à partager (Ctrl+O)"><FolderOpen />Ouvrir un fichier .van</button>
          {projets.length > 0 && <button className="principal" onClick={() => setNouveau(true)}><Plus />Nouveau projet</button>}
        </header>
        {enLigne && <ConseilIPhone />}
        {projets.length ? <ul className="projets">{projets.map((p) => <Carte key={p.id} p={p} renomme={renomme === p.id} surRenommer={setRenomme} />)}</ul> : (
          <Bienvenue commencer={() => setNouveau(true)} />
        )}
      </section>
      {enLigne && <PiedDuSite />}
    </main>
  )
}

/** Premier lancement : découvrir avec l'exemple, ou commencer tout de suite. */
function Bienvenue({ commencer }: { commencer: () => void }) {
  const catalogue = useEtat((e) => e.catalogue)
  const exemple = useMemo(() => { const v = vehiculeExemple(originaux.values()); return v && amenagerExemple(projetVide(v)) }, [])
  return (
    <>
      <p className="sous-titre">Dessine l’aménagement de ton van en 3D, puis récupère la liste de courses, les plans de découpe et la notice de montage de chaque meuble.</p>
      <div className="departs">
        {exemple && <div className="depart">
          <Apercu sujet={exemple} />
          <div><h2>Découvrir avec un exemple</h2><p>Une visite de quelques minutes dans un van déjà aménagé, que tu modifies au fur et à mesure.</p></div>
          <button className="principal" onClick={lancerVisite}><Play />Commencer la visite</button>
        </div>}
        <div className="depart">
          <Apercu sujet={catalogue[0]} />
          <div><h2>Partir de mon van</h2><p>Choisis ton modèle, entre ses cotes ou importe ton fichier 3D, et commence avec un van vide.</p></div>
          <button onClick={commencer}><Plus />Créer mon premier projet</button>
        </div>
      </div>
    </>
  )
}

function Carte({ p, renomme, surRenommer }: { p: ProjetRange; renomme: boolean; surRenommer: (id: string | null) => void }) {
  const { projet } = p, n = projet.instances.length
  return (
    <li>
      <button className="projet" onClick={() => essayer(() => ouvrirProjet(p.id), 'Ce projet n’a pas pu être ouvert.')}>
        <Apercu sujet={projet} />
        <b>{projet.nom}</b>
        <span>{nomVehicule(projet.vehicule)}</span>
        <small>{n ? `${n} meuble${n > 1 ? 's' : ''}` : 'Aucun meuble'}, modifié {quand(p.modifie)}</small>
      </button>
      {renomme ? <Renommer nom={projet.nom} fini={(nom) => { surRenommer(null); if (nom) essayer(() => renommerProjet(p.id, nom), 'Le projet n’a pas pu être renommé.') }} /> : <div className="carte-actions">
        <button className="icone" aria-label="Renommer" title="Renommer" onClick={() => surRenommer(p.id)}><Pencil /></button>
        <button className="icone" aria-label="Dupliquer" title="Dupliquer, pour essayer une variante" onClick={() => essayer(async () => surRenommer(await dupliquerProjet(p.id)), 'Le projet n’a pas pu être dupliqué.')}><Copy /></button>
        <button className="icone" aria-label="Supprimer" title="Supprimer" onClick={() => { if (confirm(`Supprimer définitivement le projet « ${projet.nom} » ?`)) essayer(() => supprimerProjet(p.id), 'Le projet n’a pas pu être supprimé.') }}><Trash2 /></button>
      </div>}
    </li>
  )
}

function Renommer({ nom, fini }: { nom: string; fini: (nom: string | null) => void }) {
  const annule = useRef(false)
  return (
    <label className="renommer"><span className="invisible">Nom du projet</span>
      <input autoFocus defaultValue={nom} maxLength={80} onFocus={(e) => e.target.select()} onBlur={(e) => fini(annule.current ? null : e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape') annule.current = true; if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur() }} />
    </label>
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
    const premier = useEtat.getState().projets.every((p) => estExemple(p.projet))
    essayer(() => creerProjet(nom?.trim() || propose, v).then(() => { if (premier) useGuide.setState({ fenetre: true }) }).catch((e) => { setCree(false); throw e }), 'Le projet n’a pas pu être créé. Vérifie l’espace libre sur ton disque.')
  }
  return (
    <main className="nouveau">
      <section>
        <header><button className="icone" aria-label="Retour" title="Retour" onClick={retour}><ArrowLeft /></button><h1>Choisis ton van</h1></header>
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
