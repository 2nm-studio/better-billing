Les deux fichiers de specs/ ont changé. Relis surtout « À comprendre avant de dessiner » dans admin-portal.md, puis corrige la maquette.

La règle :

1. Le **catalogue** dit ce qui existe : un produit et ses fonctionnalités (nom, genre, unité). Aucune quantité ici.
2. Le **plan** dit ce à quoi l'abonné a droit : son écran liste les fonctionnalités des produits choisis et, pour chacune, « incluse ? » puis sa valeur (oui, un nombre, un nombre avec remise à zéro, ou un texte).
3. L'**essai** d'un plan hérite de tout le plan. On n'y saisit que les différences : par ligne « comme le plan » (défaut), « autre valeur » ou « retirée ».

Une version de plan publiée ne se modifie pas. Un plan gratuit est un plan au prix 0.
Un plan peut désigner un **plan de repli** gratuit, pris quand l'abonnement se termine ; sans repli, il expire. À la résiliation, on peut garder cette règle, choisir un autre plan gratuit ou tout arrêter.

Données de maquette (fictives, inspirées d'Odoo) : le tableau « Exemple » de admin-portal.md. Utilise-le tel quel.

Écrans à revoir : fiche produit (catalogue), création et détail d'un plan avec le tableau des droits, bloc « Essai », détail d'une souscription en essai, fenêtre de résiliation, abonnement expiré.
Page « Workflows et exécutions » : ajoute le second workflow, **Relances de fin d'essai** (`trial-reminders`), à côté des relances de facture, avec sa définition (démarrage, étapes −7, −3 et jour J, arrêts) et quelques parcours d'essai dans différents états. Ne change rien au workflow existant.

Ne demande pas de précisions : tout est dans les deux specs.
