// Exécute dans l'application les demandes de Claude. La description des outils est dans electron/outils.cjs.
import { atelierEnCours, choisirModele, changerInstance, changerMateriaux, detacher, dire, ouvrirProjet, poserMeuble, supprimerInstance, tailler, reconstruire, useEtat } from '../etat/etat'
import { instancesReelles } from '../modele/adaptation'
import { controler } from '../modele/controles'
import { poidsMeuble } from '../modele/debit'
import { recadrer } from '../modele/etirer'
import { toutMesure } from '../modele/mesures'
import { bilanEauGaz } from '../modele/eauGaz'
import { bilanElectrique } from '../modele/electricite'
import { bilanPoids } from '../modele/poids'
import { constatsMeuble, soliditeMeuble } from '../modele/solidite'
import { controlerOuvertures, toutOuvert } from '../modele/ouvertures'
import { construireMeuble, MODELES, modele, type ModeleMeuble } from '../modele/meublesPrets'
import { approximations, verifier } from '../modele/verification'
import type { ChoixMateriaux, Instance, Materiau, Meuble, Quincaillerie, V3 } from '../modele/types'
import { nouvelId } from '../modele/types'
import { ecrireJson, type ReponseClaude } from '../plateforme'
import { photo, type VueImage } from '../scene/pieces3d'
import { ASSISTANT } from './assistant'
import { anomalies, decrireOuvertures, estV3, lireOuvertures, lirePieces, suivreOuvertures } from './pieces'

type Args = Record<string, unknown>
const get = useEtat.getState
const AXES = ['x', 'y', 'z']

const chaine = (a: Args, cle: string) => {
  const v = a[cle]
  if (typeof v !== 'string' || !v.trim()) throw new Error(`« ${cle} » manque.`)
  return v.trim().slice(0, 80)
}
const triplet = (a: Args, cle: string): V3 | undefined => {
  if (a[cle] === undefined) return undefined
  if (!estV3(a[cle])) throw new Error(`« ${cle} » doit contenir trois nombres en mm.`)
  return a[cle]
}
const json = (v: unknown) => JSON.stringify(v, null, 1)

function lireQuincaillerie(v: unknown): Quincaillerie[] {
  if (!Array.isArray(v)) throw new Error('« quincaillerie » doit être une liste.')
  return v.map((q: Quincaillerie) => {
    if (typeof q?.nom !== 'string' || !Number.isFinite(q.quantite) || q.quantite <= 0) throw new Error('Chaque article de quincaillerie demande un nom et une quantité positive.')
    return { nom: q.nom.slice(0, 80), quantite: Math.ceil(q.quantite) }
  })
}
function lireChoix(v: unknown): Partial<ChoixMateriaux> {
  const panneaux = get().projet.materiaux.filter((m) => m.genre === 'panneau').map((m) => m.id)
  const res: Partial<ChoixMateriaux> = {}
  for (const role of ['structure', 'facade', 'fond'] as const) {
    const id = (v as Partial<ChoixMateriaux> | undefined)?.[role]
    if (id === undefined) continue
    if (!panneaux.includes(id)) throw new Error(`Panneau « ${id} » inconnu ; choix : ${panneaux.join(', ')}`)
    res[role] = id
  }
  return res
}
function lireOptions(v: unknown, mod: ModeleMeuble): Record<string, number> {
  const o = (v ?? {}) as Record<string, number>
  for (const [k, x] of Object.entries(o))
    if (k === 'modele' && mod.modeles) { if (!mod.modeles[x]) throw new Error(`Modèle vendu inconnu ; choix : ${mod.modeles.map((v, n) => `${n} : ${v.nom}`).join(', ')}`) }
    else if (!mod.params.some((p) => p.cle === k) || !Number.isFinite(x)) throw new Error(`Option « ${k} » refusée ; choix : ${mod.params.map((p) => p.cle).join(', ') || 'aucune'}`)
  if (!mod.modeles || o.modele === undefined) return o
  const { modele: n, ...reste } = o
  return { ...mod.modeles[n].params, ...reste }
}
/** Modèle vendu choisi par son numéro dans les options. */
const vendu = (v: unknown, mod: ModeleMeuble | undefined) => mod?.modeles?.[(v as Record<string, number> | undefined)?.modele ?? -1]

