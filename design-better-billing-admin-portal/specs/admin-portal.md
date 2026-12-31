# Admin Portal — spécification fonctionnelle

Ce document dit **ce que le portail permet de faire** et **quelles données il manipule**. Il ne dit rien de la mise en page, de la navigation ni des composants : c'est l'objet du travail de design.

**Deux fichiers à lire ensemble :** celui-ci dit ce qu'on fait ; [l'annexe des données](./admin-portal-donnees.md) liste chaque champ. Le design n'invente ni champ, ni état, ni action.

## 1. Le produit

Better Billing est une bibliothèque de facturation qu'une application installe dans son propre serveur. L'**Admin Portal** est son interface d'exploitation, prête à l'emploi : vendre, facturer, encaisser et vérifier, sans développer ces écrans.

- L'application hôte le monte à une adresse de son choix et y renvoie depuis ses propres menus. Elle peut l'appeler « Facturation » ou « Billing ».
- Il n'a **ni compte, ni connexion, ni session** à lui : l'application dit qui est connecté, et ses règles disent ce que cette personne peut faire.
- Il est utilisé par **l'équipe qui exploite l'application** (gestion, comptabilité, support), sur plusieurs organisations clientes.
- Il n'est ni la page de paiement, ni le portail du client.

**Internationalisé dès le premier jour** (voir section 3). Les montants sont dans plusieurs devises (XAF, EUR…), les moyens de paiement comprennent le mobile money, le virement et les espèces.

## 2. Règles valables partout

- **Seul ce qui est installé existe.** Chaque domaine ci-dessous vient d'un module facultatif. Module absent : aucune trace dans le portail, aucun lien mort.
- **Le développeur peut retirer un module du portail**, dans sa configuration (forme indicative : `adminPortal({ modules: { quotes: false } })`). Le portail le traite comme absent : ni écran, ni lien, ni action, y compris pour le mode IA à venir. Le plugin continue de fonctionner : le code de l'application et l'API gardent leurs règles d'accès. Aucun réglage à l'écran.
- **Seul ce qui est permis est proposé.** Une personne peut voir sans pouvoir agir.
- **Refus et absence se répondent pareil** : « introuvable ».
- **Toute action qui touche à l'argent ou ne se défait pas** se confirme en disant ce qui va se passer.
- **Une action refusée par le métier** (facture déjà réglée, place déjà prise) explique pourquoi.
- **Montants** : toujours avec leur devise. On n'additionne jamais deux devises.
- **Listes** : filtres, recherche, pagination. États vide, chargement et erreur à prévoir pour chaque liste et chaque fiche.
- L'usage principal est sur ordinateur ; consulter et valider un paiement doit rester possible sur téléphone.

## 3. Marque, thème et disposition

> **V1 : faire simple. Une seule disposition ; seul le thème se modifie.** Ce qui suit sur les dispositions multiples ou développées par d'autres vaut pour plus tard.

L'application hôte fournit :

| Réglage             | Obligatoire | Effet                                                            |
| ------------------- | ----------- | ---------------------------------------------------------------- |
| Nom de l'entreprise | oui         | identifie le portail                                             |
| Logo                | non         | sinon, le nom seul                                               |
| Couleur principale  | non         | sinon, celle du thème                                            |
| Couleur secondaire  | non         | sinon, **calculée** à partir de la principale                    |
| Thème               | non         | l'**apparence** : typographie et traitement des couleurs         |
| Disposition         | non         | la **structure** : comment l'application est organisée à l'écran |

- La couleur calculée est **déterministe** : la même couleur principale donne toujours la même secondaire.
- Le texte reste lisible quelle que soit la couleur choisie, très claire ou très foncée comprise.
- **Deux thèmes** sont attendus, avec exactement les mêmes fonctions.
- Thème et disposition se choisissent **indépendamment** : toute disposition fonctionne avec tout thème.
- Une disposition (**layout**) est un **template complet** de l'interface, livré comme un paquet : quelqu'un d'autre peut en développer un et l'installer, sans toucher au portail. Les droits, les modules retirés, la marque et les fonctions appelées restent au portail.
- **Deux dispositions** sont attendues : deux organisations réellement différentes, pas deux habillages. Elles offrent les mêmes fonctions. Le design propose un nom pour chacune, et pour chaque thème.
- Les états (réussi, en attente, échec) se lisent sans dépendre de la couleur de la marque.

### Langues

