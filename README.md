# Closet Roulette

A phone app that picks an outfit from the clothes you already own, and says why it works.

![Closet Roulette screens](docs/preview.png)

## How it works

- **Matcher** (`src/domain/match.ts`): scores any set of garments from 0 to 100 on colour, pattern, dress code, style and season. Colours are compared on the painter's wheel, where blue sits opposite orange, and weighted by how much of the outfit each garment covers. It is a table of rules, not a model, so it is fast and can explain each score in words.
- **Engine** (`src/domain/engine.ts`): learns taste from what you wear and keep, and drops weak combinations before it draws one.
- **Photos**: Apple Vision cuts the garment out on the phone. Your wardrobe is stored on the device.
- **Server** (`server/`, optional): FastAPI with FashionSigLIP embeddings for tags and search. The app works without it.

## Run it

```bash
npm install
npm start          # Expo; use a development build for the native photo features
npm run web        # browser preview
```

The server has its own [README](server/README.md). Blender sources and design explorations are not included here.

Stack: React Native, Expo, TypeScript, Skia, Reanimated, FastAPI, PyTorch.

The garment illustrations were generated for this project with OpenAI image generation.
