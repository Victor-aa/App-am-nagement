import { Armchair, BookOpen, Box, Camera, Check, ChevronDown, Copy, DoorClosed, DoorOpen, Eye, Hammer, Hand, Move, MoveDiagonal2, Plus, RotateCw, Ruler, Search, Trash2, TriangleAlert, Wind } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { encombrementOuvert } from '../modele/ouvertures'
import { adaptation, instanceReelle, instancesReelles, paroiEstimee } from '../modele/adaptation'
import { aerationDe, espacesAir } from '../modele/aeration'
import {
  laisserAir,
  adapterInstance, ajusterMatelas, changerBanquette, changerInstance, changerPersonnage, supprimerPersonnage, desadapterInstance, dire, dupliquerInstance, meubleVierge, octetsVehicule, orienterInstance, ouvrir, ouvrirAtelier, poserMeuble, reconstruire,
  changerCote, supprimerDeBibliotheque, supprimerInstance, tailler, tournerInstance, toutOuvrir, useEtat,
  choisirModele, deplacerInstance, rangerDans, remplacerEquipement,
} from '../etat/etat'
import { tiroirsDe } from '../modele/tiroirs'
import { cotesDe, decoupeDe, dehors, estStore, faceDe, type CoteVan } from '../modele/exterieur'
import { contenanceMaxi, contenanceMeuble } from '../modele/contenance'
import { poidsMeuble } from '../modele/debit'
import { nomsPortes } from '../modele/passages'
import { toutMesure } from '../modele/mesures'
import { bornesTaille, construireMeuble, maxiOption, MODELES, modele, optionsLimitees, varianteDe, type OptionLimitee, type Parametre } from '../modele/meublesPrets'
import { blocsDessous, epaisseurMatelas, estMatelas } from '../modele/matelas'
import type { ChoixMateriaux, Instance, Meuble, Ouverture, V3 } from '../modele/types'
import { aRegler, verifier } from '../modele/verification'
import { vignette } from '../scene/pieces3d'
import { SceneAmenagement, type Geste } from '../scene/SceneAmenagement'
import type { Porte } from '../scene/portes3d'
import { PAROIS, type ModeCarrosserie, type Paroi } from '../scene/vehicule3d'
import type { NomVue } from '../scene/Vue3D'
import { tactile } from '../scene/doigt'
import { BarreVolets } from './BarreVolets'
import { BulleZone, FacadesBloc, useZone } from './Bloc'
import { Choix, Cote, cotesPermises, dansUnChamp, insecables, nombre, REFUS_ETIRER, Section, Texte } from './commun'
import { ResumeEauGaz } from './EauGaz'
import { ResumeElectricite } from './Electricite'
import { InspecteurPersonnage, ResumePersonnages } from './Personnages'
import { ResumeHabillage } from './Habillage'
import { ResumeHomologation } from './Homologation'
import { Marche } from './Marche'
import { Metre } from './Metre'
import { Photos } from './Photos'
import { RANGE, ResumePoids } from './Poids'
import { RangementInstance, ResumeRangement } from './Rangement'
import { SoliditeInstance } from './Solidite'
import { nomVehicule, Vehicules } from './Vehicules'
import { taillerJusquA } from './tailler'
import { ResumeVerification } from './Verification'
import { ouvrirVolet, useVolet } from './volet'

const VUES: { v: NomVue; t: string }[] = [
  { v: 'perspective', t: '3D' }, { v: 'interieur', t: 'Intérieur' }, { v: 'exterieur', t: 'Extérieur' }, { v: 'dessus', t: 'Dessus' }, { v: 'gauche', t: 'Gauche' }, { v: 'droite', t: 'Droite' }, { v: 'arriere', t: 'Arrière' },
]
const MODES: { v: ModeCarrosserie; t: string }[] = [
  { v: 'pleine', t: 'Pleine' }, { v: 'transparente', t: 'Transparente' }, { v: 'masquee', t: 'Aménagement seul' },
]
const NOMS_PAROIS: Record<Paroi, string> = { toit: 'Toit', gauche: 'Gauche', droite: 'Droite', arriere: 'Arrière' }
const PORTES: Porte[] = ['laterale', 'arriere']

const nomCote = (f: CoteVan, hayon: boolean) => ({ gauche: 'du côté conducteur', arriere: hayon ? 'sur le hayon' : 'sur une porte arrière', droite: 'du côté passager' })[f]
const GESTES: { v: Geste; t: string; k: string; aide: string; icone: typeof Move }[] = [
  { v: 'deplacer', t: 'Déplacer', k: 'G', icone: Move, aide: 'Fais glisser le meuble, pousse-le avec une flèche ou tourne-le avec la poignée ronde.' },
  { v: 'taille', t: 'Taille', k: 'S', icone: MoveDiagonal2, aide: 'Tire une face pour changer une cote, ou un coin pour tout agrandir ou rétrécir ensemble.' },
]

const estOuvert = (i: Instance, o: Ouverture) => (i.ouvert?.[o.id] ?? 0) > 0.5