const exigerProjet = () => {
  if (!get().projetId) throw new Error('Aucun projet n’est ouvert : demande à l’utilisateur lequel ouvrir (voir_amenagement les liste), puis appelle ouvrir_projet. Sans projet, tu peux créer dans la bibliothèque.')
}

type Trouve = { ou: 'vehicule'; instance: Instance; meuble: Meuble } | { ou: 'bibliotheque'; meuble: Meuble }
function trouver(id: string): Trouve {
  const instance = get().projet.instances.find((i) => i.id === id)
  if (instance) return { ou: 'vehicule', instance, meuble: instance.meuble }
  const meuble = get().meublesPerso.find((m) => m.id === id)
  if (meuble) return { ou: 'bibliotheque', meuble }
  throw new Error(`Aucun meuble « ${id} » : appelle voir_amenagement pour les identifiants à jour.`)
}

const materiauxDe = (m: Meuble) => {
  const { materiaux } = get().projet
  return [...materiaux, ...(m.materiauxInclus ?? []).filter((x) => !materiaux.some((y) => y.id === x.id))]
}
const image = (m: Meuble, vue: VueImage = 'avant', ouvert = false) => photo([{ id: '?', meuble: m, pos: [0, 0, 0], rotY: 0, ouvert: ouvert ? toutOuvert(m) : undefined }], materiauxDe(m), vue)
const lireVue = (v: unknown): VueImage => (v === 'arriere' || v === 'dessus' ? v : 'avant')

function alertes() {
  const { vehicule } = get().projet
  const instances = instancesReelles(get().projet)
  return [...controler(instances, vehicule), ...controlerOuvertures(instances, vehicule)].map((a) => ({ id: a.instance, probleme: `« ${instances.find((i) => i.id === a.instance)!.meuble.nom} » ${a.texte}` }))
}

function poidsPourClaude() {
  const b = bilanPoids(get().projet), kg = (n: number | null) => (n === null ? 'inconnu' : Math.round(n))
  return {
    ajoute_kg: kg(b.ajoute), charge_utile_kg: kg(b.limite), reste_kg: kg(b.reste), detail_kg: Object.fromEntries(b.parGenre.map((g) => [g.genre, Math.round(g.kg)])),
    ...(b.essieux && { essieu_avant_kg: kg(b.essieux.avant), essieu_arriere_kg: kg(b.essieux.arriere) }), ecart_gauche_moins_droite_kg: kg(b.ecart),
    charge_utile_estimee: b.masses.ptacEstime || b.masses.videEstime, alertes: b.alertes.map((a) => a.texte),
  }
}

function electricitePourClaude() {
  const b = bilanElectrique(get().projet), jours = (n: number) => (Number.isFinite(n) ? Math.round(n * 10) / 10 : 'sans limite')
  return {
    consommation_wh_par_jour: Math.round(b.conso), detail_wh: Object.fromEntries(b.lignes.map((l) => [l.nom, Math.round(l.wh)])), batterie_ah: b.batterie.ah, panneaux_w: b.panneaux,
    jours_sans_recharge: jours(b.sansRecharge), jours_avec_soleil_et_route: jours(b.avecRecharge), panneaux_conseilles_w: b.conseilPanneaux, batterie_conseillee_ah: b.conseilBatterie,
    note: 'Consommations et soleil estimés, modifiables par l’utilisateur.', alertes: b.alertes.map((a) => a.texte),
  }
}

/** Planches et lattes trop faibles. */
const solidite = (m: Meuble) => { const l = materiauxDe(m); return constatsMeuble(m, l, soliditeMeuble(m, l)).map((c) => `${c.texte} ${c.aide ?? ''}`.trim()) }

function verificationPourClaude() {
  const p = get().projet
  return {
    // La place, le poids et l'électricité ont déjà leur rubrique.
    points: verifier(p).filter((c) => c.theme !== 'poids' && c.theme !== 'electricite' && !c.cle.startsWith('place|')).map((c) => ({ niveau: c.niveau, texte: c.texte, conseil: c.aide, repere: c.estime, id_vehicule: c.instance, mis_de_cote: p.vus?.includes(c.cle) || undefined })),
    estimations: approximations(p).map((a) => a.texte),
  }
}

