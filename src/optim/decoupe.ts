// Optimisation de débit. Panneaux : coupes guillotine (de bord à bord), réalisables à la scie circulaire ou à la scie à panneaux.

export interface ADecouper { cle: string; l: number; h: number; tournable: boolean }
export interface Placee { cle: string; x: number; y: number; l: number; h: number; tournee: boolean }
export interface Zone { x: number; y: number; l: number; h: number }
/** Coupe droite. `sens` x : trait vertical à l'abscisse `pos` ; y : trait horizontal à l'ordonnée `pos`. */
export interface Coupe { sens: 'x' | 'y'; pos: number; de: number; a: number; cote: number; morceau: { l: number; h: number } }
export interface Panneau { placees: Placee[]; libres: Zone[]; coupes: Coupe[] }
export interface Resultat { panneaux: Panneau[]; impossibles: string[]; tauxPerte: number }

export interface Format { l: number; h: number; trait: number; bord: number }

function aleatoire(graine: number) {
  return () => {
    graine = (graine + 0x6d2b79f5) | 0
    let t = Math.imul(graine ^ (graine >>> 15), 1 | graine)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Noeud extends Zone { coupes?: Coupe[]; enfants?: Noeud[] }
interface Ouvert { racine: Noeud; libres: Noeud[]; placees: Placee[] }

const REGLES_CHOIX = [
  (z: Zone, l: number, h: number) => z.l * z.h - l * h,
  (z: Zone, l: number, h: number) => Math.min(z.l - l, z.h - h),
  (z: Zone, l: number, h: number) => Math.max(z.l - l, z.h - h),
  (z: Zone) => z.y * 10 + z.x,
  (z: Zone) => z.x * 10 + z.y,
]
const REGLES_COUPE = [
  (dl: number, dh: number) => dl < dh,
  (dl: number, dh: number) => dl >= dh,
  (dl: number, dh: number, l: number, h: number) => dl * h > dh * l,
  (dl: number, dh: number, l: number, h: number) => dl * h <= dh * l,
  () => true,
  () => false,
]

function ranger(ordre: ADecouper[], f: Format, choix: number, coupe: number): Ouvert[] {
  const panneaux: Ouvert[] = []
  const note = REGLES_CHOIX[choix], enX = REGLES_COUPE[coupe]
  for (const p of ordre) {
    let mieux: { s: number; o: Ouvert; z: Noeud; tournee: boolean } | null = null
    const chercher = (o: Ouvert) => {
      for (const z of o.libres)
        for (const tournee of p.tournable && p.l !== p.h ? [false, true] : [false]) {
          const l = tournee ? p.h : p.l, h = tournee ? p.l : p.h
          if (l > z.l + 1e-6 || h > z.h + 1e-6) continue
          const s = Math.abs(l - z.l) < 1e-6 || Math.abs(h - z.h) < 1e-6 ? -1e6 + note(z, l, h) : note(z, l, h)
          if (!mieux || s < mieux.s) mieux = { s, o, z, tournee }
        }
    }
    for (const o of panneaux) { chercher(o); if (mieux) break }
    if (!mieux) {
      const racine: Noeud = { x: f.bord, y: f.bord, l: f.l - 2 * f.bord, h: f.h - 2 * f.bord }
      const o: Ouvert = { racine, libres: [racine], placees: [] }
      panneaux.push(o)
      chercher(o)
    }
    const { o, z, tournee } = mieux!
    const l = tournee ? p.h : p.l, h = tournee ? p.l : p.h
    o.placees.push({ cle: p.cle, x: z.x, y: z.y, l, h, tournee })
    o.libres.splice(o.libres.indexOf(z), 1)
    const dl = z.l - l, dh = z.h - h, k = f.trait
    const premierX = dh < 1e-6 || (dl > 1e-6 && enX(dl, dh, l, h))
    const cx: Coupe = { sens: 'x', pos: z.x + l, de: z.y, a: z.y + (premierX ? z.h : h), cote: l, morceau: { l: z.l, h: premierX ? z.h : h } }
    const cy: Coupe = { sens: 'y', pos: z.y + h, de: z.x, a: z.x + (premierX ? l : z.l), cote: h, morceau: { l: premierX ? l : z.l, h: z.h } }
    z.coupes = [...(dl > 1e-6 ? [cx] : []), ...(dh > 1e-6 ? [cy] : [])]
    if (!premierX) z.coupes.reverse()
    const droite: Noeud = { x: z.x + l + k, y: z.y, l: dl - k, h: premierX ? z.h : h }
    const bas: Noeud = { x: z.x, y: z.y + h + k, l: premierX ? l : z.l, h: dh - k }
    z.enfants = (premierX ? [bas, droite] : [droite, bas]).filter((e) => e.l > 1 && e.h > 1)
    o.libres.push(...z.enfants)
  }
  return panneaux
}

function noter(panneaux: Ouvert[], f: Format) {
  // À nombre de panneaux égal, on préfère une seule grande chute réutilisable à plusieurs petites.
  let plusGrande = 0
  for (const o of panneaux) for (const z of o.libres) if (Math.min(z.l, z.h) > 80) plusGrande = Math.max(plusGrande, z.l * z.h)
  return panneaux.length - plusGrande / (f.l * f.h)
}

function coupesDe(n: Noeud): Coupe[] {
  return [...(n.coupes ?? []), ...(n.enfants ?? []).flatMap(coupesDe)]
}

export function optimiserPanneaux(pieces: ADecouper[], f: Format, dureeMs = 1200, iterationsMax = 40000): Resultat {
  const L = f.l - 2 * f.bord, H = f.h - 2 * f.bord
  const entre = (p: ADecouper) => (p.l <= L && p.h <= H) || (p.tournable && p.h <= L && p.l <= H)
  const ok = pieces.filter(entre)
  const impossibles = pieces.filter((p) => !entre(p)).map((p) => p.cle)
  if (!ok.length) return { panneaux: [], impossibles, tauxPerte: 0 }

  const tris: ((a: ADecouper, b: ADecouper) => number)[] = [
    (a, b) => b.l * b.h - a.l * a.h,
    (a, b) => Math.max(b.l, b.h) - Math.max(a.l, a.h) || b.l * b.h - a.l * a.h,
    (a, b) => Math.min(b.l, b.h) - Math.min(a.l, a.h) || Math.max(b.l, b.h) - Math.max(a.l, a.h),
    (a, b) => b.l + b.h - a.l - a.h,
    (a, b) => b.h - a.h || b.l - a.l,
    (a, b) => b.l - a.l || b.h - a.h,
  ]
  let mieux: { note: number; ordre: ADecouper[]; c: number; k: number; panneaux: Ouvert[] } | null = null
  const essayer = (ordre: ADecouper[], c: number, k: number) => {
    const panneaux = ranger(ordre, f, c, k)
    const note = noter(panneaux, f)
    if (!mieux || note <= mieux.note) mieux = { note, ordre, c, k, panneaux }
  }
  for (const t of tris) {
    const ordre = [...ok].sort(t)
    for (let c = 0; c < REGLES_CHOIX.length; c++) for (let k = 0; k < REGLES_COUPE.length; k++) essayer(ordre, c, k)
  }
  const hasard = aleatoire(12345)
  const fin = performance.now() + dureeMs
  for (let i = 0; ok.length > 1 && i < iterationsMax && performance.now() < fin; i++) {
    const base = mieux! as { ordre: ADecouper[]; c: number; k: number }
    const ordre = [...base.ordre]
    for (let n = 1 + Math.floor(hasard() * 3); n > 0; n--) {
      const [q] = ordre.splice(Math.floor(hasard() * ordre.length), 1)
      ordre.splice(Math.floor(hasard() * (ordre.length + 1)), 0, q)
    }
    const change = hasard() < 0.3
    essayer(ordre, change ? Math.floor(hasard() * REGLES_CHOIX.length) : base.c, change ? Math.floor(hasard() * REGLES_COUPE.length) : base.k)
  }
  const panneaux = (mieux! as { panneaux: Ouvert[] }).panneaux.map((o): Panneau => ({
    placees: o.placees, libres: o.libres.map(({ x, y, l, h }) => ({ x, y, l, h })), coupes: coupesDe(o.racine),
  }))
  const utile = ok.reduce((s, p) => s + p.l * p.h, 0)
  return { panneaux, impossibles, tauxPerte: 1 - utile / (panneaux.length * f.l * f.h) }
}

export interface Barre { morceaux: { cle: string; debut: number; longueur: number }[]; reste: number }
export interface ResultatBarres { barres: Barre[]; impossibles: string[]; tauxPerte: number }

export function optimiserBarres(pieces: { cle: string; longueur: number }[], longueur: number, trait: number, iterations = 3000): ResultatBarres {
  const ok = pieces.filter((p) => p.longueur <= longueur)
  const impossibles = pieces.filter((p) => p.longueur > longueur).map((p) => p.cle)
  if (!ok.length) return { barres: [], impossibles, tauxPerte: 0 }
  const ranger1 = (ordre: typeof ok) => {
    const barres: { items: typeof ok; reste: number }[] = []
    for (const p of ordre) {
      let b: (typeof barres)[number] | undefined
      for (const x of barres) if (x.reste >= p.longueur && (!b || x.reste < b.reste)) b = x
      if (!b) barres.push((b = { items: [], reste: longueur }))
      b.items.push(p)
      b.reste = Math.max(0, b.reste - p.longueur - trait)
    }
    return barres
  }
  const noter1 = (b: { reste: number }[]) => b.length - Math.max(...b.map((x) => x.reste)) / longueur
  let ordre = [...ok].sort((a, b) => b.longueur - a.longueur)
  let mieux = ranger1(ordre), note = noter1(mieux)
  const minimum = Math.ceil(ok.reduce((s, p) => s + p.longueur, 0) / longueur)
  const hasard = aleatoire(777)
  for (let i = 0; i < iterations && mieux.length > minimum && ok.length > 2; i++) {
    const o = [...ordre]
    const a = Math.floor(hasard() * o.length), b = Math.floor(hasard() * o.length)
    ;[o[a], o[b]] = [o[b], o[a]]
    const r = ranger1(o), n = noter1(r)
    if (n <= note) { ordre = o; mieux = r; note = n }
  }
  const barres = mieux.map((b): Barre => {
    let x = 0
    const morceaux = b.items.map((p) => { const m = { cle: p.cle, debut: x, longueur: p.longueur }; x += p.longueur + trait; return m })
    return { morceaux, reste: Math.round(b.reste * 10) / 10 }
  })
  return { barres, impossibles, tauxPerte: 1 - ok.reduce((s, p) => s + p.longueur, 0) / (barres.length * longueur) }
}
