import { RulerDimensionLine, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { detail, longueurDe } from '../modele/metre'
import type { Lecture, ModeMetre } from '../scene/Metre'
import type { SceneAmenagement } from '../scene/SceneAmenagement'
import { tactile } from '../scene/doigt'
import { dansUnChamp, nombre } from './commun'

const MODES: { v: ModeMetre; t: string }[] = [{ v: 'libre', t: 'Espace libre' }, { v: 'points', t: 'Entre deux points' }]
const mm = (x: number) => nombre(Math.round(x))

/** Bouton du mètre et, quand il est sorti, ce qu'il mesure sous la souris. */
export function Metre({ scene, actif, changer, estime }: { scene: () => SceneAmenagement | null; actif: boolean; changer: (v: boolean) => void; estime: boolean }) {
  return <>
    {actif && <Cadran scene={scene} fermer={() => changer(false)} estime={estime} />}
    <button className="metre" aria-pressed={actif} title="Mesurer une hauteur, une largeur ou une distance dans le van (touche M)" onClick={() => changer(!actif)}><RulerDimensionLine />Mesurer une distance</button>
  </>
}

function Cadran({ scene, fermer, estime }: { scene: () => SceneAmenagement | null; fermer: () => void; estime: boolean }) {
  const [mode, setMode] = useState<ModeMetre>('libre')
  const [lecture, setLecture] = useState<Lecture | null>(null)
  const [gardees, setGardees] = useState(0)
  useEffect(() => {
    const m = scene()?.metre
    if (!m) return
    m.surLecture = (l, n) => { setLecture(l); setGardees(n) }
    return () => { m.surLecture = null; m.definir(null) }
  }, [])
  useEffect(() => { scene()?.metre.definir(mode) }, [mode])
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || dansUnChamp(e) || document.querySelector('dialog[open]')) return
      e.stopPropagation()
      // Échap oublie d'abord le premier point, puis range le mètre.
      if (!scene()?.metre.annuler()) fermer()
    }
    addEventListener('keydown', f, true)
    return () => removeEventListener('keydown', f, true)
  }, [])
  const traits = lecture?.traits ?? []
  return (
    <div className="cadran" role="group" aria-label="Mètre">
      {/* Les boutons sont en bas : la carte grandit vers le haut, et ils ne bougent pas sous la souris. */}
      {traits.length > 0 ? <dl>{traits.map((t) => <div key={t.nom}>
        <dt>{t.nom}</dt><dd>{mm(longueurDe(t))} mm</dd>
        {detail(t).length > 0 && <small>{detail(t).map((d) => `${d.nom} ${mm(d.valeur)}`).join(' · ')}</small>}
      </div>)}</dl>
        : <p>{lecture?.cache ? 'La carrosserie cache l’intérieur ici. Passe en vue « Intérieur » ou masque cette paroi dans « Affichage ».'
          : mode === 'points' ? (lecture?.attente ? (tactile ? 'Touche le second point.' : 'Clique sur le second point. Garde Maj appuyé pour mesurer tout droit.') : tactile ? 'Touche un premier point. Il se cale sur les coins et les bords.' : 'Clique sur un premier point. Il se cale sur les coins et les bords.')
            : tactile ? 'Touche le plancher pour la hauteur sous plafond, une paroi ou un meuble pour l’espace en face.' : 'Passe la souris sur le plancher pour la hauteur sous plafond, sur une paroi ou un meuble pour l’espace en face. Clique pour garder la mesure.'}</p>}
      {estime && <p className="cadran-note">Cotes du van en partie estimées.</p>}
      {gardees > 0 && <button onClick={() => scene()?.metre.effacer()}><Trash2 />Effacer {gardees > 1 ? `les ${gardees} mesures` : 'la mesure'}</button>}
      <div className="segments" role="group" aria-label="Façon de mesurer">{MODES.map((x) => <button key={x.v} aria-pressed={mode === x.v} onClick={() => setMode(x.v)}>{x.t}</button>)}</div>
    </div>
  )
}
