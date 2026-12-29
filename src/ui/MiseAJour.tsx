import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { atelierEnCours, meubleVide, retirerMeubleVide, sauverProjet, useEtat } from '../etat/etat'
import { pont, type EtatMaj } from '../plateforme'
import { Fenetre } from './commun'

function phrase(e: EtatMaj) {
  switch (e.phase) {
    case 'recherche': return 'Recherche d’une nouvelle version…'
    case 'telechargement': return `Téléchargement de la version ${e.suivante} : ${e.pourcent} %. Tu peux continuer à travailler.`
    case 'prete': return `La version ${e.suivante} est prête à être installée.`
    case 'a-jour': return 'Tu as la dernière version.'
    case 'erreur': return 'La mise à jour n’a pas abouti. Vérifie ta connexion à Internet, puis réessaie.'
    default: return 'Les mises à jour fonctionnent dans l’application installée sur Windows.'
  }
}

/** Le message n'est proposé qu'une fois par ouverture de l'application, même si d'autres versions sortent. Le point, lui, reste. */
let avisFerme = false

/** Numéro de version dans la barre, avec un point dès qu'une mise à jour arrive, puis un message quand elle est prête. */
export function MiseAJour() {
  const [etat, setEtat] = useState<EtatMaj | null>(null)
  const [ouvert, setOuvert] = useState(false)
  const [depart, setDepart] = useState(false)
  const [avis, setAvis] = useState(!avisFerme)
  const enCours = useEtat((e) => atelierEnCours(e) && !meubleVide(e))
  const maj = pont.maj
  useEffect(() => {
    if (!maj) return
    const arreter = maj.ecouter(setEtat)
    void maj.etat().then(setEtat)
    return arreter
  }, [maj])
  if (!maj || !etat) return null

  const prete = etat.phase === 'prete'
  const nouvelle = prete || etat.phase === 'telechargement'
  const fermerAvis = () => { avisFerme = true; setAvis(false) }
  const ouvrir = () => {
    fermerAvis()
    setOuvert(true)
    if (['a-jour', 'erreur'].includes(etat.phase)) void maj.chercher().then(setEtat)
  }
  const installer = async () => {
    setDepart(true)
    try {
      retirerMeubleVide()
      await sauverProjet()
      // Une version plus récente a pu commencer à se télécharger entre-temps.
      if (!(await maj.installer())) setDepart(false)
    } catch (e) { console.error(e); setDepart(false) }
  }
  return (
    <>
      <button className={prete ? 'maj-prete' : 'maj-version'} title={nouvelle ? `Version ${etat.suivante} disponible` : 'Mises à jour'} onClick={ouvrir}>
        {nouvelle && <i className="maj-point" aria-hidden />}{prete ? 'Mettre à jour' : etat.version}
      </button>
      {prete && avis && !ouvert && (
        <aside className="maj-avis" role="status">
          <button className="icone" aria-label="Fermer" onClick={fermerAvis}><X /></button>
          <b>Nouvelle version {etat.suivante}</b>
          <p className="aide">L’application se ferme, se met à jour et se rouvre. Tes projets sont conservés.</p>
          <div>
            <button className="principal" disabled={depart} onClick={() => { if (enCours) ouvrir(); else void installer() }}>{depart ? 'Fermeture…' : 'Mettre à jour'}</button>
            <button className="discret" onClick={fermerAvis}>Plus tard</button>
          </div>
        </aside>
      )}
      {ouvert && (
        <Fenetre titre="Mises à jour" fermer={() => setOuvert(false)}>
          <div className="claude">
            <p>Version installée : <b>{etat.version}</b></p>
            <p role="status">{phrase(etat)}</p>
            {prete && <p className="aide">L’application se ferme, se met à jour et se rouvre toute seule. Tes projets, tes meubles et tes véhicules sont conservés. Si Claude est ouvert, relance-le ensuite pour qu’il retrouve Atelier Van.</p>}
            {prete && enCours && <p role="alert" className="claude-erreur">Un meuble est en cours dans l’atelier. Enregistre-le d’abord, sinon ses dernières modifications seront perdues.</p>}
            <div className="actions">
              {prete
                ? <button className="principal" disabled={depart} onClick={() => void installer()}>{depart ? 'Fermeture…' : 'Redémarrer et mettre à jour'}</button>
                : <button disabled={!['a-jour', 'erreur'].includes(etat.phase)} onClick={() => void maj.chercher().then(setEtat)}>Rechercher une mise à jour</button>}
            </div>
          </div>
        </Fenetre>
      )}
    </>
  )
}
