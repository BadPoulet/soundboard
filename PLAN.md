# Soundboard YouTube — plan v0

Une app pour tablette Android, pour le jeu de rôle : on colle des liens YouTube et chacun devient une « trame sonore » qui joue en boucle, avec son propre volume.

## Périmètre v1 (retenu)

- Coller un lien YouTube → une carte s'ajoute.
- Chaque carte : le lecteur YouTube, lecture/pause, un curseur de volume, retirer.
- Lecture **automatique** dès l'ajout, **en boucle** sans fin.
- Plusieurs trames peuvent jouer en même temps (ex. : taverne + pluie).
- Volume général et « Tout mettre en pause ».
- La liste est gardée sur la tablette (rien à refaire à la prochaine séance).

Tout le reste (extraits début/fin, scènes, effets, fondus, catégories) est mis de côté.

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
- Modèle v1 : `Track { id, videoId, title, volume, playing }`, stocké dans `localStorage`.
- Boucle : à la fin de la vidéo (`ENDED`), retour à 0 et relecture.
- Lecture automatique : Chrome Android l'autorise pour une app installée sur l'écran d'accueil ; sinon, un tap « Démarrer la séance » au lancement suffit.

## Étapes

1. **Preuve de concept** (une page sur GitHub Pages) : 3 ou 4 trames en même temps, en boucle, volume par trame. Mesurer sur la tablette : délai au tap, nombre de lecteurs simultanés, publicités, écran qui se met en veille.
2. **v1** : le périmètre ci-dessus, installable en PWA, hébergé sur GitHub Pages.
3. **Plus tard, si le besoin se fait sentir** : scènes, effets ponctuels, extraits début/fin, fondus, plusieurs listes.

## Questions ouvertes

- Usage principal : **jeu de rôle** (décidé).
- Périmètre : **version simple** (décidé).
- Combien de trames simultanées au maximum ? (à mesurer sur la tablette)
- Publicités avec YouTube Premium dans un lecteur intégré : à vérifier sur la tablette.
- Tablette : **Android, Chrome** (décidé).
- Boards à partager avec d'autres personnes ?
