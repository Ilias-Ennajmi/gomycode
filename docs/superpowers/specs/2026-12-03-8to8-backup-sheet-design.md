# 8 to 8 — Google Sheet de secours (design)

Date : 3 décembre 2026 · Statut : à valider par Ilias

## Pourquoi

Pendant la course (sam. 19 déc., 08:00 → 20:00), l'organisateur veut une copie lisible de tout ce qui se passe, dans son Google Drive, rafraîchie chaque minute. Si l'application, Vercel ou Supabase tombe, il garde les chiffres et peut continuer la course à la main dans la feuille.

## Objectifs

- Un Google Sheet dans le Drive d'Ilias, mis à jour automatiquement **toutes les minutes** (le minuteur de Google ne propose pas 2 min ; 1 min est gratuit).
- **Un onglet par tapis** (6), avec trois tableaux côte à côte :
  1. **Tours de 15 min** : les 48 tours pré-remplis (08:15 → 20:00), heure du relevé, chiffre affiché sur le tapis, km ajoutés, coureur sur le tapis, saisi par, statut (publié / en attente / douteux / annulé), lien photo. Tour sans relevé = ligne rouge.
  2. **Relais** : coureur, heure de début, chiffre au début, heure de fin, chiffre à la fin, durée, km.
  3. **Totaux par coureur de l'équipe** : distance, temps, nombre de relais, sous le minimum ou non. Formules sur le tableau 2.
- **Onglet « Tableau de bord »** en dernier : classement, km par équipe, écart, coureur en cours, grille heure par heure (12 h × 6 équipes) avec un graphique, et la liste de tous les coureurs (distance, temps, relais).
- **Bandeau de fraîcheur** en haut de chaque onglet : « Mis à jour à 14:03 · il y a 0 min », rouge au-delà de 3 min.
- **Noms réels** : noms d'équipes, de tapis, de coureurs et d'arbitres viennent de l'application ; un renommage dans l'admin apparaît en une minute.
- **Interrupteur « Synchro automatique »** (case à cocher sur le tableau de bord) : décochée, la feuille n'est plus réécrite et l'organisateur saisit à la main ; les formules continuent de calculer.

## Non-objectifs

- Pas de fichier Excel ni CSV : c'est un Google Sheet vivant.
- Pas de valeurs « à la minute » inventées : les arbitres ne saisissent qu'aux tours et aux relais. La grille la plus fine est le tour de 15 min.
- La feuille ne renvoie rien vers l'application (sens unique).

## Anti-objectifs (ce qui en ferait un échec)

- Une feuille qui s'efface ou se vide parce que l'application a répondu une erreur ou une course vide.
- Une sauvegarde arrêtée sans que personne ne le voie.
- Une feuille qui modifie la course (publication, etc.) en la lisant.
- Une clé secrète visible dans une cellule de la feuille.

## Approches

- **A. La feuille va chercher les données (retenue).** Un script Google Apps Script attaché à la feuille tourne chaque minute, lit une nouvelle adresse protégée de l'application et réécrit les onglets. Tout reste dans le Drive ; côté app, une seule route en lecture. Mise en place unique d'environ 5 minutes par Ilias (coller le script, cliquer « Autoriser »).
- **B. L'application pousse vers la feuille.** Tâche planifiée Vercel + compte de service Google Cloud. Plus de pièces, aucun gain : si l'app tombe, elle ne pousse plus non plus. Écartée.

Ilias a choisi A, avec l'interrupteur de saisie manuelle.

## Conception

### Côté application : `GET /api/backup`

- Protégée par une clé : variable d'environnement `BACKUP_KEY` (nouveau secret Vercel), envoyée dans l'en-tête `x-backup-key`. Sans la bonne clé : 401. `Cache-Control: no-store`.
- **Lecture seule** : n'appelle pas `runAutoPublish` (contrairement à `loadDashboard`). Calcule la course avec `computeRace` comme le tableau de bord.
- Renvoie un JSON : `generatedAt`, statut de la course, `startAt`/`endAt`/`roundMin`, et par équipe (dans l'ordre des tapis) : nom, tapis, couleur, arbitres, rang, total, écart, coureur en cours ; les 48 tours avec le relevé retenu pour chacun ; les relais ; les totaux par coureur ; la grille horaire. Les heures sont déjà formatées en heure de Casablanca.
- Pas de téléphone ni de donnée personnelle hors prénom, nom et dossard.

### Côté Google : le script de la feuille

- `setup()` (lancé une fois par Ilias) : crée les 7 onglets, les en-têtes, les couleurs, les formules, le graphique, l'interrupteur ; enregistre l'adresse et la clé dans les **propriétés du script** (pas dans une cellule) ; installe le minuteur d'une minute ; règle le recalcul de la feuille sur « à chaque modification et chaque minute » pour le bandeau de fraîcheur.
- `sync()` (chaque minute) : si l'interrupteur est décoché, ne fait rien. Sinon, appelle `/api/backup`. Si la réponse n'est pas 200, n'est pas du JSON valide, ou n'a aucune équipe : **ne touche à rien** et écrit l'erreur dans le bandeau. Sinon, réécrit seulement les plages de valeurs (jamais les formules) et l'heure de mise à jour.
- Les colonnes calculées (km ajoutés, durée et km d'un relais, totaux par coureur, totaux du tableau de bord) sont des **formules**, pour que la saisie manuelle fonctionne. Le script n'écrit que les colonnes « brutes » : heures, chiffres du tapis, coureurs, saisi par, statut, lien photo.
- Remise à zéro d'un tapis : une colonne « ajustement km » dans le tableau des tours, remplie par le script (ou à la main), ajoutée dans les formules.
- Copie de sécurité : chaque heure pleine, `sync()` fait une copie de la feuille dans un dossier « 8to8 sauvegardes » du Drive (12 copies sur la journée), au cas où une mauvaise donnée écraserait la feuille.

### Création de la feuille

Je crée la feuille dans le Drive d'Ilias avec le connecteur Google Drive, et je livre le script (`8to8/scripts/backup-sheet.gs`, versionné) avec une notice de trois étapes. Le minuteur et l'autorisation ne peuvent être faits que par Ilias.

## Laissé au développeur

Mise en page exacte, couleurs (charte de l'app : marine `#000064`, jaune `#ffe600`), largeurs de colonnes, forme du JSON au-delà des champs listés, tests de la route (clé absente, mauvaise clé, course vide, course en cours).

## Mes choix (à vérifier)

- Un onglet par **tapis**, nom de l'arbitre en en-tête et colonne « saisi par », plutôt qu'un onglet par personne (un arbitre peut être déplacé ou remplacé).
- La feuille montre **toutes les saisies** (y compris en attente et douteuses) avec leur statut, pas seulement ce qui est publié à l'écran.
- La lecture ne déclenche pas la publication automatique.
- Copie horaire dans le Drive.
- Déploiement de la route bien avant la règle des 48 h (au plus tard le 16 décembre).
