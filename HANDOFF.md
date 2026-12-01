# Handoff — Snow Run

État au 2026-12-01.

## Où
- Repo : https://github.com/hNnicolas/snow-run (public). Prod : https://hnnicolas.github.io/snow-run/
- Déploiement : chaque push sur `main` lance `.github/workflows/deploy.yml` (pnpm build, puis GitHub Pages). En build, la base est `/snow-run/`.
- Dev : `pnpm dev --port 5190 --host 127.0.0.1 --strictPort`. Rester sur Vite 6 : Vite 8 (Rolldown) plante avec Node 20.14.

## Ce qui marche
- Trois descentes : Christmas Village (crépuscule, facile), Frozen Forest (jour), Arctic Extreme (nuit, blizzard, aurore).
- Piste en espace (s, d), terrain par tronçons de 80 m, décor instancié et déterministe (graine × tronçon).
- Joueur : 3 couloirs, gravité réelle (décollage sur les crêtes), saut, accroupi, plongée en l'air, tremplins avec figure 360.
- Obstacles : bloquants, bas (sauter), banderoles (se baisser), traîneaux et rennes qui traversent, skieurs plus lents. Un couloir libre est toujours atteignable.
- Bonus : flocons dorés, cadeaux, étoile-bouclier, turbo. Score, « frôlé », médailles, record stocké en localStorage.
- Premier choc = glissade ; second choc rapproché = chute. En mode détente, la fenêtre est plus courte et la vitesse plus faible.
- Audio entièrement synthétisé (Web Audio). Qualité adaptative (low / medium / high, rétrogradation si moins de 40 fps).
- Interface accessible : dialogues natifs, focus géré, `aria-live`, réduction des animations, lumières douces, boutons tactiles.
- Interface en anglais uniquement, avec le strict minimum de texte (demande explicite).

## Reste à faire
- Testé en headless (Playwright de codebloom, scripts dans le scratchpad de session) : ordinateur au clavier sur Forest, iPhone 13 portrait avec boutons tactiles sur Arctic ; chute et résultats OK, aucune erreur JS.
- Non testé : format paysage sur mobile, gestes de balayage réels, navigation au clavier seul dans les menus, arrivée en fin de course (écran Finish et feux d'artifice), Village sur mobile.
- Les sapins du Nature Kit sont bleu-vert sous l'éclairage : à vérifier après la correction de la couche de neige.
- Performance : bundle de 800 Ko (Three.js) ; envisager du découpage si besoin.
