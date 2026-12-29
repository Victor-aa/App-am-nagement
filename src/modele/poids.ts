// Poids du van chargé et équilibre : ce qui s'ajoute au véhicule vide, où, et ce que portent les roues.
import { instancesReelles } from './adaptation'
import { matriceInstance, matricePiece } from './controles'
import { poidsPiece } from './debit'
import { poidsHabillage, vehiculeTole } from './habillage'
import { avantMinimal, massesDe, type MassesUtiles } from './masses'
import type { Piece, Projet, ReglagesPoids, Vehicule } from './types'
import { Vector3 } from 'three'

export type GenreCharge = 'meubles' | 'equipements' | 'ferrures' | 'contenu' | 'eau' | 'personnes' | 'affaires' | 'habillage'
export const NOMS_CHARGES: Record<GenreCharge, string> = {
  meubles: 'Meubles', equipements: 'Équipements et matelas', ferrures: 'Ferrures, vis et câbles', contenu: 'Contenu des meubles', eau: 'Eau',
  personnes: 'Conducteur et passagers', affaires: 'Bagages', habillage: 'Isolation et habillage',
}

/** Un poids posé en un point ; x vers la gauche, z vers l'avant, depuis le centre du plancher de chargement. */
export interface Charge { genre: GenreCharge; kg: number; x: number; z: number; toit?: boolean }

export interface AlertePoids { grave: boolean; texte: string }

export interface BilanPoids {
  masses: MassesUtiles
  charges: Charge[]
  parGenre: { genre: GenreCharge; kg: number }[]
  /** Tout ce qui s'ajoute au véhicule vide, conducteur compris. */
  ajoute: number
  /** Charge utile : ce que le véhicule peut porter, conducteur compris. */
  limite: number | null
  reste: number | null
  total: number | null
  /** Centre de ce qui est ajouté. */
  centre: { x: number; z: number }
  essieux: { avant: number; arriere: number } | null
  /** Poids porté en plus par le côté gauche ; négatif si c'est le droit. */
  ecart: number
  alertes: AlertePoids[]
}

const POIDS_PERSONNE = 75
/** Forfait pour les ferrures, la visserie et les câbles, en part du poids de bois. */
const FERRURES = 0.1
/** Contreplaqué fin, isolant et tasseaux, kg par m² de paroi, de plafond et de plancher. */
const HABILLAGE = 5
/** Écart entre la gauche et la droite à partir duquel l'application prévient, en part du poids total. Repère choisi ici, aucune norme n'en fixe. */
export const ECART_MAX = 0.05

