# Virtual Reflection · Three.js

Ce portage reprend les trois salles d’origine et ajoute un quatrième niveau au tracé fixe, commun avec Unity. Il fonctionne dans un navigateur récent avec WebGL 2, au clavier et à la souris ou sur écran tactile, en portrait et en paysage.

![Écran d’accueil dans Chromium](docs/accueil.jpg)

[Voir l’accueil sur téléphone](docs/accueil-telephone.jpg) · [Voir le choix du niveau](docs/niveaux.jpg)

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

Choisir **Jouer** pour commencer ou **Niveaux** pour accéder directement à une salle. Le point d’interrogation en haut à droite ouvre les commandes du jeu. Guider le faisceau jusqu’au récepteur en activant simultanément les miroirs reliés à la porte. Dans les trois premières salles, les losanges représentent les miroirs obligatoires et le cercle représente le récepteur. Une fois les témoins allumés, utiliser **Sortir** ou sélectionner la porte ouverte.

| Action | Clavier et souris | Tactile |
| --- | --- | --- |
| Regarder autour de soi | Glisser sur la scène avec le bouton gauche ou central. Le bouton droit fonctionne aussi sans sélection. | Glisser sur la scène |
| Changer de point de vue | Cliquer sur une caméra visible dans le décor | Toucher la caméra |
| Piloter | Cliquer sur le miroir ou sur l’émetteur mobile | Toucher l’objet ou son repère |
| Déplacer selon la vue | ZQSD, WASD ou flèches | Flèches du panneau |
| Pivoter | A sur AZERTY ou Q sur QWERTY, et E. Le glisser droit règle aussi l’angle. | Boutons de rotation |
| Ajuster finement | Maintenir Maj ou donner des impulsions courtes | Appuyer brièvement pour tourner de 0,1° |
| Relâcher | Cliquer sur le décor ou sur la croix | Toucher le décor ou la croix |
| Pause | Échap, L ou le bouton de pause | Bouton de pause |
| Revenir au menu après le générique | Clic, Entrée ou Espace | Toucher l’écran |

La pause permet de reprendre, de revenir à la caméra précédente ou au départ, de recommencer la salle et de réduire les effets. **Effets réduits** désactive le transit animé, les coupures de lumière et le mouvement de respiration. Le jeu tient compte du réglage système de réduction des animations. Le navigateur conserve les salles réussies et les préférences audio et visuelles.

## Salle 4 · La galerie de retour

