import { Cloud, CloudAlert, CloudCheck, LogOut, RefreshCw } from 'lucide-react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { seConnecter, seDeconnecter, supprimerCompte, synchroniserMaintenant, useCompte } from '../compte/compte'
import { demanderCode, ErreurCompte, expliquer, SERVICE } from '../compte/service'
import { useEtat } from '../etat/etat'
import { quand } from './Accueil'
import { Fenetre } from './commun'
import { LienMentions } from './Mentions'

/** Dans la barre. Absent tant que le service des comptes n'est pas ouvert. */
export function BoutonCompte({ reduit }: { reduit: boolean }) {
  const { email, erreur } = useCompte()
  const [ouvert, setOuvert] = useState(false)
  if (!SERVICE) return null
  const nom = email ? 'Mon compte' : 'Se connecter'
  return (
    <>
      <button className={reduit ? 'icone' : 'discret'} aria-label={nom} onClick={() => setOuvert(true)}
        title={erreur ?? (email ? 'Tes projets sont synchronisés avec ton compte' : 'Retrouver tes projets sur tous tes appareils')}>
        {erreur ? <CloudAlert className="danger" /> : email ? <CloudCheck /> : <Cloud />}{!reduit && nom}
      </button>
      {ouvert && <Compte fermer={() => setOuvert(false)} />}
    </>
  )
}

const phrase = (e: unknown) => (e instanceof Error && !(e instanceof ErreurCompte) && !(e instanceof TypeError) ? e.message : expliquer(e))

/** Une action à la fois, et son erreur dite en clair. */
function useAction() {
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const faire = async (f: () => Promise<unknown>) => {
    if (occupe) return
    setOccupe(true)
    setErreur(null)
    try { await f() } catch (e) { console.warn(e); setErreur(phrase(e)) } finally { setOccupe(false) }
  }
  return { occupe, erreur, faire }
}

function Compte({ fermer }: { fermer: () => void }) {
  const email = useCompte((e) => e.email)
  return <Fenetre titre={email ? 'Mon compte' : 'Se connecter'} fermer={fermer}><div className="partage compte">{email ? <Connecte email={email} /> : <Connexion />}</div></Fenetre>
}

const Alerte = ({ children }: { children: ReactNode }) => (children ? <p role="alert" className="claude-erreur">{children}</p> : null)

function Connexion() {
  const expire = useCompte((e) => e.erreur)
  const nombre = useEtat((e) => e.projets.length)
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [envoye, setEnvoye] = useState(false)
  const [attente, setAttente] = useState(0)
  const { occupe, erreur, faire } = useAction()
  useEffect(() => {
    if (!attente) return
    const t = setTimeout(() => setAttente(attente - 1), 1000)
    return () => clearTimeout(t)
  }, [attente])
  const adresse = email.trim().toLowerCase()
  const demander = () => faire(async () => { await demanderCode(adresse); setEnvoye(true); setCode(''); setAttente(60) })
  const valider = (f: () => Promise<unknown>) => (e: FormEvent) => { e.preventDefault(); void f() }
  return envoye ? (
    <form onSubmit={valider(() => faire(() => seConnecter(adresse, code.replace(/\D/g, ''))))}>
      <p>Un code vient d’être envoyé à <b>{adresse}</b>. S’il n’arrive pas, regarde dans les courriers indésirables.</p>
      <label className="champ"><span>Code reçu par e-mail</span>
        <input autoFocus required inputMode="numeric" autoComplete="one-time-code" maxLength={12} value={code} onChange={(e) => setCode(e.target.value)} /></label>
      <Alerte>{erreur}</Alerte>
      <button className="principal" disabled={occupe || code.replace(/\D/g, '').length < 6}>{occupe ? 'Connexion…' : 'Se connecter'}</button>
      <div className="compte-liens">
        <button type="button" className="lien" disabled={occupe || attente > 0} onClick={() => void demander()}>{attente ? `Renvoyer un code dans ${attente} s` : 'Renvoyer un code'}</button>
        <button type="button" className="lien" onClick={() => setEnvoye(false)}>Changer d’adresse</button>
      </div>
    </form>
  ) : (
    <form onSubmit={valider(demander)}>
      <p>Avec un compte, tu retrouves tes projets et tes meubles sur le site, dans l’application Windows et sur tes autres appareils. C’est facultatif.</p>
      <Alerte>{erreur ?? expire}</Alerte>
      <label className="champ"><span>Ton adresse e-mail</span>
        <input autoFocus required type="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <button className="principal" disabled={occupe}>{occupe ? 'Envoi…' : 'Recevoir un code'}</button>
      <p className="aide">Pas de mot de passe : un code t’est envoyé à chaque connexion. Si tu n’as pas encore de compte, il est créé.</p>
      <p className="aide">{nombre > 0 && `${nombre > 1 ? `Les ${nombre} projets` : 'Le projet'} de cet appareil et tes meubles seront copiés dans le compte. `}Ton adresse, tes projets et tes meubles sont alors gardés en ligne. Tu peux tout effacer quand tu veux.</p>
      <LienMentions nom="Confidentialité" />
    </form>
  )
}

function Connecte({ email }: { email: string }) {
  const { enCours, derniere, erreur } = useCompte()
  const projets = useEtat((e) => e.projets)
  const [retirer, setRetirer] = useState(false)
  const [effacer, setEffacer] = useState(false)
  const action = useAction()
  const importes = projets.some((p) => p.projet.vehicule.perso && !p.projet.vehicule.maquette)
  return (
    <>
      <section>
        <p>Connecté avec <b>{email}</b>.</p>
        <p role="status">{enCours ? 'Synchronisation…' : derniere ? `Projets et meubles synchronisés ${quand(derniere)}.` : 'Pas encore synchronisé.'}</p>
        <Alerte>{erreur}</Alerte>
        <button disabled={enCours} onClick={() => void synchroniserMaintenant()}><RefreshCw />Synchroniser maintenant</button>
        <p className="aide">La synchronisation se fait toute seule. Sans internet, tu continues normalement et elle reprend ensuite. Si un projet change sur deux appareils en même temps, les deux versions sont gardées.</p>
        {importes && <p className="aide">Ton modèle 3D importé reste sur cet appareil. Ailleurs, une forme simplifiée aux mêmes cotes le remplace.</p>}
      </section>
      <section>
        <h3>Se déconnecter</h3>
        <label className="compte-case"><input type="checkbox" checked={retirer} onChange={(e) => setRetirer(e.target.checked)} />Retirer aussi mes projets et mes meubles de cet appareil</label>
        <button disabled={action.occupe} onClick={() => void action.faire(() => seDeconnecter(retirer))}><LogOut />Se déconnecter</button>
      </section>
      <section>
        <h3>Supprimer mon compte</h3>
        <p>Ton adresse et tout ce que le compte garde en ligne sont effacés pour de bon. Les projets de cet appareil restent ici.</p>
        {effacer ? <div className="compte-liens">
          <button className="danger" disabled={action.occupe} onClick={() => void action.faire(supprimerCompte)}>Oui, supprimer mon compte</button>
          <button disabled={action.occupe} onClick={() => setEffacer(false)}>Garder mon compte</button>
        </div> : <button className="danger" onClick={() => setEffacer(true)}>Supprimer mon compte</button>}
      </section>
      <Alerte>{action.erreur}</Alerte>
    </>
  )
}
