/** Écran tactile sans souris : téléphone ou tablette. */
export const tactile = typeof matchMedia !== 'undefined' && matchMedia('(hover: none) and (pointer: coarse)').matches

/** Un doigt tremble plus qu'une souris : mouvement, en pixels, en dessous duquel un appui reste un appui. */
export const tremblement = (e: PointerEvent) => (e.pointerType === 'touch' ? 10 : 4)
/** Un second doigt vient de se poser : le geste devient un zoom. */
export const secondDoigt = (e: PointerEvent) => e.pointerType === 'touch' && !e.isPrimary
