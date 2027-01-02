# Atelier Van

Concevoir l'aménagement de son van en 3D : véhicule, meubles, matériaux et plans de découpe. Un seul code donne l'application Windows et le site web, https://victor-aa.github.io/App-am-nagement/.

## Utiliser

- **Projets** : l'accueil liste les projets, enregistrés automatiquement. Un nouveau projet part d'un véhicule de la bibliothèque, d'un GLB importé ou de cotes saisies, à partir desquelles l'application dessine le van.
- **Guide** : au premier lancement, une visite fait modifier un projet d'exemple, étape par étape. Le bouton « ? » rouvre le guide et montre où faire chaque étape, l'une après l'autre.
- **Comparer** : depuis l'accueil, deux projets côte à côte, avec des vues 3D liées, de jour ou lits dépliés, et leur prix, leur poids et la place qu'ils laissent. Rien n'est modifié.
- **Vues** : portes qui s'ouvrent, parois à masquer (toit, côtés, arrière), visite de l'intérieur, aménagement seul.
- **Véhicule** : 51 véhicules intégrés (50 fourgons et ludospaces, et la Volkswagen Golf Plus de 2005), ou import d'un fichier GLB. Les cotes intérieures se corrigent après mesure.
- **Mesurer une distance** : hauteur sous plafond, espace libre devant un meuble ou distance entre deux points, à tout moment dans la vue 3D (touche M).
- **Mesurer mon van** : une mesure à la fois, avec un schéma, ou sur une fiche PDF à emporter. La maquette, la place des meubles et les découpes suivent les cotes relevées ; l'habillage encore à poser est déduit.
- **Isolation et habillage** : isolant, tasseaux, panneau et revêtement au choix pour les parois, le plafond et le plancher. Les surfaces, le prix, le poids et la place perdue sont calculés, la vue 3D et la place des meubles suivent. Colle, vis, adhésif et pare-vapeur ne sont pas comptés.
- **Déplacer et changer la taille** : un meuble choisi se glisse, se pousse avec une flèche ou se tourne ; en mode « Taille », une poignée change une cote et un coin agrandit tout ensemble. Il se colle aux parois et aux voisins, la face collée s'allume. Alt : au millimètre ; Maj : une seule direction ; Échap : annuler. Les calculs sont dans `src/modele/aimants.ts`.
- **Atelier meuble** : création et modification de meubles, pièce par pièce, au millimètre. Sans pièce choisie, « Étirer » change la taille du meuble entier.
- **Adapter à la paroi** : le meuble choisi est recoupé selon la courbe du véhicule ; les pièces recoupées ont leur dessin coté dans les plans de découpe.
- **Images** : huit points de vue tout prêts ou celui de son choix, quatre ambiances et quatre formats, à enregistrer en JPEG ou à copier. Le rendu est affiné en plusieurs passages, sans soleil ni ombre portée ; le projet n'est pas modifié.
- **Équipements** : électricité, cuisine, eau, chauffage, avec plusieurs modèles à leurs vraies cotes (batteries de 20 à 300 Ah, cartouches et bouteilles de gaz, jerricans, réservoirs…). Le poids, le prix et l'autonomie suivent le modèle choisi. Chacun apporte à la liste ses câbles, fusibles et raccords, estimés d'après sa puissance et les longueurs indiquées ; à faire vérifier avant de brancher.
- **Personnages** : une femme ou un homme à sa taille et à sa hauteur de buste, debout, assis ou allongé. L’application cherche la meilleure place, déplie le lit au besoin et dit ce qui reste au-dessus de la tête ou au bout des pieds, ou ce qui gêne. Ils ne comptent ni dans le poids ni dans les achats.
- **Poids et équilibre** : charge comparée au maximum de la carte grise, partage entre l'avant et l'arrière, la gauche et la droite, avec l'eau, les passagers et les bagages. Alerte en cas de dépassement ou de déséquilibre.
- **Volume de rangement** : litres dans les tiroirs, placards, coffres et soutes, en tout et meuble par meuble, une fois retirés les planches, les appareils posés dedans et les passages de roue. Un meuble se décoche pour ne pas être compté ; frigos et glacières sont à part. Le calcul part des pièces (`src/modele/rangement.ts`), donc il vaut aussi pour les meubles créés ou recoupés.
- **Solidité** : prévient si une étagère, un plateau, une assise, un sommier ou une latte plie trop ou risque de casser, et propose un appui, une épaisseur ou un autre panneau. Estimation : les vis, les colles, les pieds, les ferrures, les pièces inclinées et la fixation au van ne sont pas vérifiés.
- **Autonomie électrique** : consommation par jour des appareils placés, appareils courants à ajouter depuis une liste, jours tenus par la batterie, panneau solaire et batterie à prévoir selon le mois et la région. Consommations et soleil sont des estimations modifiables.
- **Planche et table** : une planche se pose entre deux caissons de même hauteur et en prend la taille toute seule. Elle porte le couchage la nuit ; le jour, elle se monte en table sur un pied amovible, qui se range dessous, ou se range debout le long du caisson.
- **Extérieur** : fenêtres projetables, coulissantes ou collées, lanterneau, store, galerie, barres de toit et panneaux solaires. Ils suivent la forme de la carrosserie, la tôle se découpe vraiment dans la vue 3D, et une fenêtre posée sur une porte bouge avec elle. Une fenêtre se tire à la souris d'un côté du van à l'autre ou jusqu'aux portes arrière, ou s'y pose d'un clic. La fiche donne la découpe à faire ; la place exacte des renforts du van n'est pas connue.
- **Eau et gaz** : jours tenus par l'eau propre, les eaux usées et le gaz selon le nombre de personnes, les douches et la cuisson, et taille des réserves à prévoir. Les quantités de départ sont des estimations modifiables.
- **Vérification** : une liste de ce qui coince, du plus grave au simple conseil. Place des meubles, portes du van bouchées, passages étroits, solidité, aération et gaz, eau, électricité, poids. Chaque point se met de côté, et ce qui est estimé est indiqué. Pour ajouter un contrôle : une fonction dans `SOURCES` (`src/modele/verification.ts`).
- **Bois et découpe** : liste de courses avec prix indicatifs modifiables, plans de découpe avec l'ordre des coupes, export PDF et CSV.
- **Schéma électrique** : dans l'onglet Montage, qui se branche où, avec chaque câble numéroté (section, longueur, fusible, perte), ce qui manque, ce qu'il reste à acheter et l'ordre de branchement ; à imprimer ou en PDF. Il part des mêmes courants que la liste de courses (`courantDe` dans `src/modele/equipements.ts`) : un nouvel appareil électrique s'y déclare, et `src/modele/cablage.ts` dit où il se branche. Schéma estimé, à faire vérifier.
- **Montage** : une notice par meuble, étape par étape, avec dessins, repères des plans de découpe, perçages et quincaillerie ; à imprimer ou en PDF. L'ordre vient de la géométrie (`src/modele/notice.ts`), donc il vaut aussi pour les meubles créés, recoupés ou ouvrables.
- **Claude** : bouton « Claude », puis « Relier Claude ». Un meuble décrit à Claude Code ou à l'application Claude de l'ordinateur est créé dans la fenêtre.
- **Assistant vocal** : un assistant qui tourne sur l'ordinateur avec un petit modèle local (Hermes Agent, par exemple) peut interroger et modifier le projet ouvert, avec des outils plus simples que ceux de Claude. Voir « Relier un assistant vocal ».

