import { useEffect, useState } from 'react'
import { sauverReprise, useEtat } from '../etat/etat'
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

/** Numéro de version dans la barre, qui devient un bouton bien visible quand une mise à jour est prête. */
export function MiseAJour() {
  const [etat, setEtat] = useState<EtatMaj | null>(null)
  const [ouvert, setOuvert] = useState(false)
  const [depart, setDepart] = useState(false)
  const atelierEnCours = useEtat((e) => !!e.atelier?.passe.length)
  const maj = pont.maj
  useEffect(() => {
    if (!maj) return
    const arreter = maj.ecouter(setEtat)
    void maj.etat().then(setEtat)
    return arreter
  }, [maj])
  if (!maj || !etat) return null

  const prete = etat.phase === 'prete'
  const installer = async () => {
    setDepart(true)
    try { await sauverReprise(); await maj.installer() } catch (e) { console.error(e); setDepart(false) }
  }
  return (
    <>
      <button className={prete ? 'maj-prete' : 'maj-version'} title="Mises à jour" onClick={() => setOuvert(true)}>{prete ? 'Mettre à jour' : etat.version}</button>
      {ouvert && (
        <Fenetre titre="Mises à jour" fermer={() => setOuvert(false)}>
          <div className="claude">
            <p>Version installée : <b>{etat.version}</b></p>
            <p role="status">{phrase(etat)}</p>
            {prete && <p className="aide">L’application se ferme, se met à jour et se rouvre toute seule. Ton aménagement, tes meubles et tes véhicules sont conservés. Si Claude est ouvert, relance-le ensuite pour qu’il retrouve Atelier Van.</p>}
            {prete && atelierEnCours && <p role="alert" className="claude-erreur">Un meuble est en cours dans l’atelier. Enregistre-le d’abord, sinon ses dernières modifications seront perdues.</p>}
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
