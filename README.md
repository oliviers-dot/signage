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
