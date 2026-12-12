# Virtual Reflection · Three.js

Ce portage reprend les trois salles de la version PC de Virtual Reflection. Il fonctionne dans un navigateur récent avec WebGL 2, au clavier et à la souris ou sur écran tactile, en portrait et en paysage.

![Écran d’accueil dans Chromium](docs/accueil.jpg)

## Démarrage

Depuis la racine du dépôt, avec Node.js 22.12 ou plus récent et npm installé, exécuter les commandes suivantes.

```sh
cd web
npm ci
npm run dev
```

Ouvrir l’adresse indiquée par Vite. Pour tester depuis un autre appareil du même réseau, lancer `npm run dev -- --host 0.0.0.0` puis ouvrir l’adresse réseau proposée.

### Tests et version distribuable

```sh
npm test
npm run build
npm run preview
```

Le contenu de `web/dist/` se déploie sur un serveur HTTP statique, à la racine ou dans un sous-dossier. Charger le jeu par HTTP ou HTTPS pour que le navigateur puisse lire les modèles et les scènes. Les ressources et Three.js sont inclus dans le build. Les effets audio se lancent après la première interaction.

## Jouer

Choisir **Jouer** pour commencer ou **Niveaux** pour accéder directement à une salle. Guider le faisceau jusqu’au récepteur en activant simultanément les miroirs reliés à la porte. Les losanges représentent les miroirs obligatoires et le cercle représente le récepteur. Une fois les témoins allumés, utiliser **Sortir** ou sélectionner la porte ouverte.

| Action | Clavier et souris | Tactile |
| --- | --- | --- |
| Regarder autour de soi | Glisser sur la scène avec le bouton gauche ou central. Le bouton droit fonctionne aussi sans sélection. | Glisser sur la scène |
| Changer de point de vue | Cliquer sur un repère de caméra ou sur le bouton en bas à gauche | Toucher le repère ou le bouton |
| Piloter | Cliquer sur le miroir ou sur l’émetteur mobile | Toucher l’objet ou son repère |
| Déplacer selon la vue | ZQSD, WASD ou flèches | Flèches du panneau |
| Pivoter | A sur AZERTY ou Q sur QWERTY, et E. Le glisser droit règle aussi l’angle. | Boutons de rotation |
| Ajuster finement | Maintenir Maj ou donner des impulsions courtes | Appuyer brièvement pour tourner de 0,1° |
| Relâcher | Cliquer sur le décor ou sur la croix | Toucher le décor ou la croix |
| Pause | Échap, L ou le bouton de pause | Bouton de pause |
| Revenir au menu après le générique | Clic, Entrée ou Espace | Toucher l’écran |

La pause permet de reprendre, de changer de caméra, de revenir au départ, de recommencer la salle et de réduire les effets. **Effets réduits** désactive le transit animé, les coupures de lumière et le mouvement de respiration. Le jeu tient compte du réglage système de réduction des animations. Le navigateur conserve les salles réussies et les préférences audio et visuelles.

## Captures

| Salle 1 · Émetteur | Salle 2 · Miroirs |
| --- | --- |
| ![Émetteur piloté au clavier et à la souris](docs/emetteur.jpg) | ![Miroir et caméra de surveillance dans la deuxième salle](docs/salle-2.jpg) |
| **Salle 3 · Couloirs** | **Sélection des niveaux** |
| ![Couloir de la troisième salle](docs/salle-3.jpg) | ![Accès direct aux trois salles](docs/niveaux.jpg) |

| Téléphone | Téléportation | Tablette |
| --- | --- | --- |
| ![Émetteur avec les commandes tactiles](docs/telephone.jpg) | ![Transit numérique entre deux caméras](docs/transit.jpg) | ![Miroir sélectionné dans WebKit](docs/tablette.jpg) |

[Entrée de la salle 3 sur tablette dans WebKit](docs/tablette-salle-3.jpg)

<details>
<summary>Voir la fin du jeu</summary>

![Révélation de la grille de trente cellules](docs/fin.jpg)

</details>

## Origine et adaptations

- La base Unity est le commit `7a84a8d` de `port-3d`. Les fichiers `public/level1.json`, `level2.json` et `level3.json` reprennent les transformations des scènes et des prefabs actifs, les sources lumineuses, les capteurs, les points de vue et les contraintes de déplacement.
- Le calcul des rebonds utilise les intersections horizontales avec les triangles des maillages. Il conserve les limites de 25 rebonds et de 50 unités par segment. Chaque changement de pose recalcule les témoins et la porte. Les collisions de déplacement et de sélection utilisent des volumes simplifiés.
- La salle 2 comporte deux miroirs obligatoires et deux relais. Dans la salle 3, les trois miroirs sont fixes en translation. Le dernier miroir du trajet démarre décalé de 6° dans le navigateur, car les orientations importées envoient directement le rayon vers le récepteur.
- Certains angles de caméra sont ajustés pour cadrer une cible. Le bouton de caméra fait défiler les points de vue, notamment quand un repère sort du champ en portrait.
- Le rendu utilise des instances, une sélection de lumières, des textures WebP, un reflet d’environnement précalculé et des shaders spécifiques au Web. Le tracé du laser reste dynamique. L’ambiance réutilise les sons du jeu et synthétise le bourdonnement et les pulsations.
- La cinématique recrée le recul de la caméra et la grille de 6 × 5 cellules. Les effets, les matériaux et les animations sont adaptés au navigateur. Le mode casque VR historique est hors du périmètre de la version PC.
- Les tests de `test/rooms.test.js` chargent le GLB et les trois scènes utilisés par le jeu. Ils vérifient les rebonds, les solutions, les déplacements, le verrouillage, la téléportation, le mode à effets réduits et la visibilité des commandes en portrait.

## Régénérer les données Unity

Les exports sont déjà présents dans `public/`. Pour les actualiser après une modification des scènes, utiliser les commandes ci-dessous à la racine du dépôt. Le premier script requiert Python avec PyYAML, NumPy et SciPy. Le second a été testé avec Blender 4.3.

```sh
python web/tools/levels.py
blender -b --python web/tools/meshes.py
```

Ces scripts ciblent les scènes et les identifiants de meshes de ce projet. Les six textures WebP proviennent des cartes de couleur et de normales T_10, T_20 et T_47 de `Assets/Ressources/Materials/Textures/ImportedTextures`. Les polices et les MP3 sont extraits de `Assets/fonts` et `Assets/Ressources/Sound`. Les images du menu et les six faces du reflet dans `public/probe/` sont des captures du rendu web.
