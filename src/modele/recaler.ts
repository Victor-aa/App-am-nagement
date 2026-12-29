// Replace les meubles quand les cotes du véhicule changent : ce qui touchait une paroi la touche encore, ce qui touchait
// un voisin le suit, et un meuble qui allait d'une paroi à l'autre prend la nouvelle largeur.
import { dehors, rangerDehors } from './exterieur'
import { instancesReelles } from './adaptation'
import { controler, largeurPour } from './controles'
import { controlerOuvertures } from './ouvertures'
import type { Instance, Meuble, V3, Vehicule } from './types'

/** Écart en dessous duquel deux faces sont considérées comme en contact. */
const CONTACT = 3
/** Un meuble à moins de cette distance de deux parois opposées était fait pour remplir l'espace. */
const AJUSTE = 12

export interface Recalage {
  instances: Instance[]
  /** Identifiants des meubles dont la place ou la taille a changé. */
  deplaces: string[]
  tailles: { id: string; avant: V3; apres: V3 }[]
  /** Problèmes qui n'existaient pas avant. */
  soucis: { id: string; texte: string }[]
}

type Boite = { min: V3; max: V3 }
function boite(i: Instance): Boite {
  const [L, H, P] = i.meuble.taille, a = (i.rotY * Math.PI) / 180
  const dx = (Math.abs(Math.cos(a)) * L + Math.abs(Math.sin(a)) * P) / 2, dz = (Math.abs(Math.sin(a)) * L + Math.abs(Math.cos(a)) * P) / 2
  return { min: [i.pos[0] - dx, i.pos[1], i.pos[2] - dz], max: [i.pos[0] + dx, i.pos[1] + H, i.pos[2] + dz] }
}
const arrondi = (x: number) => Math.round(x * 10) / 10

/** Faces du véhicule le long d'un axe, avant et après, pour un meuble donné. */
function reperes(i: Instance, avant: Vehicule, apres: Vehicule, y1: number) {
  const la = largeurPour(i, i.pos[1], avant) / 2, lb = largeurPour(i, y1, apres) / 2
  const a = avant.chargement, b = apres.chargement, r = avant.passagesRoue, s = apres.passagesRoue
  const bas = !!r && !!s && i.pos[1] < r.hauteur
  const ea = a.largeur / 2 - (r?.largeur ?? 0), eb = b.largeur / 2 - (s?.largeur ?? 0)
  return {
    x: { parois: [[-la, -lb], [la, lb]], autres: bas ? [[-ea, -eb], [ea, eb]] : [] },
    z: {
      parois: [[-a.longueur / 2, -b.longueur / 2], [a.longueur / 2, b.longueur / 2]],
      autres: bas ? [[r!.z - r!.longueur / 2, s!.z - s!.longueur / 2], [r!.z + r!.longueur / 2, s!.z + s!.longueur / 2]] : [],
    },
  }
}

