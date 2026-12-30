import type { Materiau } from './types'

const panneau = (id: string, nom: string, epaisseur: number, longueur: number, largeur: number, densite: number, couleur: string, fil = false): Materiau =>
  ({ id, nom, genre: 'panneau', epaisseur, longueur, largeur, densite, prix: null, couleur, fil })
const barre = (id: string, nom: string, epaisseur: number, largeur: number, longueur: number, densite: number, couleur: string): Materiau =>
  ({ id, nom, genre: 'barre', epaisseur, largeur, longueur, densite, prix: null, couleur, fil: false })

// Formats courants du commerce : l'utilisateur les ajuste à ce que vend son fournisseur.
export const MATERIAUX_DE_BASE: Materiau[] = [
  panneau('peuplier15', 'Contreplaqué peuplier 15 mm', 15, 2500, 1220, 450, '#e3cda4'),
  panneau('peuplier10', 'Contreplaqué peuplier 10 mm', 10, 2500, 1220, 450, '#e6d2ac'),
  panneau('peuplier5', 'Contreplaqué peuplier 5 mm', 5, 2500, 1220, 450, '#ead9b8'),
  panneau('bouleau15', 'Contreplaqué bouleau 15 mm', 15, 2500, 1250, 680, '#dcc08d'),
  panneau('bouleau21', 'Contreplaqué bouleau 21 mm', 21, 2500, 1250, 680, '#dabd88'),
  panneau('bouleau12', 'Contreplaqué bouleau 12 mm', 12, 2500, 1250, 680, '#dec493'),
  panneau('okoume15', 'Contreplaqué okoumé 15 mm', 15, 2500, 1220, 500, '#c08a66'),
  panneau('mdf16', 'MDF 16 mm', 16, 2440, 1220, 750, '#b9976b'),
  panneau('melamine16', 'Mélaminé blanc 16 mm', 16, 2800, 2070, 650, '#eef0ee'),
  panneau('melaminechene16', 'Mélaminé décor chêne 16 mm', 16, 2800, 2070, 650, '#bd9563', true),
  panneau('hpl13', 'Stratifié compact 13 mm', 13, 3050, 1300, 1400, '#4b5557'),
  barre('tasseau27', 'Tasseau sapin 27 × 27 mm', 27, 27, 2400, 450, '#e8c78e'),
  barre('tasseau45', 'Chevron sapin 45 × 45 mm', 45, 45, 2400, 450, '#e2bd80'),
  barre('latte18', 'Latte sapin 18 × 70 mm', 18, 70, 2400, 450, '#ecd09c'),
  barre('latte27', 'Latte sapin 27 × 70 mm', 27, 70, 2400, 450, '#e9ca93'),
  barre('montant95', 'Montant sapin 45 × 95 mm', 45, 95, 5400, 450, '#dfb97a'),
  barre('alu30', 'Profilé aluminium 30 × 30 mm', 30, 30, 2000, 900, '#aeb8bb'),
]

/** Ajoute les matériaux de base arrivés après l'enregistrement de cette liste. */
export const completerMateriaux = (l: Materiau[]): Materiau[] => {
  const manquants = MATERIAUX_DE_BASE.filter((m) => !l.some((x) => x.id === m.id))
  return manquants.length ? [...l, ...manquants] : l
}
