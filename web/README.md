# Virtual Reflection · Three.js

Ce portage reprend les trois salles d’origine et ajoute un quatrième niveau procédural commun avec Unity. Il fonctionne dans un navigateur récent avec WebGL 2, au clavier et à la souris ou sur écran tactile, en portrait et en paysage.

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

Choisir **Jouer** pour commencer ou **Niveaux** pour accéder directement à une salle. Le point d’interrogation en haut à droite ouvre les commandes du jeu. Guider le faisceau jusqu’au récepteur en activant simultanément les miroirs reliés à la porte. Les losanges représentent les miroirs obligatoires et le cercle représente le récepteur. Une fois les témoins allumés, utiliser **Sortir** ou sélectionner la porte ouverte.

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

## Salle 4 · Les ateliers optiques

La sortie de la salle 3 mène au complexe. On peut aussi choisir **Niveaux → 4**. Cherche les caméras suspendues à leur anneau lumineux et sélectionne-les dans le décor. Le puits entre les deux étages se traverse en regardant vers le haut.

À chaque étage, un prisme répartit la lumière entre trois sorties. Un rayon traverse l’atelier du chariot, un autre va vers les miroirs et le troisième rejoint directement le mélangeur devant le sas.

1. **Levage.** Tourne le prisme pour modifier la couleur du rail. Déplace le chariot avec les flèches gauche et droite, puis pivote-le pour changer de côté. Les barres au-dessus des bornes indiquent leur ordre. La première commande la plateforme dans l’autre aile.
2. **Étalonnage.** Si le jeu le demande, laisse le moteur allumé et dirige le faisceau latéral vers le récepteur. Les miroirs montés sur de courts rails ont trois positions. Le récepteur mémorise le premier passage. Retourne au chariot.
3. **Relais et fusion.** Alimente le relais s’il est présent. La dernière borne renvoie la lumière du rail au-dessus de la salle. Sa couleur s’ajoute à celle du rayon direct. Rouge et vert donnent du jaune, vert et bleu du cyan, rouge et bleu du magenta. La bonne combinaison verrouille la plateforme.
4. **Sas.** Maintiens la fusion et éclaire le récepteur de l’aile des miroirs. Le faisceau traverse le sas. Les deux étages doivent rester alimentés pour atteindre la sortie.

Les carrés de la barre d’état correspondent aux bornes, les losanges aux miroirs et les cercles aux récepteurs. Un témoin allumé indique une étape validée ou un objet alimenté.

| Difficulté | Délai entre deux bornes | Étalonnage et relais |
| --- | --- | --- |
| Libre | Sans limite | Aucun |
| Défi · par défaut | 30 s | À l’étage supérieur |
| Expert | 15 s | Aux deux étages |

Le décompte démarre quand tu cesses d’alimenter la dernière borne validée. La pause suspend le chrono. Si la plateforme redescend, réactive le levage. Les réglages des miroirs et l’étalonnage sont conservés.

**Pause → Graine** permet de choisir une difficulté, de saisir un nombre de 1 à 999999 ou de copier le lien de la partie. Le lien `?seed=42&mode=1` ouvre la graine 42 en Défi. Les valeurs 0 et 2 correspondent à Libre et Expert. La même graine avec la même difficulté reproduit le complexe dans Unity. **Recommencer** réinitialise la partie. Après la résolution, **Complexe suivant** conserve la difficulté et enchaîne une autre graine. **Sortir** lance la cinématique.

Le [générateur](src/complex.js) choisit les tracés, les caméras et les mécanismes. Les [fabriques de pièces](src/complex-parts.js) réutilisent les mêmes géométries pour les deux étages. [workshop.js](src/workshop.js) gère les couleurs, la plateforme et la mémoire des bornes, et [complex-optics.js](src/complex-optics.js) relie ces mécanismes aux réflexions et aux portes. Pour parcourir 10 000 graines supplémentaires avec les commandes de visée et de sélection, lance `CHECK_COMPLEX=1 npm test` dans le dossier `web`.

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
| **Salle 4 · Entrée** | **Salle 4 · Atelier du rail** |
| ![Caméra suspendue près du prisme](docs/salle-4.jpg) | ![Chariot et bornes de couleur dans le hall](docs/atelier.jpg) |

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
- La première salle garde sa brume froide. Les deux suivantes reprennent la brume orange d’Unity, atténuée à courte distance pour garder les commandes et les récepteurs visibles. Les métaux utilisent les cartes de brillance du projet. Les miroirs gardent le matériau opaque `Wall` et dévient le laser selon la normale de la face touchée.
- `post.js` applique des ombres de contact calculées en espace écran, un halo à plusieurs échelles, une courbe de contraste inspirée d’ACES et un anticrénelage FXAA. Le calcul se fait en HDR si le navigateur accepte les cibles flottantes, avec une variante 8 bits dans le cas contraire. Sur écran tactile, les ombres utilisent huit échantillons par point au lieu de quatorze. La résolution interne est plafonnée à 1,35 million de pixels sur écran tactile et à 3,15 millions sur ordinateur.

