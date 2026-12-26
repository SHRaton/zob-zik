# ZOBZIK

Bot Discord de musique piloté depuis un site web. On se connecte avec son compte Discord, puis on gère la file d'attente, les playlists partagées et la lecture (pause, suivant, aléatoire, boucle, volume…). Le bot joue tout dans le salon vocal.

```
web/     → site React (Vite), déployé sur GitHub Pages
server/  → bot Discord + API REST + WebSocket (Node.js / TypeScript)
```

## Prérequis (machine qui fait tourner le bot)

- Node.js 22.13 ou plus récent
- **ffmpeg** : `sudo apt install ffmpeg`
- **yt-dlp** à jour : `pipx install yt-dlp` (puis `pipx upgrade yt-dlp` de temps en temps)
- **Deno**, dont yt-dlp a besoin pour YouTube : `curl -fsSL https://deno.land/install.sh | sh`

## Configuration

1. Copie `.env.example` en `.env` à la racine et remplis-le (le `.env` est ignoré par git).
2. Sur le portail Discord, dans **OAuth2 → Redirects**, ajoute **exactement** les URLs listées dans `FRONTEND_URLS`, avec le `/` final :
   - `http://localhost:5173/`
   - `https://<pseudo>.github.io/<repo>/` (une fois le site déployé)
3. `web/.env.local` : `VITE_API_URL=http://localhost:3001`

## Lancer en local

```bash
npm install
npm run dev      # lance le bot (port 3001) et le site (port 5173)
```

## Déploiement

- **Site** : pousse le dépôt sur GitHub, active *Settings → Pages → Source : GitHub Actions*, puis ajoute la variable de dépôt `VITE_API_URL` (URL publique HTTPS de l'API). Le workflow `.github/workflows/pages.yml` s'occupe du reste.
- **Bot / API** : à héberger sur une machine allumée en permanence (VPS, Raspberry Pi…), exposée en **HTTPS**, sinon le navigateur bloquera les appels depuis GitHub Pages. `npm run build && npm start`.

## Règles

- Tout membre d'un serveur où se trouve le bot peut contrôler la lecture et créer ou modifier les playlists de ce serveur.
- Seul le créateur d'une playlist (ou un membre avec la permission *Gérer le serveur*) peut la supprimer.
- Le bot rejoint le salon vocal de la personne qui lance la musique. Il se met en pause quand il se retrouve seul et part après quelques minutes d'inactivité.
- Avant d'ajouter un titre à une playlist, on peut l'écouter dans son navigateur : clique dessus dans la recherche. Personne d'autre ne l'entend.
- Le volume du bot vaut pour tout le salon, et ne descend pas sous 20 %. Pour régler ou couper son volume rien que pour soi : clic droit sur le bot dans le salon vocal de Discord, puis le curseur de volume (l'option « muet » du serveur, elle, le coupe pour tout le monde).