const kgTexte = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} kg`

export function habillageEstime(v: Vehicule) {
  const { longueur: l, largeur: w, hauteur: h } = vehiculeTole(v).chargement
  return Math.round(((2 * l * (h + w)) / 1e6) * HABILLAGE / 5) * 5
}

export const reglagesPoids = (p: Projet): Required<ReglagesPoids> => ({
  passagers: 1, personne: POIDS_PERSONNE, eauPropre: 100, eauUsee: 0, affaires: 40, habillage: poidsHabillage(p.vehicule) ?? habillageEstime(p.vehicule), ...p.poids,
})

/** Litres d'un réservoir, et son poids vide. Certains réservoirs sont déjà comptés pleins dans leur modèle. */
export function reservoir(p: Piece): { litres: number; vide: number; usee: boolean } | null {
  if (p.genre !== 'equipement' || p.compris || !/^(r[ée]servoir|jerrican|bidon|cuve|chauffe-eau)/i.test(p.nom) || !/eau/i.test(p.nom)) return null
  const ecrit = /(\d+(?:[.,]\d+)?)\s?(?:l|litres?)\b/i.exec(p.nom)
  const litres = ecrit ? Number(ecrit[1].replace(',', '.')) : (p.taille[0] * p.taille[1] * p.taille[2]) / 1e6
  const kg = p.poids ?? 0
  return { litres, vide: kg >= litres ? kg - litres : kg, usee: /us[ée]e/i.test(p.nom) }
}

/** Positions des essieux dans le repère de l'aménagement, et largeur entre les roues. */
export function chassis(v: Vehicule) {
  const arriere = v.passagesRoue?.z ?? Math.round(-v.chargement.longueur * 0.15)
  return { arriere, avant: arriere + (v.empattement ?? Math.round(v.dimensions.longueur * 0.64)), voie: Math.round(v.dimensions.largeur * 0.83) }
}

function chargesDe(projet: Projet): Charge[] {
  const r = reglagesPoids(projet), v = projet.vehicule, c = v.chargement
  const l: Charge[] = []
  const ajouter = (genre: GenreCharge, kg: number, x: number, z: number, toit?: boolean) => { if (kg > 0) l.push({ genre, kg, x, z, ...(toit && { toit }) }) }
  for (const i of instancesReelles(projet)) {
    const m = matriceInstance(i), toit = !!i.meuble.toit
    for (const p of i.meuble.pieces) {
      const { x, z } = new Vector3().setFromMatrixPosition(m.clone().multiply(matricePiece(p)))
      const eau = reservoir(p)
      if (eau) {
        ajouter('equipements', eau.vide, x, z, toit)
        ajouter('eau', (eau.litres * (eau.usee ? r.eauUsee : r.eauPropre)) / 100, x, z, toit)
      } else {
        const kg = poidsPiece(p, projet.materiaux)
        ajouter(p.genre === 'equipement' ? 'equipements' : 'meubles', kg, x, z, toit)
        if (p.genre !== 'equipement') ajouter('ferrures', kg * FERRURES, x, z, toit)
      }
    }
    ajouter('contenu', i.contenu ?? 0, i.pos[0], i.pos[2], toit)
  }
  // Conducteur à gauche, passagers à droite puis au milieu ; au-delà, une rangée derrière.
  const cote = v.dimensions.largeur * 0.2, rang = c.longueur / 2 + 350
  for (let k = 0; k <= r.passagers; k++) ajouter('personnes', r.personne, [cote, -cote, 0][k % 3], rang - 800 * Math.floor(k / 3))
  ajouter('affaires', r.affaires, 0, 0)
  ajouter('habillage', r.habillage, 0, 0)
  return l
}

export function bilanPoids(projet: Projet): BilanPoids {
  const v = projet.vehicule, masses = massesDe(v, projet.masses?.[v.id])
  const { ptac, vide, videAvant } = masses
  const charges = chargesDe(projet), ch = chassis(v)
  const somme = (f: (c: Charge) => number) => charges.reduce((s, c) => s + f(c), 0)
  const ajoute = somme((c) => c.kg)
  const limite = ptac !== null && vide !== null ? ptac - vide : null
  const reste = limite === null ? null : limite - ajoute
  const total = vide === null ? null : vide + ajoute
  // Chaque poids se partage entre les essieux selon sa distance à l'un et à l'autre ; derrière les roues arrière, il soulage l'avant.
  const surAvant = somme((c) => (c.kg * (c.z - ch.arriere)) / (ch.avant - ch.arriere))
  const essieux = vide !== null && videAvant !== null ? { avant: videAvant + surAvant, arriere: vide - videAvant + ajoute - surAvant } : null
  const ecart = (2 * somme((c) => c.kg * c.x)) / ch.voie

  const alertes: AlertePoids[] = []
  const alerter = (grave: boolean, texte: string) => alertes.push({ grave, texte })
  if (limite !== null && limite <= 0) alerter(true, 'Le poids à vide atteint le poids maximal : vérifie les deux chiffres de ta carte grise.')
  else if (reste !== null && reste < 0) alerter(true, `Trop lourd de ${kgTexte(-reste)} : le van dépasse son poids maximal autorisé.`)
  else if (reste !== null && limite !== null && reste < limite * 0.1) alerter(false, `Il ne reste que ${kgTexte(reste)} de marge avant le poids maximal autorisé.`)
  if (essieux && limite !== null && limite > 0) {
    for (const [nom, kg, max] of [['avant', essieux.avant, masses.essieuAvant], ['arrière', essieux.arriere, masses.essieuArriere]] as const)
      if (max !== null && kg > max) alerter(true, `Les roues ${nom === 'avant' ? 'avant' : 'arrière'} portent ${kgTexte(kg - max)} de trop.`)
    const min = avantMinimal(v), part = essieux.avant / (essieux.avant + essieux.arriere)
    if (part < min) alerter(false, `Trop de poids à l’arrière : l’avant ne porte que ${Math.round(part * 100)} % du total, il en faut au moins ${Math.round(min * 100)} % pour bien diriger et freiner. Avance ce qui est lourd.`)
  }
  const reference = total ?? ptac
  if (reference !== null && Math.abs(ecart) > reference * ECART_MAX)
    alerter(false, `Déséquilibre à ${ecart > 0 ? 'gauche' : 'droite'} : ce côté porte ${kgTexte(Math.abs(ecart))} de plus. Déplace quelque chose de lourd de l’autre côté.`)
  const toit = somme((c) => (c.toit ? c.kg : 0))
  if (masses.toit !== null && toit > masses.toit) alerter(true, `Le toit porte ${kgTexte(toit)}, pour ${kgTexte(masses.toit)} admis d’après la brochure du constructeur, galerie comprise.`)

  const parGenre = (Object.keys(NOMS_CHARGES) as GenreCharge[]).map((genre) => ({ genre, kg: somme((c) => (c.genre === genre ? c.kg : 0)) })).filter((g) => g.kg > 0)
  return {
    masses, charges, parGenre, ajoute, limite, reste, total, essieux, ecart, alertes,
    centre: ajoute ? { x: somme((c) => c.kg * c.x) / ajoute, z: somme((c) => c.kg * c.z) / ajoute } : { x: 0, z: 0 },
  }
}
