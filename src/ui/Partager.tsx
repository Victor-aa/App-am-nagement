import { Check, Copy, ExternalLink, FileDown, Send } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useEtat } from '../etat/etat'
import { exporterProjet } from '../etat/fichiers'
import { ecrireLien } from '../modele/partage'
import { adresseVisite, enLigne } from '../plateforme'
import { tactile } from '../scene/doigt'
import { Fenetre } from './commun'

/** Au-delà, certaines messageries coupent l'adresse. */
const LONG = 8000

export function Partager({ fermer }: { fermer: () => void }) {
  const projet = useEtat((e) => e.projet)
  const [lien, setLien] = useState<string | null>(null)
  const [echec, setEchec] = useState(false)
  const [copie, setCopie] = useState(false)
  useEffect(() => {
    let fini = false
    setCopie(false)
    ecrireLien(projet).then((t) => { if (!fini) setLien(adresseVisite(t)) }, (e) => { console.error(e); if (!fini) setEchec(true) })
    return () => { fini = true }
  }, [projet])
  const copier = async () => {
    try { await navigator.clipboard.writeText(lien!); setCopie(true) } catch { document.querySelector<HTMLInputElement>('.partage input')?.select() }
  }
  return (
    <Fenetre titre="Partager" fermer={fermer}>
      <div className="partage">
        <section>
          <h3>Visite 3D par lien</h3>
          <p>La personne ouvre le lien et fait le tour de ton van, sur ordinateur ou sur téléphone. Elle peut en faire une copie, jamais changer la tienne.</p>
          {echec ? <p role="alert" className="claude-erreur">Le lien n’a pas pu être créé avec ce navigateur. Envoie plutôt le fichier du projet.</p> : <div className="partage-lien">
            <input readOnly aria-label="Lien de la visite" value={lien ?? 'Création du lien…'} onFocus={(e) => e.target.select()} />
            <button className="principal" disabled={!lien} onClick={() => void copier()}>{copie ? <Check /> : <Copy />}{copie ? 'Copié' : 'Copier le lien'}</button>
          </div>}
          {tactile && lien && 'share' in navigator && <button onClick={() => void navigator.share({ title: projet.nom, url: lien }).catch(() => { /* envoi abandonné */ })}><Send />Envoyer à quelqu’un</button>}
          {enLigne && lien && <a className="lien" href={lien} target="_blank" rel="noreferrer"><ExternalLink />Voir la visite</a>}
          {projet.vehicule.perso && !projet.vehicule.maquette && <p className="aide">Ton modèle 3D importé est trop lourd pour un lien : une forme simplifiée, aux mêmes cotes, le remplacera.</p>}
          {lien && lien.length > LONG && <p className="aide">Ce lien est long, car ton projet contient des meubles dessinés par toi. Si une messagerie le coupe, envoie-le par e-mail ou envoie le fichier.</p>}
          <p className="aide">Le lien contient le nom du projet, le van, les meubles et les personnages, tels qu’ils sont maintenant. Si tu changes ton projet, copie un nouveau lien. Les prix, le poids et le dossier d’homologation n’y sont pas.</p>
        </section>
        <section>
          <h3>Fichier du projet</h3>
          <p>Une copie complète, à garder ou à ouvrir {enLigne ? 'dans l’application Windows ou sur un autre ordinateur' : 'sur le site ou sur un autre ordinateur'}.</p>
          <button onClick={() => void exporterProjet()}><FileDown />Enregistrer le fichier .van</button>
        </section>
      </div>
    </Fenetre>
  )
}
