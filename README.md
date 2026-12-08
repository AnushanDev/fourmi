# 🐜 Fourmi

Suivi de finances personnelles, pensé pour l'iPhone, **100 % local** : la base de données vit sur le téléphone, il n'y a ni serveur, ni compte, ni traceur.

On importe chaque semaine l'export CSV de l'e-banking UBS ; l'app répond en un coup d'œil à quatre questions : combien je gagne, combien je dépense, qu'est-ce qui part tout seul chaque mois, et où est-ce que je gaspille.

## Ce que fait l'app

| Écran | Contenu |
|---|---|
| **Accueil** | Épargne du mois (projetée tant que le mois n'est pas fini), revenus, dépenses, solde du compte (chaque tuile ouvre son détail), calendrier des mois ouvert par le titre (pastille verte = mois en épargne, rouge = mois en déficit, flèches pour changer d'année), « reste à dépenser » par jour, rythme de dépense comparé au mois habituel, répartition charges fixes / essentiel / envies, échéances à venir, placements et patrimoine estimé, constats du coach |
| **Transactions** | Recherche, filtres par mois / catégorie / type (dépenses, revenus, placements), détail complet de chaque écriture, changement de catégorie en deux touchers |
| **Importer** | Bouton central toujours visible, ou glisser-déposer du fichier n'importe où sur la page |
| **Récurrents** | Abonnements, factures, loyer, salaire détectés automatiquement : montant, rythme, prochaine échéance, coût annuel, hausses de prix, marquage « à résilier » |
| **Analyse** | Dépenses et revenus par mois, épargne mois par mois, comparaison d'un mois à l'autre, top des envies, évolution du solde et des placements, tous les constats classés par enjeu annuel |
| **Réglages** | Sauvegarde / restauration complète, rappel hebdomadaire, objectif d'épargne, catégories, règles apprises, thème, mode discret |

### Les idées derrière

- **Catégorisation en trois étages.** Un choix manuel l'emporte toujours ; sinon une règle apprise (créée quand tu corriges un marchand, valable pour le passé et les prochains imports) ; sinon une centaine de règles intégrées (plus de 400 enseignes et mots-clés suisses et français, plus les types d'écriture UBS). Une règle distingue débits et crédits : classer la cantine de ton employeur en « Restaurants » ne touche pas ton salaire.
- **Tri express.** Après un import, les marchands inconnus se classent un par un, du plus gros au plus petit : une décision par marchand, pas par transaction.
- **Le mois habituel.** Toutes les comparaisons se font avec la *médiane* des six derniers mois complets : un achat exceptionnel ne fausse pas la référence.
- **Charges fixes / essentiel / envies.** Chaque catégorie a une nature, modifiable. Le gaspillage se cherche dans les envies ; c'est là que pointent les analyses.
- **Reste à dépenser** (inspiré de YNAB, sans la saisie) : revenus attendus − objectif d'épargne − charges récurrentes du mois − dépenses courantes déjà faites, divisé par les jours restants.
- **Placements à part.** Un virement vers un courtier, un 3e pilier ou un compte d'épargne n'est ni une dépense ni un revenu : l'argent change de poche. L'app cumule ces versements (nets des retraits) et affiche un patrimoine estimé = solde du compte + montants placés. Ce sont les montants versés : l'app ne lit que le relevé bancaire et ne connaît pas la performance des placements.
- **Le coach** chiffre chaque constat en francs par an : opérateurs en double, hausses de prix, frais de carte à l'étranger, frais de compte, amendes, petits achats, pics de dépense du mois, grosses factures à venir…

## Choix techniques

**PWA en HTML, CSS et JavaScript natifs, sans dépendance et sans étape de build.**

| Contrainte | Réponse |
|---|---|
| Local, sans serveur | Les données sont dans IndexedDB, sur l'appareil. L'hébergement ne sert que les fichiers de l'app. Une politique CSP (`connect-src 'self'`) interdit techniquement toute connexion vers l'extérieur. |
| Léger et rapide | Environ 245 Ko de code (environ 80 Ko une fois compressé par l'hébergeur), aucun framework à télécharger. Un service worker sert l'app depuis le cache : lancement instantané, y compris hors ligne. |
| Simple à maintenir | Aucun `npm install`, aucune dépendance qui vieillit, aucun build à réparer dans trois ans. Le dépôt *est* le site. Mettre à jour = `git push`. |
| Agréable sur mobile | Installable sur l'écran d'accueil, plein écran, mode sombre automatique, zones tactiles larges, feuilles modales, balayage entre les mois. Couleurs claires et vives : fond uni très clair, encre bleu nuit, un accent orange, vert et rouge francs pour l'épargne et le déficit ; tous les contrastes sont calculés (voir l'en-tête de `css/app.css`). |