function eauGazPourClaude() {
  const b = bilanEauGaz(get().projet), arrondi = (n: number) => Math.round(n * 10) / 10
  const reserve = (k: keyof typeof b.reserves) => { const r = b.reserves[k]; return { contenance: r.quantite, par_jour: arrondi(r.parJour), jours: !r.nombre ? 'aucune réserve placée' : Number.isFinite(r.jours) ? arrondi(r.jours) : 'ne se vide pas', contenance_conseillee: r.conseil } }
  return {
    personnes: b.personnes, eau_propre_litres: reserve('propre'), eaux_usees_litres: reserve('usee'), gaz_grammes: reserve('gaz'),
    note: 'Consommations estimées, modifiables par l’utilisateur.', alertes: b.alertes.map((a) => a.texte),
  }
}

async function ecrireBibliotheque(liste: Meuble[]) {
  await ecrireJson('meubles.json', liste)
  useEtat.setState({ meublesPerso: liste })
}
const pourBibliotheque = (m: Meuble): Meuble => {
  const utilises = new Set(m.pieces.map((p) => p.materiau))
  return { ...m, categorie: 'Mes meubles', materiauxInclus: materiauxDe(m).filter((x) => utilises.has(x.id)) }
}

/** Pose un meuble en une seule étape d'annulation. */
function poser(m: Meuble, a: Args) {
  const c = placement(a)
  const id = poserMeuble(m)
  if (Object.keys(c).length) {
    changerInstance(id, c)
    useEtat.setState((e) => ({ passe: e.passe.slice(0, -1) }))
  }
  return id
}
function placement(a: Args): Partial<Instance> {
  const pos = triplet(a, 'position')
  if (pos && pos[1] < 0) throw new Error('« position » : la hauteur y ne peut pas être sous le plancher.')
  const r = a.rotation
  if (r !== undefined && !Number.isFinite(r)) throw new Error('« rotation » doit être un nombre de degrés.')
  return { ...(pos && { pos }), ...(r !== undefined && { rotY: (((r as number) % 360) + 360) % 360 }) }
}

/** Un meuble en cours de modification dans l'atelier écraserait le travail de Claude, ou l'inverse. */
function libererAtelier(t: Trouve) {
  const { atelier, onglet } = get()
  if (!atelier || (t.ou === 'vehicule' ? atelier.instance !== t.instance.id : atelier.instance !== null || atelier.meuble.id !== t.meuble.id)) return
  if (atelierEnCours(get())) throw new Error('L’utilisateur est en train de modifier ce meuble dans l’atelier. Demande-lui de valider ou d’enregistrer d’abord.')
  useEtat.setState({ atelier: null, onglet: onglet === 'atelier' ? 'amenagement' : onglet })
}

async function ranger(m: Meuble, a: Args, controles: string[]): Promise<ReponseClaude> {
  const destination = a.destination ?? (a.position !== undefined || a.rotation !== undefined ? 'vehicule' : 'bibliotheque')
  if (!['bibliotheque', 'vehicule', 'les_deux'].includes(destination as string)) throw new Error('« destination » doit être bibliotheque, vehicule ou les_deux.')
  if (destination !== 'bibliotheque') exigerProjet()
  placement(a)
  const r: Record<string, unknown> = { nom: m.nom, taille: m.taille, poids_kg: Math.round(poidsMeuble(m, materiauxDe(m)) * 10) / 10 }
  if (destination !== 'vehicule') {
    await ecrireBibliotheque([...get().meublesPerso, pourBibliotheque(m)])
    r.id_bibliotheque = m.id
  }
  if (destination !== 'bibliotheque') {
    const id = poser(m, a)
    const i = get().projet.instances.find((x) => x.id === id)!
    Object.assign(r, { id_vehicule: id, position: i.pos, rotation: i.rotY, problemes_de_placement: alertes() })
  }
  dire(`Claude a créé « ${m.nom} »${destination === 'bibliotheque' ? ' dans ta bibliothèque' : destination === 'vehicule' ? ' dans ton véhicule' : ' dans ton véhicule et ta bibliothèque'}.`)
  return { texte: json({ ...r, anomalies: controles, solidite_estimee: solidite(m) }), image: image(m) }
}

