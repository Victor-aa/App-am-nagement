import { largeurA } from '../modele/controles'
import { silhouetteDe, type Mesure, type Schema } from '../modele/mesures'
import type { Silhouette, Vehicule } from '../modele/types'
import { mm } from './commun'

type P2 = [number, number]
const trace = (l: P2[], ferme = true) => l.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('') + (ferme ? 'Z' : '')

/** Contour extérieur vu de côté : distance depuis l'avant en mm, hauteur en part de la hauteur totale. */
const PROFILS: Record<Silhouette, { capot: number; hCapot: number; pare: number; hPare: number; roue: number }> = {
  fourgonnette: { capot: 860, hCapot: 0.62, pare: 1560, hPare: 0.94, roue: 875 },
  van: { capot: 800, hCapot: 0.62, pare: 1600, hPare: 0.94, roue: 920 },
  fourgon: { capot: 620, hCapot: 0.56, pare: 1400, hPare: 0.84, roue: 948 },
}

/** Ligne de cote numérotée. `cote` décale le numéro pour qu'il ne couvre pas le trait voisin. */
function LigneCote({ a, b, u, numero, valeur, place = 0.5 }: { a: P2; b: P2; u: number; numero: number; valeur?: number; place?: number }) {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n: P2 = [(-(b[1] - a[1]) / d) * u * 1.6, ((b[0] - a[0]) / d) * u * 1.6]
  const x = a[0] + (b[0] - a[0]) * place, y = a[1] + (b[1] - a[1]) * place
  const texte = valeur === undefined ? '' : `${mm(valeur)} mm`, large = texte ? u * (6 + texte.length * 1.85) : 0
  return (
    <g className="schema-cote" strokeWidth={u * 0.45}>
      <path d={`M${a[0]} ${a[1]}L${b[0]} ${b[1]}M${a[0] - n[0]} ${a[1] - n[1]}l${2 * n[0]} ${2 * n[1]}M${b[0] - n[0]} ${b[1] - n[1]}l${2 * n[0]} ${2 * n[1]}`} />
      {texte && <rect x={x - u * 2.2} y={y - u * 2.2} width={large} height={u * 4.4} rx={u * 2.2} className="schema-fond" />}
      <circle cx={x} cy={y} r={u * 2.2} />
      <text x={x} y={y} fontSize={u * 2.7} className="schema-numero">{numero}</text>
      {texte && <text x={x + u * 3.4} y={y} fontSize={u * 3} className="schema-valeur">{texte}</text>}
    </g>
  )
}