## Origine et adaptations

- La base Unity est le commit `7a84a8d` de `port-3d`. Les fichiers `public/menu.json`, `public/level1.json`, `level2.json` et `level3.json` reprennent les transformations des scènes et des prefabs actifs, les sources lumineuses, les capteurs, les points de vue et les contraintes de déplacement.
- Le menu reprend le décor de `Menu.unity`, les boutons orange et le fond à alvéoles de `Assets/Sprites`. Le panneau incurvé utilise `fond5` en paysage et la variante plus étroite `fond7` en portrait. Les libellés français restent accessibles au clavier et au toucher.
- Le calcul des rebonds utilise les intersections horizontales avec les triangles des maillages. Il conserve les limites de 25 rebonds et de 50 unités par segment. Chaque changement de pose recalcule les témoins et la porte. Les collisions de déplacement et de sélection utilisent des volumes simplifiés.
- La salle 2 comporte deux miroirs obligatoires et deux relais. Dans la salle 3, les trois miroirs pivotent sur place. L’export reprend les rotations des faces enregistrées dans la scène Unity, y compris celle du miroir suspendu. Seul le premier miroir du trajet reçoit le faisceau au départ.
- Les changements de vue et la rotation libre gardent l’horizon stable. Dans la salle 3, suis les caméras des couloirs jusqu’à l’émetteur puis reviens vers le récepteur. La caméra 02 cadre les deux miroirs du fond, même en portrait, et la caméra 08 regarde dans l’axe du couloir.
- Web Audio programme les sons indépendamment du rendu. Un compresseur limite les crêtes lorsque plusieurs effets se superposent. Le scintillement utilise un bruit interpolé et ses variations visuelles rapides sont atténuées.
- La cinématique recrée le recul de la caméra et la grille de 6 × 5 cellules. Les effets, les matériaux et les animations sont adaptés au navigateur. Le mode casque VR historique est hors du périmètre de la version PC.
- Les tests de `test/ambience.test.js` vérifient les fréquences, le double battement, la montée et la baisse de tension, les coupures et le mode muet.
- Les tests de `test/rooms.test.js` chargent le GLB, le menu, les trois salles d’origine et plusieurs graines du complexe. Ils vérifient la portée et l’orientation des projecteurs, la réinitialisation de la lumière et de la brume entre les salles, le cadrage du panneau après rotation de l’écran, les rebonds, les solutions, les déplacements, le verrouillage, la téléportation, le mode à effets réduits et la visibilité des commandes en portrait.

## Régénérer les données Unity

Les exports sont déjà présents dans `public/`. Pour les actualiser après une modification des scènes, utiliser les commandes ci-dessous à la racine du dépôt. Le premier script requiert Python avec PyYAML, NumPy et SciPy. Le second a été testé avec Blender 4.3.

```sh
python web/tools/levels.py
blender -b --python web/tools/meshes.py
```

Ces scripts ciblent les scènes et les identifiants de meshes de ce projet. Les textures WebP proviennent de `Assets/Ressources/Materials/Textures/ImportedTextures`. Les cartes de couleur et de normales T_10, T_20 et T_47 conservent leur résolution de 1 024 × 1 024. Les cartes de brillance T_32 et T_37 sont converties en 512 × 512 pour le Web. Les polices et les MP3 sont extraits de `Assets/fonts` et `Assets/Ressources/Sound`. Le répertoire `public/ui/` contient les fichiers `bouton3.png` et `boutoncarre2.png` d’origine et les conversions WebP des fonds `fond5.png` et `fond7.png`.