export function Amenagement() {
  const { projet, selection, zone } = useEtat()
  const hote = useRef<HTMLDivElement>(null)
  const scene = useRef<SceneAmenagement | null>(null)
  const [vue, setVue] = useState<NomVue>('perspective')
  const [mode, setMode] = useState<ModeCarrosserie>('pleine')
  /** null : les parois s'effacent toutes seules devant la caméra. */
  const [choix, setChoix] = useState<ReadonlySet<Paroi> | null>(null)
  const [autos, setAutos] = useState<ReadonlySet<Paroi>>(new Set())
  const [presentes, setPresentes] = useState<Porte[]>([])
  const [ouvertes, setOuvertes] = useState<Record<Porte, boolean>>({ laterale: false, arriere: false })
  const enVue = useRef<NomVue>('perspective')
  const avantEntree = useRef<ReadonlySet<Paroi> | null>(null)
  /** Portes arrière ouvertes par la vue intérieure, à refermer en sortant. */
  const ouvertesEnEntrant = useRef(false)
  const [cotes, setCotes] = useState(true)
  const [choixVehicule, setChoixVehicule] = useState<false | 'choisir' | 'corriger' | 'mesurer'>(false)
  const [photos, setPhotos] = useState(false)
  const [main, setMain] = useState(false)
  const [metre, setMetre] = useState(false)
  const [geste, setGeste] = useState<Geste>('deplacer')
  const v = projet.vehicule
  const volet = useVolet((x) => x.volet)
  const avantChoix = useRef(selection)
  // Petit écran : un meuble vient d'être posé, ou ses réglages n'ont plus d'objet, on revient à la vue.
  useEffect(() => {
    if (volet === (selection ? 'gauche' : 'droite') && avantChoix.current !== selection) ouvrirVolet(null)
    avantChoix.current = selection
  }, [selection])

  useEffect(() => {
    // Limite atteinte en tirant sur une poignée, annoncée au relâchement.
    let butee: string | null = null
    const s = (scene.current = new SceneAmenagement(hote.current!, {
      selection: (id) => useEtat.setState({ selection: id, zone: null }),
      zone: (zone) => useEtat.setState({ selection: zone?.instance ?? null, zone }),
      deplacer: deplacerInstance,
      deplacerPersonnage: (id, pos) => changerPersonnage(id, { pos }),
      absent: () => dire('Le personnage n’a pas pu être dessiné. Relance l’application pour réessayer.', true),
      tourner: (id, rotY, pos) => (useEtat.getState().projet.instances.some((i) => i.id === id) ? orienterInstance(id, rotY, pos) : changerPersonnage(id, { rotY })),
      redimensionner: (m, taille) => { const r = taillerJusquA(m, taille); butee = r.butee; return r },
      appliquerTaille: (id, meuble, pos) => { changerInstance(id, { meuble, pos }); if (butee) dire(butee) },
      ouvrir: (id) => { const i = useEtat.getState().projet.instances.find((x) => x.id === id); if (i) ouvrirAtelier(i.meuble, id) },
      parois: setAutos,
      portes: setPresentes,
      basculerPorte: (p) => setOuvertes((o) => ({ ...o, [p]: !o[p] })),
      basculer: (id, o) => { const i = useEtat.getState().projet.instances.find((x) => x.id === id); if (i) ouvrir({ [id]: { [o]: (i.ouvert?.[o] ?? 0) > 0.5 ? 0 : 1 } }) },
    }))
    s.vue.suivreForme = true
    return () => { scene.current = null; s.detruire() }
  }, [])

  useEffect(() => {
    let annule = false
    void (async () => {
      const s = scene.current!
      let octets: ArrayBuffer | null = null
      try {
        octets = await octetsVehicule(v)
        if (v.perso && !v.maquette && !octets) dire('Le modèle 3D de ce véhicule manque sur cet ordinateur : une forme simplifiée le remplace.', true)
      } catch { dire('Le modèle 3D du véhicule n’a pas pu être lu : une forme simplifiée le remplace.', true) }
      if (annule || scene.current !== s) return
      await s.definirVehicule(v, octets)
      if (annule || scene.current !== s) return
      regarder(enVue.current)
    })()
    return () => { annule = true }
  }, [v])

  useEffect(() => { if (scene.current) { scene.current.avecCotes = cotes; scene.current.synchroniser(projet, selection, zone) } }, [projet, selection, zone, cotes])

  useEffect(() => { scene.current?.definirParois(choix) }, [choix])
  useEffect(() => { if (scene.current) scene.current.vue.deplacement.main = main }, [main])
  useEffect(() => { scene.current?.definirGeste(geste) }, [geste])
  const mesurerLibre = (oui: boolean) => { if (oui) useEtat.setState({ selection: null, zone: null }); setMetre(oui) }
  // Choisir un meuble dans une liste range le mètre : la souris sert de nouveau à le déplacer.
  useEffect(() => { if (selection) setMetre(false) }, [selection])
  useEffect(() => { for (const p of PORTES) scene.current?.definirPorte(p, ouvertes[p]) }, [ouvertes])

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (dansUnChamp(e)) return
      if (enVue.current === 'interieur' && !e.ctrlKey) {
        // Position physique des touches : ZQSD sur un clavier français, WASD sur un clavier anglais.
        const pas = { KeyW: [90, 0], KeyS: [-90, 0], KeyA: [0, -90], KeyD: [0, 90] }[e.code]
        if (pas) { scene.current?.marcher(pas[0], pas[1]); return }
      }
      if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.altKey && !e.metaKey && !document.querySelector('dialog[open]')) { useEtat.setState({ selection: null, zone: null }); setMetre((x) => !x); return }
      const { selection: id, projet: p } = useEtat.getState()
      const i = p.instances.find((x) => x.id === id)
      const pas = e.shiftKey ? 1 : 10
      const q = p.personnages?.find((x) => x.id === id)
      if (q) {
        const [dx, dz] = { ArrowUp: [0, pas], ArrowDown: [0, -pas], ArrowLeft: [pas, 0], ArrowRight: [-pas, 0] }[e.key] ?? [0, 0]
        if (dx || dz) { e.preventDefault(); changerPersonnage(q.id, { pos: [q.pos[0] + dx, q.pos[1], q.pos[2] + dz] }) }
        else if (e.key === 'Delete' || e.key === 'Backspace') supprimerPersonnage(q.id)
        else if (e.key === 'Escape') useEtat.setState({ selection: null })
        else if (e.key.toLowerCase() === 'r' && !e.ctrlKey) changerPersonnage(q.id, { rotY: (q.rotY + 90) % 360 })
        return
      }
      if (!i) return
      const decaler = (dx: number, dy: number, dz: number) => { e.preventDefault(); changerInstance(i.id, { pos: [i.pos[0] + dx, Math.max(0, i.pos[1] + dy), i.pos[2] + dz] }) }
      // Sur un flanc, les flèches suivent ce qu'on voit de dehors.
      if (i.meuble.flanc && e.key.startsWith('Arrow')) {
        const f = faceDe(i), s = e.key === 'ArrowRight' ? pas : e.key === 'ArrowLeft' ? -pas : 0, y = e.key === 'ArrowUp' ? pas : e.key === 'ArrowDown' ? -pas : 0
        decaler(f === 'arriere' ? -s : 0, y, f === 'droite' ? s : f === 'gauche' ? -s : 0)
      }
      else if (e.key === 'Delete' || e.key === 'Backspace') supprimerInstance(i.id)
      else if (e.key === 'Escape') useEtat.setState({ selection: null })
      else if (e.key.toLowerCase() === 'd' && e.ctrlKey) { e.preventDefault(); dupliquerInstance(i.id) }
      else if (e.key.toLowerCase() === 'r' && !e.ctrlKey) i.meuble.flanc ? tournerCote.current(i) : tournerInstance(i.id)
      else if (e.key.toLowerCase() === 'g' && !e.ctrlKey) setGeste('deplacer')
      else if (e.key.toLowerCase() === 's' && !e.ctrlKey) setGeste('taille')
      else if (e.key.toLowerCase() === 'o' && !e.ctrlKey) {
        const l = i.meuble.ouvertures ?? [], v = l.some((o) => estOuvert(i, o)) ? 0 : 1
        ouvrir({ [i.id]: Object.fromEntries(l.map((o) => [o.id, v])) })
      }
      else if (e.key === 'ArrowUp') decaler(0, 0, pas)
      else if (e.key === 'ArrowDown') decaler(0, 0, -pas)
      else if (e.key === 'ArrowLeft') decaler(pas, 0, 0)
      else if (e.key === 'ArrowRight') decaler(-pas, 0, 0)
      else if (e.key === 'PageUp') decaler(0, pas, 0)
      else if (e.key === 'PageDown') decaler(0, -pas, 0)
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [])

  const regarder = (x: NomVue) => {
    // De l'intérieur comme de l'extérieur, le véhicule est entier ; ensuite, on retrouve les parois choisies avant.
    const entier = (n: NomVue) => n === 'interieur' || n === 'exterieur'
    if (entier(x) && !entier(enVue.current)) avantEntree.current = choix
    if (x === 'interieur') setChoix(null)
    else if (x === 'exterieur') { setChoix(new Set()); if (mode !== 'pleine') { setMode('pleine'); scene.current?.definirMode('pleine') } }
    else if (entier(enVue.current)) setChoix(avantEntree.current)
    // La vue intérieure part des portes arrière : fermées, elles cacheraient tout.
    if (x === 'interieur') setOuvertes((o) => { if (o.arriere) return o; ouvertesEnEntrant.current = true; return { ...o, arriere: true } })
    else if (ouvertesEnEntrant.current) { ouvertesEnEntrant.current = false; setOuvertes((o) => ({ ...o, arriere: false })) }
    enVue.current = x
    setVue(x)
    scene.current?.regarder(x)
  }
  /** Passe une fenêtre ou un store sur une autre paroi, et la montre. */
  const passerSur = (id: string, f: CoteVan) => {
    changerCote(id, f)
    const x = enVue.current
    // Seule une vue où cette paroi serait cachée change ; la scène attend d'abord le nouveau projet.
    if (x === 'exterieur' || (x !== f && (x === 'gauche' || x === 'droite' || x === 'arriere'))) requestAnimationFrame(() => regarder(x === 'exterieur' ? x : f))
  }
  const tournerCote = useRef((_: Instance) => {})
  tournerCote.current = (i) => { const l = cotesDe(i.meuble); passerSur(i.id, l[(l.indexOf(faceDe(i) as CoteVan) + 1) % l.length]) }
  const basculerPorte = (p: Porte) => {
    if (p === 'arriere') ouvertesEnEntrant.current = false
    if (!ouvertes[p]) {
      // Une porte retirée avec sa paroi s'ouvrirait sans qu'on la voie : on remet d'abord cette paroi.
      const retirees = new Set(choix ?? autos)
      if (retirees.delete(p === 'laterale' ? 'droite' : 'arriere')) setChoix(retirees)
      if (mode === 'masquee') { setMode('pleine'); scene.current?.definirMode('pleine') }
    }
    setOuvertes({ ...ouvertes, [p]: !ouvertes[p] })
  }
  const basculerParoi = (p: Paroi) => { const s = new Set(choix ?? autos); if (!s.delete(p)) s.add(p); setChoix(s) }
  const instance = projet.instances.find((i) => i.id === selection)
  const hayon = !!v.portes?.arriere?.hayon
  const bloc = instance?.meuble.modele === 'bloc', partie = useZone(instance)
  // Un bloc se modèle d'abord : ses poignées de taille sont là dès qu'on le choisit.
  const gesteAuto = useRef(false)
  useEffect(() => {
    if (bloc) { gesteAuto.current = geste !== 'taille'; setGeste('taille') }
    else if (gesteAuto.current) { gesteAuto.current = false; setGeste('deplacer') }
  }, [bloc, selection])
  const personnage = projet.personnages?.find((p) => p.id === selection)
  const ouvrables = projet.instances.some((i) => i.meuble.ouvertures?.length)
  const unOuvert = projet.instances.some((i) => i.meuble.ouvertures?.some((o) => estOuvert(i, o)))

  return (
    <main className="trois" data-volet={volet ?? undefined}>
      <Bibliotheque />
      <div className="vue">
        <div className={metre ? 'toile au-metre' : 'toile'} ref={hote}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            const m = trouverMeuble(e.dataTransfer.getData('text/meuble'))
            const p = scene.current?.pointAuSol(e.nativeEvent)
            const paroi = m?.flanc ? scene.current?.paroiSous(e.nativeEvent, m) : null
            if (m) poserMeuble(m, paroi?.ou ?? (m.flanc ? undefined : p ?? undefined), undefined, paroi ?? undefined)
          }} />
        <div className="outils haut">
          <div className="groupe" role="group" aria-label="Point de vue">{VUES.map((x) => <button key={x.v} aria-pressed={vue === x.v} onClick={() => regarder(x.v)}>{x.t}</button>)}<button className="main" aria-label="Déplacer la vue" aria-pressed={main} title="Déplacer la vue avec la souris. Sans ce bouton : garde Espace appuyé et bouge la souris." onClick={() => setMain(!main)}><Hand /></button></div>
          <div className="groupe">
            <button aria-pressed={cotes} onClick={() => setCotes(!cotes)}><Ruler />Cotes</button>
            <Volet nom="Affichage" icone={<Eye />} actif={mode !== 'pleine' || !!choix}>
              <h4>Carrosserie</h4>
              <div className="segments" role="group" aria-label="Carrosserie">{MODES.map((x) => <button key={x.v} aria-pressed={mode === x.v} onClick={() => { setMode(x.v); scene.current?.definirMode(x.v) }}>{x.t}</button>)}</div>
              <h4>Parois masquées</h4>
              <label className="case"><input type="checkbox" checked={!choix} disabled={mode === 'masquee'} onChange={() => setChoix(choix ? null : new Set(autos))} />Les effacer toutes seules devant la caméra</label>
              <div className="puces" role="group" aria-label="Parois masquées">{PAROIS.map((p) => <button key={p} disabled={mode === 'masquee'} aria-pressed={(choix ?? autos).has(p)} onClick={() => basculerParoi(p)}>{NOMS_PAROIS[p]}</button>)}</div>
            </Volet>
            <button data-guide="images" onClick={() => setPhotos(true)} title="De belles images de ton van, à enregistrer et à partager"><Camera />Images</button>
          </div>
          {bloc && !partie && vue !== 'interieur' && !main && <p className="astuce haute">Tire une face pour donner sa taille au bloc. {tactile ? 'Touche' : 'Clique sur'} une façade pour y mettre un tiroir ou un placard.</p>}
          {main && <p className="astuce haute">Glisse pour déplacer la vue. Plus rapide : garde Espace appuyé et bouge la souris.</p>}
        </div>
        {instance && vue !== 'interieur' && !main && <div className={instance.meuble.flanc ? 'groupe gestes en-haut' : 'groupe gestes'} role="group" aria-label="Avec la souris">
          {GESTES.map((x) => <button key={x.v} aria-pressed={geste === x.v} title={x.aide} onClick={() => { gesteAuto.current = false; setGeste(x.v) }}><x.icone />{x.t}<kbd>{x.k}</kbd></button>)}
          {instance.meuble.flanc && <div className="cotes-van" role="group" aria-label="Paroi du van">
            {cotesDe(instance.meuble).map((f) => <button key={f} aria-pressed={faceDe(instance) === f} title={`Poser ${nomCote(f, hayon)}`} onClick={() => passerSur(instance.id, f)}>{{ gauche: 'Gauche', arriere: hayon ? 'Hayon' : 'Arrière', droite: 'Droite' }[f]}</button>)}
          </div>}
        </div>}
        {bloc && partie && scene.current && vue !== 'interieur' && <BulleZone i={instance!} z={partie} scene={scene.current} />}
        {vue === 'interieur' && !main && !metre && (tactile ? <Marche marcher={(pas) => scene.current?.marcher(pas, 0)} /> : <p className="astuce">Glisse pour regarder autour de toi. Avance avec la molette ou Z Q S D.</p>)}
        {(presentes.length > 0 || ouvrables || v.banquette) && <div className="battants" role="group" aria-label="Ouvrir et fermer">
          {PORTES.filter((p) => presentes.includes(p)).map((p) => <button key={p} aria-pressed={ouvertes[p]} onClick={() => basculerPorte(p)}>{ouvertes[p] ? <DoorOpen /> : <DoorClosed />}{ouvertes[p] ? 'Fermer' : 'Ouvrir'} {nomsPortes(projet.vehicule)[p].nom}</button>)}
          {v.banquette && <button aria-pressed={!!v.banquette.relevee} title={v.banquette.relevee ? 'Retrouver toute la longueur jusqu’aux sièges avant' : 'Garder les places arrière : seul le coffre reste à aménager'} onClick={() => changerBanquette(!v.banquette!.relevee)}><Armchair />{v.banquette.relevee ? 'Rabattre' : 'Relever'} la banquette</button>}
          {ouvrables && <button data-guide="ouvrir" aria-pressed={unOuvert} onClick={() => toutOuvrir(unOuvert ? 0 : 1)}>{unOuvert ? <DoorOpen /> : <DoorClosed />}{unOuvert ? 'Fermer' : 'Ouvrir'} tous les meubles</button>}
        </div>}
        <div className={metre ? 'plaque-pile au-metre' : 'plaque-pile'}>
          <Metre scene={() => scene.current} actif={metre} changer={mesurerLibre} estime={!toutMesure(v)} />
          <button className={v.releve ? 'mesurer fait' : 'mesurer'} onClick={() => setChoixVehicule('mesurer')} title={v.releve ? 'Revoir ou compléter tes mesures' : 'Relever les vraies cotes, avant de couper du bois'}>{v.releve ? <><Check />{toutMesure(v) ? 'Mesuré par toi' : 'Mesures à compléter'}</> : <><Ruler />Mesurer mon van</>}</button>
          <button className="plaque" onClick={() => setChoixVehicule('choisir')}>
            <b>{nomVehicule(v)}</b><span>{v.variante}</span>
            <span className="plaque-cotes">{nombre(v.chargement.longueur)} × {nombre(v.chargement.largeur)} × {nombre(v.chargement.hauteur)} mm</span>
            <u>Changer ou corriger</u>
          </button>
        </div>
      </div>
      <BarreVolets gauche="Meubles" droite={instance || personnage ? 'Réglages' : 'Mon van'}>
        {instance && <>
          <button aria-label={instance.meuble.flanc ? 'Changer de paroi' : 'Tourner de 90°'} onClick={() => (instance.meuble.flanc ? tournerCote.current(instance) : tournerInstance(instance.id))}><RotateCw /></button>
          <button aria-label="Dupliquer" onClick={() => dupliquerInstance(instance.id)}><Copy /></button>
          <button className="danger" aria-label="Supprimer" onClick={() => supprimerInstance(instance.id)}><Trash2 /></button>
        </>}
      </BarreVolets>
      {instance ? <InspecteurMeuble key={instance.id} i={instance} passerSur={passerSur} corriger={() => setChoixVehicule(paroiEstimee(v) ? 'mesurer' : 'corriger')} /> : personnage ? <InspecteurPersonnage key={personnage.id} p={personnage} /> : <Resume mesurer={() => setChoixVehicule('mesurer')} />}
      {photos && <Photos fermer={() => setPhotos(false)} />}
      {choixVehicule && <Vehicules ouvre={choixVehicule} fermer={() => setChoixVehicule(false)} />}
    </main>
  )
}

