import type { Projet } from '../modele/types'
import { vehiculeNu } from '../modele/habillage'
import { choisirFichier, enOctets, pont } from '../plateforme'
import { ajouterProjet, ajouterVehicule, dire, octetsVehicule, useEtat } from './etat'

interface FichierProjet { type: 'atelier-van'; version: 1; projet: Projet; glb?: string }

const enBase64 = (o: ArrayBuffer) => {
  const b = new Uint8Array(o)
  let s = ''
  for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768))
  return btoa(s)
}
const deBase64 = (t: string) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0)).buffer as ArrayBuffer

export const nomFichier = (t: string) => t.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'amenagement'

/** Copie du projet dans un fichier choisi par l'utilisateur, véhicule importé compris. */
export async function exporterProjet() {
  const { projet } = useEtat.getState()
  const f: FichierProjet = { type: 'atelier-van', version: 1, projet }
  if (projet.vehicule.perso) {
    const o = await octetsVehicule(projet.vehicule)
    if (o) f.glb = enBase64(o)
  }
  const nom = await pont.enregistrerSous(nomFichier(projet.nom), 'van', enOctets(JSON.stringify(f)))
  if (nom) dire(`Copie du projet enregistrée : ${nom}`)
}

export async function ouvrirFichierProjet() {
  const fichier = await choisirFichier('.van')
  if (!fichier) return
  try {
    const f = JSON.parse(await fichier.text()) as FichierProjet
    if (f.type !== 'atelier-van' || !f.projet?.vehicule || !Array.isArray(f.projet.instances)) throw new Error('format')
    if (f.projet.vehicule.perso && f.glb) await ajouterVehicule(vehiculeNu(f.projet.vehicule), deBase64(f.glb))
    else if (f.projet.vehicule.maquette && !useEtat.getState().vehiculesPerso.some((v) => v.id === f.projet.vehicule.id)) await ajouterVehicule(vehiculeNu(f.projet.vehicule), null)
    await ajouterProjet(f.projet)
    dire(`« ${f.projet.nom} » est ajouté à tes projets.`)
  } catch {
    dire(`« ${fichier.name} » n’est pas un projet Atelier Van lisible.`, true)
  }
}