- **Téléphone et tablette** : le site s'aménage aussi au doigt. Sous 960 px, les colonnes deviennent un volet sous la vue 3D (`src/mobile.css`, `src/ui/volet.ts`) ; un doigt tourne la vue, deux doigts zooment, et seul le meuble déjà choisi se déplace (`src/scene/doigt.ts`). Il s'installe sur l'écran d'accueil ; il faut être en ligne pour l'ouvrir.
- **Partager** : un lien ouvre une visite 3D du van, sur ordinateur ou téléphone. Le van est écrit dans l'adresse elle-même (`src/modele/partage.ts`) : pas de serveur. Prix, poids, relevé de mesures et dossier d’homologation n’y sont pas. Le même bouton enregistre le projet dans un fichier `.van`, qui passe de l'application au site et inversement.
- **Mises à jour** : l'application installée télécharge les nouvelles versions en arrière-plan. Le bouton « Mettre à jour » apparaît quand l'une d'elles est prête.

## Relier un assistant vocal

L'assistant doit savoir lancer un serveur MCP. Il lui faut le programme de l'application, le relais, et l'option `--assistant` qui choisit les outils réduits. Pour Hermes Agent, dans `config.yaml` (le dossier dépend de l'installation) :

```yaml
mcp_servers:
  atelier_van:
    command: 'C:\Users\<nom>\AppData\Local\Programs\Atelier Van\Atelier Van.exe'
    args: ['C:\Users\<nom>\AppData\Local\Programs\Atelier Van\resources\app.asar\electron\relais.cjs', '--assistant']
    env: { ELECTRON_RUN_AS_NODE: '1' }
```

Les outils désignent les meubles par leur nom, parlent en centimètres et répondent en phrases courtes. Quand plusieurs meubles correspondent, ils renvoient la question au lieu de choisir. Chaque changement s'annule avec Ctrl+Z ou en le demandant. Leur description est dans `electron/outils-assistant.cjs`, leur exécution dans `src/claude/assistant.ts`.

## Droits

Tous droits réservés, voir [LICENSE](LICENSE). Ce dépôt est lisible mais n'est pas un logiciel libre.

