import { X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Bornes } from '../modele/meublesPrets'

export const nombre = (v: number, decimales = 0) => v.toLocaleString('fr-FR', { minimumFractionDigits: decimales, maximumFractionDigits: decimales })
export const mm = (v: number) => (Math.round(v * 10) / 10).toLocaleString('fr-FR')

/** Garde les guillemets et la ponctuation double avec leur mot, dans une colonne étroite. */
export const insecables = (t: string) => t.replace(/« /g, '«\u00a0').replace(/ ([»:;!?])/g, '\u00a0$1')

/** Calcule « 600-2*15 ». Renvoie null si ce n'est pas un calcul lisible. */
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

/**
 * Champ de cote. Une valeur hors limites est ramenée à la limite, et la raison s'affiche sous le champ.
 * `surChange` peut aussi renvoyer un refus à afficher.
 */
export function Cote({ nom, valeur, unite = 'mm', min, max, pas = 10, surChange, couleur, inactif, raisonMin, raisonMax, note }: {
  nom: string; valeur: number; unite?: string; min?: number; max?: number; pas?: number; surChange: (v: number) => unknown; couleur?: string; inactif?: boolean
  raisonMin?: string; raisonMax?: string; note?: string
}) {
  const [texte, setTexte] = useState<string | null>(null)
  const [refus, setRefus] = useState<{ texte: string; pour: number } | null>(null)
  const annule = useRef(false)
  const horsLimites = (v: number) => {
    const phrase = (mot: string, limite: number, raison?: string) => `${mot} ${mm(limite)}${unite && ` ${unite}`}${raison ? ` : ${raison}` : ''}.`
    if (max !== undefined && min !== undefined && min >= max && v !== min) return phrase('Toujours', min, raisonMin)
    if (min !== undefined && v < min) return phrase('Minimum', min, raisonMin)
    if (max !== undefined && v > max) return phrase('Maximum', max, raisonMax)
    return null
  }
  const valider = (v: number | null) => {
    setTexte(null)
    if (v === null) { setRefus({ texte: 'Écris un nombre ou un calcul, par exemple 600-2*15.', pour: valeur }); return }
    const n = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, Math.round(v * 100) / 100))
    const retour = n !== valeur ? surChange(n) : null
    const refuse = typeof retour === 'string' ? retour : null
    const texte = refuse || horsLimites(v)
    setRefus(texte ? { texte, pour: refuse ? valeur : n } : null)
  }
  // Pendant la frappe, la limite s'affiche déjà ; ensuite le refus reste tant que la cote ne change pas.
  const enCours = texte === null ? null : calculer(texte)
  const alerte = (enCours !== null && horsLimites(enCours)) || (texte === null && refus && Math.abs(refus.pour - valeur) < 0.5 ? refus.texte : null)
  return (
    <label className="cote-champ">
      <span className="cote-nom">{couleur && <i style={{ background: couleur }} />}{nom}</span>
      <span className="cote-saisie">
        <input
          disabled={inactif} aria-invalid={!!alerte} inputMode="decimal" value={texte ?? (unite === '€' ? nombre(valeur, Number.isInteger(valeur) ? 0 : 2) : mm(valeur))}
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
      {(alerte || note) && <small className={alerte ? 'cote-refus' : 'cote-note'} role={alerte ? 'alert' : undefined}>{alerte || note}</small>}
    </label>
  )
}

/** Limites d'une dimension de meuble, avec leur raison. */
export const cotesPermises = (b: Bornes | undefined, a: number) => b
  ? { min: b.min[a], max: b.max[a], raisonMin: b.raisonMin[a], raisonMax: b.raisonMax[a] || 'pour aller plus loin, crée ce meuble dans l’atelier' }
  : { min: 5, max: 5000 }
export const REFUS_ETIRER = 'Impossible à cette taille : les épaisseurs des pièces ne rentrent plus. Modifie les pièces une par une dans l’atelier.'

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

export function Choix<T extends string>({ nom, valeur, options, surChange, note }: { nom: string; valeur: T; options: { v: T; t: string }[]; surChange: (v: T) => void; note?: string }) {
  return (
    <label className="champ">
      <span>{nom}</span>
      <select value={valeur} onChange={(e) => surChange(e.target.value as T)}>
        {options.map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}
      </select>
      {note && <small className="cote-note">{note}</small>}
    </label>
  )
}

export function Section({ titre, children, action, guide }: { titre: string; children: ReactNode; action?: ReactNode; /** Nom sous lequel le guide désigne cette section. */ guide?: string }) {
  return <section className="section" data-guide={guide}><header><h3>{titre}</h3>{action}</header>{children}</section>
}

export function Fenetre({ titre, children, fermer, large }: { titre: string; children: ReactNode; fermer: () => void; large?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} className={large ? 'fenetre large' : 'fenetre'} onCancel={(e) => { e.preventDefault(); fermer() }}>
      <header><h2>{titre}</h2><button className="icone" aria-label="Fermer" title="Fermer" onClick={fermer}><X /><span className="invisible">Fermer</span></button></header>
      {children}
    </dialog>
  )
}

/** Vrai quand la frappe est destinée à un champ de saisie. */
export const dansUnChamp = (e: KeyboardEvent) => e.target instanceof HTMLElement && (e.target.matches('input, select, textarea') || !!e.target.closest('dialog'))