/** Bouton qui déroule un petit panneau de réglages ; un clic ailleurs ou Échap le referme. */
function Volet({ nom, icone, actif, children }: { nom: string; icone: ReactNode; actif: boolean; children: ReactNode }) {
  const [ouvert, setOuvert] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!ouvert) return
    const clic = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOuvert(false) }
    const touche = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOuvert(false) } }
    addEventListener('pointerdown', clic, true)
    addEventListener('keydown', touche, true)
    return () => { removeEventListener('pointerdown', clic, true); removeEventListener('keydown', touche, true) }
  }, [ouvert])
  return (
    <div className="volet" ref={ref}>
      <button aria-expanded={ouvert} className={actif ? 'modifie' : undefined} onClick={() => setOuvert(!ouvert)}>{icone}{nom}<ChevronDown /></button>
      {ouvert && <div className="volet-corps">{children}</div>}
    </div>
  )
}

function trouverMeuble(cle: string): Meuble | null {
  const { projet, meublesPerso } = useEtat.getState()
  const perso = meublesPerso.find((m) => m.id === cle)
  if (perso) return perso
  const mod = MODELES.find((m) => m.id === cle)
  return mod ? construireMeuble(mod, projet.materiaux) : null
}

const MIENS = 'Mes meubles'
function Bibliotheque() {
  const { projet, meublesPerso } = useEtat()
  const [cherche, setCherche] = useState('')
  const [filtre, setFiltre] = useState<string | null>(null)
  const prets = useMemo(() => MODELES.map((m) => ({ mod: m, meuble: construireMeuble(m, projet.materiaux) })), [projet.materiaux])
  const garde = (t: string) => t.toLocaleLowerCase('fr').includes(cherche.trim().toLocaleLowerCase('fr'))
  const categories = [...new Set(MODELES.map((m) => m.categorie))]
  const miens = meublesPerso.filter((m) => garde(m.nom))

  const carte = (cle: string, m: Meuble, titre: string, perso = false, tailles = 0) => (
    <li key={cle}>
      <button className="carte" data-guide={cle} draggable title={titre} onDragStart={(e) => e.dataTransfer.setData('text/meuble', cle)} onClick={() => poserMeuble(m)}>
        <span className="carte-image"><img src={vignette(m, [...projet.materiaux, ...(m.materiauxInclus ?? [])])} alt="" draggable={false} /></span>
        <b>{m.nom}</b>
        <small>{m.taille.map((t) => nombre(t)).join(' × ')}{tailles > 1 && <><br />{tailles} modèles au choix</>}</small>
      </button>
      {perso && <div className="carte-actions">
        <button className="lien" onClick={() => ouvrirAtelier(m)}>Modifier</button>
        <button className="lien" onClick={() => { if (confirm(`Retirer « ${m.nom} » de ta bibliothèque ?`)) void supprimerDeBibliotheque(m.id) }}>Retirer</button>
      </div>}
    </li>
  )
  return (
    <aside className="panneau" data-guide="bibliotheque">
      <div className="panneau-tete">
        <button className="principal" data-guide="bloc" title="Une caisse en bois à poser dans le van : tu lui donnes ta taille, puis tu choisis chaque façade" onClick={() => poserMeuble(construireMeuble(modele('bloc')!, projet.materiaux))}><Box />Ajouter un bloc à modeler</button>
        <button data-guide="creer" title="Dessiner un meuble pièce par pièce, dans l’atelier" onClick={() => ouvrirAtelier(meubleVierge())}><Plus />Créer un meuble</button>
        <label className="loupe"><Search /><input type="search" placeholder="Chercher un meuble" aria-label="Chercher un meuble" value={cherche} onChange={(e) => setCherche(e.target.value)} /></label>
      </div>
      <div className="puces filtres" role="group" aria-label="Catégorie">{[null, MIENS, ...categories].map((c) => <button key={c ?? ''} aria-pressed={filtre === c} onClick={() => setFiltre(c)}>{c ?? 'Tout'}</button>)}</div>
      <div className="defile">
        {(!filtre || filtre === MIENS) && <Section titre="Mes meubles">
          {miens.length ? <ul className="cartes">{miens.map((m) => carte(m.id, m, m.nom, true))}</ul>
            : <p className="aide">{cherche ? 'Aucun de tes meubles ne correspond.' : 'Les meubles que tu enregistres depuis l’atelier apparaissent ici.'}</p>}
        </Section>}
        {categories.filter((c) => !filtre || filtre === c).map((c) => {
          const l = prets.filter((x) => x.mod.categorie === c && garde(x.mod.nom))
          return l.length > 0 && <Section key={c} titre={c}><ul className="cartes">{l.map((x) => carte(x.mod.id, x.meuble, x.mod.description, false, x.mod.modeles?.length))}</ul></Section>
        })}
      </div>
    </aside>
  )
}