/** Dessin du véhicule à ses cotes, avec les mesures données. Une seule mesure : sa valeur s'affiche aussi. */
export function SchemaMesure({ v, schema, montrees, valeur }: { v: Vehicule; schema: Schema; montrees: Mesure[]; valeur?: number }) {
  const c = v.chargement, d = v.dimensions, r = v.passagesRoue
  const L = d.longueur || c.longueur + 2500, W = Math.max(d.largeur, c.largeur + 120), H = Math.max(d.hauteur, c.hauteur + 400)
  const trouve = (cle: string) => montrees.find((m) => m.cle === cle)
  const seul = montrees.length === 1 ? valeur : undefined
  const titre = montrees.map((m) => `${m.numero}. ${m.nom}`).join(', ')

  if (schema === 'cote') {
    // Vu du côté gauche : l'avant est à gauche. s = distance depuis l'avant.
    const p = PROFILS[silhouetteDe(v)], u = L / 100
    const s = (z: number) => L / 2 - (c.position.z + z), y = (h: number) => H - h
    const sol = c.position.y, s0 = s(c.longueur / 2), s1 = s(-c.longueur / 2), bas = Math.min(260, sol * 0.55), roue = Math.min(330, H * 0.18)
    const caisse = `M60 ${y(bas)}L20 ${y(H * 0.4)}Q30 ${y(H * 0.5)} 160 ${y(H * 0.53)}L${p.capot} ${y(H * p.hCapot)}L${p.pare} ${y(H * p.hPare)}Q${p.pare + 260} ${y(H)} ${p.pare + 800} ${y(H)}L${L - 150} ${y(H)}Q${L - 20} ${y(H)} ${L - 15} ${y(H - 170)}L${L} ${y(bas + 120)}L${L - 40} ${y(bas)}Z`
    const vitre: P2[] = [[p.capot + 330, H * p.hCapot + 20], [p.pare + 120, H * p.hPare - 80], [Math.min(p.pare + 720, s0 - 120), H * p.hPare - 70], [Math.min(p.pare + 720, s0 - 120), H * p.hCapot + 20]]
    const zr = r ? s(r.z) : L - 900
    const longueur = trouve('longueur'), hauteur = trouve('hauteur')
    return (
      <svg className="schema" viewBox={`${-u * 3} ${-u * 3} ${L + u * 6} ${H + u * 9}`} role="img" aria-label={titre}>
        <path className="schema-tole" strokeWidth={u * 0.35} d={caisse} />
        <path className="schema-vitre" d={trace(vitre.map(([x, h]) => [x, y(h)]))} />
        <rect className="schema-dedans" strokeWidth={u * 0.35} x={s0} y={y(sol + c.hauteur)} width={s1 - s0} height={c.hauteur} />
        {r && <path className="schema-passage" strokeWidth={u * 0.3} d={`M${s(r.z + r.longueur / 2)} ${y(sol)}Q${s(r.z + r.longueur / 2)} ${y(sol + r.hauteur)} ${s(r.z)} ${y(sol + r.hauteur)}Q${s(r.z - r.longueur / 2)} ${y(sol + r.hauteur)} ${s(r.z - r.longueur / 2)} ${y(sol)}Z`} />}
        {[p.roue, zr].map((x) => <g key={x}><circle className="schema-pneu" cx={x} cy={y(roue)} r={roue} /><circle className="schema-jante" cx={x} cy={y(roue)} r={roue * 0.6} /></g>)}
        <text className="schema-mot" x={u * 2} y={H + u * 4.5} fontSize={u * 2.6}>Avant</text>
        <text className="schema-mot" x={L - u * 2} y={H + u * 4.5} fontSize={u * 2.6} textAnchor="end">Portes arrière</text>
        {longueur && <LigneCote u={u} numero={longueur.numero} valeur={seul} a={[s0, y(sol + 70)]} b={[s1, y(sol + 70)]} place={0.32} />}
        {hauteur && <LigneCote u={u} numero={hauteur.numero} valeur={seul} a={[(s0 + s1) / 2, y(sol)]} b={[(s0 + s1) / 2, y(sol + c.hauteur)]} place={0.62} />}
      </svg>
    )
  }

  if (schema === 'dessus') {
    // Vu de dessus, arrière en bas : on regarde vers la cabine, la gauche du van est à gauche.
    const u = (W + 500) / 60, cab = 520
    const uc = u * (montrees.length > 1 ? 1.05 : 0.75)
    const y = (z: number) => c.longueur / 2 - z + cab, fin = y(-c.longueur / 2)
    const l = c.largeur / 2, e = r ? l - r.largeur : l
    const entre = trouve('entre'), arriere = trouve('passage_arriere'), long = trouve('passage_longueur')
    const w = W / 2, za = r ? y(r.z - r.longueur / 2) : 0, zb = r ? y(r.z + r.longueur / 2) : 0
    return (
      <svg className="schema" viewBox={`${-w - 250} ${-u} ${W + 500} ${fin + 90 + u * 5}`} role="img" aria-label={titre}>
        <path className="schema-tole" strokeWidth={u * 0.25} d={`M${-w} 0V${fin + 20}Q${-w} ${fin + 90} ${-w + 70} ${fin + 90}H${w - 70}Q${w} ${fin + 90} ${w} ${fin + 20}V0`} />
        {[-1, 1].map((k) => <g key={k}><rect className="schema-siege" x={k * w * 0.46 - 230} y={60} width={460} height={cab - 210} rx={70} /><rect className="schema-siege" x={k * w * 0.46 - 230} y={cab - 170} width={460} height={110} rx={50} /></g>)}
        <rect className="schema-dedans" strokeWidth={u * 0.25} x={-l} y={cab} width={2 * l} height={c.longueur} />
        <path className="schema-portes" strokeWidth={u * 0.5} d={`M${-l} ${fin + 45}H-15M15 ${fin + 45}H${l}`} />
        {r && [-1, 1].map((k) => <rect key={k} className="schema-passage" strokeWidth={u * 0.2} x={k < 0 ? -l : e} y={zb} width={Math.max(1, r.largeur)} height={za - zb} rx={30} />)}
        <text className="schema-mot" x={0} y={cab + u * 3} fontSize={uc * 2.2} textAnchor="middle">Cloison ou sièges</text>
        <text className="schema-mot" x={0} y={fin + 90 + u * 2.6} fontSize={uc * 2.2} textAnchor="middle">Portes arrière</text>
        {r && entre && <LigneCote u={uc} numero={entre.numero} valeur={seul} a={[-e, (za + zb) / 2]} b={[e, (za + zb) / 2]} place={0.42} />}
        {r && arriere && <LigneCote u={uc} numero={arriere.numero} valeur={seul} a={[-e + 70, fin]} b={[-e + 70, za]} />}
        {r && long && <LigneCote u={uc} numero={long.numero} valeur={seul} a={[-e + (entre ? 230 : 40), za]} b={[-e + (entre ? 230 : 40), zb]} place={entre ? 0.8 : 0.5} />}
      </svg>
    )
  }

  // Coupe vue de l'arrière.
  const u = (W + 200) / 60, sol = c.position.y, w = W / 2
  const y = (h: number) => H - sol - h
  const profil = [...(c.profil?.length ? c.profil : [{ hauteur: 0, largeur: c.largeur }, { hauteur: c.hauteur, largeur: c.largeur }])].sort((a, b) => a.hauteur - b.hauteur)
  const droite = profil.map((p): P2 => [p.largeur / 2, y(p.hauteur)])
  const dedans = trace([...droite, ...droite.map(([x, h]): P2 => [-x, h]).reverse()])
  const haut = Math.max(largeurA(v, c.hauteur) / 2 + 60, w * 0.8), ceinture = H * 0.55, bas = Math.min(260, sol * 0.55)
  const ext = (h: number) => H - h
  const passage = trouve('passage_hauteur'), entre = trouve('entre')
  const e = r ? c.largeur / 2 - r.largeur : 0
  const largeurs = montrees.filter((m) => m.hauteur !== undefined)
  return (
    <svg className="schema" viewBox={`${-w - 100} ${-u} ${W + 200} ${H + u * 2}`} role="img" aria-label={titre}>
      {[-1, 1].map((k) => <rect key={k} className="schema-pneu" x={k < 0 ? -w + 50 : w - 250} y={ext(450)} width={200} height={450} rx={50} />)}
      <path className="schema-tole" strokeWidth={u * 0.25} d={`M${-w + 30} ${ext(bas)}Q${-w} ${ext(ceinture * 0.7)} ${-w} ${ext(ceinture)}L${-haut} ${ext(H - 130)}Q${-haut + 20} ${ext(H)} ${-haut + 190} ${ext(H)}H${haut - 190}Q${haut - 20} ${ext(H)} ${haut} ${ext(H - 130)}L${w} ${ext(ceinture)}Q${w} ${ext(ceinture * 0.7)} ${w - 30} ${ext(bas)}Z`} />
      <path className="schema-dedans" strokeWidth={u * 0.25} d={dedans} />
      {r && [-1, 1].map((k) => <path key={k} className="schema-passage" strokeWidth={u * 0.2} d={`M${k * e} ${y(0)}V${y(r.hauteur - 40)}Q${k * e} ${y(r.hauteur)} ${k * (e + 40)} ${y(r.hauteur)}H${(k * largeurA(v, r.hauteur)) / 2}L${(k * largeurA(v, 0)) / 2} ${y(0)}Z`} />)}
      {largeurs.map((m) => {
        const h = m.hauteur === null ? c.hauteur : Math.min(m.hauteur!, c.hauteur), l = largeurA(v, h) / 2
        const trait = y(m.hauteur === null ? h - u * 0.9 : h === 0 ? u * 0.9 : h)
        return <g key={m.cle}>
          {montrees.length === 1 && !!m.hauteur && <>
            {[-1, 1].map((k) => <rect key={k} className="schema-ruban" x={k * l - (k > 0 ? 34 : 0)} y={trait - 28} width={34} height={56} />)}
            <path className="schema-repere" strokeWidth={u * 0.2} d={`M${l * 0.72} ${y(0)}V${trait}`} />
            <text className="schema-mot" x={l * 0.72 - u * 0.8} y={(y(0) + trait) / 2} fontSize={u * 1.7} textAnchor="end">{mm(m.hauteur)} mm de haut</text>
          </>}
          <LigneCote u={u * 0.75} numero={m.numero} valeur={seul} a={[-l, trait]} b={[l, trait]} place={montrees.length > 1 ? 0.5 : 0.4} />
        </g>
      })}
      {r && passage && <LigneCote u={u * 0.75} numero={passage.numero} valeur={seul} a={[-e + 60, y(0)]} b={[-e + 60, y(r.hauteur)]} />}
      {r && entre && <LigneCote u={u * 0.75} numero={entre.numero} valeur={seul} a={[-e, y(150)]} b={[e, y(150)]} />}
    </svg>
  )
}