Les mentions légales, les conditions d'utilisation et la confidentialité sont dans `src/ui/Mentions.tsx` ; `EDITEUR` et `CONTACT` y sont à remplir avant toute vente, publicité ou affiliation. `outils/licences.ts` réunit les licences des bibliothèques dans `licences-tierces.txt` à chaque construction, et l'arrête si une nouvelle bibliothèque n'y est pas.

## Publier une version

Augmenter `version` dans `package.json` et l'envoyer sur `main` (`npm version 0.5.0 --no-git-tag-version`). GitHub fabrique l'installateur, l'essaie, essaie la mise à jour depuis une version plus ancienne, puis publie la version. Sans changement de numéro, rien n'est publié.

L'application lit les versions publiées sans identifiant : le dépôt indiqué dans `build.publish` doit être public.

## Site web

`.github/workflows/site.yml` construit le site, l'essaie dans Chrome et le met en ligne sur GitHub Pages à chaque envoi sur `main`. Une fois, dans le dépôt : Settings > Pages > Source > GitHub Actions.

Ce qui change entre les deux passe par `src/plateforme.ts` (`pont`, `enLigne`) : dans un navigateur, les projets vont dans IndexedDB et le PDF passe par l'impression. Un seul onglet à la fois modifie les projets (`src/web/navigateur.ts`).

Après avoir ajouté ou changé le GLB d'un véhicule, refaire son image : `node outils/apercus-vehicules.mjs identifiant`.

## Développer

```
npm install
npm test          # calculs : meubles, débit, découpe, placement
npm run dev       # site, dans le navigateur
npm run app       # construit et ouvre l'application
npm run windows   # fabrique l'installateur dans livraison/
```

Fabriquer l'installateur depuis Linux demande Wine (32 et 64 bits).

## Organisation

| Dossier | Contenu |
| --- | --- |
| `src/modele` | Données, meubles prêts, redimensionnement, débit, contrôles de placement |
| `src/optim` | Optimisation des découpes, dans un fil séparé |
| `src/scene` | Affichage et manipulation 3D (Three.js) |
| `src/ui` | Écrans (React) |
| `src/etat` | État de l'application, annulation, fichiers |
| `src/web` | Ce qui ne sert que dans un navigateur |
| `src/claude` | Exécution des demandes de Claude et de l'assistant vocal |
| `electron` | Fenêtre Windows, accès au disque, serveur MCP pour Claude (`relais.cjs`, `outils.cjs`) |
| `public/vehicules` | Catalogue et modèles 3D des véhicules |

Les modèles d'équipements (cotes, poids, contenance) sont dans `src/modele/equipements.ts`, leurs dessins dans `src/scene/appareils.ts`. Les prix indicatifs et leurs sources sont dans `src/modele/prix.ts` ; changer `RELEVE` quand ils sont relevés à nouveau.

Les personnages viennent de MakeHuman (CC0) ; `public/personnages/LICENCES.md` dit comment les refaire. Leur squelette et leurs postures sont dans `src/modele/personnage.ts`, partagés par le dessin et la vérification.

Les matériaux d'isolation et d'habillage (épaisseur, poids, conductivité) sont dans `src/modele/habillage.ts`. Le véhicule d'un projet isolé porte les cotes du van fini ; celles d'avant sont dans `vehicule.habille.nu`.

Les masses publiées des véhicules et leurs sources sont dans `src/modele/masses.ts` ; un véhicule absent demande les chiffres de la carte grise.

Les consommations de départ, l'ensoleillement (NASA POWER) et leurs sources sont dans `src/modele/electricite.ts` ; ceux de l'eau et du gaz dans `src/modele/eauGaz.ts`.

Les équipements extérieurs portent `toit` ou `flanc` dans `src/modele/equipements.ts`. Leur place et leurs contrôles sont dans `src/modele/exterieur.ts`, leurs dessins dans `src/scene/dessins-dehors.ts`, leur pose sur la carrosserie dans `src/scene/dehors3d.ts` et la découpe dans `src/scene/coupe.ts` (12 ouvertures au plus à l'image).

La place à garder pour l’air des appareils à compresseur vient du champ `aeration` de leur modèle (grilles, distances, source) ; `src/modele/aeration.ts` cherche ce qui la gêne.

Le calcul de solidité est dans `src/modele/solidite.ts` (appuis lus dans la géométrie, charges, seuils), la flexion dans `src/modele/flexion.ts`, les valeurs des bois et leurs sources dans `src/modele/resistance.ts`. Un nouveau matériau de base doit y être reconnu à son nom.

Toutes les longueurs sont en millimètres. Le format du catalogue est décrit par le type `Vehicule` dans `src/modele/types.ts`.
Les modèles de véhicules sont dessinés d'après des photos et les cotes publiées, non officiels et sans logo ; certaines cotes sont estimées (`cotes_estimees`).