export function recaler(instances: Instance[], avant: Vehicule, apres: Vehicule, tailler: (m: Meuble, t: V3) => Meuble): Recalage {
  const a = avant.chargement, b = apres.chargement
  const boites = new Map(instances.map((i) => [i.id, boite(i)]))
  const res = new Map<string, Instance>(instances.map((i) => [i.id, { ...i, pos: [...i.pos] }]))
  const fixe = { x: new Map<string, number>(), z: new Map<string, number>() }
  const tailles: Recalage['tailles'] = []

  for (const i of instances) {
    if (dehors(i.meuble)) continue
    const n = res.get(i.id)!, bt = boites.get(i.id)!
    const droit = i.rotY % 90 === 0, tourne = i.rotY % 180 !== 0
    const taille: V3 = [...i.meuble.taille]
    // En hauteur : posé sur un passage de roue, pendu au plafond, ou du sol au plafond.
    const auPlafond = Math.abs(bt.max[1] - a.hauteur) <= CONTACT, auSol = bt.min[1] <= CONTACT
    if (auPlafond && auSol) taille[1] = b.hauteur - bt.min[1]
    else if (auPlafond) n.pos[1] = Math.max(0, bt.min[1] + b.hauteur - a.hauteur)
    else if (avant.passagesRoue && apres.passagesRoue && !auSol && Math.abs(bt.min[1] - avant.passagesRoue.hauteur) <= CONTACT) n.pos[1] = apres.passagesRoue.hauteur
    const rep = reperes(i, avant, apres, n.pos[1])
    for (const axe of ['x', 'z'] as const) {
      const k = axe === 'x' ? 0 : 2, { parois, autres } = rep[axe]
      const [bas, haut] = parois
      // D'une paroi à l'autre, ou d'un passage de roue à l'autre : le meuble prend la nouvelle largeur.
      const plein = droit && (axe === 'x' ? [parois, autres] : [parois]).find(([d, f]) => d && Math.abs(bt.min[k] - d[0]) <= AJUSTE && Math.abs(f[0] - bt.max[k]) <= AJUSTE)
      if (plein) {
        const [d, f] = plein
        taille[tourne ? 2 - k : k] += f[1] - f[0] - (d[1] - d[0])
        n.pos[k] = i.pos[k] + (f[1] - f[0] + d[1] - d[0]) / 2
        fixe[axe].set(i.id, n.pos[k] - i.pos[k])
        continue
      }
      const jeuBas = bt.min[k] - bas[0], jeuHaut = haut[0] - bt.max[k]
      const touche = Math.abs(jeuBas) <= CONTACT ? bas : Math.abs(jeuHaut) <= CONTACT ? haut
        : rep[axe].autres.find(([f]) => Math.abs(bt.min[k] - f) <= CONTACT || Math.abs(bt.max[k] - f) <= CONTACT)
      if (touche) { n.pos[k] = i.pos[k] + touche[1] - touche[0]; fixe[axe].set(i.id, touche[1] - touche[0]) }
    }
    if (taille.some((t, k) => Math.abs(t - i.meuble.taille[k]) >= 0.5)) {
      const m = tailler(i.meuble, taille.map(arrondi) as V3)
      if (m.taille.some((t, k) => Math.abs(t - i.meuble.taille[k]) >= 0.5)) { n.meuble = m; tailles.push({ id: i.id, avant: i.meuble.taille, apres: m.taille }) }
    }
  }

  // De proche en proche, un meuble collé à un autre le suit ; un meuble isolé garde sa distance au bout le plus proche.
  for (const [axe, k] of [['x', 0], ['z', 2]] as const) {
    const file = [...fixe[axe].keys()]
    for (let id = file.shift(); id; id = file.shift()) {
      const w = boites.get(id)!
      for (const i of instances) {
        if (fixe[axe].has(i.id) || dehors(i.meuble)) continue
        const o = boites.get(i.id)!
        const face = [0, 1, 2].every((q) => q === k || (o.min[q] < w.max[q] - 1 && o.max[q] > w.min[q] + 1))
        if (!face || (Math.abs(o.min[k] - w.max[k]) > CONTACT && Math.abs(o.max[k] - w.min[k]) > CONTACT)) continue
        fixe[axe].set(i.id, fixe[axe].get(id)!)
        res.get(i.id)!.pos[k] = i.pos[k] + fixe[axe].get(id)!
        file.push(i.id)
      }
    }
    if (axe === 'z') for (const i of instances) if (!fixe.z.has(i.id) && !dehors(i.meuble)) res.get(i.id)!.pos[2] = i.pos[2] + (Math.sign(i.pos[2]) * (b.longueur - a.longueur)) / 2
  }

  const finales = rangerDehors(instances.map((i) => {
    if (dehors(i.meuble)) return i
    const n = res.get(i.id)!, t = boite(n)
    // Un meuble qui tient encore est ramené à l'intérieur.
    for (const [k, limite] of [[0, largeurPour(n, n.pos[1], apres) / 2], [2, b.longueur / 2]] as const) {
      const demi = (t.max[k] - t.min[k]) / 2
      if (demi <= limite) n.pos[k] = Math.min(limite - demi, Math.max(demi - limite, n.pos[k]))
    }
    n.pos = n.pos.map(arrondi) as V3
    return n.meuble === i.meuble && n.pos.every((x, k) => Math.abs(x - i.pos[k]) < 0.05) ? i : n
  }), apres)
  const alertes = (l: Instance[], v: Vehicule) => { const r = instancesReelles({ instances: l, vehicule: v }); return [...controler(r, v), ...controlerOuvertures(r, v)] }
  // Le nombre de millimètres peut changer sans que le problème soit nouveau.
  const cle = (x: { instance: string; texte: string }) => `${x.instance}|${x.texte.replace(/[\d\s\u202f]+ mm/g, '')}`
  const deja = new Set(alertes(instances, avant).map(cle))
  return {
    instances: finales, tailles,
    deplaces: finales.filter((n, k) => n !== instances[k]).map((n) => n.id),
    soucis: alertes(finales, apres).filter((x) => !deja.has(cle(x))).map((x) => ({ id: x.instance, texte: x.texte })),
  }
}
