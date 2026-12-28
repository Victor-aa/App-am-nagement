import '@fontsource-variable/hanken-grotesk'
import '@fontsource-variable/newsreader'
import './styles.css'
import { createRoot } from 'react-dom/client'
import { executer } from './claude/outils'
import { demarrer } from './etat/etat'
import { pont } from './plateforme'
import { matieresPretes } from './scene/matieres'
import { App } from './ui/App'

// Les photos des bois et des tissus d'abord : vignettes et meubles se dessinent ensuite en une fois.
void matieresPretes().finally(() => createRoot(document.getElementById('racine')!).render(<App />))
void demarrer().then(() => pont.claude?.ecouter(executer))
