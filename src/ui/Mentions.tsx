// Mentions légales, conditions d'utilisation et confidentialité, pour le site et l'application Windows.
// Changer MISE_A_JOUR quand un de ces textes change. Le plan de protection du projet dit quelles règles ils suivent.
import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { SERVICE } from '../compte/service'
import { enLigne } from '../plateforme'
import { Fenetre } from './commun'

const MISE_A_JOUR = '2 janvier 2027'

/** Facultatif tant que le site est gratuit et non professionnel : la loi permet alors de ne nommer que l'hébergeur
 *  (loi n° 2004-575 du 21 juin 2004, article 1-1, II). Obligatoire dès la première vente, publicité ou affiliation. */
const EDITEUR: string | null = null
/** Adresse publique pour joindre l'éditeur. Jamais l'adresse personnelle de Victor sans son accord. */
const CONTACT: string | null = null

type Page = 'mentions' | 'conditions' | 'donnees' | 'licences'
const PAGES: { id: Page; nom: string }[] = [
  { id: 'mentions', nom: 'Mentions légales' }, { id: 'conditions', nom: 'Conditions d’utilisation' }, { id: 'donnees', nom: 'Confidentialité' }, { id: 'licences', nom: 'Licences' },
]
const TEXTES: Record<Page, () => ReactNode> = { mentions: Legales, conditions: Conditions, donnees: Donnees, licences: Licences }

/** Lien à poser où l'on veut : il ouvre la fenêtre des mentions. */
export function LienMentions({ nom = 'Mentions légales et confidentialité' }: { nom?: string }) {
  const [ouvert, setOuvert] = useState(false)
  return <>
    <button type="button" className="lien" onClick={() => setOuvert(true)}>{nom}</button>
    {/* Hors de la page qui porte le lien, pour ne pas prendre ses styles. */}
    {ouvert && createPortal(<Mentions fermer={() => setOuvert(false)} />, document.body)}
  </>
}

function Mentions({ fermer }: { fermer: () => void }) {
  const [page, setPage] = useState<Page>('mentions')
  const Texte = TEXTES[page]
  return (
    <Fenetre titre="Informations légales" fermer={fermer}>
      <nav className="mentions-pages" aria-label="Informations légales">
        {PAGES.map((p) => <button key={p.id} aria-current={p.id === page ? 'page' : undefined} onClick={() => setPage(p.id)}>{p.nom}</button>)}
      </nav>
      <div className="partage mentions" key={page}>
        <Texte />
        <p className="aide">Textes mis à jour le {MISE_A_JOUR}.{CONTACT && <> Contact : {CONTACT}</>}</p>
      </div>
    </Fenetre>
  )
}

/** L'application Windows n'ouvre pas de page extérieure : l'adresse s'y lit en toutes lettres. */
const Adresse = ({ url, nom }: { url: string; nom: string }) => enLigne
  ? <a href={url} target="_blank" rel="noreferrer">{nom}</a>
  : <>{nom} ({url.replace('https://', '')})</>

function Legales() {
  return <>
    <section><h3>Éditeur</h3>
      {EDITEUR ? <p>{EDITEUR}</p>
        : <p>Atelier Van est édité par un particulier, à titre non professionnel et gratuitement. Comme la loi le permet dans ce cas (article 1-1 de la loi n° 2004-575 du 21 juin 2004), son identité n’est pas affichée ici.</p>}</section>
    <section><h3>Hébergeur</h3>
      <p>Le site et les fichiers de l’application sont hébergés par GitHub, Inc., 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, États-Unis. Téléphone : +1 415 857 5430.</p></section>
    <section><h3>Propriété</h3>
      <p>© 2026-2027 Atelier Van, tous droits réservés. Le code, l’interface, les textes, les dessins et les modèles 3D ne peuvent pas être copiés, revendus ni repris dans un autre produit sans accord écrit.</p>
      <p>Les projets que tu crées, avec leurs plans, leurs images et leurs listes, restent à toi.</p></section>
    <section><h3>Marques citées</h3>
      <p>Les noms de véhicules et d’équipements sont des marques de leurs propriétaires. Ils servent seulement à dire de quel modèle il s’agit. Atelier Van n’a aucun lien avec ces entreprises, et les véhicules sont dessinés d’après des photos et des cotes publiées.</p></section>
  </>
}

function Conditions() {
  return <>
    <section><h3>Ce que tu peux faire</h3>
      <p>Atelier Van est gratuit. Tu peux t’en servir pour aménager ton van ou celui d’un client, imprimer les plans, partager tes visites 3D et vendre ce que tu as fabriqué.</p></section>
    <section><h3>Ce qui demande un accord écrit</h3>
      <ul>
        <li>Copier, modifier ou redistribuer l’application, le site ou leur code.</li>
        <li>Extraire les modèles 3D, les images ou le catalogue de véhicules pour les utiliser ailleurs.</li>
        <li>Vendre l’application, ou la présenter comme la tienne.</li>
      </ul>
      <p>Les droits que la loi te donne sur un logiciel restent entiers.</p></section>
    <section><h3>Vérifie avant de construire</h3>
      <p>Atelier Van aide à préparer un aménagement. Il ne remplace ni tes mesures, ni un professionnel. Des cotes de véhicules, des prix, des poids, la solidité, l’autonomie et les schémas sont des estimations, et peuvent contenir des erreurs.</p>
      <ul>
        <li>Mesure ton van avant d’acheter ou de couper.</li>
        <li>Fais vérifier l’électricité, le gaz et les fixations par un professionnel.</li>
        <li>Pour l’homologation, seuls comptent les textes officiels et la réponse de l’administration.</li>
      </ul></section>
    <section><h3>Garde des copies</h3>
      <p>{SERVICE ? 'Sans compte, tes projets sont seulement sur ton appareil' : 'Tes projets sont sur ton appareil'} : personne ne peut les retrouver à ta place. Enregistre les plus importants avec « Partager », dans un fichier .van.</p></section>
    <section><h3>Responsabilité</h3>
      <p>Atelier Van est fourni gratuitement et en l’état : il peut changer, tomber en panne ou s’arrêter. Dans les limites permises par la loi, l’éditeur ne répond pas des pertes de données, ni des dépenses ou des dommages dus à un aménagement construit sans ces vérifications. Rien ici ne retire les droits que la loi garantit, notamment en cas de dommage corporel.</p></section>
    <section><h3>Changements et droit applicable</h3>
      <p>Ces conditions peuvent évoluer ; la date en bas de page le montre. Le droit français s’applique, sans retirer à un consommateur d’un autre pays la protection de ses propres lois.</p></section>
  </>
}

