// Compare les documents de cet appareil à ceux du compte. Aucune version n'est jamais perdue :
// si le même document a changé des deux côtés, les deux versions sont gardées.
import { ErreurCompte, type Depot, type LigneDistante } from './service'

/** Ce que cet appareil et le compte avaient en commun à la dernière synchronisation. */
export interface Repere { revision: number; empreinte: string }
export interface Carnet { utilisateur: string; reperes: Record<string, Repere>; /** Supprimés ici, pas encore dans le compte. */ supprimes: string[] }
export const carnetVide = (utilisateur: string): Carnet => ({ utilisateur, reperes: {}, supprimes: [] })

export type Action = { id: string } & (
  | { faire: 'envoyer' | 'effacer'; revision: number | null }
  | { faire: 'recevoir' | 'retirer' | 'comparer' | 'oublier' })

export function planifier(locaux: ReadonlyMap<string, string>, distants: LigneDistante[], carnet: Carnet): Action[] {
  const loin = new Map(distants.map((d) => [d.id, d])), actions: Action[] = []
  for (const id of new Set([...locaux.keys(), ...loin.keys(), ...Object.keys(carnet.reperes)])) {
    const ici = locaux.get(id), d = loin.get(id), repere = carnet.reperes[id] as Repere | undefined
    if (ici === undefined) {
      if (!d || d.supprime) { if (repere) actions.push({ id, faire: 'oublier' }) }
      // Modifié ailleurs depuis : la modification l'emporte sur la suppression.
      else if (carnet.supprimes.includes(id) && repere?.revision === d.revision) actions.push({ id, faire: 'effacer', revision: d.revision })
      else actions.push({ id, faire: 'recevoir' })
      continue
    }
    const changeIci = ici !== repere?.empreinte, changeLoin = d?.revision !== repere?.revision
    if (!d) actions.push({ id, faire: 'envoyer', revision: null })
    else if (d.supprime) actions.push(repere && !changeIci && changeLoin ? { id, faire: 'retirer' } : { id, faire: 'envoyer', revision: d.revision })
    else if (!repere || (changeIci && changeLoin)) actions.push({ id, faire: 'comparer' })
    else if (changeIci) actions.push({ id, faire: 'envoyer', revision: d.revision })
    else if (changeLoin) actions.push({ id, faire: 'recevoir' })
  }
  return actions
}

/** L'appareil, vu par la synchronisation. */
export interface Appareil {
  /** Documents présents ici, après enregistrement de ce qui attendait. */
  lire(): Promise<Map<string, string>>
  /** Contenu à l'instant, pour ne pas écraser une modification faite pendant un échange. */
  relire(id: string): string | undefined
  /** Faux tant qu'un travail en cours empêche de remplacer ou de retirer ce document. */
  libre(id: string): boolean
  /** Lève une erreur si ce contenu ne peut pas être ouvert ici. */
  verifier(id: string, contenu: string): void
  recevoir(id: string, contenu: string): Promise<void>
  retirer(id: string): Promise<void>
  /** Garde la version d'ici à part, sous un autre identifiant. */
  separer(id: string): Promise<void>
  garder(carnet: Carnet): Promise<void>
}
export interface Codage { ecrire(t: string): Promise<string>; lire(t: string): Promise<string> }

export const empreinte = async (t: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))), (b) => b.toString(16).padStart(2, '0')).join('')

const memeContenu = (a: string, b: string) => {
  // La date d'enregistrement seule ne fait pas une autre version.
  const sans = (t: string) => JSON.stringify(JSON.parse(t), (k, v) => (k === 'modifie' ? undefined : v))
  try { return a === b || sans(a) === sans(b) } catch { return false }
}

export interface Bilan { envoyes: number; recus: number; separes: number; illisibles: number }

/** `continuer` devient faux à la déconnexion : plus rien n'est alors écrit. */
export async function synchroniser(appareil: Appareil, depot: Depot, codage: Codage, carnet: Carnet, continuer: () => boolean): Promise<Bilan> {
  const bilan: Bilan = { envoyes: 0, recus: 0, separes: 0, illisibles: 0 }
  let plein: ErreurCompte | null = null
  // Un document peut changer ailleurs pendant l'échange : on refait alors un tour.
  for (let tour = 0, encore = true; encore && tour < 4; tour++) {
    encore = false
    plein = null
    const contenus = await appareil.lire(), empreintes = new Map<string, string>()
    for (const [id, c] of contenus) empreintes.set(id, await empreinte(c))
    const distants = await depot.lister()
    carnet.supprimes = carnet.supprimes.filter((id) => !contenus.has(id))
    for (const a of planifier(empreintes, distants, carnet)) {
      if (!continuer()) return bilan
      const ici = contenus.get(a.id)
      const noter = async (revision: number, c: string) => { carnet.reperes[a.id] = { revision, empreinte: await empreinte(c) } }
      const oublier = () => { delete carnet.reperes[a.id]; carnet.supprimes = carnet.supprimes.filter((x) => x !== a.id) }
      if (a.faire === 'oublier') oublier()
      else if (a.faire === 'envoyer') {
        let r: number | null
        // Un document refusé faute de place n'empêche pas de synchroniser les autres ; l'erreur est dite à la fin.
        try { r = await depot.ecrire(a.id, await codage.ecrire(ici!), a.revision) } catch (e) {
          if (!(e instanceof ErreurCompte) || e.motif !== 'plein') throw e
          plein = e
          continue
        }
        if (r === null) { encore = true; continue }
        await noter(r, ici!)
        bilan.envoyes++
      } else if (a.faire === 'effacer') {
        if (await depot.ecrire(a.id, null, a.revision) === null) { encore = true; continue }
        oublier()
        bilan.envoyes++
      } else if (a.faire === 'retirer') {
        if (!appareil.libre(a.id)) continue
        if (appareil.relire(a.id) !== ici) { encore = true; continue }
        await appareil.retirer(a.id)
        oublier()
        bilan.recus++
      } else {
        const d = await depot.lire(a.id)
        if (!continuer()) return bilan
        if (!d) { encore = true; continue }
        let contenu: string
        // Un document illisible reste dans le compte, sans bloquer les autres.
        try { contenu = await codage.lire(d.contenu); appareil.verifier(a.id, contenu) } catch (e) { console.error('Document illisible dans le compte', a.id, e); bilan.illisibles++; continue }
        if (a.faire === 'comparer' && memeContenu(ici!, contenu)) await noter(d.revision, ici!)
        else {
          if (a.faire === 'recevoir' && !appareil.libre(a.id)) continue
          if (appareil.relire(a.id) !== ici) { encore = true; continue }
          if (a.faire === 'comparer') { await appareil.separer(a.id); bilan.separes++; encore = true }
          await appareil.recevoir(a.id, contenu)
          await noter(d.revision, contenu)
          bilan.recus++
        }
      }
      await appareil.garder(carnet)
    }
  }
  if (plein) throw plein
  return bilan
}
