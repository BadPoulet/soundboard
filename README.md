# Trames sonores

Soundboard de trames sonores YouTube pour le jeu de rôle, pensée pour une tablette Android.

- Jusqu'à 12 gros pads ; un seul son à la fois, en boucle.
- Toucher un autre pad : fondu enchaîné de 5 secondes.
- Toucher le pad allumé : fondu vers le silence.
- « Modifier les pads » : ajouter (nom + lien YouTube), renommer, supprimer, réordonner en glissant.
- Les pads et le volume sont gardés dans le navigateur.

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
- Le fondu de 5 s entre deux pads, puis toucher un troisième pad pendant le fondu.
- Les publicités : connecté à YouTube Premium dans le même navigateur, il ne devrait pas y en avoir.
- Une vidéo dont l'intégration est interdite : le pad doit passer en rouge sans couper le son en cours.
- Recharger la page : les pads et le volume doivent être conservés.

Les pads sont enregistrés par navigateur et par adresse : ceux créés sur `localhost:8000` ne seront pas sur la tablette.
