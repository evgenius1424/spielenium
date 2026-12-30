# 🎮 Spielenium

[![Build](https://github.com/evgenius1424/spielenium/actions/workflows/build.yml/badge.svg)](https://github.com/evgenius1424/spielenium/actions/workflows/build.yml)

**Spielenium** (pronounced shpee-lee-nee-uhm) is a fun playground for creating **couch games** and interactive
widgets.  
Think: _one big screen to play on, and everyone else joins in from their phone, tablet, or laptop as a remote
controller._

---

## ✨ Features (planned)

- 🕹️ **Couch Games** — play anagrams, trivia, price-surprise, and more
- 📱 **Remote Control** — use any device with a browser as your input field or controller
- 📺 **Main Display Mode** — connect a big screen for the main game session
- ⚡ **Turborepo Setup** — structured monorepo for frontend, backend, and game modules
- 🎲 **Extensible** — easy to add new games or widgets

---

## 📦 Apps

| App                   | What it is                                                                                    |
| --------------------- | --------------------------------------------------------------------------------------------- |
| `apps/remote`         | Any screen becomes a full screen display for pictures, videos and words, run from your phone. |
| `apps/price-surprise` | Guess the price party game. Keeps its rooms in memory, so it needs a single running server.   |

## 🚀 Getting Started

```bash
pnpm install
pnpm dev
pnpm lint && pnpm typecheck && pnpm test
pnpm e2e
```
