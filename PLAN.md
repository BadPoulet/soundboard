# Soundboard YouTube — plan v0

Une app pour tablette Android, pour le jeu de rôle : une grille de gros pads, façon contrôleur DJ. Chaque pad est une trame sonore YouTube qui joue en boucle ; deux sections (Mood et Sound effects) qui jouent en même temps, un seul son à la fois par section, avec un fondu enchaîné.

## Périmètre v1 (retenu)

- **Deux sections** l'une au-dessus de l'autre, qui jouent en même temps : **Mood** et **Sound effects**, 8 pads chacune (grille 4 × 2). À l'ajout, on choisit la catégorie.
- **Mode édition** (bouton « Modifier les pads ») : ajouter (lien YouTube + nom court tapé à la main), renommer, retirer, réordonner en glissant. En jeu, les pads ne font que jouer.
- **Un seul son à la fois par section.** Un tap sur un pad : le son en cours baisse sur **5 s** pendant que le nouveau monte sur **5 s** (fondu enchaîné).
- Un tap sur le pad allumé : fondu vers le silence.
- Un tap pendant un fondu : le nouveau pad remplace ; tout ce qui jouait encore baisse à partir de son niveau actuel.
- À l'ouverture : **silence**, rien ne joue avant le premier tap.
- **Écran toujours allumé** tant que l'app est ouverte (Wake Lock).
- Vidéo supprimée ou non intégrable : le pad s'affiche en rouge « Vidéo indisponible » et le son en cours continue.
- Le son joue **en boucle** sans fin.
- **Plusieurs liens par pad** (un par ligne, 50 max) : au tap, un morceau au hasard, puis les suivants dans l'ordre, en boucle. Un lien cassé est sauté ; le pad ne passe en rouge que si tous ses liens échouent.
- Un fader de volume par section.
- Un lecteur YouTube visible par section, à côté des pads (YouTube impose au moins 200 × 200 px).
- Visuel épuré : gros pads sombres, le pad actif s'allume.
- Les pads sont gardés sur la tablette (rien à refaire à la prochaine séance).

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
- Hébergement : **GitHub Pages** depuis ce dépôt (HTTPS requis pour la PWA). Le dépôt est privé : il sera rendu **public** au moment du déploiement (décidé ; le code n'a rien de secret, les pads restent sur la tablette).

## Architecture proposée

- **PWA** (Progressive Web App) : un seul code, installable sur l'écran d'accueil iPad/Android, plein écran, pas de store.
- Front : Vite + TypeScript + (Svelte ou React). Pas de backend en v1.
- Données en local (IndexedDB) + **import/export JSON** pour sauvegarder et partager les boards.
- Modèle v1 : `Pad { id, videoIds[], title, category: mood|sfx }` + `volumes { mood, sfx }`, stocké dans `localStorage`.
- Fondu enchaîné : deux lecteurs YouTube (A et B) ; on lance le nouveau sur le lecteur libre et on fait varier les deux volumes en sens inverse avec `setVolume` pendant 5 s, puis on met l'ancien en pause.
- Boucle : à la fin de la vidéo (`ENDED`), retour à 0 et relecture.
- Lecture automatique : Chrome Android l'autorise pour une app installée sur l'écran d'accueil ; sinon, un tap « Démarrer la séance » au lancement suffit.

## Étapes

1. **Preuve de concept** (une page sur GitHub Pages) : 3 ou 4 pads, fondu enchaîné de 5 s, boucle. Mesurer sur la tablette : délai au tap, nombre de lecteurs simultanés, publicités, écran qui se met en veille.
2. **v1** : le périmètre ci-dessus. **Codée** (`index.html`, `style.css`, `app.js`) ; test manuel en local en cours (voir README). Ensuite : installable en PWA, hébergée sur GitHub Pages.
3. **Plus tard, si le besoin se fait sentir** : scènes, effets ponctuels, extraits début/fin, fondus, plusieurs listes.

## Questions ouvertes

- Usage principal : **jeu de rôle** (décidé).
- Périmètre : **version simple** (décidé).
- Un seul son à la fois, fondu enchaîné de 5 s (décidé).
- Décidés : fondu coupé = le nouveau remplace, mode édition, 8 pads max par section, silence au démarrage, nom tapé à la main, écran toujours allumé, pad rouge si vidéo indisponible.
- Publicités avec YouTube Premium dans un lecteur intégré : à vérifier sur la tablette.
- Tablette : **Android, Chrome** (décidé).
- Boards à partager avec d'autres personnes ?