- Aucun texte figé dans les écrans ; prévoir des textes plus longs ou plus courts selon la langue.
- Chaque **disposition** porte un nom, annonce les langues qu'elle connaît et sa **langue de repli**. Elles peuvent différer d'une disposition à l'autre.
- L'application fixe la langue, ou la choisit selon la personne connectée. Si la disposition ne la connaît pas, sa langue de repli est montrée.
- Dates, nombres et montants suivent la langue montrée.

## 4. Les personnes et les organisations

La facturation ne connaît d'un client qu'une **référence** : un genre et un identifiant (`organization` / `org_42`). Pour afficher des noms, l'application hôte fournit un **annuaire** :

| Besoin                              | Il rend                                            |
| ----------------------------------- | -------------------------------------------------- |
| Lire une référence                  | sa fiche                                           |
| Lire plusieurs références d'un coup | leurs fiches                                       |
| Chercher parmi un genre, par pages  | des fiches, pour choisir un client dans une action |

Une fiche a la même forme pour une personne et une organisation :

| Champ                     | Personne                                                                                                   | Organisation                                        |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Identité                  | prénom, nom                                                                                                | nom, forme juridique (**facultative** : SARL, SAS…) |
| Nom complet               | **calculé**, jamais saisi : « Awa Ndiaye »                                                                 | « Clinique Akwa SARL », ou « Clinique Akwa »        |
| E-mails                   | plusieurs, avec libellé facultatif ; le premier est le principal                                           | pareil                                              |
| Téléphones                | plusieurs : indicatif du pays **et** numéro obligatoires, indicatif régional, poste et libellé facultatifs | pareil                                              |
| Adresse                   | ligne 1, ville et pays obligatoires ; ligne 2, région, code postal facultatifs                             | pareil                                              |
| Identifiant fiscal, image | facultatifs                                                                                                | facultatifs                                         |

L'application peut **exiger** des champs par forme (par exemple identifiant fiscal et adresse pour une organisation). S'il en manque : un brouillon et un devis sont acceptés et l'écran signale les champs manquants ; l'émission d'une facture est refusée avec leur liste. Un champ absent ne s'affiche pas : ni ligne vide, ni tiret partout.

Genres prévus : `user` (personne) et `organization` ; l'application peut ajouter les siens, chacun se comportant comme l'un des deux et portant un **libellé** traduisible (« Patient »), affiché à côté du nom et dans les filtres.

Référence sans fiche (supprimée, par exemple) : on montre le genre et l'identifiant, et la saisie directe d'une référence reste possible.

## 5. Ce qu'on peut faire

### Vue d'ensemble

Voir ce qui demande une action : paiements déclarés à vérifier, sommes dues et factures en retard par devise, abonnements à renouveler ou impayés, messages de prestataires en échec.

### Clients

Le portail n'est pas l'annuaire de l'application : il ne liste que les organisations et personnes **qui ont une activité de facturation**. On cherche dans l'annuaire seulement pour choisir un nouveau client dans une action. Pour chacune, voir tout ce qui la concerne : abonnements, droits, factures, devis, sommes dues, avances disponibles, paiements.

### À comprendre avant de dessiner : ce qui existe, puis ce qui est accordé

Trois niveaux, trois écrans différents.

| Niveau            | Où                                  | Ce qu'on y saisit                                 | Ce qu'on n'y saisit pas              |
| ----------------- | ----------------------------------- | ------------------------------------------------- | ------------------------------------ |
| Fonctionnalité    | Catalogue, fiche produit            | clé, nom par langue, genre, unité                 | **aucune quantité**                  |
| Droits du plan    | Plans, version de plan              | pour chaque fonctionnalité incluse, **sa valeur** | on ne crée pas de fonctionnalité ici |
| Droits de l'essai | Plans, bloc « Essai » de la version | **seulement les différences** avec le plan        | rien à ressaisir                     |

L'écran d'un plan **liste les fonctionnalités des produits choisis** et demande, pour chacune : incluse ou non, puis sa valeur selon le genre (activation : oui ; capacité : un nombre ; consommable : un nombre et sa remise à zéro ; valeur : un texte).

Exemple fictif inspiré d'Odoo (données de maquette, pas les tarifs réels) :

Catalogue, produit « Odoo » :

| Fonctionnalité | Genre       | Unité  |
| -------------- | ----------- | ------ |
| CRM            | activation  |        |
| Comptabilité   | activation  |        |
| Stockage       | capacité    | Go     |
| Crédits IA     | consommable | crédit |
| Support        | valeur      |        |

Plans et essai, pour ce même produit (« — » : non incluse) :

