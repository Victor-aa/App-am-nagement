import { useEffect, useRef, useState, type ReactNode } from 'react'

export const nombre = (v: number, decimales = 0) => v.toLocaleString('fr-FR', { minimumFractionDigits: decimales, maximumFractionDigits: decimales })
export const mm = (v: number) => (Math.round(v * 10) / 10).toLocaleString('fr-FR')

/** Calcule « 600-2*15 ». Renvoie null si ce n'est pas un calcul lisible. */
export function calculer(texte: string): number | null {
  const t = texte.replace(/\s|\u202f/g, '').replace(/,/g, '.').replace(/x|×/gi, '*').replace(/mm$/i, '')
  let i = 0
  const facteur = (): number => {
    if (t[i] === '-') { i++; return -facteur() }
    if (t[i] === '(') { i++; const v = somme(); if (t[i++] !== ')') return NaN; return v }
    const m = /^\d*\.?\d+/.exec(t.slice(i))
    if (!m) return NaN
    i += m[0].length
    return Number(m[0])
  }
  const produit = (): number => { let v = facteur(); while (t[i] === '*' || t[i] === '/') v = t[i++] === '*' ? v * facteur() : v / facteur(); return v }
  const somme = (): number => { let v = produit(); while (t[i] === '+' || t[i] === '-') v = t[i++] === '+' ? v + produit() : v - produit(); return v }
  const v = t ? somme() : NaN
  return i === t.length && Number.isFinite(v) ? v : null
}

export function Cote({ nom, valeur, unite = 'mm', min, max, pas = 10, surChange, couleur, inactif }: {
  nom: string; valeur: number; unite?: string; min?: number; max?: number; pas?: number; surChange: (v: number) => void; couleur?: string; inactif?: boolean
}) {
  const [texte, setTexte] = useState<string | null>(null)
  const annule = useRef(false)
  const valider = (v: number | null) => {
    setTexte(null)
    if (v === null) return
    const n = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, Math.round(v * 100) / 100))
    if (n !== valeur) surChange(n)
  }
  return (
    <label className="cote-champ">
      <span className="cote-nom">{couleur && <i style={{ background: couleur }} />}{nom}</span>
      <span className="cote-saisie">
        <input
          disabled={inactif} inputMode="decimal" value={texte ?? mm(valeur)}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setTexte(e.target.value)}
          onBlur={() => { if (!annule.current && texte !== null) valider(calculer(texte)); annule.current = false; setTexte(null) }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            else if (e.key === 'Escape') { annule.current = true; e.currentTarget.blur() }
            else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault()
              const base = texte === null ? valeur : calculer(texte) ?? valeur
              valider(base + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 1 : pas))
            }
          }}
        />
        <em>{unite}</em>
      </span>
    </label>
  )
}

export function Texte({ nom, valeur, surChange, cache }: { nom: string; valeur: string; surChange: (v: string) => void; cache?: boolean }) {
  const [t, setT] = useState(valeur)
  useEffect(() => setT(valeur), [valeur])
  return (
    <label className="champ">
      <span className={cache ? 'invisible' : ''}>{nom}</span>
      <input value={t} onChange={(e) => setT(e.target.value)} onBlur={() => { const v = t.trim(); if (v && v !== valeur) surChange(v); else setT(valeur) }}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
    </label>
  )
}

export function Choix<T extends string>({ nom, valeur, options, surChange }: { nom: string; valeur: T; options: { v: T; t: string }[]; surChange: (v: T) => void }) {
  return (
    <label className="champ">
      <span>{nom}</span>
      <select value={valeur} onChange={(e) => surChange(e.target.value as T)}>
        {options.map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}
      </select>
    </label>
  )
}

export function Section({ titre, children, action }: { titre: string; children: ReactNode; action?: ReactNode }) {
  return <section className="section"><header><h3>{titre}</h3>{action}</header>{children}</section>
}

export function Fenetre({ titre, children, fermer, large }: { titre: string; children: ReactNode; fermer: () => void; large?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} className={large ? 'fenetre large' : 'fenetre'} onCancel={(e) => { e.preventDefault(); fermer() }}>
      <header><h2>{titre}</h2><button className="discret" onClick={fermer}>Fermer</button></header>
      {children}
    </dialog>
  )
}

/** Vrai quand la frappe est destinée à un champ de saisie. */
export const dansUnChamp = (e: KeyboardEvent) => e.target instanceof HTMLElement && (e.target.matches('input, select, textarea') || !!e.target.closest('dialog'))