function Donnees() {
  return <>
    <section><h3>En bref</h3>
      <p>{SERVICE
        ? 'Pas de publicité, pas de mesure d’audience, pas de cookie. Le compte est facultatif : sans lui, l’éditeur ne reçoit ni tes projets ni aucune information sur toi.'
        : 'Pas de compte, pas de publicité, pas de mesure d’audience, pas de cookie. L’éditeur ne reçoit ni tes projets ni aucune information sur toi.'}</p></section>
    {SERVICE && <DonneesDuCompte />}
    <section><h3>Sur ton appareil</h3>
      <p>{enLigne
        ? 'Tes projets, tes réglages et le thème choisi sont enregistrés dans ce navigateur. C’est nécessaire pour que le site fonctionne, donc aucun accord n’est demandé. Effacer les données du navigateur efface aussi tes projets.'
        : 'Tes projets et tes réglages sont enregistrés sur cet ordinateur, dans ton dossier d’utilisateur Windows.'}</p></section>
    <section><h3>Quand tu partages une visite</h3>
      <p>Le van est écrit dans le lien lui-même et n’est copié sur aucun serveur d’Atelier Van. Toute personne qui a le lien peut voir le van, le nom du projet et les personnages : n’y mets pas d’information personnelle. Un lien envoyé ne peut pas être annulé.</p></section>
    <section><h3>Ce que reçoit l’hébergeur</h3>
      <p>GitHub enregistre l’adresse IP des visiteurs du site pour la sécurité de son service. L’application Windows interroge aussi GitHub à l’ouverture, puis régulièrement, pour trouver les mises à jour : GitHub reçoit alors l’adresse IP et un numéro tiré au hasard, propre à l’installation.</p>
      <p>GitHub est une entreprise américaine et décide elle-même de ce qu’elle garde et combien de temps : voir sa <Adresse url="https://docs.github.com/fr/site-policy/privacy-policies/github-general-privacy-statement" nom="déclaration de confidentialité" />. Pour tes droits sur ces données (accès, effacement, opposition), écris à privacy@github.com.</p></section>
    <section><h3>Si tu relies Claude</h3>
      <p>Cette liaison n’existe que dans l’application Windows et seulement si tu l’actives. Claude, de l’entreprise Anthropic, reçoit alors tes demandes et ce qu’il lit du projet ouvert (meubles, véhicule, images), avec ton propre compte Claude et ses règles de confidentialité.</p></section>
    <section><h3>Réclamation</h3>
      <p>Si tu penses que tes droits ne sont pas respectés, tu peux t’adresser à la <Adresse url="https://www.cnil.fr/fr/plaintes" nom="CNIL" />.</p></section>
  </>
}

/** À compléter avant d'ouvrir les comptes : EDITEUR, CONTACT et le nom du service d'e-mails. Le RGPD les demande. */
const DonneesDuCompte = () => (
  <section><h3>Si tu crées un compte</h3>
    <p>Le compte garde ton adresse e-mail, les dates de tes connexions, tes projets (véhicule, cotes, meubles, prix et masses saisis) et les meubles de ta bibliothèque. Ils servent seulement à te reconnaître et à retrouver tes projets sur tes appareils, c’est-à-dire à rendre le service que tu demandes.{EDITEUR && <> Le responsable de ces données est l’éditeur, {EDITEUR}.</>}</p>
    <p>Ils sont enregistrés à Paris chez Supabase. Supabase et le service qui envoie les codes par e-mail les traitent pour l’éditeur, sans les revendre.</p>
    <p>Ils sont gardés tant que le compte existe. « Mon compte », puis « Supprimer mon compte », les efface ; des copies de sécurité peuvent rester quelques jours chez l’hébergeur. « Partager » te donne une copie de chaque projet. Tu peux aussi demander à voir, corriger ou effacer tes données{CONTACT && <> en écrivant à {CONTACT}</>}.</p></section>
)

function Licences() {
  const [texte, setTexte] = useState('')
  const lire = () => fetch('./licences-tierces.txt').then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status))))).then(setTexte, (e) => { console.error(e); setTexte('Le texte des licences n’a pas pu être ouvert.') })
  return (
    <section><h3>Ce qui vient d’autres auteurs</h3>
      <p>Atelier Van s’appuie sur des outils libres, dont three.js, React et Electron. Les polices sont Hanken Grotesk et Newsreader (licence OFL). Les personnages viennent de MakeHuman, les photos de bois et de tissu de Poly Haven et d’ambientCG (domaine public, CC0). L’ensoleillement vient de NASA POWER.</p>
      {texte ? <pre className="mentions-licences" tabIndex={0}>{texte}</pre> : <button onClick={() => void lire()}>Lire le texte des licences</button>}
    </section>
  )
}
