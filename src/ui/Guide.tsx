import '../guide.css'
import { Check, CircleQuestionMark, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { allerAccueil, dire, useEtat } from '../etat/etat'
import { allerEtape, chargerGuide, commencerVisite, quitterVisite, reprendreVisite, useGuide } from '../etat/guide'
import type { Projet } from '../modele/types'
import { aRegler } from '../modele/verification'
import { Fenetre, insecables } from './commun'
import { A_AJOUTER, PARCOURS, VISITE } from './etapesGuide'
import { placer, type Rect } from './placement'
import { tactile } from '../scene/doigt'
import { montrerVolet } from './volet'

const essayer = (f: () => Promise<unknown>) => void f().catch((e) => { console.error(e); dire('Le projet n’a pas pu être enregistré. Vérifie l’espace libre sur ton disque.', true) })
const AVERTISSEMENT = 'Les cotes, les prix, les poids et la solidité sont des estimations ; la fixation des meubles au van n’est pas vérifiée. Mesure avant de couper, et fais vérifier l’électricité et le gaz par un professionnel.'

export const lancerVisite = () => essayer(commencerVisite)

export function BoutonGuide() {
  return <button className="icone" aria-label="Guide" title="Guide : les étapes et la visite" onClick={() => useGuide.setState({ fenetre: true })}><CircleQuestionMark /></button>
}

export function Guide({ quitterAtelier }: { quitterAtelier: () => boolean }) {
  const { visite, fenetre, montre } = useGuide()
  const projetId = useEtat((e) => e.projetId)
  useEffect(() => { void chargerGuide() }, [])
  // « Me montrer » ne concerne que le projet affiché.
  useEffect(() => { useGuide.setState({ montre: null }) }, [projetId])
  const n = PARCOURS.findIndex((e) => e.id === montre)
  return (
    <>
      {projetId && n >= 0 ? <Montre key={n} n={n} /> : visite && visite.projetId === projetId && <Visite key={visite.etape} n={Math.min(visite.etape, VISITE.length - 1)} />}
      {fenetre && <FenetreGuide quitterAtelier={quitterAtelier} />}
    </>
  )
}

/** « Me montrer » : toutes les étapes du projet à la suite, sans rien y changer. */
function montrer(n: number) {
  const e = PARCOURS[n]
  useEtat.setState({ onglet: e.onglet, ...(e.resume && { selection: null }) })
  useGuide.setState({ montre: e.id, fenetre: false })
}

function Montre({ n }: { n: number }) {
  const e = PARCOURS[n], fin = n === PARCOURS.length - 1
  const { onglet, selection } = useEtat()
  const fermer = () => useGuide.setState({ montre: null })
  return (
    <Bulle cibles={[e.cible]} titre={e.titre} texte={(tactile && e.doigt) || e.texte} rang={`${n + 1} sur ${PARCOURS.length}`} fermer={fermer} preparer={() => montrer(n)} ailleurs={onglet !== e.onglet || (!!e.resume && !!selection)}>
      {n > 0 && <button className="discret" onClick={() => montrer(n - 1)}>Précédent</button>}
      <button className="principal" onClick={fin ? fermer : () => montrer(n + 1)}>{fin ? 'Terminer' : 'Suivant'}</button>
    </Bulle>
  )
}

function Visite({ n }: { n: number }) {
  const e = VISITE[n], fin = n === VISITE.length - 1
  const { projet, onglet, selection } = useEtat()
  const avant = useRef<Projet>(projet)
  const [fait, setFait] = useState(false)
  const preparer = () => {
    const s = useEtat.getState(), l = s.projet.instances
    const choisi = l.find((i) => i.id === s.selection) ?? l.findLast((i) => i.meuble.modele === A_AJOUTER) ?? l[0]
    useEtat.setState({ onglet: e.onglet, selection: e.resume ? null : e.choisir ? choisi?.id ?? null : s.selection })
  }
  useEffect(preparer, [])
  const arrivee = useRef(true)
  useEffect(() => {
    // À l'arrivée, l'écran est encore celui de l'étape d'avant : seul ce qui change ensuite compte.
    if (arrivee.current) { arrivee.current = false; return }
    if (fait || !e.fait?.(avant.current, { projet, onglet, selection })) return
    if (e.enchaine) allerEtape(n + 1)
    else setFait(true)
  }, [projet, onglet, selection])
  return (
    <Bulle cibles={e.cibles} titre={e.titre} texte={(tactile && e.doigt) || e.texte} rang={`${n + 1} sur ${VISITE.length}`} fait={fait} fermer={quitterVisite} preparer={preparer} ailleurs={onglet !== e.onglet || (!!e.choisir && !selection) || (!!e.resume && !!selection)}>
      {fin ? <>
        <button onClick={quitterVisite}>Rester sur l’exemple</button>
        <button className="principal" onClick={() => { quitterVisite(); useGuide.setState({ creer: true }); essayer(allerAccueil) }}>Créer mon projet</button>
      </> : <>
        {n > 0 && <button className="discret" onClick={() => allerEtape(n - 1)}>Précédent</button>}
        <button className={fait || !e.fait ? 'principal' : undefined} onClick={() => allerEtape(n + 1)}>{fait || !e.fait ? 'Suivant' : 'Passer l’étape'}</button>
      </>}
    </Bulle>
  )
}

/** Carte posée à côté de ce qu'elle explique, qui est entouré. Le reste de l'écran reste utilisable. */
function Bulle({ cibles, titre, texte, rang, fait, fermer, preparer, ailleurs, children }: {
  cibles?: string[]; titre: string; texte: string; rang?: string; fait?: boolean; fermer: () => void
  /** Remet à l'écran ce que l'étape désigne. */
  preparer?: () => void; ailleurs?: boolean; children: ReactNode
}) {
  const carte = useRef<HTMLElement>(null), cadre = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    let tour = 0, vue: Element | null = null, cherchee: Element | null = null
    const suivre = () => {
      tour = requestAnimationFrame(suivre)
      const c = cibles?.map((s) => document.querySelector(s)).find((x) => x) ?? null
      // Une seule fois par cible : ensuite, la personne fait défiler comme elle veut.
      if (c !== cherchee) { cherchee = c; if (c) montrerVolet(c) }
      const defile = c?.parentElement?.closest('.defile')
      if (c && c !== vue && c.getClientRects().length) { c.scrollIntoView({ block: defile && c.clientHeight > defile.clientHeight ? 'start' : 'nearest' }); vue = c }
      const b = c?.getBoundingClientRect(), d = defile?.getBoundingClientRect()
      // Le cadre s'arrête où s'arrête la colonne qui défile.
      const haut = Math.max(b?.top ?? 0, d?.top ?? -Infinity), bas = Math.min(b?.bottom ?? 0, d?.bottom ?? Infinity)
      const r: Rect | null = b && b.width && bas > haut ? { x: b.x, y: haut, l: b.width, h: bas - haut } : null
      const t = carte.current!, { x, y } = placer(r, { l: t.offsetWidth, h: t.offsetHeight }, { l: innerWidth, h: innerHeight })
      t.style.translate = `${x}px ${y}px`
      const a = cadre.current!
      a.hidden = !r
      if (r) Object.assign(a.style, { translate: `${r.x - 4}px ${r.y - 4}px`, width: `${r.l + 8}px`, height: `${r.h + 8}px` })
    }
    suivre()
    return () => cancelAnimationFrame(tour)
  }, [])
  return (
    <>
      <div className="guide-cadre" ref={cadre} hidden />
      <aside className="guide-carte" ref={carte} aria-label="Guide">
        <header><span>{rang}</span><button className="icone" aria-label="Quitter le guide" title="Quitter le guide. Tu le retrouves avec le bouton « Guide », en haut." onClick={fermer}><X /></button></header>
        <div role="status"><h2>{titre}</h2><p>{insecables(texte)}</p>{fait && <p className="guide-fait"><Check />C’est fait.</p>}</div>
        {ailleurs && preparer && <button className="lien" onClick={preparer}>Me ramener à cette étape</button>}
        <footer>{children}</footer>
      </aside>
    </>
  )
}

