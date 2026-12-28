# Atelier Van

Application Windows pour concevoir l'aménagement de son van en 3D : véhicule, meubles, matériaux et plans de découpe.

## Utiliser

- **Vues** : portes qui s'ouvrent, parois à masquer (toit, côtés, arrière), visite de l'intérieur, aménagement seul.
- **Véhicule** : 50 véhicules intégrés, ou import d'un fichier GLB. Les cotes intérieures se corrigent après mesure.
- **Atelier meuble** : création et modification de meubles, pièce par pièce, au millimètre.
- **Bois et découpe** : quantités à acheter, plans de découpe avec l'ordre des coupes, export PDF et CSV.

## Développer

```
npm install
npm test          # calculs : meubles, débit, découpe, placement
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
| `electron` | Fenêtre Windows et accès au disque |
| `public/vehicules` | Catalogue et modèles 3D des véhicules |

Toutes les longueurs sont en millimètres. Le format du catalogue est décrit par le type `Vehicule` dans `src/modele/types.ts`.
Les modèles de véhicules sont des volumes simplifiés, non officiels ; certaines cotes sont estimées (`cotes_estimees`).
