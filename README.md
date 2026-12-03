# écran vertical

Page de signalétique 1080×1920 qui lit `wire.json` et fait tourner les derniers développements.

## Fichiers

- `index.html` : la page (aucune dépendance externe : police Roboto système, drapeaux en emoji, QR code généré en local)
- `qrcode.js` : générateur de QR codes (licence MIT, Kazuhiko Arase)
- `wire.json` : les données. Tant que `"sample": true` y figure, un badge « Sample data, not live » s'affiche.

## Mise en ligne

1. Crée un dépôt GitHub public, par exemple `signage`, et dépose les trois fichiers à la racine.
2. Settings → Pages → Source : « Deploy from a branch », branche `main`, dossier `/ (root)`.
3. L'adresse sera `https://oliviers-dot.github.io/signage/`. Colle-la dans AbleSign en mode « display a website ».

## Mettre à jour le contenu

Modifie `wire.json` directement sur github.com (icône crayon, puis « Commit changes »). Les écrans relisent le fichier toutes les 2 minutes ; GitHub Pages peut mettre quelques minutes à publier le changement.

Plus tard, un workflow GitHub Actions pourra réécrire ce fichier automatiquement.

## Réglages

En haut du script dans `index.html` : fréquence de rafraîchissement, durée d'affichage par développement, nombre d'items en rotation et dans la liste.

## Écrans UN News (anglais, français et espagnol)

- `news-en/` : UN News en anglais, `news-fr/` : ONU Info en français, `news-es/` : Noticias ONU en espagnol. Adresses à mettre dans AbleSign : `https://oliviers-dot.github.io/signage/news-en/`, `.../news-fr/` et `.../news-es/`.
- Chaque écran fait tourner les derniers articles : photo, titre, date, résumé, et un QR code vers l'article complet. En bas, les deux articles suivants.
- Les données viennent des flux RSS officiels (`news.un.org/feed/subscribe/en|fr|es/news/all/rss.xml`). Le workflow « UN News screens » (`scripts/news.mjs`) les lit toutes les 20 minutes et écrit `news-en/news.json`, `news-fr/news.json` et `news-es/news.json`. L'écran ne contacte jamais news.un.org lui-même, donc pas de problème de CORS dans le lecteur.
- Si le flux ne répond pas, le fichier précédent est gardé ; le pied de page passe en orange quand les données ont plus de 3 heures.
- Réglages dans `news-*/config.json` : `slide_seconds` (durée par article), `max_items`, `max_age_days`, `show_up_next`, `up_next_count`, `show_logo`, `title`.
- Le style et le script sont partagés : `news.css` et `news.js` à la racine.

## Écrans UN Data Commons : les 17 ODD et la population mondiale

- `sdg-fr/`, `sdg-en/`, `sdg-es/` : les 17 objectifs de développement durable en rotation, un par écran, dans sa couleur officielle, avec 2 ou 3 indicateurs mondiaux, leur courbe depuis 2000 et la tendance (vert = progrès, rouge = recul).
- `population-fr/`, `population-en/`, `population-es/` : compteur de la population mondiale en temps réel, naissances et décès en direct, totaux du jour (heure de New York) et courbe depuis 2000.
- Adresses AbleSign : `https://oliviers-dot.github.io/signage/sdg-fr/` (ou `-en`, `-es`) et `https://oliviers-dot.github.io/signage/population-fr/` (ou `-en`, `-es`).
- Les données viennent du serveur MCP UN System Data Commons (`https://unsd-datacommons.gcp.un-icc.cloud/mcp`, sans clé). Le workflow « UN Data Commons screens » (`scripts/undata.mjs`) les lit chaque matin et réécrit `undata.json` seulement si une valeur a changé. Si le serveur ne répond pas, le fichier précédent est gardé.
- Indicateurs, couleurs et textes des objectifs : `sdg-goals.json` (chaque indicateur = une variable Data Commons pour le Monde, `Earth`). Après une modification, le workflow relit les données tout seul.
- Réglages dans `sdg-*/config.json` : `slide_seconds` (durée par objectif, +3 s quand il y a 3 indicateurs) et `goals` (liste d'objectifs à montrer, vide = les 17). Pour tester un seul objectif : `.../sdg-fr/?goal=7`.
- Le compteur part de la population au 1er juillet de la dernière année publiée et avance au rythme de la croissance annuelle (naissances moins décès) : c'est une estimation, comme les compteurs de l'ONU.
- Charte ODD (https://www.un.org/sustainabledevelopment/news/communications-material/) : icônes officielles FR/EN/ES et roue des couleurs dans `sdg-icons/`, utilisées telles quelles (jamais recolorées, recadrées ni déformées), couleurs officielles des 17 objectifs, polices Oswald (titres) et Roboto (texte) hébergées dans `fonts/`, lien vers un.org/sustainabledevelopment en pied de page. Le workflow « SDG icons » (`scripts/sdg-icons.sh`) recopie les icônes depuis un.org si on le relance.
- Style et scripts partagés : `undata.css`, `undata-common.js`, `sdg.js`, `population.js` (chargés avec `?v=1` : augmenter le numéro à chaque modification).

## Écrans ludiques : quiz et « Pendant que vous lisez ceci… »

- `quiz-fr/`, `quiz-en/`, `quiz-es/` : quiz « Devinez le chiffre ». Une question sur un chiffre mondial de l'ONU, 3 réponses, compte à rebours de 10 secondes, puis la bonne réponse avec confettis, l'évolution depuis 2000 et un QR code vers la page de l'objectif sur sdgs.un.org. Les questions tournent dans un ordre aléatoire, avec un écran titre « QUIZ » toutes les 8 questions.
- Questions dans `quiz.json` : chaque question donne son texte FR/EN/ES, son objectif (icône et couleur) et la variable Data Commons. La bonne réponse est calculée depuis `undata.json`, donc elle suit les derniers chiffres publiés ; les deux mauvaises réponses sont générées toutes seules. Une nouvelle variable doit aussi figurer dans `sdg-goals.json` pour que le workflow la lise.
- Réglages d'URL du quiz : `?seconds=10` (compte à rebours), `?reveal=8` (durée de la réponse), `?splash=8` (écran titre toutes les n questions, 0 = seulement au début), `?q=3` (seulement la 3e question, pour tester).
- `counters-fr/`, `counters-en/`, `counters-es/` : « Pendant que vous lisez ceci… ». Six compteurs partent de zéro à l'affichage et avancent en temps réel : bébés nés, tonnes de CO₂, nouveaux internautes, personnes qui gagnent l'accès à l'eau potable sûre et à l'électricité, terrains de football de forêt perdus. Rythme = dernier chiffre annuel (naissances, CO₂) ou progression entre les deux dernières années publiées (part de la population x population mondiale ; forêt : part des terres x 13 milliards d'hectares, terrain = 0,714 ha). Remise à zéro toutes les 2 minutes (`?cycle=120`) et à chaque réaffichage de la page.
- Adresses AbleSign : `https://oliviers-dot.github.io/signage/quiz-fr/` et `https://oliviers-dot.github.io/signage/counters-fr/` (ou `-en`, `-es`).
- Style et scripts : `fun.css`, `quiz.js`, `counters.js` (chargés avec `?v=1` : augmenter le numéro à chaque modification).
