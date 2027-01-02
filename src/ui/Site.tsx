// Bas de l'accueil, et ce qu'on ne voit que sur le site.
import { Share } from 'lucide-react'
import { APPLICATION_WINDOWS, enLigne } from '../plateforme'
import { useCompte } from '../compte/compte'
import { Logo } from './Logo'
import { LienMentions } from './Mentions'

export function PiedDePage() {
  const connecte = useCompte((e) => !!e.email)
  return (
    <footer className="pied-site">
      {enLigne && <>
        <p>{connecte ? 'Tes projets sont enregistrés sur cet appareil et dans ton compte.' : 'Tes projets sont enregistrés dans ce navigateur, sur cet appareil. Garde une copie des plus importants avec « Partager ».'}</p>
        <a className="lien" href={APPLICATION_WINDOWS} target="_blank" rel="noreferrer">Application Windows</a>
      </>}
      <LienMentions />
    </footer>
  )
}

export function AutreOnglet() {
  return (
    <main className="seul"><Logo />
      <h1>Atelier Van est ouvert dans un autre onglet</h1>
      <p>Ton travail est enregistré. Un seul onglet à la fois peut modifier tes projets.</p>
      <button className="principal" onClick={() => location.reload()}>Continuer ici</button>
    </main>
  )
}

/** iPhone et iPad : Safari peut effacer ce que gardent les sites qu'on ne visite plus, sauf ceux de l'écran d'accueil. */
const surIPhone = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const installe = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

export function ConseilIPhone() {
  if (!surIPhone || installe) return null
  return (
    <p className="conseil-iphone"><Share /><span><b>Ajoute Atelier Van à ton écran d’accueil avant de commencer.</b> Dans Safari, touche le bouton Partager, puis « Sur l’écran d’accueil », et ouvre-le depuis là. Sinon, Safari peut effacer tes projets si tu restes longtemps sans venir. Les projets déjà créés dans Safari n’y passent pas tout seuls : envoie-les avec « Partager ».</span></p>
  )
}
