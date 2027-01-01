// Bas de l'accueil, et pages qu'on ne voit que sur le site.
import { APPLICATION_WINDOWS, enLigne } from '../plateforme'
import { Logo } from './Logo'
import { LienMentions } from './Mentions'

export function PiedDePage() {
  return (
    <footer className="pied-site">
      {enLigne && <>
        <p>Tes projets sont enregistrés dans ce navigateur, sur cet appareil. Garde une copie des plus importants avec « Partager ».</p>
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

export function PetitEcran({ continuer }: { continuer: () => void }) {
  return (
    <main className="seul"><Logo />
      <h1>Atelier Van a besoin d’un grand écran</h1>
      <p>Pour aménager ton van, ouvre cette page sur un ordinateur. Les visites partagées par lien, elles, marchent sur téléphone.</p>
      <button onClick={() => {
        document.querySelector('meta[name=viewport]')?.setAttribute('content', 'width=1180')
        document.documentElement.classList.add('a-l-etroit')
        continuer()
      }}>Continuer quand même</button>
      <LienMentions />
    </main>
  )
}