[Ouvrir la salle 4](https://mathispct.github.io/Virtual-Reflection/?niveau=4) ou sortir de la salle 3. Dès l’entrée, on aperçoit une porte fermée et un récepteur éteint. Repère les caméras suspendues pour remonter jusqu’à la source. Les six miroirs pivotent et deux d’entre eux coulissent sur un rail. Chaque pression sur une flèche déplace le miroir d’un cran.

Un seul objectif s’affiche sous le numéro de salle. Les repères apparaissent au survol des objets ou quand on les sélectionne au clavier. Sur écran tactile, touche directement le miroir ou la caméra. **Pause → Recommencer** remet les miroirs en place, referme la grille et éteint la source cyan. Les anciens liens comportant une graine ouvrent ce même niveau.

<details>
<summary>Comprendre le trajet de la lumière</summary>

Le verrou rouge ouvre la grille et fait monter le miroir sur rail. Il reste actif quand on redirige le premier faisceau vers la passerelle.

Dès que le rouge atteint le transformateur, la source cyan s’allume et ses trois miroirs se déploient. Une caméra en hauteur permet de voir les deux voyants du transformateur. Quand les deux couleurs arrivent ensemble, un rayon blanc repart vers le récepteur de l’entrée. La cloison se lève et révèle un raccourci par le conduit central.

</details>

Le [plan partagé avec Unity](../Assets/Resources/Level4.json) fixe les volumes, les points de vue et les miroirs. Les [éléments de décor](src/facility.js) reprennent les maillages des salles d’origine. [chambers.js](src/chambers.js) calcule les réflexions et [chamber-optics.js](src/chamber-optics.js) relie le circuit aux objets de la scène. Les tests parcourent le niveau en visant les caméras visibles, en paysage et en portrait. Ils vérifient aussi dans les deux sens que la trajectoire passe sous les plafonds et le linteau de la grille.

## Ambiance sonore

Comme dans [BackroomsAmbience.cs](../Assets/Scripts/Ambience/BackroomsAmbience.cs), la tension dépend de tous les capteurs éclairés, y compris les relais. Elle monte et redescend progressivement. Le déverrouillage de la porte fixe sa cible au maximum.

- Dans les salles, la piste stéréo `deep_steampunk_1` tourne en boucle au niveau du prefab Unity. Le bourdonnement à 100 Hz et ses harmoniques suivent l’alimentation des néons. Les grésillements marquent les vacillements, les pannes et le retour du courant.
- Au-delà de 35 % de tension, deux pulsations graves espacées de 220 ms deviennent audibles. Le rythme s’accélère jusqu’à 115 battements par minute. La musique de fin `mausic_loop` arrive en fondu sur quatre secondes.
- Le bouton de son coupe toutes les pistes. La pause garde l’ambiance active. Changer d’onglet suspend le son. **Effets réduits** conserve les variations sonores et désactive les variations de lumière et de vignette dans les salles.

Pour écouter la progression, commencer dans la salle 1 puis orienter le laser vers les miroirs. Le casque permet de mieux entendre les graves à 48 et 55 Hz.

## Captures

| Salle 1 · Émetteur | Salle 2 · Miroirs |
| --- | --- |
| ![Émetteur piloté au clavier et à la souris](docs/emetteur.jpg) | ![Miroir et caméra de surveillance dans la deuxième salle](docs/salle-2.jpg) |
| **Salle 3 · Couloirs** | **Sélection des niveaux** |
| ![Couloir de la troisième salle](docs/salle-3.jpg) | ![Accès aux salles](docs/niveaux.jpg) |
| **Salle 4 · Passerelle** | **Salle 4 · Transformateur** |
| ![Source et verrou de la galerie rouge](docs/salle-4.jpg) | ![Le rouge et le cyan donnent un faisceau blanc](docs/transformateur.jpg) |

| Téléphone | Téléportation | Tablette |
| --- | --- | --- |
| ![Émetteur avec les commandes tactiles](docs/telephone.jpg) | ![Transit numérique entre deux caméras](docs/transit.jpg) | ![Miroir sélectionné dans WebKit](docs/tablette.jpg) |

[Rebond sur téléphone dans WebKit](docs/rebond-telephone.jpg) · [Entrée de la salle 3 sur tablette dans WebKit](docs/tablette-salle-3.jpg)

<details>
<summary>Voir la fin du jeu</summary>

![Révélation de la grille de trente cellules](docs/fin.jpg)

</details>

## Comparatif graphique

Les deux versions web ont été capturées dans Chromium en 1 152 × 648, depuis la même caméra et avec la même orientation des miroirs. La colonne de gauche montre la version [f71a899](https://github.com/MathisPct/Virtual-Reflection/commit/f71a899ea5b434f0ebcb2209fed4ad462975cccd).

| Avant | Après |
| --- | --- |
| ![Salle 2, caméra 05 avant](docs/avant-rebond.jpg) | ![Salle 2, halo et point de rebond](docs/rebond.jpg) |
| ![Salle 3, caméra 07 avant](docs/avant-salle-3.jpg) | ![Salle 3, éclairage des néons et brume orangée](docs/salle-3.jpg) |

## Rendu

- Les projecteurs reprennent les positions et les angles d’ouverture des scènes Unity. Au chargement, `lighting.js` calcule une grille de lumière à partir des petits projecteurs et des bandes lumineuses des maillages. Les éléments mobiles utilisent cette grille en temps réel. Les grandes sources et jusqu’à cinq points d’impact du laser sont éclairés individuellement.
- La première salle garde sa brume froide. Les trois suivantes reprennent la brume orange d’Unity, atténuée à courte distance pour garder les commandes et les récepteurs visibles. Les métaux utilisent les cartes de brillance du projet. Les miroirs gardent le matériau opaque `Wall` et dévient le laser selon la normale de la face touchée.
- `post.js` applique des ombres de contact calculées en espace écran, un halo à plusieurs échelles, une courbe de contraste inspirée d’ACES et un anticrénelage FXAA. Le calcul se fait en HDR si le navigateur accepte les cibles flottantes, avec une variante 8 bits dans le cas contraire. Sur écran tactile, les ombres utilisent huit échantillons par point au lieu de quatorze. La résolution interne est plafonnée à 1,35 million de pixels sur écran tactile et à 3,15 millions sur ordinateur.

## Origine et adaptations

- La base Unity est le commit `7a84a8d` de `port-3d`. Les fichiers `public/menu.json`, `public/level1.json`, `level2.json` et `level3.json` reprennent les transformations des scènes et des prefabs actifs, les sources lumineuses, les capteurs, les points de vue et les contraintes de déplacement.
- Le menu reprend le décor de `Menu.unity`, les boutons orange et le fond à alvéoles de `Assets/Sprites`. Le panneau incurvé utilise `fond5` en paysage et la variante plus étroite `fond7` en portrait. Les libellés français restent accessibles au clavier et au toucher.
- Dans les trois salles d’origine, le calcul des rebonds utilise les intersections horizontales avec les triangles des maillages. Il conserve les limites de 25 rebonds et de 50 unités par segment. Chaque changement de pose recalcule les témoins et la porte. Les collisions de déplacement et de sélection utilisent des volumes simplifiés.
- La salle 2 comporte deux miroirs obligatoires et deux relais. Dans la salle 3, les trois miroirs pivotent sur place. L’export reprend les rotations des faces enregistrées dans la scène Unity, y compris celle du miroir suspendu. Seul le premier miroir du trajet reçoit le faisceau au départ.
- Les changements de vue et la rotation libre gardent l’horizon stable. Dans la salle 3, suis les caméras des couloirs jusqu’à l’émetteur puis reviens vers le récepteur. La caméra 02 cadre les deux miroirs du fond, même en portrait, et la caméra 08 regarde dans l’axe du couloir.
- Web Audio programme les sons indépendamment du rendu. Un compresseur limite les crêtes lorsque plusieurs effets se superposent. Le scintillement utilise un bruit interpolé et ses variations visuelles rapides sont atténuées.
- La cinématique recrée le recul de la caméra et la grille de 6 × 5 cellules. Les effets, les matériaux et les animations sont adaptés au navigateur. Le mode casque VR historique est hors du périmètre de la version PC.
- Les tests de `test/ambience.test.js` vérifient les fréquences, le double battement, la montée et la baisse de tension, les coupures et le mode muet.
- Les tests de `test/rooms.test.js` chargent le GLB, le menu, les trois salles d’origine et la galerie de retour. Ils vérifient la portée et l’orientation des projecteurs, la réinitialisation de la lumière et de la brume entre les salles, le cadrage du panneau après rotation de l’écran, les rebonds, les solutions, les déplacements, le verrouillage, la téléportation, le mode à effets réduits et la visibilité des commandes en portrait.

## Régénérer les données Unity

Les exports sont déjà présents dans `public/`. Pour les actualiser après une modification des scènes, utiliser les commandes ci-dessous à la racine du dépôt. Le premier script requiert Python avec PyYAML, NumPy et SciPy. Le second a été testé avec Blender 4.3.

```sh
python web/tools/levels.py
blender -b --python web/tools/meshes.py
```

Ces scripts ciblent les scènes et les identifiants de meshes de ce projet. Les textures WebP proviennent de `Assets/Ressources/Materials/Textures/ImportedTextures`. Les cartes de couleur et de normales T_10, T_20 et T_47 conservent leur résolution de 1 024 × 1 024. Les cartes de brillance T_32 et T_37 sont converties en 512 × 512 pour le Web. Les polices et les MP3 sont extraits de `Assets/fonts` et `Assets/Ressources/Sound`. Le répertoire `public/ui/` contient les fichiers `bouton3.png` et `boutoncarre2.png` d’origine et les conversions WebP des fonds `fond5.png` et `fond7.png`.