function Resume({ mesurer }: { mesurer: () => void }) {
  const { projet } = useEtat()
  const alertes = useMemo(() => aRegler(projet), [projet])
  const reelles = instancesReelles(projet)
  const poids = reelles.reduce((s, i) => s + poidsMeuble(i.meuble, projet.materiaux), 0)
  return (
    <aside className="panneau droite">
      <div className="defile">
        <Section titre="Aménagement">
          {!projet.instances.length ? <p className="aide">{tactile ? 'Touche un meuble de la bibliothèque pour le poser dans le véhicule.' : 'Clique sur un meuble de la bibliothèque ou fais-le glisser dans le véhicule.'} Il se colle tout seul aux parois et aux autres meubles.</p> : <>
            <ul className="liste">
              {reelles.map((i) => {
                const n = alertes.filter((a) => a.instance === i.id).length
                return <li key={i.id}><button onClick={() => useEtat.setState({ selection: i.id })}><span>{i.meuble.nom}</span>{n > 0 && <em className="alerte-puce" title="À vérifier"><TriangleAlert /><span className="invisible">à vérifier</span></em>}<small>{nombre(poidsMeuble(i.meuble, projet.materiaux), 1)} kg</small></button></li>
              })}
            </ul>
            <p className="total"><span>Poids des meubles</span><b>{nombre(poids, 1)} kg</b></p>
          </>}
        </Section>
        <ResumePersonnages />
        <ResumeHabillage />
        <ResumeVerification mesurer={mesurer} />
        <ResumeRangement />
        <ResumePoids />
        <ResumeElectricite />
        <ResumeEauGaz />
        <ResumeHomologation />
        {tactile ? <details className="section raccourcis"><summary>Gestes dans la vue 3D<ChevronDown /></summary>
          <dl className="touches">
            <dt>Un doigt</dt><dd>tourner autour du van</dd><dt>Deux doigts</dt><dd>zoomer et décaler la vue</dd><dt>Toucher</dt><dd>choisir un meuble ; toucher sa porte ou son tiroir l’ouvre</dd><dt>Glisser</dt><dd>déplacer le meuble déjà choisi, ou tirer une de ses poignées</dd>
          </dl>
        </details> : <details className="section raccourcis"><summary>Raccourcis clavier et souris<ChevronDown /></summary>
          <dl className="touches">
            <dt>Espace</dt><dd>gardé appuyé en bougeant la souris : déplacer la vue (ou glisser avec le clic droit)</dd><dt>Glisser</dt><dd>déplacer un meuble ; en vue de côté, il monte et descend aussi</dd><dt>G</dt><dd>flèches et poignée pour déplacer et tourner</dd><dt>S</dt><dd>poignées de taille : une face, ou un coin pour tout agrandir ensemble</dd><dt>M</dt><dd>sortir ou ranger le mètre, pour mesurer dans le van</dd><dt>Maj</dt><dd>en glissant : garder une seule direction</dd><dt>Alt</dt><dd>en glissant : au millimètre, sans se coller</dd><dt>Échap</dt><dd>en glissant : annuler le geste</dd><dt>R</dt><dd>tourner de 90°</dd>
            <dt>Flèches</dt><dd>décaler de 10 mm</dd><dt>Maj + flèches</dt><dd>décaler de 1 mm</dd><dt>Ctrl D</dt><dd>dupliquer</dd><dt>O</dt><dd>ouvrir ou fermer le meuble choisi</dd><dt>Clic</dt><dd>sur une porte du meuble choisi : l’ouvrir</dd><dt>Clic</dt><dd>sur une façade de bloc : choisir ce qu’on y met ; un second clic l’ouvre</dd><dt>Double-clic</dt><dd>sur un meuble : l’ouvrir dans l’atelier ; sur une porte du van : l’ouvrir</dd>
          </dl>
        </details>}
      </div>
    </aside>
  )
}

