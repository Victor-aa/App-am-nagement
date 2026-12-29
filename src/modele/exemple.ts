// Aménagement d'exemple, que le guide fait découvrir et modifier.
import { hauteurToit, largeurEntre } from './controles'
import { construireMeuble, modele } from './meublesPrets'
import type { Instance, Meuble, Projet, V3, Vehicule } from './types'
import { nouvelId } from './types'

export const NOM_EXEMPLE = 'Exemple : lit et cuisine coulissante'
const VEHICULE = 'renault-kangoo-2-maxi'
const PREFIXE = 'exemple-'

/** Copie du véhicule sous un autre identifiant : corriger ses cotes dans l'exemple ne touche pas aux vrais projets. */
export function vehiculeExemple(originaux: Iterable<Vehicule>): Vehicule | null {
  const l = [...originaux], v = l.find((x) => x.id === VEHICULE) ?? l[0]
  return v ? { ...v, id: PREFIXE + v.id } : null
}

/** L'exemple tel que créé par le guide : renommé ou copié, il appartient à l'utilisateur et le guide n'y revient plus. */
export const estExemple = (p: Projet) => p.vehicule.id.startsWith(PREFIXE) && p.nom === NOM_EXEMPLE

/** Remplit un projet vide : un lit qui cache une cuisine, un éclairage, un détecteur, de quoi aérer. Le haut des parois reste libre pour la suite du guide. */
export function amenagerExemple(p: Projet): Projet {
  const c = p.vehicule.chargement
  const faire = (id: string, params?: Record<string, number>) => construireMeuble(modele(id)!, p.materiaux, { params })
  const poser = (meuble: Meuble, pos: V3, rotY: number): Instance => ({ id: nouvelId('i'), meuble, pos, rotY })
  /** Dos à une paroi : 1 à gauche du véhicule, -1 à droite. */
  const contre = (m: Meuble, cote: 1 | -1, y: number, z: number) =>
    poser(m, [Math.round(cote * (largeurEntre(p.vehicule, y, y + m.taille[1]) / 2 - m.taille[2] / 2)), y, Math.round(z)], cote > 0 ? 270 : 90)
  const lit = faire('peignecuisine', { sortie: 0 }), detecteur = faire('eqco'), spot = faire('eqspot')
  const grille = faire('eqgrille'), toit = hauteurToit(p.vehicule)
  return {
    ...p, nom: NOM_EXEMPLE,
    instances: [
      contre(lit, 1, 0, -c.longueur / 2 + lit.taille[0] / 2),
      contre(detecteur, -1, 500, -c.longueur / 2 + 250),
      poser(spot, [0, c.hauteur - spot.taille[1], 0], 0),
      contre(grille, -1, 20, -c.longueur / 2 + 120),
      poser(faire('eqlanterneau'), [0, toit, 0], 0),
      poser(faire('eqaerateur'), [0, toit, -c.longueur / 2 + 300], 0),
    ],
  }
}
