import { useEffect, useState } from 'react'
import { pont, type EtatClaude } from '../plateforme'
import { Fenetre } from './commun'

const message = (e: unknown) => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') : String(e))

export function Claude({ fermer }: { fermer: () => void }) {
  const [etat, setEtat] = useState<EtatClaude | null>(null)
  const [erreur, setErreur] = useState('')
  const [change, setChange] = useState(false)
  const faire = async (f: () => Promise<EtatClaude>) => {
    setErreur('')
    try { setEtat(await f()) } catch (e) { setErreur(message(e)) }
  }
  useEffect(() => { void faire(pont.claude!.etat) }, [])

  return (
    <Fenetre titre="Créer des meubles avec Claude" fermer={fermer}>
      <div className="claude">
        <p>Décris un meuble à Claude, il le crée ici, dans ta bibliothèque ou directement dans ton véhicule. Tu peux ensuite le modifier comme les autres.</p>
        <p className="claude-exemple">« Crée-moi un meuble bas de 90 cm pour le côté gauche, avec trois tiroirs et une niche ouverte à droite, en bouleau 15 mm. »</p>
        {etat && <p role="status"><b>{etat.relie ? 'Claude est relié à Atelier Van.' : 'Claude n’est pas encore relié.'}</b></p>}
        {etat?.relie && <p>{change ? 'Quitte complètement Claude puis rouvre-le, et fais ta demande dans une nouvelle conversation.' : 'Fais ta demande dans Claude Code ou dans l’application Claude de cet ordinateur.'} Atelier Van s’ouvre tout seul s’il est fermé.</p>}
        {etat && !etat.relie && <p className="aide">Relier ajoute Atelier Van aux réglages de Claude Code{etat.ordinateur ? ' et de l’application Claude' : ''} sur cet ordinateur. Tes autres réglages ne changent pas, et une copie de l’ancien fichier est gardée à côté.</p>}
        {erreur && <p role="alert" className="claude-erreur">{erreur}</p>}
        <div className="actions">
          {etat && (etat.relie
            ? <button onClick={() => { setChange(false); void faire(pont.claude!.delier) }}>Ne plus relier Claude</button>
            : <button className="principal" onClick={() => { setChange(true); void faire(pont.claude!.relier) }}>Relier Claude</button>)}
        </div>
      </div>
    </Fenetre>
  )
}
