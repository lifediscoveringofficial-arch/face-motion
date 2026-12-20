# Face Motion

Une app web où la caméra frontale suit ton visage en temps réel et anime une tête 3D : yeux, paupières, sourcils, bouche, mâchoire, langue et rotation de la tête. La tête est en gris « pâte à modeler » avec son maillage visible, comme un rig facial dans un logiciel 3D.

Tout tourne dans le navigateur, sur l'appareil : aucune image n'est envoyée à un serveur.

## Ce que fait l'app

- **Suivi du visage en direct** avec la caméra frontale (iPhone, Android, ordinateur).
- **Tête 3D** construite à partir des 478 points du visage suivi, prolongée par un crâne, un cou et des épaules, avec des yeux qui suivent le regard, des dents et une langue.
- **4 dispositions** : tête 3D avec la caméra en médaillon, côte à côte, vidéo avec la tête 3D en médaillon, tête seule.
- **Enregistrement vidéo** de ce qui est à l'écran (jusqu'à 60 s), à télécharger ou partager.
- **Importer une vidéo** de ton visage au lieu d'utiliser la caméra.
- **Réglages** : amplifier les expressions, lissage du mouvement, zoom, effet miroir, maillage visible ou non.
- **Mode démo** : sans caméra, la tête enchaîne des grimaces toute seule.
- **PWA** : s'installe sur l'écran d'accueil et s'ouvre aussi sans réseau.

## L'utiliser sur iPhone

1. Ouvre l'adresse de l'app dans Safari.
2. Touche **Activer la caméra** et autorise l'accès.
3. Fais des grimaces. Le bouton rouge lance et arrête l'enregistrement.
4. Pour l'installer : bouton Partager, puis **Sur l'écran d'accueil**.

La caméra ne fonctionne que sur une adresse en `https://` (c'est le cas sur GitHub Pages).

## Mettre l'app en ligne avec GitHub Pages

1. Dans le dépôt : **Settings → Pages**.
2. Source : **Deploy from a branch**, branche `main`, dossier `/ (root)`.
3. L'app est en ligne au bout d'une minute environ, à l'adresse `https://<compte>.github.io/<dépôt>/`.

## Lancer en local

Il faut un petit serveur web (les modules JavaScript ne s'ouvrent pas en `file://`) :

```bash
npx serve .
```

puis ouvrir l'adresse affichée. Sur un téléphone, la caméra demande une adresse en `https://`.

## Organisation du code

```
index.html              page et interface
css/style.css           styles
js/main.js              boucle, dispositions, commandes, enregistrement
js/tracker.js           suivi du visage (MediaPipe Face Landmarker)
js/face-math.js         repère de la tête, lissage, amplification
js/head-geometry.js     masque du visage + crâne généré
js/avatar.js            scène Three.js : tête, yeux, dents, langue, buste
js/demo.js              grimaces automatiques du mode démo
js/recorder.js          enregistrement du canevas en vidéo
js/mesh-data.js         topologie du maillage et visage de référence
vendor/mediapipe/       bibliothèque MediaPipe Tasks Vision 1.3.0 (wasm)
models/                 modèle face_landmarker.task
sw.js, manifest.webmanifest   mode hors ligne et installation
```

### Comment ça marche

1. MediaPipe donne, pour chaque image, 478 points du visage et 52 scores d'expression (mâchoire ouverte, langue tirée…).
2. `face-math.js` place ces points dans un repère lié à la tête (coins des yeux et front), ce qui sépare la rotation de la tête des expressions.
3. `head-geometry.js` utilise ces points comme masque et génère le reste du crâne à partir du contour du visage.
4. `avatar.js` ajoute les yeux orientés vers l'iris, la cavité de la bouche, les dents, la langue (pilotés par les scores d'expression), le cou et les épaules.
5. `main.js` compose la vidéo et la tête 3D sur un seul canevas, qui sert aussi à l'enregistrement.

## Pour aller plus loin : un visage photoréaliste

L'app anime une tête 3D. Transformer cette animation en visage humain réaliste demande un modèle de génération vidéo, trop lourd pour tourner en direct dans un navigateur. Une piste possible, non incluse ici : enregistrer une vidéo avec l'app, puis l'utiliser comme vidéo « pilote » dans un outil open source de transfert d'expressions comme [LivePortrait](https://github.com/KwaiVGI/LivePortrait), qui s'exécute sur un ordinateur équipé d'une carte graphique et anime un portrait à partir d'une vidéo.

## Licences

- Code de l'app : MIT (voir `LICENSE`).
- [MediaPipe](https://github.com/google-ai-edge/mediapipe) (bibliothèque, modèle et topologie du maillage) : Apache 2.0, voir `vendor/mediapipe/LICENSE`.
- [Three.js](https://threejs.org) : MIT, chargé depuis jsDelivr.
