import { useEffect, useState } from 'react'
import { annuler, meubleVierge, modifierProjet, ouvrirAtelier, ouvrirProjet, projetVide, retablir, useEtat, type Onglet } from '../etat/etat'
import { enregistrerProjet, ouvrirFichierProjet } from '../etat/fichiers'
import { Amenagement } from './Amenagement'
import { Atelier } from './Atelier'
import { Claude } from './Claude'
import { dansUnChamp, Texte } from './commun'
import { Decoupe } from './Decoupe'
import { MiseAJour } from './MiseAJour'
import { pont } from '../plateforme'

const ONGLETS: { id: Onglet; nom: string }[] = [
  { id: 'amenagement', nom: 'Véhicule' }, { id: 'atelier', nom: 'Atelier meuble' }, { id: 'decoupe', nom: 'Bois et découpe' },
]

export function App() {
  const { pret, onglet, projet, passe, futur, atelier, modifie, message } = useEtat()
  const [claude, setClaude] = useState(false)
  const peutAnnuler = onglet === 'atelier' ? !!atelier?.passe.length : onglet === 'amenagement' && passe.length > 0
  const peutRetablir = onglet === 'atelier' ? !!atelier?.futur.length : onglet === 'amenagement' && futur.length > 0

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      const k = e.key.toLowerCase()
      if (k === 's') { e.preventDefault(); void enregistrerProjet() }
      else if (k === 'o') { e.preventDefault(); void ouvrirFichierProjet() }
      else if (dansUnChamp(e)) return
      else if (k === 'z') { e.preventDefault(); if (e.shiftKey) retablir(); else annuler() }
      else if (k === 'y') { e.preventDefault(); retablir() }
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [])

  const aller = (o: Onglet) => {
    if (o === 'atelier' && !atelier) ouvrirAtelier(meubleVierge())
    else useEtat.setState({ onglet: o })
  }
  const nouveau = () => {
    if (projet.instances.length && modifie && !confirm('Commencer un nouveau projet ? L’aménagement en cours n’est pas enregistré dans un fichier.')) return
    ouvrirProjet(projetVide(projet.vehicule, projet.materiaux))
  }

  if (!pret) return <div className="chargement">Ouverture de l’atelier…</div>
  return (
    <div className="app">
      <header className="barre">
        <strong className="marque">Atelier Van</strong>
        <MiseAJour />
        <nav>{ONGLETS.map((o) => <button key={o.id} aria-current={o.id === onglet ? 'page' : undefined} onClick={() => aller(o.id)}>{o.nom}</button>)}</nav>
        <div className="barre-projet">
          <Texte cache nom="Nom du projet" valeur={projet.nom} surChange={(nom) => modifierProjet((p) => ({ ...p, nom }))} />
          <button className="discret" disabled={!peutAnnuler} onClick={annuler} title="Ctrl+Z">Annuler</button>
          <button className="discret" disabled={!peutRetablir} onClick={retablir} title="Ctrl+Y">Rétablir</button>
          <span className="trait" />
          {pont.claude && <button className="discret" onClick={() => setClaude(true)}>Claude</button>}
          <button className="discret" onClick={nouveau}>Nouveau</button>
          <button className="discret" onClick={() => void ouvrirFichierProjet()} title="Ctrl+O">Ouvrir</button>
          <button onClick={() => void enregistrerProjet()} title="Ctrl+S">Enregistrer</button>
        </div>
      </header>
      {onglet === 'amenagement' && <Amenagement />}
      {onglet === 'atelier' && atelier && <Atelier />}
      {onglet === 'decoupe' && <Decoupe />}
      {claude && <Claude fermer={() => setClaude(false)} />}
      {message && <div key={message.id} role="status" className={message.erreur ? 'message erreur' : 'message'}>{message.texte}</div>}
    </div>
  )
}
