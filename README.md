<div align="center">

<img src="docs/freefield-banner.jpg" alt="FreeField Studio — Open-Source BYOK AI Video and Anime Studio" width="100%" />

# FreeField Studio

**The open-source, local-first BYOK studio for AI video, imagery, and anime.**

No subscriptions. No generation credits. No proxy servers. Bring your own API keys for **fal.ai**, **Google Veo**, **Replicate**, and **OpenAI** — and keep every file, character sheet, and key on your own machine.

[![License: MIT](https://img.shields.io/badge/license-MIT-c8ff00.svg?style=flat-square&labelColor=0d1017)](https://github.com/Verstige/freefield)
[![Local-First](https://img.shields.io/badge/privacy-local--first-00e5ff.svg?style=flat-square&labelColor=0d1017)](#where-your-data-lives)
[![BYOK](https://img.shields.io/badge/keys-BYOK%20Vault-b26bff.svg?style=flat-square&labelColor=0d1017)](#providers)
[![MCP Server](https://img.shields.io/badge/agents-MCP%20Ready-2ee69a.svg?style=flat-square&labelColor=0d1017)](#the-mcp-server)

[Quick Start](#quick-start) · [Features](#features) · [Providers](#providers) · [CLI & MCP](#the-cli) · [Docs](#documentation)

</div>

---

## Why FreeField?

Closed AI video platforms lock you into proprietary credit bundles, upload your references to their servers, and hide which model actually ran. **FreeField** flips the model:

- **Bring Your Own Keys (BYOK):** Plug in the provider keys you already pay for. On macOS, secrets live in the **Keychain**; everywhere else, in an owner-only (`0600`) file inside `~/.freefield/`.
- **Zero Silent Fallbacks:** If you ask for a model and its key is missing, FreeField refuses cleanly and tells you *why* and how to fix it — never quietly swapping in a different model.
- **Built for Video & Anime First:** Not a generic prompt box. Multi-shot **Cinema Studio**, **10 anime style presets**, **5-angle character sheets**, visual camera presets, and prompt enhancement are built right into the core.
- **Full Provenance:** Every generated PNG/MP4 records the provider, model, prompt, seed, parameters, and SHA-256 hash so you can reproduce or audit any shot.

---

## Quick Start

```bash
git clone https://github.com/Verstige/freefield.git
cd freefield
npm install
npm run build
npm run dev:web
```

Open **`http://localhost:4321`** in your browser.

1. Visit **Keys** to add a `fal.ai`, `Google`, `Replicate`, or `OpenAI` key (or run in **Local Preview Mode** with zero keys).
2. Open **Create**, type a prompt (or click **Enhance**), pick a camera preset, and hit **Generate**.
3. Press **`⌘K`** anywhere in the studio to jump between workspaces with the command palette.

---

## What Is in the Box

| Surface | Path | Description |
| --- | --- | --- |
| **Web Studio** | `apps/web` | Electric Obsidian dark-mode UI — Create, Cinema, Anime, Library, Keys, `⌘K` Command Palette |
| **CLI** | `packages/cli` | `freefield` command-line engine with `--json` output for scripting |
| **MCP Server** | `packages/mcp` | Agent-ready server exposing generation, polling, character sheets, and assembly tools |
| **Core Engine** | `packages/core` | Pure TypeScript domain, model catalog, BYOK vault, and provider adapters |

---

## Features

- **Create Deck:** Unified composer for image and video with automatic capability-based model selection, visual camera move cards (`Static Hold`, `Dolly In`, `Orbit Left`, `Whip Pan`, `Crane Up`, `Handheld`), one-click **Enhance** prompt enrichment, negative prompts, references, and seed control.
- **Cinema Studio:** Choreograph a multi-shot storyboard where each shot generates a keyframe and animates from it for cross-cut consistency. Click **Assemble** to stitch the final master clip with `ffmpeg`.
- **Anime Lab:** 10 curated anime presets (shonen hero, shoujo sparkle, cyberpunk neon, 90s cel, sumi ink, mecha, isekai, and more), 5-angle **character sheets**, and quick pose/expression chips.
- **Library & Provenance:** Every file created by the studio with SHA-256 checksums, prompt metadata, and one-click reuse as a reference image.
- **Budget Guardrail & Onboarding:** Local spend tracking pill in the header and a guided setup banner when running without stored keys.
- **Ads Campaigns:** Turn a product description and reference image into a batch of ad variants ready to compare side by side.

---

## Providers

| Provider | Highlight Models | Video | Images | Notes |
| --- | --- | :---: | :---: | --- |
| **fal.ai** | Kling 2.1, Veo 3, WAN 2.2, Seedance 1.0, MiniMax Video 01, LTX, Flux, Nano Banana, Seedream 4, Qwen Image, Recraft V3, Sync Lipsync | Yes | Yes | Widest catalogue & best anime coverage |
| **Replicate** | Flux Schnell/Dev, MiniMax Video 01, Seedance 1.0 Pro | Yes | Yes | Great if you already use Replicate |
| **Google** | Veo 3 / 3.0 / 3.1, Nano Banana Pro, Nano Banana | Yes | Yes | Native audio support on Veo |
| **OpenAI** | GPT Image 2.6 (Sunburst, Flare) | No | Yes | Image-only (Videos API / Sora retired Sept 2026) |
| **Local (`mock`)** | Local Studio Image, Local Studio Video | Yes | Yes | Zero key, zero network — offline preview mode |

---

## The CLI

```bash
npm run cli -- models --anime
npm run cli -- keys set fal
npm run cli -- generate --prompt "a lone courier on a rain-soaked neon rooftop" --intent anime --wait
npm run cli -- stats
```

## The MCP Server

Add FreeField to your agent's MCP configuration:

```json
{
  "mcpServers": {
    "freefield": {
      "command": "node",
      "args": ["/absolute/path/to/freefield/packages/mcp/dist/index.js"]
    }
  }
}
```

Your agent can list models, run generations, poll jobs, build character sheets, and assemble multi-shot films automatically.

---

## Where Your Data Lives

Everything stays under `~/.freefield` by default (override with `FREEFIELD_DATA_DIR`):

```text
~/.freefield/
  credentials.json      provider, timestamp, and redacted hint (never raw keys)
  jobs/                 one JSON file per job
  artifacts/            produced PNG and MP4 files
  artifact-meta/        provenance, parameters, and evidence chain
  characters/           reusable identities and sheets
  projects/             multi-shot Cinema projects
```

On macOS, raw API keys are stored in the **Keychain** under the service `freefield`. Elsewhere, they are stored in `secrets.json` with `0600` permissions. Override with `FREEFIELD_KEYSTORE=file` or `FREEFIELD_KEYSTORE=keychain`.

---

## Documentation

- [docs/architecture.md](docs/architecture.md) — system architecture and layer boundaries
- [docs/providers.md](docs/providers.md) — provider capabilities and how to add new adapters
- [docs/agent.md](docs/agent.md) — MCP tool reference

## License

MIT
