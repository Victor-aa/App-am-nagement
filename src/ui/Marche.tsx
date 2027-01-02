import { ArrowDown, ArrowUp } from 'lucide-react'

/** Avancer et reculer dans le van sans clavier ni molette. */
export function Marche({ marcher }: { marcher: (pas: number) => void }) {
  return (
    <div className="groupe visite-pas" role="group" aria-label="Marcher">
      <button aria-label="Avancer" onClick={() => marcher(250)}><ArrowUp /></button><button aria-label="Reculer" onClick={() => marcher(-250)}><ArrowDown /></button>
    </div>
  )
}
