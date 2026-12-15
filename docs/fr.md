# BYD Battery-Box

Lit une **BYD Battery-Box Premium HVS, HVM ou HVL** sur le réseau local, par
sa **BMU** (le boîtier de gestion posé en haut de la tour), comme le fait
l’outil **Be Connect** de BYD. Pas de cloud, pas de compte : charge, santé,
puissance, tensions, températures, cellules extrêmes, énergie cumulée et
erreurs apparaissent dans Gladys sous forme d’appareil.

> **Développée sans le matériel : vos retours sont les bienvenus.** Le
> protocole de la BMU n’est pas public : l’intégration suit ce que la
> communauté a relevé de Be Connect (intégrations ioBroker et Home Assistant,
> utilisées sur de nombreuses installations) et elle est testée contre une BMU
> simulée à partir de ces relevés, pas contre une vraie. Dites ce qui marche et
> ce qui ne marche pas dans les
> [issues](https://github.com/guim31/gladys-byd-battery-box/issues), avec le
> résultat du bouton **Tester la connexion**.

Cette intégration n’est pas affiliée à BYD Company Ltd. BYD, Battery-Box et Be
Connect sont des marques de leurs propriétaires.

## Ce qu’elle fait

- **Un appareil pour la batterie** : état de charge, état de santé, énergie
  restante (charge × capacité nominale), puissance de charge et de décharge,
  courant, tension et tension de sortie, tension de cellule la plus haute et la
  plus basse et leur écart, températures max, min et de la batterie, énergie
  chargée et déchargée (index cumulés), nombre de modules, erreurs signalées
  par la BMU.
- **Détails des tours et des cellules** (HVS et HVM, activés par défaut) :
  toutes les 10 minutes, chaque tour mesure ses cellules. Avec une tour,
  l’appareil batterie reçoit le nombre de cellules en équilibrage, les cellules
  extrêmes (tension et numéro) et les alertes BMS. Avec plusieurs tours (3 au
  plus), **chaque tour est un appareil** : charge, santé, tension, courant,
  tensions de cellule extrêmes et leur écart, températures, cellules en
  équilibrage, cellules extrêmes et alertes BMS.
- **Lecture seule** : l’intégration ne commande rien.
- Un **widget de tableau de bord**, des **déclencheurs de scène** (nouvelle
  erreur, BMU perdue, BMU de retour) et une **action de scène** (lire la
  batterie maintenant).

## Prérequis

- Une BYD Battery-Box Premium **HVS**, **HVM** ou **HVL** (la LVS répond aux
  mêmes requêtes mais n’est pas la cible : les valeurs de base devraient
  marcher, sans détails des cellules).
- Gladys Assistant **5.2.0** ou plus récent.
- La BMU sur votre réseau local, joignable depuis Gladys.

### Brancher la BMU

La BMU a un port Ethernet. En sortie d’usine, elle utilise l’adresse
192.168.16.254, celle qu’attend Be Connect quand on branche son ordinateur
directement dessus. Pour la lire depuis Gladys :

1. Branchez la BMU sur votre réseau, ou réglez-la avec Be Connect pour qu’elle
   prenne une adresse de votre réseau (votre installateur l’a peut-être déjà
   fait).
2. Donnez-lui une **adresse IP fixe** (réservation DHCP dans votre box).
3. Vérifiez que Gladys la joint : **Tester la connexion**, dans les réglages
   de l’intégration, indique ce que la BMU annonce.

### Un seul client à la fois

La BMU ne sert **qu’un client à la fois** et se bloque si on l’interroge trop
souvent. L’intégration ouvre une connexion par lecture, envoie une requête à la
fois et ferme la connexion à la fin : entre deux lectures, Be Connect ou un
autre outil peut se connecter. Une lecture qui trouve la BMU occupée échoue
sans bruit ; la suivante réessaie. Ne faites pas lire la BMU à courts
intervalles par deux domotiques à la fois.

## Configuration

| Champ                             | Défaut   | Rôle                                                                  |
| --------------------------------- | -------- | --------------------------------------------------------------------- |
| Langue                            | Français | Langue des noms de fonctionnalités et des textes (erreurs, cellules). |
| Adresse de la BMU                 | —        | Adresse IP ou nom d’hôte de la BMU.                                   |
| Port                              | 8080     | 8080 sur toutes les BMU.                                              |
| Intervalle de lecture             | 1 minute | 30 secondes à 10 minutes. La BMU se bloque si on l’interroge trop.    |
| Détails des tours et des cellules | Activé   | HVS et HVM : les tours mesurent leurs cellules toutes les 10 minutes. |

Enregistrez, puis ajoutez les appareils depuis l’onglet **Découverte**. Après
un changement de langue ou du réglage des détails, cliquez sur **Mettre à
jour** dans l’onglet Découverte : Gladys garde les noms et les fonctionnalités
avec lesquels un appareil a été ajouté.

## Appareils

### La batterie

| Fonctionnalité                   | Unité | Remarques                                                   |
| -------------------------------- | ----- | ----------------------------------------------------------- |
| État de charge                   | %     |                                                             |
| État de santé                    | %     |                                                             |
| Énergie restante                 | kWh   | Charge × capacité nominale (modules × 2,56, 2,76 ou 4 kWh). |
| Puissance de charge, de décharge | W     | Courant × tension de sortie, l’une des deux vaut 0.         |
| Courant                          | A     | Positif en charge, négatif en décharge.                     |
| Tension, tension de sortie       | V     |                                                             |
| Tension de cellule max et min    | V     | Au centième de volt.                                        |
| Écart de tension des cellules    | mV    | Un écart qui grandit signale une cellule qui dérive.        |
| Températures                     | °C    | Max, min, batterie.                                         |
| Énergie chargée, déchargée       | kWh   | Totaux cumulés de la BMU.                                   |
| Modules                          | —     | Toutes les tours.                                           |
| Erreur, erreurs                  | —     | 1 quand la BMU signale une erreur, et leur liste.           |

L’appareil porte le nom du modèle, par exemple **BYD Battery-Box HVS 10.2** :
la gamme et la capacité nominale (modules × énergie d’un module). Ses
paramètres donnent le numéro de série, le micrologiciel de la BMU et du BMS,
les tours et les modules, l’onduleur réglé dans la BMU et le mode réseau.

### Chaque tour

Avec les détails activés, la mesure d’une tour donne : la charge et la santé de
la tour, sa tension et son courant, sa tension de cellule max et min (au
millivolt) et leur écart, sa température max et min, le nombre de **cellules
en équilibrage**, les **cellules extrêmes** sous forme de texte (par exemple
« max 3,352 V (cellule 12), min 3,307 V (cellule 7) ») et les **alertes BMS**
(1 quand la tour en signale une, et leur liste). Un appareil par tour s’il y en
a plusieurs ; avec une seule tour, les quatre dernières rejoignent la
batterie.

La tension de chaque cellule n’est pas publiée : jusqu’à 160 cellules par tour
feraient des centaines de fonctionnalités, au-delà des 300 états par minute
qu’accepte Gladys.

## Suivi de l’énergie

L’énergie chargée et déchargée est publiée en index de batterie
(`battery-storage`), que Gladys ne compte pas comme une consommation. Un index
qui vaut 0 ou qui baisse (une erreur de lecture) est ignoré.

## Actions

**Tester la connexion** (réglages de l’intégration) lit une fois la BMU à
l’adresse enregistrée et indique ce qu’elle annonce : modèle, numéro de série,
micrologiciel, tours et modules, onduleur, charge, santé et puissance, et les
erreurs s’il y en a. Un échec dit pourquoi, en rouge (refusée, injoignable,
occupée, pas de réponse).

## Widget de tableau de bord

**Batterie BYD** : la charge en jauge, la puissance de charge et de décharge et
la température max en tuiles en direct, et un état avec le sens (en charge ou
en décharge et la puissance), les erreurs, les alertes BMS, l’écart des
cellules et, si elle ne répond plus, la BMU. Réglages : l’appareil (la
batterie, ou une tour s’il y en a plusieurs) et deux interrupteurs pour masquer
la tuile de température et l’écart des cellules.

## Déclencheurs de scène

- **La batterie BYD signale une erreur** : une nouvelle erreur apparaît dans la
  BMU. Variables : nom de l’appareil, nouvelle(s) erreur(s), toutes les erreurs
  actives, code d’erreur. Une erreur déjà présente au démarrage de
  l’intégration ne le déclenche pas.
- **La batterie BYD ne répond plus** : deux lectures de suite ont échoué.
  Variables : nom de l’appareil, erreur.
- **La batterie BYD répond de nouveau** : une BMU qui ne répondait plus est
  lue de nouveau.

## Actions de scène

**Lire la batterie BYD** lit la BMU maintenant et donne ses valeurs aux actions
suivantes de la scène : état de charge, état de santé, puissance (W, positive
en charge), température max, écart de tension des cellules et erreurs.

## Exemples de scènes

- Tous les soirs à 22 h : **Lire la batterie BYD**, puis si l’état de charge
  est sous 20 %, envoyer un message qui le donne.
- **La batterie BYD signale une erreur** : envoyer un message avec l’erreur.
- **La batterie BYD ne répond plus** pendant la nuit : un rappel pour vérifier
  le réseau ou la BMU.

## Rafraîchissement et règles du protocole

- Le conteneur lit lui-même la BMU, à l’intervalle choisi (30 s au moins) ;
  les appareils sont publiés avec `should_poll: false` : Gladys n’interroge
  jamais la BMU.
- Une connexion TCP par lecture, port 8080, une requête à la fois avec une
  pause de 200 ms, fermée à la fin. Requêtes et réponses sont des trames Modbus
  RTU (unité 1, CRC vérifié).
- La mesure des tours écrit une commande de démarrage dans la BMU, attend 5
  secondes par tour, puis lit le résultat, comme Be Connect. Elle a lieu toutes
  les 10 minutes au plus.
- Seules les valeurs qui changent sont envoyées à Gladys, plus une valeur
  inchangée toutes les 6 heures.

## Dépannage

- **Connexion refusée** : mauvais port (8080), ou la BMU redémarre.
- **Injoignable** : mauvaise adresse, ou la BMU n’est pas sur le réseau de
  Gladys.
- **La BMU a fermé la connexion / ne répond pas** : Be Connect ou un autre
  outil y est connecté. Fermez-le, la lecture suivante passera.
- **La BMU est occupée** : une mise à jour ou un autre client ; ça passe.
- **Réponse inattendue** : l’appareil à cette adresse n’est pas une BMU BYD, ou
  son micrologiciel répond autrement : ouvrez une issue avec le journal
  (`LOG_LEVEL=debug`).
- **Pas d’appareil par tour** : les détails sont désactivés, la batterie est
  une HVL ou une LVS, ou il n’y a qu’une tour (ses détails sont alors sur
  l’appareil batterie).

## Limites

- Développée sans le matériel : la table des registres vient de relevés
  communautaires de Be Connect, pas de BYD.
- Le sens du mot d’état d’une tour (alertes BMS) est la lecture de la
  communauté ; une alerte qui paraît fausse mérite une issue.
- HVL et LVS : pas de détails des cellules (leur organisation n’est pas
  connue).
- Tours HVS de 5 modules (160 cellules) : les extrêmes et les alertes couvrent
  la tour, telles que la BMU les résume.
- Aucune commande : les réglages de la BMU restent dans Be Connect.

## Crédits

La connaissance du protocole vient de l’adaptateur ioBroker
[bydhvs](https://github.com/christianh17/ioBroker.bydhvs) (MIT), dont les
trames réelles servent dans les tests, et de l’intégration Home Assistant
[byd_hvs](https://github.com/bbr111/byd_hvs) et de sa bibliothèque
[bydhvs](https://github.com/bbr111/python-bydhvs) (GPL-3.0, lues pour le
protocole seulement, aucun code repris).