function FenetreGuide({ quitterAtelier }: { quitterAtelier: () => boolean }) {
  const { projet, projetId, projets } = useEtat()
  const visite = useGuide((g) => g.visite)
  const alertes = useMemo(() => (projetId ? aRegler(projet).filter((c) => c.theme !== 'poids' && c.theme !== 'electricite').length : 0), [projet, projetId])
  const fermer = () => useGuide.setState({ fenetre: false })
  const enCours = visite && visite.etape > 0 && projets.some((p) => p.id === visite.projetId)
  return (
    <Fenetre titre="Guide" fermer={fermer}>
      <div className="guide-fenetre">
        {projetId && <div className="guide-tout"><p>Toutes les étapes à la suite, dans ton projet et sans rien y changer. Tu peux aussi partir de l’une d’elles.</p><button onClick={() => montrer(0)}>Tout me montrer</button></div>}
        <ol className="guide-parcours">
          {PARCOURS.map((e, k) => {
            const faite = projetId ? e.faite(projet, alertes) : null
            return (
              <li key={e.id} className={faite ? 'faite' : undefined}>
                <i>{faite ? <Check /> : k + 1}</i>
                <div><b>{e.titre}{faite && <span className="invisible">, fait</span>}</b><p>{(tactile && e.doigt) || e.texte}</p></div>
                {projetId && <button onClick={() => montrer(k)}>Me montrer</button>}
              </li>
            )
          })}
        </ol>
        <div className="guide-visite">
          <div><b>Visite guidée</b><p>Quelques minutes, sur un projet d’exemple rangé à part. Tes projets ne changent pas.</p></div>
          {enCours && <button onClick={() => { if (quitterAtelier()) essayer(reprendreVisite) }}>Reprendre</button>}
          <button className="principal" onClick={() => { if (quitterAtelier()) lancerVisite() }}>{enCours ? 'Recommencer' : 'Commencer la visite'}</button>
        </div>
        <p className="aide">{AVERTISSEMENT}</p>
      </div>
    </Fenetre>
  )
}
