// Canal local entre l'application et le relais lancé par Claude. Rien n'est ouvert sur le réseau.
const os = require('node:os')
const path = require('node:path')
const { createHash } = require('node:crypto')

const utilisateur = createHash('sha256').update(os.homedir()).digest('hex').slice(0, 12)
exports.TUYAU = process.env.ATELIER_TUYAU ||
  (process.platform === 'win32' ? `\\\\.\\pipe\\atelier-van-${utilisateur}` : path.join(os.homedir(), '.atelier-van.sock'))

/** Appelle f pour chaque ligne complète reçue. */
exports.lignes = (flux, f, max = 8e6) => {
  let reste = ''
  flux.setEncoding('utf8')
  flux.on('data', (d) => {
    reste += d
    let i
    while ((i = reste.indexOf('\n')) >= 0) {
      const l = reste.slice(0, i).trim()
      reste = reste.slice(i + 1)
      if (l) f(l)
    }
    if (reste.length > max) flux.destroy(new Error('Message trop long'))
  })
}