const VERBES = (o: Ouverture, ouvert: boolean) => (o.genre === 'table' ? (ouvert ? 'Remettre dans le lit' : /table/i.test(o.nom) ? 'Monter' : 'Ranger') : o.genre === 'lit' ? (ouvert ? 'Replier' : 'Déplier') : ouvert ? 'Fermer' : 'Ouvrir')

function Ouvertures({ i }: { i: Instance }) {
  const l = i.meuble.ouvertures!
  const lits = l.filter((o) => o.genre === 'lit')
  const deplie = lits.length ? encombrementOuvert(i.meuble, Object.fromEntries(lits.map((o) => [o.id, 1]))) : null
  const un = l.some((o) => estOuvert(i, o))
  return (
    <Section titre={l.every((o) => o.genre === 'table') ? 'Utiliser la planche' : lits.length ? 'Déplier et ouvrir' : 'Ouvrir'} action={l.length > 1 && <button className="lien" onClick={() => ouvrir({ [i.id]: Object.fromEntries(l.map((o) => [o.id, un ? 0 : 1])) })}>{un ? 'Tout fermer' : 'Tout ouvrir'}</button>}>
      {l.map((o) => <div className="ouverture" key={o.id}>
        <span>{o.nom}</span>
        <input type="range" min={0} max={1} step={0.02} aria-label={`Ouverture : ${o.nom}`} value={i.ouvert?.[o.id] ?? 0} onPointerUp={(e) => e.currentTarget.blur()} onChange={(e) => ouvrir({ [i.id]: { [o.id]: Number(e.target.value) } })} />
        <button onClick={() => ouvrir({ [i.id]: { [o.id]: estOuvert(i, o) ? 0 : 1 } })}>{VERBES(o, estOuvert(i, o))}</button>
      </div>)}
      {deplie && <p className="total"><span>Déplié</span><b>{deplie.map((t) => nombre(t)).join(' × ')} mm</b></p>}
    </Section>
  )
}

