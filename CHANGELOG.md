# Nouveautés

## 1.2.1 — 20 décembre 2026

Correctifs de fiabilité du mode autonome, trouvés en relisant un vrai projet (canevas de 34 nœuds et 138 liens) :

- **Gros canevas lu en entier.** L’agent ne recevait que le début de la lecture (coupée à 8 000 caractères : ni les derniers nœuds, ni aucun lien) et refaisait des liens déjà posés. La lecture est maintenant compacte (prompts raccourcis, liens écrits « source>cible:rôle »), tient toujours dans la limite, se poursuit par pages sur un très gros canevas, et `read_canvas({ nodeId })` donne un nœud en entier. Le dernier résultat de chaque outil n’est plus coupé à 8 000 caractères (jusqu’à 16 000) ; les lectures plus anciennes sont réduites. Un résultat trop long le dit au modèle.
- **Les noms comme tu les écris.** Un nœud se désigne par son id, son `@alias` (avec ou sans @, casse libre) ou son titre exact ; un modèle par son id ou par son libellé affiché (« Wan 4 · 720p · 50/10/10 »). Avant, ces écritures étaient refusées. Un nom inconnu ou ambigu liste les candidats.
- **Erreurs passagères du modèle de chat** (429, 500, 502, 503, 504, connexion coupée avant la réponse) : jusqu’à 4 nouveaux essais espacés (3, 8, 20 puis 45 s, ou le délai demandé par le fournisseur), annoncés dans le panneau, au lieu d’arrêter tout le travail. Rien n’est rejoué une fois la réponse commencée ; une demande arrêtée ou expirée n’est jamais relancée.
- **Licence** : le fichier LICENSE est le texte MIT exact, que GitHub reconnaît désormais (la mention de PDF.js reste dans le README et dans `public/vendor/pdfjs/LICENSE`).
- 70 tests hors ligne (17 nouveaux : références, lecture du canevas, reprises du chat, historique envoyé au modèle).

## 1.2.0 — 20 décembre 2026

- **Agent autonome** (nouveau mode par défaut) : donne une idée, un prompt ou un projet, l’agent le réalise de bout en bout — plan, nœuds, générations, attente des résultats, étapes suivantes — sans redemander à chaque étape.
- **Budget par demande** (5 crédits par défaut, générations + chat) : aucune confirmation dans cette limite, une seule question quand il est atteint (prolonger, ou s’arrêter et résumer). Réglable dans le panneau de l’agent ou dans Paramètres → Agent. Le mode **pas à pas** garde la confirmation de chaque génération.
- **Messages pendant le travail** : écris à l’agent pendant qu’il travaille, il en tient compte à l’étape suivante ; un message qu’il n’a pas lu avant ■ revient dans la zone de saisie.
- **Garde-fous** :
  - jamais de génération avec une référence reliée qui n’est pas encore prête ;
  - l’agent revient sur le canevas de son projet si tu en as ouvert un autre, et demande d’abord si ta page a des modifications non enregistrées ;
  - ■, ou la fermeture de l’onglet, arrêtent vraiment l’agent ;
  - une conversation interrompue en plein travail ne bloque plus la suivante.
- **Démo agent** (gratuit, sans clé) : en mode autonome, il place les fichiers joints, génère une image clé (la photo jointe en référence), puis l’anime en vidéo.

## 1.1.0 — 19 décembre 2026

Première version publique : canevas infini, vidéo multimodale, continuité, outils vidéo, préréglages, agent IA avec skills et pièces jointes, mode Démo.
