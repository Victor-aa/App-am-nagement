// Ce qu'on ne voit que sur le site, pas dans l'application Windows.
import { useState } from 'react'
import { APPLICATION_WINDOWS } from '../plateforme'
import { useCompte } from '../compte/compte'
import { Fenetre } from './commun'
import { Logo } from './Logo'

export function PiedDuSite() {
  const [ouvert, setOuvert] = useState(false)
  const connecte = useCompte((e) => !!e.email)
  return (
    <footer className="pied-site">
      <p>{connecte ? 'Tes projets sont enregistrés sur cet appareil et dans ton compte.' : 'Tes projets sont enregistrés dans ce navigateur, sur cet appareil. Garde une copie des plus importants avec « Partager ».'}</p>
      <a className="lien" href={APPLICATION_WINDOWS} target="_blank" rel="noreferrer">Application Windows</a>
      <button className="lien" onClick={() => setOuvert(true)}>À propos et données</button>
      {ouvert && <APropos fermer={() => setOuvert(false)} />}
    </footer>
  )
}

function APropos({ fermer }: { fermer: () => void }) {
  return (
    <Fenetre titre="À propos d’Atelier Van" fermer={fermer}>
      <div className="partage">
        <section><h3>Tes données</h3>
          <p>Tes projets restent dans ton navigateur : ils ne sont envoyés nulle part. Le site n’a ni compte, ni publicité, ni mesure d’audience. Effacer les données du navigateur efface aussi tes projets.</p>
          <p>Un lien de visite contient lui-même le van partagé. Toute personne qui a le lien peut le voir.</p></section>
        <section><h3>Avant de construire</h3>
          <p>Certaines cotes de véhicules, les prix, les poids, la solidité et les schémas sont des estimations. Mesure ton van avant de couper, et fais vérifier l’électricité et le gaz. Les véhicules sont dessinés d’après photos, sans lien avec les constructeurs.</p></section>
        <section><h3>Mentions</h3>
          <p>Site non professionnel, hébergé par GitHub, Inc., 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, États-Unis. GitHub peut garder l’adresse IP des visiteurs pour la sécurité du service.</p></section>
      </div>
    </Fenetre>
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
    </main>
  )
}