/** Où l'objet est rangé, ou ce que portent les tiroirs du meuble. */
function DansUnTiroir({ i, equipement }: { i: Instance; equipement: boolean }) {
  const { projet } = useEtat()
  const contenu = projet.instances.filter((x) => x.dans?.meuble === i.id)
  if (contenu.length) return (
    <Section titre="Dans ses tiroirs">
      <ul className="liste">{contenu.map((x) => <li key={x.id}><button onClick={() => useEtat.setState({ selection: x.id })}><span>{x.meuble.nom}</span><small>{i.meuble.ouvertures?.find((o) => o.id === x.dans!.ouverture)?.nom}</small></button></li>)}</ul>
    </Section>
  )
  const l = equipement || i.dans ? tiroirsDe(projet, i.id) : []
  if (!l.length) return null
  const cle = (d: { meuble: string; ouverture: string }) => `${d.meuble}|${d.ouverture}`
  return (
    <Section titre="Ranger dans un tiroir">
      <Choix nom="Tiroir" valeur={i.dans ? cle(i.dans) : ''} options={[{ v: '', t: 'Aucun' }, ...l.map((t) => ({ v: cle(t.dans), t: `${t.ouverture.nom} (${t.porteur.meuble.nom})` }))]}
        surChange={(v) => rangerDans(i.id, l.find((t) => cle(t.dans) === v)?.dans ?? null)} />
      <p className="aide">{i.dans ? 'Il sort et rentre avec ce tiroir. Pour l’enlever, choisis « Aucun » ou fais-le glisser dehors.' : 'Il sortira avec le tiroir. Tu peux aussi le faire glisser au-dessus d’un tiroir ouvert.'}</p>
    </Section>
  )
}

/** Place libre devant les grilles d'un appareil à compresseur. */
function Air({ i }: { i: Instance }) {
  const { projet } = useEtat()
  const { aeration: { mini, conseil, source }, espaces } = useMemo(() => espacesAir(projet, i)!, [projet, i])
  const cm = (x: number) => `${Math.floor(x / 10)} cm`
  return (
    <Section titre="Place pour l’air">
      <dl className="equilibre">{espaces.map(({ grille, libre, gene }) => <div key={grille.nom} style={{ display: 'contents' }}>
        <dt>{grille.nom}</dt><dd style={libre < mini ? { color: 'var(--danger)' } : undefined}>{libre >= conseil ? `${cm(conseil)} ou plus` : <>{cm(libre)} jusqu’à {gene}</>}</dd>
      </div>)}</dl>
      <p className="aide">Garde {cm(conseil)} autour du compresseur, {cm(mini)} au minimum : c’est la zone colorée dans la vue. {source}</p>
      {espaces.some((e) => e.libre < conseil) && <button onClick={() => laisserAir(i.id)}><Wind />Laisser la place pour l’air</button>}
    </Section>
  )
}

const ROLES: { cle: keyof ChoixMateriaux; nom: string }[] = [{ cle: 'structure', nom: 'Structure' }, { cle: 'facade', nom: 'Façades' }, { cle: 'fond', nom: 'Fonds' }]

const noteOption = (q: Parametre, l: OptionLimitee[]) => {
  const x = l.find((o) => o.cle === q.cle)
  return x && `Ramené à ${q.choix ? `« ${q.choix[x.valeur - q.min]} »` : nombre(Math.max(0, x.valeur))}${q.unite ? ` ${q.unite}` : ''} à cette taille : ${x.raison}.`
}

