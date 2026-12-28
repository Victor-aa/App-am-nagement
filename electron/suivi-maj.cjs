// Suivi d'une mise à jour, de la recherche à l'installation. Séparé d'Electron pour être testé.

/**
 * @param majeur autoUpdater d'electron-updater
 * @param diffuser reçoit chaque nouvel état
 */
exports.suivreMaj = (majeur, version, diffuser) => {
  let etat = { version, phase: 'inconnue' }
  let suivante, enCours = false, derniere = 0
  const passer = (e) => { etat = { version, ...e }; diffuser(etat) }

  majeur.on('update-available', (i) => {
    // Déjà téléchargée : elle reste proposée. Une version encore plus récente remplace son fichier.
    if (etat.phase === 'prete' && etat.suivante === i.version) return
    suivante = i.version
    passer({ phase: 'telechargement', suivante, pourcent: 0 })
  })
  majeur.on('download-progress', (p) => {
    const pourcent = Math.floor(p.percent)
    if (etat.phase === 'telechargement' && pourcent !== etat.pourcent) passer({ phase: 'telechargement', suivante, pourcent })
  })
  majeur.on('update-not-available', () => { if (etat.phase !== 'prete') passer({ phase: 'a-jour' }) })
  majeur.on('update-downloaded', (i) => passer({ phase: 'prete', suivante: i.version }))
  majeur.on('error', (e) => {
    console.error('Mise à jour impossible', e)
    // Une recherche ratée n'enlève pas la version déjà prête.
    if (etat.phase !== 'prete') passer({ phase: 'erreur' })
  })

  return {
    etat: () => etat,
    /** Une version prête n'arrête pas les recherches : une plus récente a pu sortir. */
    async chercher() {
      if (enCours || etat.phase === 'telechargement') return etat
      enCours = true
      derniere = Date.now()
      if (etat.phase !== 'prete') passer({ phase: 'recherche' })
      try { await majeur.checkForUpdates() } catch { /* signalé par l'évènement « error » */ } finally { enCours = false }
      return etat
    },
    /** Temps écoulé depuis la dernière recherche. */
    age: () => Date.now() - derniere,
    /** Installe sans questions puis rouvre l'application. Faux si aucune version n'est prête. */
    installer() {
      if (etat.phase !== 'prete') return false
      setImmediate(() => majeur.quitAndInstall(true, true))
      return true
    },
  }
}