const EXECUTER: Record<string, (a: Args) => ReponseClaude | Promise<ReponseClaude>> = {
  ...ASSISTANT,

  voir_amenagement() {
    const { projet, projetId, projets, meublesPerso } = get()
    const v = projet.vehicule, c = v.chargement
    return { texte: json({
      projet_ouvert: projetId && { id: projetId, nom: projet.nom },
      ...(!projetId && { note: 'L’application est sur son écran d’accueil : aucun projet n’est ouvert.' }),
      projets: projets.map((p) => ({ id: p.id, nom: p.id === projetId ? projet.nom : p.projet.nom, vehicule: `${p.projet.vehicule.marque} ${p.projet.vehicule.modele}`.trim(), meubles: p.projet.instances.length, modifie_le: new Date(p.modifie).toISOString() })),
      vehicule: projetId && {
        nom: `${v.marque} ${v.modele} ${v.variante}`.trim(), longueur_utile: c.longueur, largeur_utile: c.largeur, hauteur_utile: c.hauteur,
        limites: { x: [-c.largeur / 2, c.largeur / 2], y: [0, c.hauteur], z: [-c.longueur / 2, c.longueur / 2] },
        largeur_selon_hauteur: c.profil, passages_de_roue: v.passagesRoue && { ...v.passagesRoue, note: 'un de chaque côté, contre la paroi, centré sur z' },
        cotes_estimees: v.cotes_estimees,
        ...(v.banquette && { banquette_arriere: v.banquette.relevee ? 'relevée : seul le coffre est à aménager' : 'rabattue' }),
        isolation_et_habillage: v.habille ? { choix: v.habille.choix, note: 'épaisseurs déjà déduites des cotes ci-dessus' } : 'aucun choisi',
        mesure_par_l_utilisateur: v.releve ? { complet: toutMesure(v), mesures: v.releve.valeurs, habillage_deduit: v.releve.habillage } : false,
      },
      meubles_poses: projet.instances.map((i) => ({ id: i.id, nom: i.meuble.nom, taille: i.meuble.taille, position: i.pos, rotation: i.rotY, modele: i.meuble.modele })),
      problemes_de_placement: alertes(),
      verification: projetId && verificationPourClaude(),
      poids_et_equilibre: projetId && poidsPourClaude(),
      electricite: projetId && electricitePourClaude(),
      eau_et_gaz: projetId && eauGazPourClaude(),
      bibliotheque: meublesPerso.map((m) => ({ id: m.id, nom: m.nom, taille: m.taille })),
      materiaux: projet.materiaux.map((m) => ({ id: m.id, nom: m.nom, genre: m.genre, epaisseur: m.epaisseur, ...(m.genre === 'barre' && { largeur: m.largeur }), format: m.genre === 'barre' ? [m.longueur] : [m.longueur, m.largeur] })),
    }) }
  },

  async ouvrir_projet(a) {
    const id = chaine(a, 'id')
    const { projets, projetId } = get()
    const p = projets.find((x) => x.id === id)
    if (!p) throw new Error(`Aucun projet « ${id} » : appelle voir_amenagement pour la liste.`)
    if (id !== projetId) {
      if (atelierEnCours(get())) throw new Error('L’utilisateur a un meuble en cours dans l’atelier. Demande-lui de le valider ou de l’enregistrer avant de changer de projet.')
      await ouvrirProjet(id)
      dire(`Claude a ouvert « ${p.projet.nom} ».`)
    }
    return { texte: json({ projet_ouvert: { id, nom: get().projet.nom } }) }
  },

  lister_modeles: () => ({ texte: json(MODELES.map((m) => ({
    id: m.id, nom: m.nom, description: m.description, taille: m.taille, min: m.min, max: m.max,
    options: m.params.map((p) => ({ cle: p.cle, nom: p.nom, min: p.min, max: p.max, defaut: p.defaut, unite: p.unite, choix: p.choix?.map((t, k) => `${p.min + k} : ${t}`) })),
    ...(m.modeles && { modeles_vendus: { usage: 'options.modele = numéro : donne la vraie taille, le poids et la contenance', choix: m.modeles.map((v, k) => `${k} : ${v.nom}, ${v.taille.join(' × ')} mm, ${v.params.poids} kg`) } }),
  }))) }),

  lire_meuble(a) {
    const id = chaine(a, 'id')
    const mod = modele(id)
    const m = mod ? construireMeuble(mod, get().projet.materiaux) : trouver(id).meuble
    return {
      texte: json({
        nom: m.nom, taille: m.taille, modele: m.modele, options: m.params, materiaux: m.materiaux, quincaillerie: m.quincaillerie, ouvertures: decrireOuvertures(m),
        pieces: m.pieces.map((p) => ({
          nom: p.nom, genre: p.genre, ...(p.materiau && { materiau: p.materiau }), taille: p.taille, pos: p.pos,
          ...(p.genre !== 'equipement' && { axe: AXES[p.axe] }), ...(p.rot.some(Boolean) && { rot: p.rot }), ...(p.fil !== 'libre' && { fil: p.fil }),
          ...(p.decoupes.length && { decoupes: p.decoupes.map(({ id: _, ...d }) => d) }), ...(p.couleur && { couleur: p.couleur }), ...(p.poids && { poids: p.poids }),
        })),
      }),
      image: image(m),
    }
  },

  voir_image(a) {
    if (a.id !== undefined) { const m = trouver(chaine(a, 'id')).meuble; return { texte: m.nom, image: image(m, lireVue(a.vue), a.ouvert === true) } }
    exigerProjet()
    const { materiaux, vehicule: { chargement: c } } = get().projet
    const instances = instancesReelles(get().projet)
    return { texte: 'Aménagement complet. Le cadre bleu est le volume de chargement ; la carrosserie n’est pas dessinée.', image: photo(a.ouvert === true ? instances.map((i) => ({ ...i, ouvert: toutOuvert(i.meuble) })) : instances, materiaux, lireVue(a.vue), [c.largeur, c.hauteur, c.longueur]) }
  },

  creer_meuble(a) {
    const nom = chaine(a, 'nom')
    const pieces = lirePieces(a.pieces, get().projet.materiaux)
    const quincaillerie = a.quincaillerie === undefined ? [] : lireQuincaillerie(a.quincaillerie)
    const { meuble } = recadrer({ id: nouvelId('m'), nom, categorie: 'Mes meubles', taille: [0, 0, 0], pieces, quincaillerie, ouvertures: a.ouvertures === undefined ? [] : lireOuvertures(a.ouvertures, pieces) })
    return ranger(meuble, a, anomalies(meuble.pieces))
  },

  creer_depuis_modele(a) {
    const mod = modele(chaine(a, 'modele'))
    if (!mod) throw new Error(`Modèle inconnu ; choix : ${MODELES.map((m) => m.id).join(', ')}`)
    const taille = triplet(a, 'taille') ?? vendu(a.options, mod)?.taille
    const base = construireMeuble(mod, get().projet.materiaux)
    const m = construireMeuble(mod, get().projet.materiaux, {
      nom: a.nom === undefined ? undefined : chaine(a, 'nom'), taille, params: lireOptions(a.options, mod), materiaux: { ...base.materiaux!, ...lireChoix(a.materiaux) },
    })
    return ranger(m, a, limites(taille, m))
  },

  async modifier_meuble(a) {
    const t = trouver(chaine(a, 'id'))
    libererAtelier(t)
    let m = t.meuble
    const mod = modele(m.modele)
    const taille = triplet(a, 'taille')
    if ((a.options !== undefined || a.materiaux !== undefined) && (!mod || a.pieces !== undefined || a.ouvertures !== undefined))
      throw new Error('« options » et « materiaux » ne servent qu’à un meuble qui suit un modèle prêt. Ici, donne « pieces ».')
    const notes: string[] = []
    if (a.pieces !== undefined) {
      const pieces = lirePieces(a.pieces, materiauxDe(m))
      const s = a.ouvertures === undefined ? suivreOuvertures(m, pieces) : { ouvertures: lireOuvertures(a.ouvertures, pieces), notes: [] }
      notes.push(...s.notes)
      m = recadrer(detacher({ ...m, pieces, ouvertures: s.ouvertures })).meuble
    } else if (a.ouvertures !== undefined) m = detacher({ ...m, ouvertures: lireOuvertures(a.ouvertures, m.pieces) })
    const choisi = vendu(a.options, mod)
    if (choisi) m = choisirModele(m, choisi)
    if (mod && (a.options !== undefined || a.materiaux !== undefined)) m = reconstruire(m, { params: lireOptions(a.options, mod), materiaux: { ...m.materiaux!, ...lireChoix(a.materiaux) } })
    if (taille) {
      if (taille.some((x) => x < 5)) throw new Error('« taille » est trop petite.')
      m = tailler(m, taille)
    }
    if (a.quincaillerie !== undefined) m = { ...m, quincaillerie: lireQuincaillerie(a.quincaillerie) }
    if (a.nom !== undefined) m = { ...m, nom: chaine(a, 'nom') }
    if (m === t.meuble) throw new Error('Rien à modifier : donne au moins un changement.')
    if (t.ou === 'vehicule') changerInstance(t.instance.id, { meuble: m })
    else await ecrireBibliotheque(get().meublesPerso.map((x) => (x.id === m.id ? pourBibliotheque(m) : x)))
    dire(`Claude a modifié « ${m.nom} »${t.ou === 'vehicule' ? ' dans ton véhicule' : ' dans ta bibliothèque'}.`)
    return {
      texte: json({
        nom: m.nom, taille: m.taille, modifie_dans: t.ou, ...(t.ou === 'vehicule' && { problemes_de_placement: alertes() }),
        anomalies: [...limites(taille, m), ...notes, ...(m.modele ? [] : anomalies(m.pieces))], solidite_estimee: solidite(m),
      }),
      image: image(m),
    }
  },

  placer_meuble(a) {
    exigerProjet()
    const t = trouver(chaine(a, 'id'))
    let id: string
    if (t.ou === 'vehicule') {
      const c = placement(a)
      if (!Object.keys(c).length) throw new Error('Donne une position ou une rotation pour déplacer un meuble déjà posé.')
      libererAtelier(t)
      id = t.instance.id
      changerInstance(id, c)
    } else id = poser(t.meuble, a)
    const i = get().projet.instances.find((x) => x.id === id)!
    dire(`Claude a placé « ${i.meuble.nom} ».`)
    return { texte: json({ id_vehicule: id, position: i.pos, rotation: i.rotY, problemes_de_placement: alertes() }) }
  },

  retirer_du_vehicule(a) {
    const t = trouver(chaine(a, 'id'))
    if (t.ou !== 'vehicule') throw new Error('Ce meuble est dans la bibliothèque : seul l’utilisateur peut l’en retirer, depuis l’application.')
    libererAtelier(t)
    supprimerInstance(t.instance.id)
    dire(`Claude a retiré « ${t.meuble.nom} » du véhicule. Ctrl+Z pour le remettre.`)
    return { texte: 'Retiré du véhicule.' }
  },

  ajouter_materiau(a) {
    const { materiaux } = get().projet
    const nom = chaine(a, 'nom')
    const cote = (cle: string) => { const v = a[cle]; if (!Number.isFinite(v) || (v as number) <= 0 || (v as number) > 20000) throw new Error(`« ${cle} » doit être un nombre positif.`); return v as number }
    if (a.genre !== 'panneau' && a.genre !== 'barre') throw new Error('« genre » doit être panneau ou barre.')
    if (a.couleur !== undefined && !/^#[0-9a-f]{6}$/i.test(String(a.couleur))) throw new Error('« couleur » doit être au format #rrggbb.')
    if (materiaux.some((m) => m.nom.toLocaleLowerCase('fr') === nom.toLocaleLowerCase('fr'))) throw new Error('Un matériau porte déjà ce nom.')
    const m: Materiau = {
      id: nouvelId('mat'), nom, genre: a.genre, epaisseur: cote('epaisseur'), largeur: cote('largeur'), longueur: cote('longueur'), densite: cote('densite'),
      prix: null, couleur: String(a.couleur ?? '#dcc08d'), fil: a.genre === 'panneau' && a.fil === true,
    }
    if (m.genre === 'barre' && m.epaisseur > m.largeur) [m.epaisseur, m.largeur] = [m.largeur, m.epaisseur]
    changerMateriaux([...materiaux, m])
    dire(`Claude a ajouté le matériau « ${nom} ».`)
    return { texte: json({ id: m.id }) }
  },
}

const limites = (voulue: V3 | undefined, m: Meuble) =>
  voulue?.some((v, k) => Math.abs(v - m.taille[k]) > 0.5) ? [`La taille demandée ${voulue.join(' × ')} mm n’est pas possible pour ce meuble : elle est de ${m.taille.join(' × ')} mm.`] : []

let file: Promise<unknown> = Promise.resolve()
/** Les demandes passent une par une, pour que chacune parte de l'état laissé par la précédente. */
export function executer(outil: string, args: Args): Promise<ReponseClaude> {
  const r = file.then(async (): Promise<ReponseClaude> => {
    try {
      if (!Object.hasOwn(EXECUTER, outil)) throw new Error(`Outil inconnu : ${outil}`)
      return await EXECUTER[outil](args ?? {})
    } catch (e) { return { erreur: e instanceof Error ? e.message : String(e) } }
  })
  file = r
  return r
}
