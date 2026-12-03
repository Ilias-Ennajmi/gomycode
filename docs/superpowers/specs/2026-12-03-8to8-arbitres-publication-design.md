# 8 to 8 — Arbitres par tapis, publication contrôlée, justificatifs

Date : 3 décembre 2026. Complète `2026-12-02-8to8-design.md`, qui reste valable pour tout ce qui n'est pas modifié ici.

## Pourquoi

Le premier design supposait un arbitre principal unique qui saisit les six tapis. L'organisation réelle est différente : chaque tapis a un ou deux arbitres qui se relaient, chacun sur son téléphone. L'organisateur ne saisit plus : il contrôle. Il veut donc

- que chaque arbitre ne touche qu'à son tapis ;
- voir ce que chaque arbitre a fait ;
- que le classement public ne bouge qu'après son contrôle, toutes les 15 minutes ;
- une preuve photo de chaque chiffre saisi ;
- une règle d'équilibre qui s'adapte à la taille de l'équipe (6 à 8 coureurs) ;
- un back-office rangé dans son ordre de travail, entièrement en français.

## Objectifs

1. Comptes arbitres nommés, rattachés à un tapis, limités à ce tapis.
2. Publication : les chiffres saisis restent en attente jusqu'à publication par l'organisateur. Seul le changement de coureur apparaît en direct sur l'écran public.
3. Tour de contrôle toutes les 15 minutes : rappel aux arbitres, tableau « qui a rempli » pour l'organisateur.
4. Photo justificative liée à chaque relevé.
5. Minimum de temps par coureur, calculé selon la taille de l'équipe.
6. Suivi par arbitre.
7. Menu réordonné, Répétition déplacée dans Réglages, Médias classés par catégorie.

## Hors périmètre

- Notifications push système (téléphone verrouillé), SMS, e-mail. Les rappels vivent dans la page ouverte.
- Messagerie libre entre arbitres.
- Pénalité automatique si le minimum par coureur n'est pas tenu : c'est un indicateur, la décision reste humaine.
- Vidéo comme justificatif.

## À éviter absolument

- Un chiffre non contrôlé visible du public (écran, téléphones `/suivi`, `/api/state`).
- Un écran public figé parce que l'organisateur était occupé.
- Une saisie bloquée ou perdue parce que la photo ou le réseau a échoué.
- Un arbitre qui peut lire ou modifier un autre tapis, même en forgeant une requête.

## Contraintes

- Ce qui existe reste : journal d'actions en ajout seul, totaux recalculés par `computeRace`, file hors ligne de l'arbitre, `epoch`, sondage `/api/state` avec cache d'une seconde.
- Pas de tâche planifiée côté serveur (offre Vercel) : tout ce qui est « automatique » se déclenche à l'occasion d'une requête.
- Les arbitres sont sur téléphone, en portrait, parfois sans réseau.
- La base est en production : la migration `0002` doit être additive et ne rien casser pour le code déjà déployé.

## Approches pour la publication

