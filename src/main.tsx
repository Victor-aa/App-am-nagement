import '@fontsource-variable/hanken-grotesk'
import '@fontsource-variable/newsreader'
import './styles.css'
import './site.css'
import { createRoot } from 'react-dom/client'
import { executer } from './claude/outils'
import { demarrer, ouvrirProjet } from './etat/etat'
import { enLigne, pont } from './plateforme'
import { matieresPretes } from './scene/matieres'
import { App } from './ui/App'
import { AutreOnglet } from './ui/Site'
import { Visite } from './ui/Visite'
import { prendreLaMain } from './web/navigateur'
// En dernier : il adapte tout ce qui précède aux petits écrans.
import './mobile.css'

const racine = createRoot(document.getElementById('racine')!)
const visite = enLigne ? /^#visite=(.*)$/.exec(location.hash) : null
// Un lien de visite collé dans un onglet déjà ouvert ne recharge pas la page tout seul.
if (enLigne) addEventListener('hashchange', () => { if (visite || location.hash.startsWith('#visite=')) location.reload() })

// Les photos des bois et des tissus d'abord : vignettes et meubles se dessinent ensuite en une fois.
if (visite) void matieresPretes().finally(() => racine.render(<Visite texte={visite[1]} />))
else {
  let ailleurs = false
  const pret = enLigne ? prendreLaMain(() => { ailleurs = true; racine.render(<AutreOnglet />) }) : Promise.resolve()
  void matieresPretes().finally(() => { if (!ailleurs) racine.render(<App />) })
  void pret.then(demarrer).then(async () => {
    // Page rechargée, ou copie d'une visite : on retrouve le projet ouvert.
    const id = enLigne && (history.state?.projet as string | undefined)
    if (id) await ouvrirProjet(id).catch(() => history.replaceState(null, ''))
    await pont.claude?.ecouter(executer)
  })
}