Pourquoi pas React, Svelte ou une app native ? Pour un seul utilisateur et quelques milliers de transactions, tout tient en mémoire et se recalcule en quelques millisecondes ; un framework n'apporterait que du poids et de la maintenance. Une app native exigerait un compte développeur Apple et Xcode.

### Organisation du code

```
index.html            coquille de la page
css/app.css           tous les styles (clair et sombre)
sw.js                 service worker (hors ligne)
js/app.js             démarrage, navigation, gestes
js/store.js           état en mémoire et persistance
js/db.js              accès IndexedDB
js/core/              logique pure, sans DOM, testée sous Node
  csv.js              lecture de l'export UBS
  merchant.js         interprétation des libellés (marchand, type, frais, devise)
  categories.js       catégories par défaut et règles intégrées
  categorize.js       moteur de catégorisation
  recurring.js        détection des paiements récurrents
  stats.js            agrégats mensuels, référence, projection
  insights.js         constats du coach
  merge.js            dédoublonnage et format de sauvegarde
js/ui/                écrans, graphiques SVG, feuilles modales
ics/                  fichiers calendrier du rappel (générés)
tools/                scripts de génération (icônes, calendrier)
tests/                tests automatiques
```

## Utilisation

### Installer sur l'iPhone

1. Ouvre l'adresse de l'app dans **Safari**.
2. Bouton Partager → **Sur l'écran d'accueil**.
3. Ouvre Fourmi depuis son icône et importe ton fichier **depuis l'app installée**.

> Sur iPhone, Safari et l'app installée ont chacun leur propre stockage. Des données importées dans Safari n'apparaissent pas dans l'app installée (et inversement) : fais toujours tes imports depuis l'icône.

### Importer

Dans l'e-banking UBS : compte → Transactions → Exporter → CSV, puis bouton **Importer** dans l'app. Les périodes peuvent se chevaucher : chaque transaction porte un numéro unique UBS, les doublons sont ignorés et tes catégories ne sont jamais écrasées.

Seul le format UBS en français est reconnu (colonnes « Date de transaction », « Débit », « Crédit », « Description1 »…). Le fichier s'importe tel qu'il sort de l'e-banking (dates `AAAA-MM-JJ`) ; un fichier réenregistré par un tableur (dates `JJ.MM.AA`) est lu aussi. Si des écritures ont une date illisible, l'import le dit au lieu de les passer sous silence.

### Rappel hebdomadaire

Réglages → Rappel hebdomadaire → choisis le jour et l'heure → **Ajouter à mon calendrier**. C'est un événement récurrent avec alerte. iOS ne permet pas à une app web de programmer une notification sans serveur ; le calendrier est la solution fiable. L'accueil affiche aussi un bandeau quand le dernier import a plus de sept jours.

### Changer de téléphone

Réglages → **Exporter une sauvegarde** : un fichier `fourmi-sauvegarde-AAAA-MM-JJ.json` contenant transactions, catégories, règles et réglages. Sur le nouveau téléphone : installer l'app, puis **Importer** ce fichier (le même bouton reconnaît CSV et sauvegardes).

Fais une sauvegarde de temps en temps : si tu supprimes l'app de l'écran d'accueil, iOS efface ses données.

## Développement

```sh
python3 -m http.server 4173   # puis http://127.0.0.1:4173
node --test                   # tests (Node 20 ou plus récent)
node tools/gen-ics.mjs        # régénérer les fichiers calendrier
sh tools/gen-icons.sh         # régénérer les icônes (rsvg-convert)
```

Le service worker sert d'abord la version en cache puis la rafraîchit en arrière-plan : après une modification, recharge deux fois (ou Réglages → Rechercher une mise à jour).

## Mise en ligne (GitHub Pages)

1. Crée un dépôt GitHub et pousse ce dossier sur la branche `main`.
2. Dépôt → Settings → Pages → Source : **Deploy from a branch**, branche `main`, dossier `/ (root)`.
3. L'app est servie sur `https://<utilisateur>.github.io/<dépôt>/`.

Le dépôt ne contient que le code. **Ne jamais y ajouter d'export bancaire ni de sauvegarde** : le `.gitignore` exclut `*.csv` et `fourmi-sauvegarde-*.json` par précaution.

## Confidentialité

- Aucune requête réseau en dehors du chargement des fichiers de l'app.
- Aucune donnée personnelle dans le code : les règles intégrées ne contiennent que des enseignes publiques. Ce que l'app apprend de tes corrections reste dans la base locale.
- Les libellés bancaires sont traités comme des données non fiables et toujours échappés à l'affichage.