function Paroi({ i, corriger }: { i: Instance; corriger: () => void }) {
  const { projet: { vehicule: v } } = useEtat()
  const r = adaptation(i, v)
  if (!r) return (
    <Section titre="Paroi du véhicule">
      <button onClick={() => adapterInstance(i.id)}>Adapter à la paroi</button>
      <p className="aide">Pousse le meuble contre la paroi et recoupe ce qui dépasse, passage de roue compris.</p>
    </Section>
  )
  const reel = instanceReelle(i, v).meuble
  const recoupees = r.changees.map((id) => reel.pieces.find((p) => p.id === id)!.nom)
  return (
    <Section titre="Paroi du véhicule">
      <p><b><Check />Adapté à la paroi.</b> {recoupees.length ? `${recoupees.length} ${recoupees.length > 1 ? 'pièces recoupées' : 'pièce recoupée'}, reprises dans les plans de découpe.` : 'Aucune pièce à recouper à cette place.'}</p>
      {recoupees.length > 0 && <details className="recoupees"><summary>Voir lesquelles</summary><p className="aide">{recoupees.join(', ')}.</p></details>}
      <Cote nom="Jeu avec la paroi" valeur={i.adapte!.jeu} min={0} max={50} pas={1} surChange={(jeu) => changerInstance(i.id, { adapte: { jeu } })} />
      {r.notes.length > 0 && <ul className="notes">{r.notes.map((n, k) => <li key={k}>{n}</li>)}</ul>}
      {paroiEstimee(v) && <div className="alertes"><p>La forme de la paroi est estimée. Mesure ton véhicule avant de couper : les pièces se recalculent dès que tu corriges les cotes.</p></div>}
      <button onClick={corriger}>{paroiEstimee(v) ? 'Mesurer mon van' : 'Corriger la forme de la paroi'}</button>
      <button onClick={() => desadapterInstance(i.id)}>Retrouver le meuble entier</button>
    </Section>
  )
}

const COTES: { v: CoteVan; t: string }[] = [{ v: 'gauche', t: 'Côté conducteur (gauche)' }, { v: 'droite', t: 'Côté passager (droite)' }, { v: 'arriere', t: 'Portes arrière' }]
/** Place d'un équipement posé sur la carrosserie : elle suit la tôle, il ne reste qu'à le faire glisser. */
type PasserSur = (id: string, f: CoteVan) => void
function PositionDehors({ i, position, passerSur }: { i: Instance; position: (a: number, v: number) => void; passerSur: PasserSur }) {
  const m = i.meuble, f = faceDe(i), trou = decoupeDe(m), hayon = useEtat().projet.vehicule.portes?.arriere?.hayon
  return (
    <Section titre="Position">
      {f !== 'toit' && <Choix nom="Côté" valeur={f} options={estStore(m) ? COTES.slice(0, 2) : hayon ? COTES.map((x) => (x.v === 'arriere' ? { ...x, t: 'Hayon' } : x)) : COTES} surChange={(v) => passerSur(i.id, v)} />}
      {(f === 'toit' || f === 'arriere') && <Cote nom="Décalage à gauche" valeur={i.pos[0]} surChange={(v) => position(0, v)} />}
      {f !== 'toit' && <Cote nom="Hauteur au-dessus du plancher" valeur={i.pos[1]} min={0} surChange={(v) => position(1, v)} />}
      {f !== 'arriere' && <Cote nom="Vers l’avant" valeur={i.pos[2]} surChange={(v) => position(2, v)} />}
      {f === 'toit' && <button onClick={() => tournerInstance(i.id)}><RotateCw />Tourner de 90°</button>}
      {trou && <p className="total"><span>Découpe dans la tôle</span><b>{trou.r === trou.l / 2 ? `Ø ${nombre(trou.l)}` : `${nombre(trou.l)} × ${nombre(trou.h)}`} mm</b></p>}
      {trou && <p className="aide">Suis toujours le gabarit fourni avec l’équipement : il donne aussi l’arrondi des angles et l’épaisseur de paroi admise.</p>}
    </Section>
  )
}

/** D'où viennent les litres affichés sous les dimensions. */
function NoteContenance({ m, vendu }: { m: Meuble; vendu: boolean }) {
  const l = contenanceMeuble(m)
  if (l === null) return null
  const maxi = Math.round(contenanceMaxi(m.pieces[0]))
  if (vendu) return <p className="aide">Contenance du modèle vendu. Change une dimension : les litres suivent.</p>
  // Les cotes des vendeurs sont arrondies : 2 % de marge.
  if (l > Math.max(1, maxi * 1.02)) return <ul className="alertes"><li>Avec ces dimensions, la contenance ne peut pas dépasser {nombre(maxi)} L.</li></ul>
  return <p className="aide">Contenance estimée d’après les dimensions extérieures. Si tu connais la vraie, écris-la.</p>
}

/** Lien entre un matelas et le bloc qui le porte. */
function Matelas({ i }: { i: Instance }) {
  const { projet: { instances } } = useEtat()
  if (!estMatelas(i.meuble)) {
    const m = instances.find((x) => x.sur?.id === i.id)!
    return <Section titre="Matelas"><p className="aide">Il suit la taille de ce meuble, et se plie avec lui.</p><button onClick={() => useEtat.setState({ selection: m.id, zone: null })}>Régler le matelas</button></Section>
  }
  const porteur = instances.find((x) => x.id === i.sur?.id), plusieurs = porteur && blocsDessous(porteur, instances).length > 1
  return (
    <Section titre="Mesure du matelas">
      {porteur ? <>
        <p><b><Check />À la mesure de « {porteur.meuble.nom} ».</b> Il change de taille avec lui{i.meuble.params?.pli ? ', et se rabat quand le lit se replie' : ''}.</p>
        <Cote nom="Épaisseur" valeur={epaisseurMatelas(i.meuble)} min={40} max={200} raisonMin="plus fin, on sent les lattes" surChange={(v) => { const t: V3 = [...i.meuble.taille]; t[1] = i.meuble.params?.pli ? 2 * v : v; changerInstance(i.id, { meuble: tailler(i.meuble, t) }) }} />
        {plusieurs && <label className="case"><input type="checkbox" checked={!i.sur!.seul} onChange={() => ajusterMatelas(i.id, { sur: porteur.id, seul: !i.sur!.seul })} />Couvrir aussi les blocs collés</label>}
        <button onClick={() => changerInstance(i.id, { sur: null })}>Libre : ne plus suivre le bloc</button>
      </> : <>
        <p className="aide">Il garde sa propre taille. Fais-le glisser sur un bloc, ou ajuste-le tout de suite.</p>
        <button onClick={() => ajusterMatelas(i.id)}>Ajuster au bloc</button>
      </>}
    </Section>
  )
}

