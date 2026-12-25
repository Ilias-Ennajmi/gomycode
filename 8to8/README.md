# 8 to 8

Relais de douze heures sur tapis, de 8 h à 20 h, organisé par ASICS et Planet Sport. Six équipes de six à
huit coureurs, un tapis par équipe : l'équipe qui parcourt le plus de kilomètres gagne.

L'arbitre saisit à la main le chiffre affiché sur chaque tapis. Tout le reste en découle : le classement
sur l'écran public, les statistiques par coureur, l'équilibre des équipes.

## Les pages

| Adresse | Pour qui | Rôle |
|---|---|---|
| `/ecran` | Le public, sur grand écran | Classement, compte à rebours, encarts, temps forts, podium |
| `/suivi` | Les supporters, sur téléphone (QR code à l'écran) | Classement et coureurs de chaque équipe |
| `/arbitre` | L'arbitre, sur tablette, avec son code | Relevés, relais, pauses, corrections, relevés finaux |
| `/dashboard` | L'organisation, avec le mot de passe | Chiffres, équilibre des équipes, journal, résultats, exports |
| `/admin` | L'organisation, avec le mot de passe | Équipes, coureurs, réglages, médias, régie de l'écran, répétition |

## Comment la course est comptée

- **Un relevé** = une équipe, le coureur qui est sur le tapis après le relevé, et la distance affichée.
  L'heure est mise par l'application. La distance gagnée depuis le relevé précédent revient au coureur
  qui était sur le tapis.
- Le **premier relevé** d'une équipe est son point de départ : il ne donne de kilomètres à personne.
- Le tapis **cumule** sa distance toute la journée. Si un chiffre est plus bas que le précédent,
  l'arbitre doit dire si le tapis a été remis à zéro ; sinon rien n'est retiré et une alerte reste visible.
- **Rien n'est jamais stocké comme total.** Chaque distance affichée est recalculée à partir du journal
  des actions. Corriger ou annuler un relevé répare donc tout ce qui en dépend.
- La **fin est fixe**. Une pause générale arrête le chrono des coureurs mais ne repousse pas 20 h.
- À 20 h, l'arbitre saisit un **relevé final** par tapis, puis verrouille la course.
- Deux équipes à la même distance partagent le même rang.
- L'**équilibre** (part de chaque coureur) est signalé dans le tableau de bord seulement. Une pénalité se
  saisit comme un ajustement, avec un motif.

## Arbitres, tours de contrôle et publication

- **Un code par arbitre.** Menu Arbitres : un ou deux arbitres par tapis, chacun avec un code à six chiffres (montré une seule fois, avec un QR code). Un arbitre ne voit et ne saisit que son tapis ; le départ, la pause générale et le verrouillage restent à l'organisateur.
- **Un tour toutes les 15 minutes** (réglable). Le téléphone de l'arbitre sonne et affiche « Relevé du tour ». Le tableau de bord montre, tapis par tapis, qui a saisi, le dernier chiffre, la photo, et ce qui attend d'être publié.
- **L'écran public ne montre que ce qui est publié.** Seuls le coureur sur le tapis et les pauses s'affichent en direct. L'organisateur publie tapis par tapis ou tous les tapis prêts ; passé le délai (5 minutes, réglable, 0 = jamais), les tapis sans chiffre douteux sont publiés automatiquement.
- **Photo du tapis** après chaque relevé (proposée, obligatoire ou désactivée), gardée avec son heure et consultable par l'organisateur seulement.
- **Équilibre** : chaque coureur doit courir au moins un pourcentage de sa part égale du temps (75 % par défaut : 1 h 30 à six, 1 h 07 à huit).
- La migration `supabase/migrations/0002_e8to8_referees.sql` doit être appliquée avant de déployer cette version.

## Sans réseau

La page de l'arbitre garde une copie de la course et une file des saisies non envoyées dans la tablette.
Elle se recharge et continue de fonctionner sans connexion ; les saisies partent dans l'ordre au retour du
réseau, et une saisie renvoyée deux fois n'est comptée qu'une fois. L'écran public, lui, garde le dernier
état connu et continue le compte à rebours.

À faire une fois avant la course : ouvrir `/arbitre` sur la tablette **avec** le réseau et se connecter.

## Google Sheet de secours

Une copie lisible de la course dans le Google Drive de l'organisateur, mise à jour chaque minute. Si l'application tombe, les chiffres sont là et la course peut continuer à la main.

**Installation (une fois, environ 5 minutes)**

1. Ouvrir la feuille « 8 to 8 · Sauvegarde course » dans le Drive, puis **Extensions › Apps Script**.
2. Remplacer le contenu de `Code.gs` par `scripts/backup-sheet.gs`, enregistrer.
3. Choisir la fonction `setup`, cliquer **Exécuter**, autoriser l'accès. Revenir dans la feuille : coller l'adresse `https://8to8.vercel.app/api/backup` puis la clé `BACKUP_KEY` (variable d'environnement Vercel, jamais écrite dans une cellule).

Ensuite un menu **8 to 8** apparaît dans la feuille (Installer / réparer, Synchroniser maintenant, Accepter une course vide).

**Ce que contient la feuille**

- **Un onglet par tapis** : en haut le total km (formule), le coureur en cours et le bandeau « Mis à jour à … », rouge au-delà de 3 minutes ou en cas d'erreur.
  - *Tours de 15 min* (A–K) : les 49 lignes (départ + 48 tours), heure du relevé, chiffre du tapis, ajustement (remise à zéro, correction), km ajoutés et cumul (formules), coureur, saisi par, statut, lien photo. Un tour passé sans relevé est en rouge ; « douteux » en orange, « en attente » en jaune.
  - *Relais* (M–U) : coureur, début, fin, chiffres du tapis, km et durée (formules).
  - *Par coureur* (W–AC) : km, temps, nombre de relais, sous le minimum (formules sur les relais).
- **Tableau de bord** (dernier onglet) : la case *Synchro automatique*, le classement, les km par heure avec un graphique, tous les coureurs triés par distance.
- **Copies** : une copie de la feuille par heure de course dans le dossier Drive « 8to8 sauvegardes », plus une à l'arrivée.

**Saisie à la main** : décocher *Synchro automatique*. La feuille n'est plus réécrite ; il suffit de remplir « Chiffre tapis » à chaque tour (et « Ajustement » après une remise à zéro du tapis) : les totaux, le classement et la grille se recalculent seuls. Attention : recocher la case réécrit les colonnes brutes avec les chiffres de l'application (les saisies à la main sont remplacées).

**Alertes** : si la synchro échoue trois fois de suite, un courriel part vers le compte Google qui a installé le script. À chaque minute, le script vérifie aussi que le total de chaque onglet retombe sur celui de l'application ; sinon le bandeau affiche « écart feuille/app ». Dans Apps Script › Déclencheurs, régler les notifications d'échec sur « Immédiatement ».

**Sécurité** : `GET /api/backup` exige l'en-tête `x-backup-key` (401 sinon, 503 si `BACKUP_KEY` n'est pas réglée). Elle ne fait que lire : aucune publication, aucun téléphone. Si l'application renvoie une erreur ou une course sans équipe, la feuille garde ses chiffres et affiche l'erreur dans le bandeau ; une course soudain sans aucun relevé est refusée (synchro comme réinstallation) tant que l'on n'a pas choisi *Accepter une course vide* (après une répétition remise à zéro). La clé est lisible par toute personne qui peut modifier le script de la feuille : ne pas partager la feuille en modification.

## Architecture

- **Next.js** (App Router) sur Vercel. Avant de modifier le code, lire `AGENTS.md`.
- **Supabase Postgres**. Les tables vivent dans le schéma privé `e8to8`. La seule porte d'entrée est la
  fonction `public.e8to8_api(clé, fonction, arguments)`, qui refuse tout appel sans la clé applicative.
- La base garde les équipes, les coureurs, les réglages et le journal. Le calcul est fait par
  l'application (`src/core/race.ts`, `src/core/stats.ts`), la même fonction côté serveur et sur la tablette.
- Les photos et logos sont réduits dans le navigateur et stockés dans la base (400 ko au plus), servis par
  `/img/<id>`. Les vidéos sont données par leur adresse `https://`.
- Mot de passe et code de l'arbitre sont stockés hachés (bcrypt). Huit essais ratés bloquent pendant un
  quart d'heure.

```
src/core/     calcul de la course, statistiques, validation, magasin de données, sessions
src/client/   file d'attente hors ligne, horloge du serveur, réduction d'images
src/app/      les pages
supabase/     la migration SQL
tests/        tests unitaires et vérification de la base (db-check.sh)
```

## Installation

1. Appliquer `supabase/migrations/0001_e8to8_init.sql` sur le projet Supabase.
2. Générer une clé applicative et un secret de session (32 octets aléatoires en hexadécimal chacun), puis
   enregistrer la clé, le mot de passe du back-office et le code de l'arbitre :

   ```sql
   update e8to8.meta set app_key_hash = encode(sha256(convert_to('<E8TO8_APP_KEY>', 'UTF8')), 'hex');
   select e8to8.set_secret('{"kind":"admin","secret":"<mot de passe>"}');
   select e8to8.set_secret('{"kind":"referee","secret":"<code de l''arbitre>"}');
   ```

3. Renseigner les variables de `.env.example` dans Vercel.
4. Dans Vercel, le dossier racine du projet est `8to8`.
5. Dans `/admin/reglages`, **vérifier la date et les heures de départ et de fin**. Elles sont en heure de
   Casablanca, que l'application tient pour égale à l'heure UTC (le Maroc est repassé à GMT le 20 septembre
   2026). La page affiche l'heure qu'il est selon le site : elle doit être celle de votre montre.

## Avant le jour J

1. Créer les équipes et les coureurs (`/admin`), avec photos et logos.
2. Ajouter les logos des partenaires (`/admin/medias`).
3. Lancer une **répétition** (`/admin/repetition`) : la course est remplie de relevés fictifs, à l'heure
   de course choisie. Vérifier l'écran sur le vrai projecteur, la tablette de l'arbitre, le tableau de bord.
4. **Vider la course** depuis la même page : il faut taper le nom de la course. Les équipes restent et les
   vrais horaires sont remis. Une tablette qui gardait des saisies de la répétition les écarte d'elle-même.

## Le jour J

1. Ouvrir `/ecran` en plein écran sur l'ordinateur relié au grand écran.
2. Sur la tablette : `/arbitre`. Pour chaque tapis, **Relevé de départ** : le premier coureur et le chiffre
   affiché (le tapis n'a pas besoin d'être à zéro).
3. À 8 h : **Donner le départ**.
4. À chaque relais : l'équipe, **Changer de coureur**, le coureur qui monte, le chiffre du tapis.
   Entre deux relais, **Mettre à jour la distance** rafraîchit le classement.
5. Une erreur : **Annuler la saisie** dans les trente secondes, ou **Historique** pour corriger plus tard.
6. À 20 h : un **Relevé final** par tapis, puis **Verrouiller la course**.
7. `/admin/regie` : **Lancer le podium**. Résultats à imprimer et exports dans `/dashboard`.

## En local

Sans base de données, tout est gardé dans `.data/dev.json` :

```bash
node scripts/seed-dev.mjs 2
```

```bash
E8TO8_STORE=memory npm run dev
```

Mot de passe `admin`, code de l'arbitre `1234`. `node scripts/seed-dev.mjs -180` crée une course commencée
il y a trois heures. Pour essayer la version compilée (et le mode hors ligne, qui ne marche pas avec
`npm run dev`), ajouter `E8TO8_LOCAL_BUILD=1` devant `npm run start`. Ne jamais définir ces deux variables
en ligne.

## Vérifications

```bash
npm test
```

```bash
npm run typecheck
```

```bash
npm run build
```

`tests/db-check.sh` applique la migration sur une base Postgres locale et vérifie la clé d'accès, les
envois en double, cinquante envois simultanés, l'archivage, les codes d'accès et les droits.
