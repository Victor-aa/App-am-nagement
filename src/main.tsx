import '@fontsource/barlow/400.css'
import '@fontsource/barlow/500.css'
import '@fontsource/barlow/600.css'
import '@fontsource/barlow-condensed/500.css'
import '@fontsource/barlow-condensed/600.css'
import './styles.css'
import { createRoot } from 'react-dom/client'
import { executer } from './claude/outils'
import { demarrer } from './etat/etat'
import { pont } from './plateforme'
import { App } from './ui/App'

createRoot(document.getElementById('racine')!).render(<App />)
void demarrer().then(() => pont.claude?.ecouter(executer))
