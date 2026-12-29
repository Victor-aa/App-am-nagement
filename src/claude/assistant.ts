// Commandes simples pour un assistant vocal local (Jarvis) : peu d'outils, des noms plutôt que des identifiants, des centimètres et des réponses courtes à lire à voix haute.
// Leur description est dans electron/outils-assistant.cjs.
import { achatsDe } from '../modele/achats'
import { annuler, atelierEnCours, changerInstance, dire, ouvrirProjet, poserMeuble, supprimerInstance, tailler, useEtat } from '../etat/etat'
import { instancesReelles } from '../modele/adaptation'
import { controler, largeurEntre } from '../modele/controles'
import { listeCourses } from '../modele/courses'
import { bilanEauGaz, texteJours, type NomReserve } from '../modele/eauGaz'
import { bilanElectrique, MOIS } from '../modele/electricite'
import { angleDe, dehors } from '../modele/exterieur'
import { construireMeuble, MODELES, modele, varianteDe, type ModeleMeuble, type Variante } from '../modele/meublesPrets'
import { bilanPoids } from '../modele/poids'
import { RELEVE } from '../modele/prix'
import type { Instance, Meuble, Projet, V3 } from '../modele/types'
import { aRegler, approximations, verifier, type Constat } from '../modele/verification'
import { calculerPlans, type Demande, type PlanMateriau } from '../optim/plan'
import type { ReponseClaude } from '../plateforme'

type Args = Record<string, unknown>
const get = useEtat.getState

