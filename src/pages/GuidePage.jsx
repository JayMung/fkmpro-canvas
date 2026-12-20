import { SHORTCUTS } from '../canvas/shortcuts.js';

export default function GuidePage() {
  return (
    <div className="listing guide">
      <div className="listing-head"><div><h1>Guide</h1><p className="muted">L’essentiel pour créer vite sur le canevas.</p></div></div>
      <div className="guide-grid">
        <section className="card">
          <h2>1. Le principe</h2>
          <p>Un canevas est un tableau infini de <b>nœuds</b> reliés par des <b>liens</b>. Chaque nœud Image, Vidéo ou Texte peut générer du contenu avec l’IA : sélectionne-le, le <b>compositeur</b> s’ouvre en bas de l’écran (prompt, modèle, format, coût), puis clique sur la flèche ou fais <kbd>Ctrl Entrée</kbd>.</p>
          <p>Relier un nœud à un autre (glisser depuis le point de droite vers le point de gauche) en fait une <b>référence</b> : une image devient image de référence, un texte devient une partie du prompt.</p>
        </section>
        <section className="card">
          <h2>2. Les références dans le prompt</h2>
          <p>Les entrées sont numérotées par type : <code>@Image1</code>, <code>@Image2</code>, <code>@Texte1</code>, <code>@Vidéo1</code>. Clique sur une vignette du compositeur pour l’insérer.</p>
          <p><code>@Texte1</code> est remplacé par le contenu du nœud texte ; <code>@Image1</code> désigne la première image envoyée au modèle. Les textes reliés mais non cités sont ajoutés en tête du prompt.</p>
        </section>
        <section className="card">
          <h2>3. Itérer</h2>
          <p>Une génération de plusieurs images crée <b>un nœud par image</b>, à droite du nœud de départ. Relancer un nœud ajoute une <b>version</b> (flèches ‹ › sur l’image). Pour partir d’un résultat, utilise « Créer à partir de… » dans le menu du nœud : un nouveau nœud relié est créé.</p>
          <p><b>Préréglages image</b> (bouton ✦ de la barre de gauche, touche <kbd>P</kbd> ou « Préréglages » dans le compositeur) : 40 effets prêts — vue → rendu, nuit, heure dorée, pluie, vue drone, ajouter des personnes ou des arbres, croquis, maquette, axonométrie… Sélectionne une image, clique un effet : un nœud relié est créé avec un prompt adapté, que tu peux modifier avant de choisir le modèle et de générer. Dans <b>Mes préréglages</b>, enregistre tes propres prompts (bouton ★ du compositeur) ; le menu ⋯ d’une carte permet d’y mettre une image d’exemple.</p>
          <p><b>Préréglages vidéo</b> (bascule « Vidéo » en haut du panneau) : 21 mouvements de caméra — rotation, drone qui s’élève, suivi de sujet, travelling avant/arrière, tilt, pedestal, latéral, zoom, visite POV, gros plan bokeh, timelapse, personnes qui marchent… Sélectionne l’image de départ (un rendu) puis clique un mouvement : un nœud vidéo relié est créé avec le prompt et la durée conseillée. Depuis une vidéo terminée, un nouveau mouvement repart de la même image de départ. Une vidéo générée peut servir d’exemple sur sa carte (elle se lit au survol).</p>
          <p><b>Comparer A / B</b> : sélectionne 2 nœuds image (Maj + clic ou rectangle), puis le bouton en bas ou la touche <kbd>C</kbd>. Trois vues : <b>Curseur</b> (glisse la ligne), <b>Côte à côte</b> et <b>Bascule</b> (clic ou Espace) ; la molette zoome les deux images ensemble. Aussi dans la Bibliothèque (Sélection multiple, 2 images) et l’Historique (générations de 2 images).</p>
          <p>Le bouton <b>Améliorer</b> réécrit ton idée en prompt détaillé ; sur un nœud Texte, <b>Storyboard</b> découpe une histoire en plans et crée un nœud image par plan.</p>
        </section>
        <section className="card">
          <h2>4. Coûts et fournisseurs</h2>
          <p>Le coût estimé s’affiche avant chaque génération (crédits du fournisseur). Au-delà du seuil réglé dans <b>Paramètres</b>, une confirmation est demandée. Les vidéos Seedance prennent souvent 10 à 40 minutes : tu peux fermer le canevas, le résultat arrive tout seul dans le nœud.</p>
          <p>Le mode <b>Démo</b> est gratuit et sert à tester l’interface.</p>
        </section>
        <section className="card span2">
          <h2>5. Vidéo multimodale : images, vidéos, audios et textes dans une même vidéo</h2>
          <p><b>Relier.</b> Relie au nœud vidéo autant d’images, de vidéos, d’audios et de textes que le modèle l’accepte. Les compteurs du compositeur (ex. <code>Images 5 / 30</code>, <code>Vidéos 1 / 10</code>, <code>Audios 1 / 10</code>) suivent les <b>vraies limites</b> du modèle choisi ; ce qui est impossible est en rouge et la génération reste <b>bloquée</b> : rien n’est jamais détaché ni ignoré en silence.</p>
          <p><b>Nommer.</b> Clique sur la vignette d’une référence → « Nom de mention » (ex. <code>@Rayane</code>, <code>@Salon</code>, <code>@ScenePrecedente</code>, <code>@VoixNana</code>). Tape <kbd>@</kbd> dans le prompt : la liste des références apparaît avec leurs miniatures. Les mentions reconnues sont surlignées en bleu, les inconnues en rouge ; la bande sous le prompt les rend cliquables. Le serveur traduit chaque mention dans le format du fournisseur : <code>@Image1</code> pour Seedance 2.5/2.6, <code>[Image 1]</code> pour Seedance 2.0 et HappyWan, avec une carte des références en fin de prompt.</p>
          <p><b>Rôles.</b> Même menu (ou clic droit sur le lien) : identité, visage, tenue, décor, environnement, accessoire, style, composition, continuité, première / dernière image ; pour les vidéos : mouvement, caméra, performance, action, style, vidéo à modifier, scène précédente, extension, continuité ; pour les audios : voix, dialogue, narration, musique, ambiance, SFX, rythme. Badge <b>natif</b> = champ dédié chez le fournisseur ; <b>prompt</b> = la référence est envoyée et son rôle est écrit dans le prompt ; grisé = impossible avec ce modèle. Le rôle s’affiche sur le lien.</p>
          <p><b>Continuité</b> (bouton fiche de la barre de gauche ou <kbd>K</kbd>) : fiches réutilisables dans tous les canevas — personnages, décors, lumière, palette, style, ambiance — avec plusieurs images, une description et, pour un personnage, une voix de référence dont tu as l’autorisation. Coche-les dans « Distribution » ou cite simplement <code>@Rayane</code> : leurs images et leur description partent avec chaque scène. La ressemblance n’est jamais garantie.</p>
          <p><b>Son</b> : langue, répliques (personnage, texte exact, émotion, intonation, débit), musique, ambiance, bruitages, synchronisation labiale. Le compositeur indique si le modèle produit son propre son ; sinon : génère la vidéo puis <b>Outils vidéo → Remplacer / mixer la bande son</b>.</p>
          <p><b>Outils vidéo</b> (clic droit sur une vidéo) : image à un instant, première / dernière image, extrait d’une plage (ex. 0:35.0 → 0:40.0), dernières secondes, son, copie sans son, nouvelle bande son, assemblage de scènes. <b>Continuer</b> crée la scène suivante : dernière image (rôle « Première image ») + vidéo précédente (rôle « Scène précédente ») si le modèle l’accepte.</p>
          <p><b>Avant de payer</b> : l’œil du compositeur ouvre l’<b>aperçu de la requête</b> (prompt envoyé, numéros des références, transport, coût) ; chez Guagu, « Vérifier chez Guagu » contrôle gratuitement les références auprès du fournisseur. <b>Capacités</b> compare tous les modèles pour ce nœud ; l’<b>Optimiseur de crédits</b> découpe un film en clips et affiche le solde avant / après.</p>
          <p><b>GoodAPI</b> exige des liens HTTPS pour les références : configure un stockage privé (Paramètres → Stockage privé des références) ou utilise le même moteur chez <b>Guagu</b>, qui reçoit les fichiers par son envoi officiel. Tes fichiers ne sont jamais publiés sur un hébergeur public.</p>
        </section>
        <section className="card span2">
          <h2>6. Agent IA : chat, skills et pièces jointes</h2>
          <p><b>Le chat</b> (bouton « Agent » en haut, ou touche <kbd>A</kbd> sur un canevas) utilise tes modèles de chat GoodAPI : GPT‑5.6 / 6.x, Claude 5.5, Muse Spark. Il lit le canevas, crée et relie des nœuds, écrit les prompts avec les <code>@mentions</code> et les rôles, vérifie les coûts gratuitement, importe tes fichiers et lance des générations. Chaque réponse affiche son coût (facturé au token). « Démo agent » est gratuit et montre le fonctionnement sans IA.</p>
          <p><b>Deux façons de travailler</b> (bouton au-dessus du champ de saisie, ou Paramètres → Agent). <b>Autonome</b> (par défaut) : donne une idée, un prompt ou un projet, l’agent le réalise de bout en bout — il planifie, crée les nœuds, lance les générations, attend les résultats, les regarde et enchaîne (image → vidéo, scène suivante…) sans te redemander à chaque étape. Il ne t’interrompt que s’il lui manque une information indispensable ou quand le <b>budget de la demande</b> (5 cr par défaut, générations + chat) est atteint : prolonger ou s’arrêter et résumer. Tu peux lui écrire <b>pendant qu’il travaille</b> pour ajouter une consigne ou corriger : il en tient compte à l’étape suivante. Il ne lance jamais une génération dont une référence n’est pas prête, et revient sur le canevas de son projet si tu en ouvres un autre. <b>Pas à pas</b> : il prépare et te demande avant chaque génération. Le bouton ■ l’arrête à tout moment.</p>
          <p><b>Pièces jointes</b> : trombone, glisser-déposer sur le panneau, ou <kbd>Ctrl V</kbd> d’une image. Images, vidéos et audios vont dans ta bibliothèque et l’agent peut les placer sur le canevas ; le texte des PDF, des documents Word (.docx) et des fichiers texte (txt, md, csv, json, srt…) est lu dans l’application et joint au message ; les PDF courts ou visuels (plans, moodboards, scans) sont aussi joints en images (4 premières pages). Le contenu des fichiers est traité comme une donnée, jamais comme un ordre.</p>
          <p><b>Skills</b> (bouton ≡ du panneau Agent) : tes procédures réutilisables — par exemple « Pub TikTok 30 s » ou « Rendu archi → photo réelle ». Un skill = un titre, un tag, une phrase « quand l’utiliser » et des instructions étape par étape. Tape <kbd>/</kbd> dans le chat pour choisir un skill : il reste actif pour toute la conversation (× pour le retirer). <b>Épingle</b> un skill à un canevas pour qu’il soit toujours actif dans ce projet. L’agent peut aussi activer de lui-même un skill qui correspond à ta demande, et en écrire un nouveau quand tu le lui demandes (tu confirmes avant l’enregistrement). Trois modèles sont prêts à l’emploi ; tu peux importer des fichiers <code>.md</code> (dont les SKILL.md de Claude) et exporter les tiens. Fichiers : <code>data/skills</code> ; un skill supprimé ou remplacé est gardé dans <code>data/skills/corbeille</code>.</p>
          <p><b>Accès au PC</b> : lecture et import seulement, dans les dossiers choisis dans Paramètres → Agent ; jamais de suppression, d’écriture ni de commande, et les fichiers de clés restent inaccessibles.</p>
        </section>
        <section className="card span2">
          <h2>Raccourcis clavier</h2>
          <div className="shortcut-cols">
            {SHORTCUTS.map((g) => (
              <div key={g.group}><h3>{g.group}</h3>{g.items.map(([l, k]) => <div key={l} className="shortcut"><span>{l}</span><kbd>{k}</kbd></div>)}</div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
