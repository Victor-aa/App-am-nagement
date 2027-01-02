import { BookOpen, Check, ChevronLeft, ChevronRight, Hammer, Moon, Redo2, Scissors, Share, Sun, Truck, Undo2, WandSparkles, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { allerAccueil, annuler, atelierEnCours, atelierOrphelin, dire, meubleVierge, modifierProjet, ouvrirAtelier, retablir, retirerMeubleVide, sauverProjet, useEtat, type Onglet } from '../etat/etat'
import { ouvrirFichierProjet } from '../etat/fichiers'
import { Accueil } from './Accueil'
import { Amenagement } from './Amenagement'
import { Atelier } from './Atelier'
import { Claude } from './Claude'
import { BoutonCompte } from './Compte'
import { dansUnChamp, Texte } from './commun'
import { Decoupe } from './Decoupe'
import { BoutonGuide, Guide } from './Guide'
import { Logo } from './Logo'
import { MiseAJour } from './MiseAJour'
import { Partager } from './Partager'
import { Notice } from './Notice'
import { choisirTheme, useTheme } from './theme'
import { brancherCompte } from '../compte/compte'
import { ouvrirVolet } from './volet'
import { enLigne, pont } from '../plateforme'
import { vivreDansUnNavigateur } from '../web/navigateur'

const ONGLETS: { id: Onglet; nom: string; icone: LucideIcon }[] = [
  { id: 'amenagement', nom: 'Véhicule', icone: Truck }, { id: 'atelier', nom: 'Atelier meuble', icone: Hammer }, { id: 'decoupe', nom: 'Bois et découpe', icone: Scissors }, { id: 'notice', nom: 'Montage', icone: BookOpen },
]

const ECHEC = 'Le projet n’a pas pu être enregistré. Vérifie l’espace libre sur ton disque.'
/** Changer de projet ferme l'atelier : on prévient si un meuble y est en cours. */
const quitterAtelier = () => {
  retirerMeubleVide()
  const e = useEtat.getState()
  return !atelierEnCours(e) || confirm(`« ${e.atelier!.meuble.nom} » a des modifications en cours dans l’atelier. Quitter quand même et les perdre ?`)
}

export function App() {
  const { pret, onglet, projetId, projet, passe, futur, atelier, modifie, message } = useEtat()
  const [claude, setClaude] = useState(false)
  const [partage, setPartage] = useState(false)
  const sombre = useTheme() === 'sombre'
  const peutAnnuler = onglet === 'atelier' ? !!atelier?.passe.length : onglet === 'amenagement' && passe.length > 0
  const peutRetablir = onglet === 'atelier' ? !!atelier?.futur.length : onglet === 'amenagement' && futur.length > 0

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      const k = e.key.toLowerCase()
      if (k === 's') { e.preventDefault(); if (useEtat.getState().projetId) void sauverProjet().then(() => dire('Projet enregistré.'), () => dire(ECHEC, true)) }
      else if (k === 'o') { e.preventDefault(); if (quitterAtelier()) void ouvrirFichierProjet() }
      else if (dansUnChamp(e) || !useEtat.getState().projetId) return
      else if (k === 'z') { e.preventDefault(); if (e.shiftKey) retablir(); else annuler() }
      else if (k === 'y') { e.preventDefault(); retablir() }
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [])

  useEffect(() => (enLigne && pret ? vivreDansUnNavigateur(quitterAtelier) : undefined), [pret])
  useEffect(() => (pret ? brancherCompte() : undefined), [pret])

  // Chaque écran s'ouvre sur sa vue, volet fermé.
  useEffect(() => ouvrirVolet(null), [onglet, projetId])

  const aller = (o: Onglet) => {
    if (o !== 'atelier') retirerMeubleVide()
    if (o === 'atelier' && (!atelier || atelierOrphelin(useEtat.getState()))) ouvrirAtelier(meubleVierge())
    else useEtat.setState({ onglet: o })
  }
  const accueil = () => { if (quitterAtelier()) allerAccueil().catch((e) => { console.error(e); dire(ECHEC, true) }) }

  if (!pret) return <div className="chargement">Ouverture de l’atelier…</div>
  return (
    <div className={projetId ? 'app' : 'app sans-projet'}>
      <header className="barre">
        <div className="barre-gauche">
          {projetId ? <button className="marque" onClick={accueil} title="Revenir à tes projets"><ChevronLeft className="retour" /><Logo /><span>Projets</span></button> : <strong className="marque"><Logo />Atelier Van</strong>}
          {!projetId && <MiseAJour />}
          {projetId && <>
            <ChevronRight className="chevron" />
            <Texte cache nom="Nom du projet" valeur={projet.nom} surChange={(nom) => modifierProjet((p) => ({ ...p, nom }))} />
            <span className="sauve" role="status">{modifie ? 'Enregistrement…' : <><Check />Enregistré</>}</span>
          </>}
        </div>
        {projetId && <nav>
          {ONGLETS.map((o) => <button key={o.id} data-guide={`onglet-${o.id}`} aria-current={o.id === onglet ? 'page' : undefined} onClick={() => aller(o.id)}><o.icone />{o.nom}</button>)}
        </nav>}
        <div className="barre-droite">
          {projetId && <>
            <MiseAJour />
            <button className="icone" disabled={!peutAnnuler} onClick={annuler} aria-label="Annuler" title="Annuler (Ctrl+Z)"><Undo2 /></button>
            <button className="icone" disabled={!peutRetablir} onClick={retablir} aria-label="Rétablir" title="Rétablir (Ctrl+Y)"><Redo2 /></button>
          </>}
          <BoutonCompte reduit={!!projetId} />
          <BoutonGuide />
          <button className="icone theme" onClick={() => choisirTheme(sombre ? 'clair' : 'sombre')} aria-label={sombre ? 'Passer en clair' : 'Passer en sombre'} title={sombre ? 'Passer en clair' : 'Passer en sombre'}>{sombre ? <Sun /> : <Moon />}</button>
          {pont.claude && <button className="discret reduit" title="Claude" onClick={() => setClaude(true)}><WandSparkles />Claude</button>}
          {projetId && <button className="reduit" onClick={() => setPartage(true)} title="Partager : une visite 3D par lien, ou une copie du projet dans un fichier .van"><Share />Partager</button>}
        </div>
      </header>
      {!projetId && <Accueil />}
      {projetId && onglet === 'amenagement' && <Amenagement key={projetId} />}
      {projetId && onglet === 'atelier' && atelier && <Atelier />}
      {projetId && onglet === 'decoupe' && <Decoupe />}
      {projetId && onglet === 'notice' && <Notice />}
      <Guide quitterAtelier={quitterAtelier} />
      {claude && <Claude fermer={() => setClaude(false)} />}
      {partage && projetId && <Partager fermer={() => setPartage(false)} />}
      {message && <div key={message.id} role="status" className={message.erreur ? 'message erreur' : 'message'}>{message.texte}</div>}
    </div>
  )
}
