export interface Rect { x: number; y: number; l: number; h: number }
const ECART = 12, BORD = 8
/** Hauteur de la barre du haut : la carte se pose dessous, sans la couvrir. */
const BARRE = 60

/** Place une carte à côté de ce qu'elle désigne, sans le couvrir si l'écran le permet ; sinon en bas de la cible, ou de l'écran. */
export function placer(cible: Rect | null, carte: { l: number; h: number }, ecran: { l: number; h: number }): { x: number; y: number } {
  const borner = (v: number, max: number) => Math.round(Math.max(BORD, Math.min(v, max - BORD)))
  const x = (v: number) => borner(v, ecran.l - carte.l), y = (v: number) => borner(Math.max(v, BARRE), ecran.h - carte.h)
  if (!cible) return { x: x((ecran.l - carte.l) / 2), y: y(ecran.h - carte.h - 24) }
  const milieuX = x(cible.x + (cible.l - carte.l) / 2), milieuY = y(cible.y + (cible.h - carte.h) / 2)
  const dessous = { x: milieuX, y: Math.round(cible.y + cible.h + ECART) }
  if (cible.y + cible.h <= BARRE) return dessous
  if (cible.x + cible.l + ECART + carte.l + BORD <= ecran.l) return { x: Math.round(cible.x + cible.l + ECART), y: milieuY }
  if (cible.x - ECART - carte.l >= BORD) return { x: Math.round(cible.x - ECART - carte.l), y: milieuY }
  if (cible.y + cible.h + ECART + carte.h + BORD <= ecran.h) return dessous
  if (cible.y - ECART - carte.h >= BORD) return { x: milieuX, y: Math.round(cible.y - ECART - carte.h) }
  return { x: milieuX, y: y(cible.y + cible.h - carte.h - 24) }
}