| Fonctionnalité | Plan Gratuit | Plan Standard (par place) | Essai de Standard, 14 jours |
| -------------- | ------------ | ------------------------- | --------------------------- |
| CRM            | oui          | oui                       | _comme le plan_             |
| Comptabilité   | —            | oui                       | _comme le plan_             |
| Stockage       | 1            | 50                        | _comme le plan_             |
| Crédits IA     | —            | 10 000 par mois           | **1 000**                   |
| Support        | « e-mail »   | « prioritaire »           | **retiré**                  |

Dans le bloc « Essai », chaque ligne affiche par défaut « comme le plan », avec trois choix : garder, remplacer la valeur, retirer. Une fonctionnalité du produit absente du plan peut être ajoutée pour l'essai seul.

### Catalogue (produits et services)

- Créer un produit ou un service (nom, clé) ; le modifier.
- Lui ajouter des fonctionnalités : activée ou non, capacité (nombre de places…), consommable (avec unité), valeur.
- Donner à chaque fonctionnalité un **nom dans chaque langue**, avec la langue de repli obligatoire _(à créer)_. La clé reste l'identifiant ; le nom est ce que les écrans montrent.
- Publier, puis archiver. États : brouillon, publié, archivé.

### Plans et offres

- Créer un plan, public ou privé, qui réunit un ou plusieurs produits.
- Publier une version : prix, devise, rythme (tous les n jours, semaines, mois, années), prix par place ou non, attribution des places (manuelle ou automatique), quand on peut réattribuer, valeur de chaque fonctionnalité, prix au dépassement, et sort des abonnés actuels (ils gardent leur version, ou passent à la nouvelle au renouvellement).
- Une version publiée ne se modifie pas : on en publie une autre. Archiver un plan.
- Déclarer un **essai gratuit** sur une version _(à créer)_ : durée (jours, semaines, mois), différences de droits, et ce qui se passe à la fin (passer au payant, ou terminer l'abonnement).
- Choisir le **plan de repli** d'une version _(à créer)_ : le plan gratuit pris quand l'abonnement se termine (essai sans suite, résiliation, impayé). Sans repli, l'abonnement expire et le client doit choisir lui-même le plan gratuit. Un seul essai par client et par plan.
- Un **plan gratuit** est un plan ordinaire au prix 0.
- Faire une offre à un client précis, avec une date limite ; la retirer. États : ouverte, acceptée, remplacée, retirée, expirée.

### Abonnements

- Souscrire pour un client, ou accepter une offre en son nom.
- Voir la version suivie, la quantité, la date jusqu'à laquelle c'est payé et l'historique des périodes (première, renouvellement, places, changement, dépassement ; due, payée, annulée).
- Renouveler, activer une période, changer de plan, ajouter ou retirer des places, résilier.
- En résiliant _(à créer)_, choisir la suite : la règle du plan (par défaut), un autre plan gratuit, ou tout arrêter. La résiliation prend effet au terme. L'écran montre ce qui suivra ; une souscription expirée se voit comme telle.
- Une souscription **en essai** _(à créer)_ se distingue : date de fin d'essai, ce qui suivra, et les droits réduits ou différents de l'essai.

### Droits et consommation

- Voir ce à quoi un client a droit (à venir, actif, expiré) et ce qu'il a consommé.
- Accorder ou retirer un droit à la main.
- Gérer les places : attribuer, libérer. Gérer les bénéficiaires d'un client.
- Consulter les consommations (réservée, utilisée, libérée) et facturer un dépassement.

### Factures, avoirs et devis

- Factures : créer un brouillon (lignes, quantités, prix, réductions, taxes, échéance), le modifier, l'abandonner, l'émettre, l'annuler, la remplacer, émettre un avoir ou une note de débit, enregistrer un règlement. États : brouillon, ouverte, réglée, annulée, remplacée, abandonnée. Une facture émise ne se modifie plus.
- Devis : créer, modifier, émettre, annuler, abandonner, convertir en facture. États : brouillon, ouvert, converti, annulé, abandonné.
- Enregistrer une avance ; voir les encaissements, leurs affectations et les reçus.
- Voir, produire et télécharger le document d'une facture, d'un devis, d'un reçu, d'un **avoir**, d'une **note de débit** ou d'une **pièce de caisse** (en préparation, prêt).
- **Annuler ou remplacer une facture qui a reçu de l'argent** : possible en le confirmant. L'écran dit que la somme est **libérée** : elle redevient disponible pour ce client (ou passe sur la facture de remplacement). Refusé si la facture a déjà un avoir ou une note de débit.

### Remboursements (pièce de caisse)

Rendre de l'argent à un client : un trop-perçu sur une facture, ou une avance non utilisée. On saisit le montant (jamais plus que ce qui reste à rendre), le moyen (espèces, Mobile Money, virement, autre), le motif et, si on veut, une référence. Le remboursement est **numéroté** et produit une **pièce de caisse** que le bénéficiaire signe. Il enregistre un argent que l'équipe rend elle-même : il ne déclenche aucun paiement chez un prestataire. Il se confirme et ne se défait pas. Liste des remboursements avec filtres (client, moyen, période) ; on y accède aussi depuis la fiche client et la facture.

Les paiements aux fournisseurs, salaires et petites dépenses ne sont **pas** dans le portail.

### Paiements

- Voir les paiements et, pour chacun, ses tentatives et leur historique. États : initié, en cours, réussi, échoué.
- Un paiement manuel est **déclaré**, puis **confirmé** ou **rejeté** ; tant qu'il est déclaré, il est à vérifier.
- **Valider ou rejeter** un paiement manuel déclaré, avec sa référence et un motif.
- Enregistrer un paiement reçu au guichet ou par virement.
- Distinguer les comptes d'un même prestataire (production, démonstration, zone).
- Voir les messages reçus des prestataires (reçu, rejeté, traité, échoué, doublon), pour comprendre un paiement resté bloqué.

### Liens de paiement

Créer un lien pour une facture ou une somme (avec expiration, paiement partiel permis ou non), le copier **à sa création** (il n'est plus affiché ensuite), voir les liens, en annuler un.

### Documents PDF : pas de « version » à saisir

Pour produire, lire ou télécharger un document, **aucun champ « version » n'est demandé** : sans version, c'est le dernier exemplaire. Le portail peut lister les exemplaires d'un document et les ouvrir, sans rien faire saisir.

### Workflows

Un workflow enchaîne des étapes à des dates données (relances d'une facture, par exemple) et s'arrête quand elles ne servent plus. Il est **écrit par les développeurs de l'application** : le portail ne permet ni d'en composer ni d'en modifier.

- Voir les workflows déclarés : leurs étapes (titre ou description, nombre de jours par rapport à la date de référence) et les événements qui les démarrent et les arrêtent.
- Voir les parcours, filtrer par état : en cours, terminé, arrêté.
- Voir un parcours : ses étapes, leur échéance, leur état (prévue, faite, sautée, échouée), le nombre d'essais, l'erreur.
- Arrêter un parcours ; en démarrer un à la main (clé, date de référence facultative, champs demandés par le workflow).

La maquette montre les **deux** workflows fournis par Better Billing :

| Workflow                | Identifiant         | Démarre quand                       | Date de référence          | Étapes (jours)       | S'arrête quand                                                        |
| ----------------------- | ------------------- | ----------------------------------- | -------------------------- | -------------------- | --------------------------------------------------------------------- |
| Relances de facture     | `invoice-reminders` | une facture avec échéance est émise | l'échéance                 | −3, +1, +7 (exemple) | la facture est réglée, annulée ou remplacée                           |
| Relances de fin d'essai | `trial-reminders`   | un essai commence                   | le dernier jour de l'essai | −7, −3, 0 (exemple)  | la suite est payée, l'abonnement passe à un autre plan ou est résilié |

Un parcours de fin d'essai porte la clé de la souscription ; depuis ce parcours, on ouvre la souscription. Son message dit le nom du plan, le dernier jour, et quoi faire (régler la première période, ou souscrire).

### Journal

Voir qui a fait quoi, quand, sur quoi, avec quel résultat (fait, refusé, échoué) ; filtrer par auteur, action, objet et période. Lecture seule.

## 6. Modèle de données

```mermaid
erDiagram
  PRODUIT ||--o{ FONCTIONNALITE : propose
  PLAN ||--o{ VERSION_DE_PLAN : publie
  VERSION_DE_PLAN }o--o{ PRODUIT : reunit
  VERSION_DE_PLAN ||--o{ VALEUR : fixe
  VERSION_DE_PLAN ||--o{ ABONNEMENT : suivie_par
  VERSION_DE_PLAN ||--o{ OFFRE : proposee_par
  ABONNEMENT ||--o{ PERIODE : facture
  ABONNEMENT ||--o{ DROIT : ouvre
  DROIT ||--o{ CONSOMMATION : utilise
  GROUPE_DE_PLACES ||--o{ PLACE : contient
  DEVIS |o--o| FACTURE : devient
  FACTURE ||--o{ LIGNE : detaille
  FACTURE ||--o{ AVOIR_OU_DEBIT : corrige
  FACTURE ||--o{ AFFECTATION : recoit
  ENCAISSEMENT ||--o{ AFFECTATION : repartit
  PAIEMENT ||--o{ TENTATIVE : essaie
  PAIEMENT |o--o| ENCAISSEMENT : produit
  LIEN_DE_PAIEMENT }o--o| FACTURE : vise
  TYPE_DE_REFERENCE ||--o{ FICHE : decrit
  FICHE ||--o{ ABONNEMENT : souscrit
  FICHE ||--o{ FACTURE : recoit
  FICHE ||--o{ PAIEMENT : paie
  WORKFLOW ||--o{ PARCOURS : execute
  PARCOURS ||--o{ ETAPE : planifie
```

« Client », « bénéficiaire », « payeur », « destinataire », « émetteur » et « titulaire » sont des références (voir section 4). Leurs fiches viennent de l'annuaire de l'application : la facturation n'en garde que la référence, sauf sur les factures et devis, qui conservent **une copie des coordonnées** du moment.

| Objet                   | Ce qu'on en montre                                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Type de référence       | genre (`user`, `organization` ou un type de l'application), forme (personne ou organisation), libellé traduisible                    |
| Fiche (annuaire)        | référence, nom, e-mail, téléphone, adresse, identifiant fiscal (organisation), image                                                 |
| Marque                  | nom de l'entreprise, logo, couleur principale, couleur secondaire, thème                                                             |
| Disposition             | nom, langues connues, langue de repli                                                                                                |
| Produit                 | nom, clé, genre (bien ou service), état, dates                                                                                       |
| Fonctionnalité          | clé, nom par langue, genre (activation, capacité, consommable, valeur), unité                                                        |
| Plan                    | nom, visibilité, état                                                                                                                |
| Version de plan         | numéro, prix, devise, rythme, par place, attribution et réattribution des places, sort des abonnés actuels                           |
| Essai (à créer)         | durée, fin (payant ou terme), différences de droits                                                                                  |
| Plan de repli (à créer) | plan gratuit pris à la fin de l'abonnement, facultatif                                                                               |
| Valeur                  | produit, fonctionnalité, valeur, partage (par place, places mises en commun, par client), remise à zéro, prix au dépassement         |
| Offre                   | client, version proposée, date limite, état                                                                                          |
| Abonnement              | client, version, quantité, quantité à venir, payé jusqu'au, résiliation                                                              |
| Période                 | genre, début, fin, quantité, montant, crédit, état                                                                                   |
| Droit                   | client, bénéficiaire, source, places, début, fin, valeurs                                                                            |
| Groupe de places, place | client, attribution ; titulaire, dates                                                                                               |
| Consommation            | client, bénéficiaire, produit, fonctionnalité, quantité, dépassement, état                                                           |
| Facture                 | numéro, émetteur, destinataire, devise, brut, remises, net, taxes, total, payé, avoirs, débits, reste dû, trop-perçu, échéance, état |
| Ligne                   | description, quantité, prix unitaire, remise, taxes (code, libellé, taux), total                                                     |
| Avoir, note de débit    | numéro, motif, montants, date                                                                                                        |
| Devis                   | numéro, destinataire, montants, valable jusqu'au, état, facture issue                                                                |
| Encaissement            | genre (paiement ou avance), montant, disponible, reçu, date                                                                          |
| Paiement                | payeur, objet visé, montant, devise, état, dates                                                                                     |
| Tentative               | prestataire, moyen, référence, état, note, dates                                                                                     |
| Message de prestataire  | prestataire, référence, date, état, essais, erreur                                                                                   |
| Lien de paiement        | payeur, objet visé, montant, expiration, annulation, adresse de retour                                                               |
| Entrée du journal       | date, auteur, action, objet, résultat, origine                                                                                       |
| Workflow                | identifiant, version, étapes (identifiant, titre ou description, jours), événements de départ et d'arrêt                             |
| Parcours                | workflow, version, clé, date de référence, état, date de création                                                                    |
| Étape                   | étape, échéance, état, essais, faite le, erreur                                                                                      |

Ajouts au modèle : un **Remboursement** (numéro, client, montant, devise, moyen, motif, référence, date) rattaché à une facture (trop-perçu) ou à un encaissement (avance), avec au plus un document « pièce de caisse ». Une **Fiche** a des listes d'e-mails et de téléphones et au plus une adresse.

## 7. Hors de cette version

Portail du client, réglage et journal des notifications, composition des workflows à l'écran, ajout d'écrans par des modules tiers.