function InspecteurMeuble({ i, corriger, passerSur }: { i: Instance; corriger: () => void; passerSur: PasserSur }) {
  const { projet } = useEtat()
  const m = i.meuble
  const mod = modele(m.modele)
  const alertes = useMemo(() => verifier(projet).filter((a) => a.instance === i.id && a.theme !== 'solidite' && !projet.vus?.includes(a.cle)), [projet, i.id])
  const limites = mod && bornesTaille(mod, m, projet.materiaux)
  const limitees = useMemo(() => optionsLimitees(m, projet.materiaux), [m, projet.materiaux])
  const taille = (a: number, v: number) => {
    const t: V3 = [...m.taille]
    t[a] = v
    const n = tailler(m, t)
    if (n.taille[a] === m.taille[a]) return REFUS_ETIRER
    changerInstance(i.id, { meuble: n })
  }
  const position = (a: number, v: number) => { const pos: V3 = [...i.pos]; pos[a] = v; changerInstance(i.id, { pos }) }
  const panneaux = projet.materiaux.filter((x) => x.genre === 'panneau')
  const equipement = m.pieces.every((p) => p.genre === 'equipement')
  const matelas = projet.instances.some((x) => x.sur?.id === i.id), attache = estMatelas(m) && !!i.sur
  const vendu = mod && varianteDe(mod, m)
  const options = mod?.params.filter((q) => !q.volume) ?? []
  const option = (cle: string, v: number) => { const n = reconstruire(m, { params: { [cle]: v } }); if (equipement) remplacerEquipement(i, n); else changerInstance(i.id, { meuble: n }) }
  return (
    <aside className="panneau droite">
      <div className="defile">
        <Section titre={dehors(m) ? 'Équipement extérieur' : 'Meuble'} action={<button className="lien" onClick={() => useEtat.setState({ selection: null })}>Fermer</button>}>
          <Texte nom="Nom" valeur={m.nom} surChange={(nom) => changerInstance(i.id, { meuble: { ...m, nom } })} />
          {alertes.length > 0 && <ul className="alertes">{alertes.map((a) => <li key={a.cle} className={a.niveau === 'grave' ? 'grave' : undefined}>{insecables(a.texte)}</li>)}</ul>}
          {(!equipement || RANGE.has(m.modele ?? '')) && <Cote nom="Poids rangé dedans" valeur={i.contenu ?? 0} unite="kg" min={0} max={500} pas={1} surChange={(kg) => changerInstance(i.id, { contenu: kg || undefined })} />}
        </Section>
        {m.modele === 'bloc' && <FacadesBloc i={i} />}
        {(estMatelas(m) || matelas) && <Matelas i={i} />}
        {!equipement && <SoliditeInstance id={i.id} />}
        {!equipement && <RangementInstance id={i.id} />}
        {!equipement && <Paroi i={i} corriger={corriger} />}
        {!!m.ouvertures?.length && <Ouvertures i={instanceReelle(i, projet.vehicule)} />}
        {!dehors(m) && <DansUnTiroir i={i} equipement={equipement} />}
        {aerationDe(m) && <Air i={i} />}
        <Section titre="Dimensions" guide="dimensions">
          {['Largeur', 'Hauteur', 'Profondeur'].map((n, a) => <Cote key={n} nom={n} valeur={m.taille[a]} {...cotesPermises(limites, a)} surChange={(v) => taille(a, v)} />)}
          {mod?.params.filter((q) => q.volume).map((q) => <Cote key={q.cle} nom={q.nom} valeur={Math.round(m.params?.[q.cle] ?? q.defaut)} min={q.min} max={maxiOption(q, m.taille)} pas={q.pas} unite={q.unite ?? ''}
            surChange={(v) => option(q.cle, Math.round(v))} />)}
          <NoteContenance m={m} vendu={!!vendu} />
        </Section>
        {mod && options.length > 0 && !attache && <Section titre="Options">
          {mod.modeles && <Choix nom="Modèle" valeur={String(mod.modeles.indexOf(vendu!))} options={[...(vendu ? [] : [{ v: '-1', t: 'À mes cotes' }]), ...mod.modeles.map((v, k) => ({ v: String(k), t: v.nom }))]}
            surChange={(k) => { if (k !== '-1') remplacerEquipement(i, choisirModele(m, mod.modeles![Number(k)])) }} />}
          {options.map((q) => q.choix ? <Choix key={q.cle} nom={q.nom} valeur={String(m.params?.[q.cle] ?? q.defaut)} options={q.choix.map((t, k) => ({ v: String(q.min + k), t }))} note={noteOption(q, limitees)}
            surChange={(v) => option(q.cle, Number(v))} /> : <Cote key={q.cle} nom={q.nom} valeur={m.params?.[q.cle] ?? q.defaut} min={q.min} max={q.max} pas={q.pas} unite={q.unite ?? ''} note={noteOption(q, limitees)}
            surChange={(v) => option(q.cle, q.unite ? v : Math.round(v))} />)}
        </Section>}
        {mod && !equipement && <Section titre="Matériaux">
          {ROLES.map((r) => <Choix key={r.cle} nom={r.nom} valeur={m.materiaux![r.cle]} options={panneaux.map((x) => ({ v: x.id, t: x.nom }))}
            surChange={(id) => changerInstance(i.id, { meuble: reconstruire(m, { materiaux: { ...m.materiaux!, [r.cle]: id } }) })} />)}
        </Section>}
        {dehors(m) ? <PositionDehors i={i} position={position} passerSur={passerSur} /> : <Section titre="Position">
          <Cote nom="Décalage à gauche" valeur={i.pos[0]} surChange={(v) => position(0, v)} />
          <Cote nom="Hauteur de pose" valeur={i.pos[1]} min={0} surChange={(v) => position(1, v)} />
          <Cote nom="Vers l’avant" valeur={i.pos[2]} surChange={(v) => position(2, v)} />
          <Cote nom="Rotation" valeur={i.rotY} unite="°" pas={15} surChange={(v) => changerInstance(i.id, { rotY: ((v % 360) + 360) % 360 })} />
          <button onClick={() => tournerInstance(i.id)}><RotateCw />Tourner de 90°</button>
        </Section>}
        <div className="actions">
          <button className="principal" onClick={() => ouvrirAtelier(m, i.id)}><Hammer />Modifier les pièces dans l’atelier</button>
          {!equipement && <button onClick={() => useEtat.setState({ onglet: 'notice', selection: i.id })}><BookOpen />Voir sa notice de montage</button>}
          <div className="grille2"><button onClick={() => dupliquerInstance(i.id)}><Copy />Dupliquer</button>
          <button className="danger" onClick={() => supprimerInstance(i.id)}><Trash2 />Supprimer</button></div>
        </div>
      </div>
    </aside>
  )
}
