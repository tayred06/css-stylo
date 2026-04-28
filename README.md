# CSS Prompt Builder for Claude (v2)

Extension Chrome qui ouvre une **sidebar** avec un mini-inspecteur HTML/CSS intégré. Modifie les styles en live, puis génère un prompt formaté à coller dans Claude.

Compatible avec tout projet front-end : HTML/CSS, React, Vue, Angular, Svelte, Next.js, Nuxt, etc.

## Installation

1. Télécharge ou copie le dossier `css-prompt-extension`.
2. Chrome → `chrome://extensions/` → active **Mode développeur**.
3. Clique **Charger l'extension non empaquetée** → sélectionne le dossier.
4. Épingle l'icône orange ◆ dans la barre d'extensions.

## Utilisation

### Ouvrir la sidebar
Clique sur l'icône ◆. La sidebar s'ouvre à droite du navigateur, sans flotter par-dessus ta page.

### Onglet Éléments (inspecteur)

**Arbre DOM**
- Clique "↻ Rafraîchir l'arbre" pour charger la structure HTML de la page.
- L'arbre est collapsible (▸/▾) et colorisé par type (tag, id, classes).
- Survol d'un noeud → l'élément est surligné sur la page.
- Clic sur un noeud → sélectionne l'élément et affiche ses styles.

**Mode Picker**
- Clique le bouton curseur (⊕) dans le header.
- Survole la page → les éléments sont surlignés en orange.
- Clique → l'élément est sélectionné et ses styles apparaissent dans la sidebar.

**Édition de styles**
- Les propriétés CSS calculées sont listées en dessous.
- Modifie une valeur → Enter → le changement s'applique immédiatement sur la page.
- Le bouton ↺ annule un changement individuel.
- Ajoute une propriété custom via les champs en bas.
- Filtre les propriétés avec la barre de recherche.

### Onglet Changements
Récap de toutes les modifications groupées par sélecteur, avec les valeurs avant/après.

### Onglet Prompt
- Coche ce que tu veux inclure : CSS, URL, framework détecté, chemin du projet, note screenshot.
- Ajoute du contexte et la suite du prompt.
- **Aperçu** pour vérifier avant d'envoyer.
- **📋 Copier** dans le presse-papier.
- **→ Ouvrir Claude** pour un nouveau chat avec le prompt prérempli.

## Détection de framework

Auto-détection de React, Next.js, Vue, Nuxt, Angular, Svelte sur la page inspectée. Le prompt indique le framework pour que Claude adapte les changements au bon système de styles.

## Fichiers

```
css-prompt-extension/
├── manifest.json      Manifest V3 avec sidePanel API
├── background.js      Service worker (relay messages, injection)
├── content.js         Content script (picker, DOM, styles, highlight)
├── sidebar.html       Interface de la sidebar
├── sidebar.js         Logique UI de la sidebar
├── sidebar.css        Styles de la sidebar (dark theme)
├── icons/             Icônes 16/48/128
└── README.md
```

## Notes

- Requiert Chrome 114+ (API sidePanel).
- Les changements sont appliqués en inline (`element.style`) et ne persistent pas au reload.
- L'arbre DOM est un snapshot : clique "Rafraîchir" si la page a changé dynamiquement.
- La détection de framework est best-effort ; certaines apps en production peuvent ne plus exposer les marqueurs.