const nombre = (n: number, d = 1) => n.toLocaleString('fr-FR', { maximumFractionDigits: d })
const cm = (mm: number) => nombre(mm / 10)
const euros = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} euros`
const taille = (t: V3) => `${cm(t[0])} de large, ${cm(t[1])} de haut, ${cm(t[2])} de profondeur (en cm)`
const lignes = (...l: (string | false | null | undefined)[]) => l.filter(Boolean).join('\n')

const chaine = (a: Args, cle: string) => {
  const v = a[cle]
  if (typeof v !== 'string' || !v.trim()) throw new Error(`« ${cle} » manque.`)
  return v.trim().slice(0, 80)
}
/** Un petit modèle écrit souvent un nombre entre guillemets, ou 0 pour « rien ». */
const cote = (a: Args, cle: string) => {
  const brut = a[cle]
  if (brut === undefined || brut === null || brut === '' || brut === 0) return undefined
  const v = typeof brut === 'string' ? Number(brut.replace(',', '.').replace(/\s*cm$/i, '')) : brut
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || v > 1000) throw new Error(`« ${cle} » doit être un nombre de centimètres, entre 0 et 1000.`)
  return v * 10
}
const choix = <T extends string>(a: Args, cle: string, permis: readonly T[]): T | undefined => {
  const v = a[cle]
  if (v === undefined || v === null || v === '') return undefined
  const x = permis.find((p) => p === simple(String(v)))
  if (!x) throw new Error(`« ${cle} » doit être : ${permis.join(', ')}.`)
  return x
}

/* Retrouver par le nom */

const simple = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const VIDES = new Set(['le', 'la', 'les', 'un', 'une', 'des', 'de', 'du', 'd', 'mon', 'ma', 'mes', 'a', 'au', 'aux', 'en', 'et', 'avec', 'pour', 'projet'])
/** Mots courants que les noms de l'application n'emploient pas. */
const SYNONYMES: Record<string, string> = { frigo: 'refrigerateur', frigidaire: 'refrigerateur', wc: 'toilette', gaziniere: 'plaque', velux: 'lanterneau', skydome: 'lanterneau', armoire: 'penderie', dressing: 'penderie', lampe: 'spot', lumiere: 'spot', auvent: 'store', amp: 'ah', ampere: 'ah', litre: 'l', watt: 'w' }
const mots = (t: string) => simple(t.replace(/(\d)[.,](\d)/g, '$1v$2')).replace(/(\d)([a-z]{1,2})\b/g, '$1 $2').split(' ').filter((m) => m && !VIDES.has(m)).map((m) => (m.length > 3 ? m.replace(/[sx]$/, '') : m)).map((m) => SYNONYMES[m] ?? m)
/** Part des mots demandés que l'on retrouve ; un mot entier vaut plus qu'un début de mot. */
function ressemblance(demande: string, nom: string) {
  if (simple(demande) === simple(nom)) return 2
  const d = mots(demande), n = mots(nom)
  if (!d.length) return 0
  return d.reduce((s, m) => s + (n.includes(m) ? 1 : m.length > 2 && n.some((x) => x.startsWith(m) || (x.length > 3 && m.startsWith(x))) ? 0.7 : 0), 0) / d.length
}
function classer<T>(demande: string, l: T[], nom: (x: T) => string, seuil: number) {
  return l.map((x) => ({ x, note: ressemblance(demande, nom(x)) })).filter((r) => r.note >= seuil).sort((a, b) => b.note - a.note)
}
const citer = (l: string[], max = 12) => l.slice(0, max).join(' ; ') + (l.length > max ? ` ; et ${l.length - max} autres` : '')
/** Un seul résultat, ou une question à poser à l'utilisateur : rien n'est choisi au hasard. */
function unique<T>(demande: string, l: T[], nom: (x: T) => string, quoi: string): T {
  const r = classer(demande, l, nom, 0.6)
  if (!r.length) {
    const proches = classer(demande, l, nom, 0.3).map((x) => x.x)
    throw new Error(`Aucun ${quoi} ne correspond à « ${demande} ». ${l.length ? `${proches.length ? 'Les plus proches' : 'Il y a'} : ${citer((proches.length ? proches : l).map(nom))}.` : 'La liste est vide.'}`)
  }
  const premiers = r.filter((x) => x.note === r[0].note)
  if (premiers.length > 1) throw new Error(`Plusieurs réponses possibles pour « ${demande} » : ${citer(premiers.map((x) => nom(x.x)))}. Demande à l’utilisateur lequel.`)
  return r[0].x
}

/** Nom du meuble, avec le modèle vendu s'il en suit un : « Batterie auxiliaire 100 Ah ». */
function nomComplet(m: Meuble) {
  const mod = modele(m.modele), v = mod && m.nom === mod.nom && varianteDe(mod, m)
  return v ? nomVendu(mod, v) : m.nom
}
const nomVendu = (mod: ModeleMeuble, v: Variante) => (v.nom.includes(mod.nom) ? v.nom : `${mod.nom} ${v.nom}`)
/** Nom de chaque meuble posé, numéroté quand plusieurs portent le même. */
function noms(p: Projet) {
  const vus = new Map<string, number>(), complets = p.instances.map((i) => nomComplet(i.meuble))
  const total = (n: string) => complets.filter((x) => x === n).length
  return new Map(p.instances.map((i, x) => {
    const n = complets[x], k = (vus.get(n) ?? 0) + 1
    vus.set(n, k)
    return [i.id, total(n) > 1 ? `${n} n° ${k}` : n]
  }))
}
function ou(i: Instance, p: Projet) {
  const { largeur, longueur } = p.vehicule.chargement
  const travers = i.pos[0] > largeur / 12 ? 'à gauche' : i.pos[0] < -largeur / 12 ? 'à droite' : 'au milieu'
  const long = i.pos[2] > longueur / 6 ? 'vers l’avant' : i.pos[2] < -longueur / 6 ? 'vers l’arrière' : 'à mi-longueur'
  return `${travers}, ${long}${i.meuble.toit ? ', sur le toit' : ''}`
}

function exigerProjet() {
  const { projetId, projet, projets } = get()
  if (!projetId) throw new Error(`Aucun projet n’est ouvert. Projets : ${projets.map((p) => p.projet.nom).join(' ; ') || 'aucun'}. Demande à l’utilisateur lequel ouvrir.`)
  return projet
}
/** Un meuble ouvert dans l'atelier serait écrasé, ou écraserait le changement. */
function exigerLibre() {
  const p = exigerProjet()
  if (atelierEnCours(get())) throw new Error('L’utilisateur a un meuble en cours dans l’atelier. Demande-lui de le valider d’abord.')
  if (get().atelier) useEtat.setState({ atelier: null, onglet: 'amenagement' })
  return p
}
function poseDe(a: Args) {
  const p = exigerLibre(), n = noms(p)
  return unique(chaine(a, 'meuble'), p.instances, (i) => n.get(i.id)!, 'meuble posé')
}

/* Réponses */

const phrase = (c: Constat) => `${c.niveau === 'grave' ? 'Grave : ' : ''}${c.texte}${c.aide ? ` ${c.aide}` : ''}`
const MAX = 6
const premiers = (l: string[]) => (l.length > MAX ? [...l.slice(0, MAX), `Et ${l.length - MAX} autres points, à voir dans l’application.`] : l)
/** Problèmes de place du meuble que l'on vient de toucher. */
function soucis(id: string) {
  const { projet } = get()
  // Un chevauchement est mis au compte du premier de la liste : ce meuble passe donc devant.
  const poses = instancesReelles(projet)
  const l = controler([...poses.filter((i) => i.id === id), ...poses.filter((i) => i.id !== id)], projet.vehicule).filter((x) => x.instance === id).map((x) => x.texte)
  return l.length ? `Problème de place : ce meuble ${l.join(' ; ')}. Dis-le à l’utilisateur.` : 'Il tient à cette place.'
}

/** Même calcul que l'onglet des découpes, dans un fil séparé pour ne pas figer la fenêtre. */
function plans(d: Demande): Promise<PlanMateriau[]> {
  if (!d.lignes.length) return Promise.resolve([])
  if (typeof Worker === 'undefined') return Promise.resolve(calculerPlans(d))
  return new Promise((ok, ko) => {
    const w = new Worker(new URL('../optim/travailleur.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<PlanMateriau[]>) => { ok(e.data); w.terminate() }
    w.onerror = () => { ko(new Error('Le calcul des découpes a échoué.')); w.terminate() }
    w.postMessage(d)
  })
}

const RESERVES: Record<NomReserve, [string, string]> = { propre: ['Eau propre', 'litres'], usee: ['Eaux usées', 'litres'], gaz: ['Gaz', 'grammes'] }
const SUJETS: Record<string, (p: Projet) => string | Promise<string>> = {
  electricite(p) {
    const b = bilanElectrique(p)
    if (!b.lignes.length) return 'Aucun appareil électrique n’est placé dans le van.'
    const gros = [...b.lignes].sort((x, y) => y.wh - x.wh).slice(0, 3).map((l) => `${l.nom} ${nombre(l.wh, 0)} Wh`)
    return lignes(
      b.batterie.nombre ? `Sans recharge, la batterie de ${nombre(b.batterie.ah, 0)} Ah tient : ${texteJours(b.sansRecharge)}.` : 'Aucune batterie n’est placée.',
      b.batterie.nombre > 0 && (b.panneaux > 0 || b.route > 0) && `Avec la recharge prévue en ${MOIS[(p.electricite?.mois ?? 7) - 1]} : ${b.avecRecharge === Infinity ? 'elle ne se vide pas' : texteJours(b.avecRecharge)}.`,
      `Consommation : ${nombre(b.conso, 0)} Wh par jour. Les plus gros : ${gros.join(', ')}.`,
      `Panneaux placés : ${nombre(b.panneaux, 0)} W, conseillés : ${nombre(b.conseilPanneaux, 0)} W. Batterie conseillée : ${nombre(b.conseilBatterie, 0)} Ah.`,
      ...premiers(b.alertes.map((x) => x.texte)), 'Ces chiffres sont des estimations.',
    )
  },
  eau_gaz(p) {
    const b = bilanEauGaz(p)
    if (b.vide) return 'Rien dans le van ne concerne l’eau ni le gaz.'
    return lignes(
      `Pour ${b.personnes} personne${b.personnes > 1 ? 's' : ''} :`,
      ...(Object.keys(RESERVES) as NomReserve[]).map((k) => {
        const r = b.reserves[k], [nom, unite] = RESERVES[k]
        return r.nombre ? `${nom} : ${nombre(r.quantite, 0)} ${unite}, autonomie : ${texteJours(r.jours)}.` : r.parJour > 0 && `${nom} : aucune réserve placée.`
      }),
      ...premiers(b.alertes.map((x) => x.texte)), 'Ces chiffres sont des estimations.',
    )
  },
  poids(p) {
    const b = bilanPoids(p), cotes = Math.abs(Math.round(b.ecart))
    return lignes(
      `Poids ajouté au van, conducteur compris : ${nombre(b.ajoute, 0)} kg.`,
      b.limite === null || b.reste === null ? 'La charge maximale n’est pas connue : il manque les chiffres de la carte grise.' : `Charge maximale : ${nombre(b.limite, 0)} kg. ${b.reste >= 0 ? `Il reste ${nombre(b.reste, 0)} kg.` : `Elle est dépassée de ${nombre(-b.reste, 0)} kg.`}`,
      cotes >= 5 && `Le côté ${b.ecart > 0 ? 'gauche' : 'droit'} porte ${cotes} kg de plus.`,
      ...premiers(b.alertes.map((x) => x.texte)),
      (b.masses.ptacEstime || b.masses.videEstime) && 'La charge maximale est une estimation.',
    )
  },
  solidite(p) {
    const l = verifier(p).filter((c) => c.theme === 'solidite')
    return lignes(l.length ? `${l.length} point${l.length > 1 ? 's' : ''} sur la solidité :` : 'Aucune planche trop faible n’a été trouvée.', ...premiers(l.map(phrase)),
      'C’est une estimation : vis, colles, pieds et fixations au van ne sont pas vérifiés.')
  },
  problemes(p) {
    const l = aRegler(p)
    return lignes(l.length ? `${l.length} point${l.length > 1 ? 's' : ''} à régler :` : 'Rien à régler dans ce qui est vérifié.', ...premiers(l.map(phrase)), ...approximations(p).map((x) => x.texte))
  },
  async courses(p) {
    const { lignes: pieces, achats } = achatsDe(p)
    const c = listeCourses(await plans({ lignes: pieces, materiaux: p.materiaux, reglages: p.reglages, dureeMs: 2500 }), achats, p.materiaux, p.prix)
    if (!c.rayons.length) return 'La liste de courses est vide.'
    return lignes(
      `Total estimé : ${euros(c.total)}.${c.sansPrix ? ` ${c.sansPrix} article${c.sansPrix > 1 ? 's' : ''} sans prix, non compté${c.sansPrix > 1 ? 's' : ''}.` : ''}`,
      ...c.rayons.map((r) => `${r.nom}${r.total ? `, ${euros(r.total)}` : ''} : ${r.lignes.map((l) => `${l.nom} (${l.quantite})`).join(', ')}.`),
      c.indicatifs > 0 && `Prix indicatifs relevés en ${RELEVE}.`,
    )
  },
}
export const SUJETS_CONNUS = Object.keys(SUJETS)

/* Bibliothèque */

type Offre = { nom: string; mod: ModeleMeuble; vendu?: Variante } | { nom: string; perso: Meuble }
const offres = (): Offre[] => [
  ...get().meublesPerso.map((perso) => ({ nom: perso.nom, perso })),
  ...MODELES.flatMap((mod): Offre[] => [{ nom: mod.nom, mod }, ...(mod.modeles ?? []).map((vendu) => ({ nom: nomVendu(mod, vendu), mod, vendu }))]),
]
const tailleOffre = (o: Offre) => ('perso' in o ? o.perso.taille : (o.vendu?.taille ?? o.mod.taille))

/** Place un meuble contre la paroi demandée, au premier endroit libre. */
function versCote(i: Instance, vers: 'gauche' | 'droite'): Partial<Instance> | null {
  const { projet } = get(), v = projet.vehicule, s = vers === 'gauche' ? 1 : -1
  if (i.meuble.toit) return null
  // Sur un flanc, l'application colle d'elle-même l'équipement à la carrosserie du côté choisi.
  if (i.meuble.flanc) return { rotY: angleDe(vers), pos: [0, i.pos[1], i.pos[2]] }
  const [L, H, P] = i.meuble.taille, y = i.pos[1], rotY = s > 0 ? 270 : 90
  const autres = instancesReelles({ ...projet, instances: projet.instances.filter((x) => x.id !== i.id) })
  const paroi = largeurEntre(v, y, Math.min(y + H, v.chargement.hauteur)) / 2
  const murs = v.passagesRoue && y < v.passagesRoue.hauteur ? [paroi, Math.min(paroi, v.chargement.largeur / 2 - v.passagesRoue.largeur)] : [paroi]
  const fin = (v.chargement.longueur - L) / 2
  // Au plus près de sa place actuelle.
  const zs = Array.from({ length: Math.max(0, Math.floor((2 * fin) / 50) + 1) }, (_, k) => -fin + k * 50).concat(Math.abs(i.pos[2]) <= fin ? i.pos[2] : []).sort((a, b) => Math.abs(a - i.pos[2]) - Math.abs(b - i.pos[2]))
  for (const mur of murs) for (const z of zs) {
    const pos: V3 = [Math.round(s * (mur - P / 2) * 10) / 10, y, Math.round(z)]
    const n = { ...i, pos, rotY }
    if (!controler([n, ...autres], v).some((x) => x.instance === i.id)) return { pos, rotY }
  }
  return null
}
/** Regroupe avec l'étape précédente : une seule annulation défait tout. */
const memeEtape = (f: () => void) => {
  const avant = get().passe.length
  f()
  if (get().passe.length > avant) useEtat.setState((e) => ({ passe: e.passe.slice(0, -1) }))
}
const COTES = ['gauche', 'droite'] as const
const dimensions = (a: Args, t: V3): V3 | null => {
  const l = [cote(a, 'largeur_cm'), cote(a, 'hauteur_cm'), cote(a, 'profondeur_cm')]
  return l.some((x) => x !== undefined) ? (l.map((x, k) => x ?? t[k]) as V3) : null
}
const ecart = (voulue: V3 | null, t: V3) => voulue?.some((x, k) => Math.abs(x - t[k]) > 0.5) && `La taille demandée n’est pas possible pour ce meuble : elle est de ${taille(t)}.`

export const ASSISTANT: Record<string, (a: Args) => ReponseClaude | Promise<ReponseClaude>> = {
  van_resume() {
    const { projet: p, projetId, projets } = get()
    const autres = projets.filter((x) => x.id !== projetId).map((x) => x.projet.nom)
    if (!projetId) return { texte: `Aucun projet n’est ouvert. Projets : ${autres.join(' ; ') || 'aucun'}.` }
    const v = p.vehicule, c = v.chargement, n = noms(p), points = aRegler(p).length
    return { texte: lignes(
      `Projet ouvert : ${p.nom}. Véhicule : ${`${v.marque} ${v.modele} ${v.variante}`.trim()}.`,
      `Place à l’intérieur, en cm : ${cm(c.longueur)} de long, ${cm(c.largeur)} de large, ${cm(c.hauteur)} de haut.`,
      p.instances.length ? 'Meubles et équipements posés :' : 'Aucun meuble n’est posé.',
      ...p.instances.map((i) => `- ${n.get(i.id)}, ${ou(i, p)}`),
      points ? `${points} point${points > 1 ? 's' : ''} à régler (van_question, sujet problemes).` : 'Rien à régler dans ce qui est vérifié.',
      autres.length > 0 && `Autres projets : ${autres.join(' ; ')}.`,
    ) }
  },

  async van_ouvrir_projet(a) {
    const { projets, projetId, projet } = get()
    const nom = (x: (typeof projets)[number]) => (x.id === projetId ? projet.nom : x.projet.nom)
    const p = unique(chaine(a, 'nom'), projets, nom, 'projet')
    if (p.id === projetId) return { texte: `« ${projet.nom} » est déjà ouvert.` }
    if (atelierEnCours(get())) throw new Error('L’utilisateur a un meuble en cours dans l’atelier. Demande-lui de le valider avant de changer de projet.')
    await ouvrirProjet(p.id)
    dire(`Ton assistant a ouvert « ${p.projet.nom} ».`)
    return { texte: `« ${p.projet.nom} » est ouvert.` }
  },

  async van_question(a) {
    const sujet = choix(a, 'sujet', SUJETS_CONNUS.map((s) => simple(s)))
    const f = SUJETS_CONNUS.find((s) => simple(s) === sujet)
    if (!f) throw new Error(`« sujet » doit être : ${SUJETS_CONNUS.join(', ')}.`)
    return { texte: await SUJETS[f](exigerProjet()) }
  },

  van_chercher(a) {
    const demande = chaine(a, 'mots')
    const tous = classer(demande, offres(), (o) => o.nom, 0.5)
    // Tous les mots trouvés quelque part : le reste ne ferait que brouiller la réponse.
    const bons = tous.filter((x) => tous[0].note < 1 || x.note >= 1), r = bons.slice(0, 10)
    if (!r.length) return { texte: `Rien dans la bibliothèque pour « ${demande} ». Meubles et équipements : ${[...new Set(MODELES.map((m) => m.nom))].join(' ; ')}.` }
    return { texte: lignes('Trouvé dans la bibliothèque (nom, puis taille) :', ...r.map(({ x }) => `- ${x.nom} : ${taille(tailleOffre(x))}`), bons.length > r.length && `Et ${bons.length - r.length} autres : précise la recherche.`) }
  },

  van_ajouter(a) {
    const p = exigerLibre()
    const o = unique(chaine(a, 'meuble'), offres(), (x) => x.nom, 'meuble de la bibliothèque')
    const vers = choix(a, 'cote', COTES)
    let m = 'perso' in o ? o.perso : construireMeuble(o.mod, p.materiaux, { taille: o.vendu?.taille, params: o.vendu?.params })
    const voulue = dimensions(a, m.taille)
    if (voulue) m = tailler(m, voulue)
    const id = poserMeuble(m)
    const pose = () => get().projet.instances.find((i) => i.id === id)!
    let note = ''
    if (vers && m.toit) note = 'Il se pose sur le toit, pas d’un côté.'
    else if (vers && (vers === 'gauche' ? pose().pos[0] <= 0 : pose().pos[0] >= 0)) {
      const place = versCote(pose(), vers)
      if (place) memeEtape(() => changerInstance(id, place))
      else note = `Pas de place libre trouvée à ${vers} : il a été posé ailleurs.`
    }
    const n = noms(get().projet).get(id)!
    dire(`Ton assistant a ajouté « ${n} ». Ctrl+Z pour annuler.`)
    return { texte: lignes(`« ${n} » est ajouté ${ou(pose(), get().projet)} : ${taille(pose().meuble.taille)}.`, note, ecart(voulue, pose().meuble.taille), soucis(id)) }
  },

  van_modifier(a) {
    const i = poseDe(a)
    const voulue = dimensions(a, i.meuble.taille)
    const nouveau = a.nouveau_nom === undefined || a.nouveau_nom === '' ? undefined : chaine(a, 'nouveau_nom')
    if (!voulue && !nouveau) throw new Error('Rien à changer : donne une largeur, une hauteur, une profondeur ou un nouveau nom.')
    let m = voulue ? tailler(i.meuble, voulue) : i.meuble
    if (nouveau) m = { ...m, nom: nouveau }
    const c: Partial<Instance> = { meuble: m }
    if (!dehors(m)) {
      // Le dos reste où il était, contre sa paroi.
      const r = (i.rotY * Math.PI) / 180, d = (m.taille[2] - i.meuble.taille[2]) / 2
      c.pos = [Math.round((i.pos[0] + Math.sin(r) * d) * 10) / 10, i.pos[1], Math.round((i.pos[2] + Math.cos(r) * d) * 10) / 10]
    }
    changerInstance(i.id, c)
    dire(`Ton assistant a modifié « ${m.nom} ». Ctrl+Z pour annuler.`)
    return { texte: lignes(`« ${m.nom} » fait maintenant ${taille(m.taille)}.`, ecart(voulue, m.taille), soucis(i.id)) }
  },

  van_deplacer(a) {
    const i = poseDe(a), p = get().projet
    const sens = choix(a, 'direction', ['gauche', 'droite', 'avant', 'arriere', 'haut', 'bas'] as const)
    if (!sens) throw new Error('« direction » manque : gauche, droite, avant, arriere, haut ou bas.')
    const d = cote(a, 'distance_cm')
    let c: Partial<Instance> | null
    if (d !== undefined) {
      const [axe, s] = { gauche: [0, 1], droite: [0, -1], avant: [2, 1], arriere: [2, -1], haut: [1, 1], bas: [1, -1] }[sens]
      const pos: V3 = [...i.pos]
      pos[axe] = axe === 1 ? Math.max(0, pos[1] + s * d) : pos[axe] + s * d
      c = { pos }
    } else {
      if (sens !== 'gauche' && sens !== 'droite') throw new Error('Donne « distance_cm » pour cette direction.')
      c = versCote(i, sens)
      if (!c) throw new Error(`Pas de place libre à ${sens} pour « ${noms(p).get(i.id)} ». Rien n’a bougé.`)
    }
    changerInstance(i.id, c)
    const n = get().projet.instances.find((x) => x.id === i.id)!, nom = noms(get().projet).get(i.id)
    if (n.pos.every((x, k) => Math.abs(x - i.pos[k]) < 0.5) && n.rotY === i.rotY) return { texte: `« ${nom} » n’a pas bougé : il est déjà au bout.` }
    dire(`Ton assistant a déplacé « ${nom} ». Ctrl+Z pour annuler.`)
    return { texte: lignes(`« ${nom} » est maintenant ${ou(n, get().projet)}.`, soucis(i.id)) }
  },

  van_retirer(a) {
    const i = poseDe(a), nom = noms(get().projet).get(i.id)
    supprimerInstance(i.id)
    dire(`Ton assistant a retiré « ${nom} ». Ctrl+Z pour le remettre.`)
    return { texte: `« ${nom} » est retiré du van. van_annuler le remet.` }
  },

  van_annuler() {
    exigerLibre()
    if (!get().passe.length) return { texte: 'Il n’y a rien à annuler.' }
    annuler()
    dire('Ton assistant a annulé le dernier changement.')
    return { texte: 'Le dernier changement du projet est annulé.' }
  },
}
