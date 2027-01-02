// Outils proposés à un assistant vocal local (Jarvis). Leur exécution est dans src/claude/assistant.ts.
// Peu d'outils et des descriptions courtes : un petit modèle s'y trompe moins, et répond plus vite.

const texte = (description) => ({ type: 'string', description })
const cm = (description) => ({ type: 'number', description: `${description}, en centimètres` })
const COTE = { type: 'string', enum: ['gauche', 'droite'], description: 'Côté du van, si l’utilisateur en demande un' }
const POSE = texte('Nom du meuble posé, tel que donné par van_resume')
const TAILLE = { largeur_cm: cm('Largeur'), hauteur_cm: cm('Hauteur'), profondeur_cm: cm('Profondeur') }
const outil = (name, title, description, properties = {}, required = [], lecture = false) => ({
  name, title, description, inputSchema: { type: 'object', properties, required, additionalProperties: false },
  annotations: { title, readOnlyHint: lecture, destructiveHint: false, openWorldHint: false },
})

const OUTILS = [
  outil('van_resume', 'Résumer le van', 'Dit quel projet de van est ouvert, ses dimensions, les meubles posés et les autres projets. Ouvre Atelier Van si l’application est fermée.', {}, [], true),
  outil('van_ouvrir_projet', 'Ouvrir un projet', 'Ouvre un autre projet de van.', { nom: texte('Nom du projet') }, ['nom']),
  outil('van_question', 'Interroger le projet', 'Répond à une question sur le projet ouvert.', {
    sujet: { type: 'string', enum: ['electricite', 'eau_gaz', 'poids', 'solidite', 'problemes', 'courses'], description: 'electricite : autonomie de la batterie. eau_gaz : autonomie en eau et en gaz. poids : charge et équilibre. solidite : planches trop faibles. problemes : tout ce qui est à régler. courses : liste d’achats et prix.' },
  }, ['sujet'], true),
  outil('van_chercher', 'Chercher dans la bibliothèque', 'Cherche un meuble ou un équipement que l’on peut ajouter, avec sa taille.', { mots: texte('Mots cherchés, par exemple « frigo » ou « batterie 100 »') }, ['mots'], true),
  outil('van_ajouter', 'Ajouter un meuble', 'Ajoute dans le van un meuble ou un équipement de la bibliothèque. La place est choisie automatiquement.', { meuble: texte('Nom donné par van_chercher'), cote: COTE, ...TAILLE }, ['meuble']),
  outil('van_modifier', 'Modifier un meuble', 'Change la taille ou le nom d’un meuble posé. Ne donne que ce qui change.', { meuble: POSE, ...TAILLE, nouveau_nom: texte('Nouveau nom') }, ['meuble']),
  outil('van_deplacer', 'Déplacer un meuble', 'Déplace un meuble posé. Sans distance, gauche ou droite le met contre la paroi de ce côté.', {
    meuble: POSE, direction: { type: 'string', enum: ['gauche', 'droite', 'avant', 'arriere', 'haut', 'bas'] }, distance_cm: cm('Distance'),
  }, ['meuble', 'direction']),
  outil('van_retirer', 'Retirer un meuble', 'Retire un meuble posé dans le van.', { meuble: POSE }, ['meuble']),
  outil('van_annuler', 'Annuler', 'Annule le dernier changement du projet.'),
]

const CONSIGNES = `Ces outils agissent dans Atelier Van, l'application où l'utilisateur conçoit l'aménagement de son van.
Appelle van_resume avant de modifier, déplacer ou retirer, pour connaître les noms exacts. Les tailles sont en centimètres. Gauche et droite se lisent assis au volant.
Ne donne aucun chiffre qui ne vient pas d'un outil. Si un outil signale un problème ou demande une précision, dis-le à l'utilisateur au lieu de deviner.
Réponds en une ou deux phrases, à lire à voix haute. Pour une liste de courses, donne le total et les rayons, puis le détail si on te le demande.`

module.exports = { OUTILS, CONSIGNES }
