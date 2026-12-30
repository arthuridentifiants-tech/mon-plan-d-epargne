# Mon plan d'épargne

Application web pour suivre un plan d'épargne mois après mois : virements à valider, objectifs, provisions, bourse, échéances et simulation d'achat immobilier.

- **Aucun montant dans ce dépôt.** Les données restent dans le navigateur (localStorage). Le plan s'importe et s'exporte dans un fichier `.json` personnel.
- **Ne jamais déposer ici un fichier exporté depuis l'appli** : il contient les montants.
- Aucune dépendance : `index.html`, `style.css`, `core.js` (calculs) et `app.js` (interface).
- `v1.html` est l'ancienne version. Elle garde ses propres données.

## Suivi simplifié (`suivi/`)

Version épurée en deux onglets : valider les virements du mois, puis voir la progression. Elle est indépendante de l'appli principale et lit son propre fichier de plan (`mon-plan-suivi.json`), à garder hors du dépôt. Seul appel extérieur : le cours public du Bitcoin (Binance, sinon CoinGecko), pour la règle des 200 jours. Aucune donnée personnelle n'est envoyée.

L'onglet « Marché » compare le cours de 21 actions à la moyenne de leurs 30 dernières séances. Un robot GitHub (`.github/workflows/marche.yml`) relève les cours publics sur Yahoo Finance les jours de bourse et les publie sur la branche `marche`. `suivi/marche.json` sert de secours.

L'onglet « Plan » affiche le document du plan, page par page. Ses images sont dans le fichier importé et restent dans le navigateur (IndexedDB).

## Services appelés

- Logos des entreprises : Parqet (désactivable dans Réglages).
- Prix du Bitcoin et moyenne à 200 jours : Binance, sinon CoinGecko, seulement quand on appuie sur « Vérifier maintenant ».

## Limites

Les intérêts, l'inflation et les gains de bourse ne sont pas projetés. Ce n'est pas un conseil financier.

Polices Bricolage Grotesque et Figtree sous licence SIL OFL, voir `fonts/`.
