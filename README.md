# Trames sonores

Soundboard de trames sonores YouTube pour le jeu de rôle, pensée pour une tablette Android.

- Deux sections qui jouent en même temps : **Mood** (en haut) et **Sound effects** (en bas), 8 pads chacune.
- Dans chaque section : un seul son à la fois, en boucle. Toucher un autre pad de la section : fondu enchaîné de 5 secondes. Toucher le pad allumé : fondu vers le silence.
- Un pad peut contenir plusieurs liens YouTube : au tap, il commence par un morceau au hasard, puis enchaîne les suivants dans l'ordre, en boucle. Un lien cassé dans la liste est sauté.
- Un fader de volume par section.
- « Modifier les pads » : ajouter (catégorie + nom + un ou plusieurs liens YouTube, un par ligne), renommer, changer de catégorie, supprimer, réordonner en glissant dans une section.
- Les pads et les volumes sont gardés dans le navigateur. Les pads créés avant les sections arrivent dans Mood.

Le plan et les décisions sont dans [PLAN.md](PLAN.md).

## Tester sur ton ordinateur

L'app n'a besoin d'aucune installation ni compilation, mais le lecteur YouTube refuse de fonctionner si on ouvre `index.html` directement (adresse `file://`). Il faut un petit serveur local.

Avec Python (déjà présent sur macOS et la plupart des Linux) :

```bash
cd soundboard
```

```bash
python3 -m http.server 8000
```

Puis ouvrir http://localhost:8000 dans Chrome.

Autre option, avec Node.js :

```bash
npx serve .
```

## À vérifier pendant le test

- Coller différentes formes de liens : `youtube.com/watch?v=…`, `youtu.be/…`, `youtube.com/shorts/…`, ou l'identifiant seul.
- Le fondu de 5 s entre deux pads d'une même section, puis toucher un troisième pad pendant le fondu.
- Un Mood et un Sound effect en même temps, et l'équilibre entre les deux faders.
- Un pad avec plusieurs liens : le premier morceau change d'une fois à l'autre, et à la fin d'un morceau le suivant démarre.
- Les publicités : connecté à YouTube Premium dans le même navigateur, il ne devrait pas y en avoir.
- Une vidéo dont l'intégration est interdite : le pad doit passer en rouge sans couper le son en cours.
- Recharger la page : les pads et le volume doivent être conservés.

Les pads sont enregistrés par navigateur et par adresse : ceux créés sur `localhost:8000` ne seront pas sur la tablette.