1. **Manuelle seule** : contrôle total, mais l'écran se fige si l'organisateur est absent.
2. **Automatique seule** : jamais figé, mais une erreur peut passer sans contrôle.
3. **Manuelle avec filet de sécurité** (retenue par l'organisateur) : il publie lui-même ; sans action de sa part après un délai réglable, la publication part seule, sauf pour les tapis qui ont un chiffre douteux en attente.

## Conception

### 1. Arbitres

Nouvelle table `referees` : `id`, `name`, `teamId` (le tapis), `codeHash`, `active`, `sort`. Plusieurs arbitres peuvent avoir le même tapis.

- Page back-office **Arbitres** : créer, renommer, changer de tapis, désactiver, régénérer le code. Le code personnel (6 chiffres, unique) s'affiche une fois à la création ou à la régénération, avec un QR code qui ouvre `/arbitre/login` pré-rempli.
- Connexion : l'arbitre tape son code ; le code identifie l'arbitre. La limitation de tentatives existante s'applique.
- Le jeton de session arbitre porte l'identifiant de l'arbitre. À chaque requête le serveur relit l'arbitre : inactif ou supprimé, la session est refusée ; le tapis est toujours lu en base, jamais dans le jeton.
- L'ancien code arbitre partagé disparaît. L'administrateur garde l'accès à `/arbitre` pour les six tapis, en secours.
- Chaque action reçoit `refereeId` (nul pour l'administrateur).

Droits d'un arbitre, vérifiés côté serveur :

| Action | Autorisé |
|---|---|
| `reading`, `pause`/`resume` d'équipe | son tapis seulement |
| `void`, `edit` | une action de son tapis seulement |
| `start`, `lock`, `unlock`, pause générale, `adjust`, `publish` | jamais (administrateur) |

`/api/referee` ne renvoie à un arbitre que son équipe, ses coureurs et les actions de son tapis.

Page de l'arbitre : plus de choix d'équipe ; en tête, le nom de l'arbitre, le tapis, la couleur de l'équipe. Sous le dernier relevé : « saisi par Prénom à 10:14 » pour que le second arbitre sache où on en est au moment du relais. L'anomalie `twoDevices` ne se déclenche plus quand les deux appareils appartiennent à deux arbitres du même tapis.

### 2. Publication

Nouvelle action `publish { teamIds: Id[] }`, réservée à l'administrateur (ou au déclenchement automatique, `device: 'auto'`).

**Règle.** Pour une équipe, la vue publique ne tient compte que des actions qui la concernent (`reading`, `adjust`, `edit`, `void`, pause d'équipe) dont le numéro d'ordre serveur `seq` est inférieur à celui de la dernière action `publish` qui inclut cette équipe. On coupe sur `seq`, pas sur l'heure : un relevé saisi hors ligne à 10:10 et arrivé à 10:40 reste en attente jusqu'à la publication suivante.

Restent toujours en direct : `start`, pause générale, `lock`/`unlock`, le chrono, et **le coureur actuellement sur chaque tapis** (pris dans la vue complète) avec l'animation d'arrivée existante.

Concrètement, `buildSnapshot` calcule deux courses : la complète (pour le coureur actuel) et la publiée (pour les totaux, le classement, les statistiques de coureurs, les records, le sprint de l'heure, les temps forts). Les temps forts révélés par une publication sont datés de cette publication, pour que `freshMoments` les affiche. Le sprint d'une heure est attribué à la première publication qui suit la fin de l'heure.

Avant toute publication, la vue publique montre les équipes à 0 km.

**Sur l'écran public**, à chaque publication : une courte animation « Classement mis à jour », les lignes glissent vers leur nouvelle place, et l'en-tête du classement indique « Mis à jour à 10:17 ».

**Tours.** Réglage `roundMin` (15 par défaut). Le tour k tombe à `startAt + k × roundMin`. Un tapis « a rempli » le tour s'il a un relevé dont l'heure est comprise entre 2 minutes avant l'heure du tour et le tour suivant.

**Publication automatique.** Réglage `autoPublishMin` (5 par défaut, 0 = jamais). Quand `/api/state` ou le tableau de bord est servi, si l'heure du tour + `autoPublishMin` est passée et qu'aucune publication n'a eu lieu depuis l'heure du tour, le serveur ajoute une action `publish` d'identifiant déterministe (`auto-<epoch>-<k>`, donc impossible en double) pour toutes les équipes **sauf** celles qui ont une anomalie non traitée parmi leurs actions en attente (`lower`, `speed`, `jump`, `resetHigh`). Pas de publication automatique avant le départ, ni à partir de `endAt`.

**Fin de course.** Le tour de 20:00 se publie toujours à la main. Le podium ne peut pas être lancé tant qu'il reste des actions en attente : le bouton l'indique.

Les pages internes (tableau de bord, journal, résultats, exports) montrent toujours les données complètes, avec la mention « en attente » sur ce qui n'est pas publié.

### 3. Tour de contrôle (organisateur)

Nouveau bloc en tête du tableau de bord, lisible sur téléphone : « Tour de 10:15 ».

```
Tour de 10:15            publication auto dans 3:12
Tapis 1  Les Flèches   12,45 km  +2,10  ✓ Sara 10:15  [photo]
Tapis 2  Team Gel      11,80 km  +1,95  ✓ Omar 10:16  [photo]
Tapis 3  Nimbus        —                 en retard     [Relancer]
Tapis 4  Kayano        13,02 km  +4,90  ⚠ vitesse     [Voir]
...
[ Publier les 5 tapis prêts ]   [ Tout publier ]
```

- Par tapis : dernier chiffre en attente, écart depuis la dernière publication, arbitre, heure, vignette de la photo (ouvre en grand), anomalies.
- « Publier » pour un tapis, pour les tapis prêts, ou pour tous. Un tapis avec anomalie demande une confirmation.
- « Relancer » envoie un rappel au(x) téléphone(s) du tapis, avec un court message facultatif.
- Alerte sonore et badge sur le tableau de bord ouvert : quand les six tapis ont rempli, ou 3 minutes après l'heure du tour avec la liste des retardataires. Un tapis sans aucune saisie depuis 20 minutes passe en rouge.

### 4. Rappels (arbitre)

Dans la page arbitre, à l'heure de chaque tour : bandeau plein écran « Tour de 10:15 — saisissez le chiffre du tapis », son et vibration, jusqu'à la saisie. Un bouton « Relevé du tour » ouvre le clavier en gardant le coureur actuel. L'heure du tour vient de l'horloge corrigée, donc le rappel fonctionne hors ligne. La page garde l'écran allumé (Wake Lock, quand le navigateur le permet).

Les relances de l'organisateur arrivent par le sondage de la page arbitre : stockées côté serveur (`nudges` : `teamId`, `at`, `text`), affichées comme le rappel, effacées à la saisie suivante.

### 5. Photo justificative

Après l'enregistrement d'un relevé (jamais avant), l'écran propose « Photo du tapis » : appareil photo arrière du téléphone, image réduite côté appareil (1024 px de large, JPEG, visée 100 Ko), liée à l'identifiant de l'action.

- La photo attend dans une file locale (IndexedDB) et part en arrière-plan ; elle survit au rechargement et au hors-ligne. Un échec ne touche jamais le relevé.
- Stockage : table `proofs` (`actionId`, `refereeId`, `takenAt` heure de prise corrigée, `receivedAt`, image). Lecture réservée à l'administrateur. Ordre de grandeur : environ 500 à 1 000 photos, 50 à 100 Mo.
- Réglage `proof` : `off` / `asked` (par défaut : proposée, on peut passer) / `required` (le relevé est enregistré quand même, mais l'écran insiste et le tableau du tour affiche « sans photo »).
- Visible dans le tableau du tour, le journal et le suivi par arbitre. Export : une archive n'est pas prévue ; les photos se consultent dans le journal.

### 6. Équilibre

`balance.maxSharePct` est remplacé par `balance.minSharePct` (75 par défaut). Pour chaque équipe : part égale = durée de la course ÷ nombre de coureurs actifs ; minimum par coureur = `minSharePct` × part égale. Exemples à 75 % : 6 coureurs → 1 h 30 ; 7 → 1 h 17 ; 8 → 1 h 08. La mesure est le temps couru, pas la distance.

Le tableau de bord montre, par coureur, une barre « couru / minimum », et signale une équipe quand le temps qui reste ne suffit plus pour que tous atteignent le minimum. `notRunAfterMin` reste. Les résultats finaux indiquent qui est sous le minimum. Interne seulement.

### 7. Suivi par arbitre

Page **Arbitres** du tableau de bord : par arbitre, nombre de relevés, dernier relevé, tours remplis / manqués, corrections et annulations, anomalies, photos manquantes ; un clic ouvre le journal filtré sur cet arbitre. Le journal gagne une colonne « Arbitre » et un filtre.

### 8. Menu et Réglages

Ordre du menu : **Tableau de bord · Arbitrage · Écran public** | **Équipes · Arbitres · Réglages · Régie écran · Télécommande · Médias**. Tous les libellés en français.

« Répétition » quitte le menu : elle devient la dernière section de Réglages, « Test (répétition) », avec les mêmes boutons. La course fictive crée aussi des arbitres fictifs et des publications, pour que l'écran de test se comporte comme le jour J.

Nouveaux réglages : durée du tour, délai de publication automatique, photo, minimum par coureur.

### 9. Médias

La page Médias est organisée en catégories :

- **Partenaires** : logos des sponsors (l'actuel type `sponsor`).
- **Équipes** : les logos des équipes, tels qu'enregistrés sur chaque équipe ; remplaçables ici.
- **Participants** : les photos des coureurs, groupées par équipe ; remplaçables ici, avec le compte des photos manquantes.
- **Écran** : images et vidéos à diffuser (les types actuels `image` et `video`).

Équipes et Participants ne dupliquent rien : ils lisent et modifient les mêmes images que les fiches.

## Choix du concepteur (à corriger si besoin)

- Un code personnel à 6 chiffres par arbitre, plutôt qu'un nom + mot de passe.
- Le minimum par coureur est un indicateur, sans pénalité automatique, et se mesure en temps.
- Photo proposée mais non bloquante par défaut.
- Un tapis en retard est quand même publié automatiquement avec ce qu'il a ; seul un chiffre douteux retient un tapis.
- Les photos sont stockées dans la base, pas dans un service de fichiers séparé.
- Corrections (`edit`/`void`) d'un chiffre déjà publié : elles attendent aussi la publication suivante, que l'administrateur peut faire immédiatement.

## Précisions après relecture (choix du concepteur)

1. **Ce que « Publier » publie.** L'action porte, par équipe, le dernier `seq` que l'organisateur avait sous les yeux : `publish { upTo: Record<teamId, seq> }`. La vue publique coupe là. Un relevé arrivé entre l'affichage et le clic reste en attente. La publication automatique coupe au `seq` courant.
2. **Publication automatique, par tapis.** Elle s'évalue tapis par tapis : un tapis qui a des actions en attente et aucune publication depuis l'heure du tour est publié au délai, même si les autres l'ont été à la main. Identifiant `auto-<epoch>-<k>-<teamId>` : une seule tentative par tour et par tapis. Un tapis retenu pour anomalie attend une publication manuelle ou le tour suivant. « Anomalie non traitée » = anomalie encore présente parmi les actions en attente après corrections ; un chiffre inhabituel mais juste se publie donc à la main.
3. **Temps forts.** Une publication n'annonce que le changement net entre l'ancien et le nouveau classement publié (dépassements nets, paliers franchis), trois annonces au plus, les plus importantes d'abord.
4. **Vue publiée figée.** Entre deux publications, les valeurs publiées d'une équipe (temps des coureurs, records, sprint) sont figées à l'heure de sa dernière publication. La pause d'un tapis, elle, s'affiche en direct, comme le coureur actuel.
5. **Arbitre déplacé ou désactivé avec des saisies non envoyées.** Le serveur juge action par action, plus par lot entier. Une saisie faite pour l'ancien tapis est acceptée, reste en attente et porte la mention « arbitre réaffecté » dans le tableau du tour : rien n'est perdu, l'organisateur décide. Régénérer un code ferme la session ouverte avec l'ancien.
6. **Fin de course.** Ordre : relevés finaux → publication manuelle → verrouillage → podium. Le verrouillage se fait depuis le tableau du tour (administrateur) ; `publish` reste permis course verrouillée. Le podium exige qu'il ne reste rien en attente.
7. **Tentatives de connexion.** Compteur séparé pour les arbitres, limite relevée (40 échecs par quart d'heure et par adresse), pour qu'un arbitre maladroit sur le Wi-Fi commun ne bloque ni les autres ni l'organisateur.
8. **Corrections par un arbitre.** Il peut corriger ou annuler les relevés et pauses de son tapis, y compris ceux de son binôme ; jamais un ajustement de l'organisateur.
9. **Équilibre.** `balance.minDam` (kilomètres minimum) est supprimé, remplacé par le minimum en temps. La durée de référence est `endAt − startAt`, sans tenir compte des pauses.

## Ordre de construction

Chaque étape laisse l'application utilisable ; si le temps manque, on s'arrête après n'importe laquelle.

1. Arbitres par tapis (comptes, droits, page arbitre).
2. Publication contrôlée et tableau du tour, rappels aux arbitres.
3. Menu, Réglages (Test), minimum par coureur.
4. Photo justificative.
5. Suivi par arbitre.
6. Médias par catégorie.

## Laissé au constructeur

- Forme exacte du jeton, des fonctions SQL et du découpage de `buildSnapshot`.
- Sons, détail des animations, mise en page fine des nouveaux écrans, dans le style existant.
- Stratégie de tests : nouveaux tests unitaires pour la vue publiée, les droits par tapis, les tours, la publication automatique, le minimum par coureur ; `db-check.sh` étendu.

## Mise en ligne

La migration `0002` s'applique à la base de production. Le déploiement Vercel du dernier commit est toujours en attente (limite quotidienne) ; cette évolution partira avec lui. Rien n'est déployé dans les 48 heures avant l'événement.
