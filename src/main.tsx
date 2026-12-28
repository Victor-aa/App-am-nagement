import '@fontsource-variable/hanken-grotesk'
import '@fontsource-variable/newsreader'
import './styles.css'
import { createRoot } from 'react-dom/client'
import { executer } from './claude/outils'
import { demarrer } from './etat/etat'
import { pont } from './plateforme'
import { App } from './ui/App'

createRoot(document.getElementById('racine')!).render(<App />)
void demarrer().then(() => pont.claude?.ecouter(executer))
