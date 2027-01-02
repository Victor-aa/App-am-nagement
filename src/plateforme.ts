// Accès aux fichiers : pont Electron dans l'application, IndexedDB et téléchargements dans un navigateur.
import { tactile } from './scene/doigt'

export interface Pont {
  lire(nom: string): Promise<ArrayBuffer | null>
  ecrire(nom: string, octets: ArrayBuffer): Promise<void>
  supprimer(nom: string): Promise<void>
  /** Identifiants des projets rangés dans projets/. */
  listerProjets(): Promise<string[]>
  /** Renvoie le nom du fichier choisi, ou null si l'utilisateur annule. */
  enregistrerSous(nom: string, extension: string, octets: ArrayBuffer): Promise<string | null>
  /** Range plusieurs fichiers dans un dossier choisi. Renvoie son nom, ou null si l'utilisateur annule. */
  enregistrerPlusieurs(fichiers: { nom: string; octets: ArrayBuffer }[]): Promise<string | null>
  pdf(nom: string): Promise<string | null>
  /** Absent dans un navigateur. */
  claude?: PontClaude
  /** Absent dans un navigateur. */
  maj?: PontMaj
}

export interface EtatMaj {
  version: string
  phase: 'inconnue' | 'recherche' | 'a-jour' | 'telechargement' | 'prete' | 'erreur'
  suivante?: string
  pourcent?: number
}
export interface PontMaj {
  etat(): Promise<EtatMaj>
  chercher(): Promise<EtatMaj>
  /** Ferme l'application, l'installe et la rouvre. Faux si aucune version n'est prête. */
  installer(): Promise<boolean>
  /** Renvoie la fonction qui arrête l'écoute. */
  ecouter(f: (e: EtatMaj) => void): () => void
}

export interface EtatClaude {
  relie: boolean
  /** Claude pour ordinateur est installé. */
  ordinateur: boolean
}
export interface ReponseClaude { texte?: string; erreur?: string; /** PNG en base64 */ image?: string }
export interface PontClaude {
  etat(): Promise<EtatClaude>
  relier(): Promise<EtatClaude>
  delier(): Promise<EtatClaude>
  ecouter(f: (outil: string, args: Record<string, unknown>) => Promise<ReponseClaude>): Promise<void>
}

declare global { interface Window { pont?: Pont } }

function base(): Promise<IDBDatabase> {
  return new Promise((ok, ko) => {
    const r = indexedDB.open('atelier-van', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('fichiers')
    r.onsuccess = () => ok(r.result)
    r.onerror = () => ko(r.error)
  })
}
async function transaction<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await base()
  return new Promise((ok, ko) => {
    const r = f(db.transaction('fichiers', mode).objectStore('fichiers'))
    // Une écriture n'est faite qu'à la fin de la transaction : elle peut encore échouer, faute de place.
    r.transaction!.oncomplete = () => { ok(r.result); db.close() }
    r.transaction!.onabort = () => { ko(r.transaction?.error ?? r.error); db.close() }
  })
}

function telecharger(nom: string, octets: ArrayBuffer) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([octets]))
  a.download = nom
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  return a.download
}

const navigateur: Pont = {
  lire: async (nom) => (await transaction<ArrayBuffer | undefined>('readonly', (s) => s.get(nom))) ?? null,
  ecrire: async (nom, octets) => { await transaction('readwrite', (s) => s.put(octets, nom)) },
  supprimer: async (nom) => { await transaction('readwrite', (s) => s.delete(nom)) },
  listerProjets: async () => (await transaction('readonly', (s) => s.getAllKeys())).flatMap((k) => /^projets\/([\w-]+)\.json$/.exec(String(k))?.[1] ?? []),
  enregistrerSous: async (nom, extension, octets) => telecharger(`${nom}.${extension}`, octets),
  enregistrerPlusieurs: async (fichiers) => {
    // Un navigateur ignore les téléchargements lancés tous au même instant.
    for (const f of fichiers) { telecharger(f.nom, f.octets); await new Promise((ok) => setTimeout(ok, 300)) }
    return 'dossier des téléchargements'
  },
  pdf: (nom) => new Promise((ok) => {
    // Le titre de la page devient le nom proposé pour le PDF.
    const titre = document.title, fin = () => { clearTimeout(t); removeEventListener('afterprint', fin); document.title = titre; ok(null) }
    const t = setTimeout(fin, 120000)
    addEventListener('afterprint', fin)
    document.title = nom
    window.print()
  }),
}

export const pont: Pont = window.pont ?? navigateur
/** Ouvert dans un navigateur, et non dans l'application Windows. */
export const enLigne = !window.pont

const SITE = 'https://victor-aa.github.io/App-am-nagement/'
export const APPLICATION_WINDOWS = 'https://github.com/Victor-aa/App-am-nagement/releases/latest'
/** Adresse d'une visite 3D. Ce qui suit le # reste dans le navigateur : l'hébergeur ne le reçoit pas. */
export const adresseVisite = (texte: string) => `${enLigne ? location.href.split(/[?#]/)[0] : SITE}#visite=${texte}`

export const enOctets = (t: string): ArrayBuffer => new TextEncoder().encode(t).buffer as ArrayBuffer
export const enTexte = (o: ArrayBuffer) => new TextDecoder().decode(o)

export async function lireJson<T>(nom: string, defaut: T): Promise<T> {
  try {
    const o = await pont.lire(nom)
    return o ? (JSON.parse(enTexte(o)) as T) : defaut
  } catch (e) {
    console.error(`Lecture de ${nom} impossible`, e)
    return defaut
  }
}
export const ecrireJson = (nom: string, valeur: unknown) => pont.ecrire(nom, enOctets(JSON.stringify(valeur)))

/** Ouvre le sélecteur de fichiers du système. */
export function choisirFichier(extensions: string): Promise<File | null> {
  return new Promise((ok) => {
    const i = document.createElement('input')
    i.type = 'file'
    // Un téléphone ne connaît pas l'extension .van : il griserait tous les fichiers.
    if (!tactile) i.accept = extensions
    i.onchange = () => ok(i.files?.[0] ?? null)
    i.oncancel = () => ok(null)
    i.click()
  })
}
