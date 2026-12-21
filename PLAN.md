# Soundboard YouTube — plan v0

Une app pour tablette : une grille de « pads ». Chaque pad lance un extrait d'une vidéo YouTube.

Maquettes (à raffiner) : https://claude.ai/artifact/LmDUWSuMfYc3pYykZn2Kv1

## Ce qui existe déjà

| Type | Exemples | Forces | Limites pour nous |
|---|---|---|---|
| Soundboards « pro » (fichiers audio locaux) | Farrago (macOS), Soundboard Studio (iPad), Podcast Soundboard | Latence nulle, hors-ligne, boucles, fondus | Il faut posséder les fichiers audio, pas de YouTube |
| Ambiances JDR | Syrinscape, Tabletop Audio, Kenku FM | Couches ambiance + effets, pensé pour le jeu de rôle | Catalogue fermé, ou client lourd (Kenku = bureau) |
| Soundboards de stream | Voicemod, Streamer.bot, Stream Deck + plugins | Raccourcis, intégration OBS | Orientés PC, pas tablette |
| Lanceurs YouTube | Playlists, « YouTube soundboard » web | Accès au catalogue YouTube | Peu de contrôle : pas de début/fin, pas de boucles propres |

**Le créneau** : la souplesse d'un soundboard pro (début/fin, boucle, fondu, plusieurs sons à la fois), avec YouTube comme source et la tablette comme télécommande.

## Contrainte clé : YouTube

- La lecture passe par l'**IFrame Player API** officielle. Les CGU de YouTube interdisent d'extraire ou de télécharger l'audio.
- Le lecteur doit rester **visible** (il peut être petit). Une publicité peut s'afficher avant la lecture.
- Les navigateurs mobiles exigent un **tap de l'utilisateur** avant de lancer un son : on « réveille » les lecteurs au premier tap.
- Lecture multiple = un lecteur caché/miniature par piste active. iPadOS limite le nombre de lecteurs simultanés : à tester tôt.
- Une connexion internet est obligatoire.

## Orientation retenue : jeu de rôle

L'écran principal devient une **table de jeu** en trois couches, avec des scènes au-dessus :

- **Scènes** (Taverne, Voyage, Camp, Donjon, Combat…) : un tap lance la musique et les ambiances associées.
- **Musique** : une seule piste à la fois ; changer de piste fait un fondu enchaîné.
- **Ambiances** : plusieurs couches en même temps (pluie + vent + feu), chacune avec son volume.
- **Effets** : sons courts joués une fois, par-dessus le reste.
- **Verrou** : bloque les touches pendant la séance pour éviter les fausses manipulations.

## Cible : tablette Android (Chrome)

- **PWA bien supportée** : « Installer l'application » depuis Chrome, s'ouvre en plein écran comme une app.
- **Écran toujours allumé** pendant la séance via l'API Wake Lock (bouton dans l'app).
- Plusieurs lecteurs YouTube peuvent jouer en même temps dans Chrome Android : à confirmer sur la tablette (nombre max, chauffe, batterie).
- Mettre l'app en **plein écran** et désactiver le geste « retour » accidentel autant que possible (mode verrouillé).
- Hébergement simple : **GitHub Pages** depuis ce dépôt (HTTPS requis pour la PWA).

## Architecture proposée

- **PWA** (Progressive Web App) : un seul code, installable sur l'écran d'accueil iPad/Android, plein écran, pas de store.
- Front : Vite + TypeScript + (Svelte ou React). Pas de backend en v1.
- Données en local (IndexedDB) + **import/export JSON** pour sauvegarder et partager les boards.
- Modèle :
  - `Board { id, name, pads[] }`
  - `Pad { id, label, videoId, start, end, mode: once|loop|hold, volume, fadeIn, fadeOut, color, layer: music|ambience|fx }`
  - `Scene { id, name, music: padId, ambiences: [{ padId, volume }] }`

## Étapes

1. **Preuve de concept** (une page hébergée sur GitHub Pages) : 1 musique + 3 ambiances + 2 effets en même temps, début/fin, boucle, fondu par `setVolume`. Mesurer sur la tablette : délai au tap, nombre de lecteurs simultanés, publicités, écran qui se met en veille.
2. **MVP** : grille de pads, ajout par lien YouTube collé, édition (nom, couleur, extrait, mode), plusieurs boards, sauvegarde locale, installation en PWA.
3. **Confort** : fondus, volume par pad et volume général, « Tout arrêter », mode verrouillé contre les fausses touches, glisser-déposer pour réordonner.
4. **Plus tard** : recherche YouTube intégrée (clé API), synchro entre appareils, raccourcis clavier/MIDI, télécommande depuis le téléphone.

## Questions ouvertes

- Usage principal : **jeu de rôle** (décidé).
- Combien d'ambiances simultanées au maximum ? (limite de lecteurs sur tablette à mesurer)
- Tablette : **Android, Chrome** (décidé).
- Boards à partager avec d'autres personnes ?
