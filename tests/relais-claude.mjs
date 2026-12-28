// Imite Claude, qui garde ouvert le relais lancé avec le programme de l'application.
import { spawn } from 'node:child_process'
import path from 'node:path'

/** @param insistant relance le relais dès qu'il s'arrête, comme le fait Claude. */
export function lancerRelais(exe, insistant) {
  let p, fini = false, relances = -1
  const demarrer = () => {
    if (fini) return
    relances++
    const suite = () => { p = null; if (insistant) setTimeout(demarrer, 200) }
    try {
      p = spawn(exe, [path.join(path.dirname(exe), 'resources', 'app.asar', 'electron', 'relais.cjs')], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['pipe', 'ignore', 'ignore'] })
      p.once('error', suite)
      p.once('exit', suite)
    } catch { suite() } // programme absent ou en cours de remplacement
  }
  demarrer()
  return { tourne: () => !!p && p.exitCode === null, relances: () => relances, arreter: () => { fini = true; p?.kill() } }
}
