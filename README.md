# FreeField

A bring-your-own-key studio for AI video, imagery and anime.

FreeField is the open-source answer to closed creative platforms like Higgsfield. It does not sell you
generation credits and it does not hold your API keys. You add a key for whichever provider you already
pay for, and FreeField turns that into a working studio: a composer for single shots, a multi-shot
Cinema mode, an anime pipeline with character sheets, a library that keeps the provenance of every file,
and an MCP server so an agent can drive all of it.

Every key stays on your machine. On macOS it goes into the Keychain. Everywhere else it goes into a
`0600` file inside your data directory. Nothing is proxied through a FreeField server because there is
no FreeField server.

## What is in the box

| Surface | Where | What it does |
| --- | --- | --- |
| Web studio | `apps/web` | The full UI. Composer, Cinema, Anime, Library, Keys. |
| CLI | `packages/cli` | `freefield` — the same engine from a terminal, with `--json` for scripts. |
| MCP server | `packages/mcp` | 21 tools so an agent can generate, poll and assemble video. |
| Core | `packages/core` | Domain, provider adapters, workflows. No UI, no framework. |

## Providers

Four real adapters ship in the box. Add a key for the ones you use; the rest stay dark.

| Provider | Models | Video | Images | Notes |
| --- | --- | --- | --- | --- |
| `fal.ai` | Kling 2.1, Veo 3, WAN 2.2, Seedance 1.0, MiniMax Video 01, LTX, Flux, Nano Banana, Seedream 4, Qwen Image, Recraft V3, FLUX+LoRA, Sync Lipsync | yes | yes | The widest catalogue. Best anime coverage. |
| `Replicate` | Flux Schnell/Dev, MiniMax Video 01, Seedance 1.0 Pro | yes | yes | Good when you already run Replicate. |
| `Google` | Veo 3 / 3.0 / 3.1, Nano Banana Pro, Nano Banana | yes | yes | Native audio on Veo. |
| `OpenAI` | GPT Image 2.6 (Sunburst, Flare) | **no** | yes | OpenAI retired the Videos API and Sora on 24 September 2026, so OpenAI is an image-only provider here. |
| `mock` | Local Studio Image, Local Studio Video | yes | yes | No key, no network. Renders a placeholder so the whole pipeline is demonstrable offline. |

Model ids come from `packages/core/src/providers/catalog.ts`. Each entry carries its real capabilities —
which operations it supports, how many reference images it takes and in which roles, which durations and
frame ratios it accepts, whether it takes a negative prompt or a seed — and FreeField uses those facts to
choose a model automatically or to explain exactly why a request could not be served.

## Quick start

```bash
git clone https://github.com/jstaysmooth/freefield
cd freefield
npm install
npm run build
```

### The web studio

```bash
npm run dev:web      # http://localhost:4321
```

Open **Keys**, paste a fal.ai or Replicate key, and the models for that provider light up. Open **Create**,
type a prompt, press Generate. Without any key you still get a real file from the local provider.

### The CLI

```bash
npm run cli -- models --anime
npm run cli -- keys set fal
npm run cli -- generate --prompt "a lone swordsman on a rain-soaked rooftop" --intent anime --wait
npm run cli -- stats
```

### The MCP server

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

Point your agent at it and it can list the catalogue, run a generation, watch the job, build a character
sheet and assemble a multi-shot project into one clip.

## The studio features

### Create

One composer for images and video. Prompt, negative prompt, reference images, duration, frame ratio,
resolution, seed, and a camera block (movement, lens, framing). Model selection is automatic by default:
FreeField scores every model in the catalogue against what your request actually needs. Pick a model by
hand when you want to.

Every artifact keeps its provenance — provider, model, prompt, seed, duration, the parameters that were
sent, and an evidence trail. Open an artifact later and you can see exactly how it was made.

### Cinema Studio

A shot list that becomes a film. Each shot gets a keyframe image and then an image-to-video clip from
that keyframe, so the character stays the same character across cuts. Shots carry their own camera
direction. When the shots are rendered, **Assemble** stitches them into one file with ffmpeg.

### Anime

This is the part FreeField is built around, not a checkbox on someone else's model list.

- **Ten style presets** — shonen hero, shoujo sparkle, painterly pastoral, cyberpunk neon, 90s cel, sumi
  ink, chibi, hardline mecha, isekai fantasy, studio true-toon. Each carries a prompt fragment, a negative
  fragment, a palette and the models that serve it best. A preset is composed into your prompt rather than
  sent as a magic parameter, so it works on any provider.
- **Character sheets** — give FreeField a description and it renders five angles (front, three-quarter,
  profile, back, expression) in one style. Those views become the reference set for every later scene, so
  your character stays recognisable.
- **Anime intent** — one toggle biases automatic model selection toward anime-tuned catalogues: FLUX with
  LoRA, Qwen Image, Seedream 4, WAN, Kling, Nano Banana Pro.

### Characters

A reusable identity, the same idea as a Soul ID. A character holds a name, a description, a kind, a style
and a set of reference artifacts. Any generation can take a character as a reference.

### Ads

Product to campaign, the way a brand team would want it. Give the studio a product description and one or
more product images, then write the hooks — one line per variant, each with an optional angle.

```
freefield ads create --name "Sneaker launch" \
  --product "a matte black running shoe with a single orange stripe" \
  --variant "the shoe that survived the marathon --lifestyle" \
  --variant "three seconds to get dressed --problem solution"
freefield ads render <id>
```

Each variant renders its own product shot and, in video mode, its own clip from that shot. The variants sit
side by side in the campaign so you can compare them.

### Library

Everything the studio has produced, newest first, with its provenance. Any artifact can be fed back in as a
reference for a new job.

### Keys

Each provider, whether a key is stored, the redacted hint, and buttons to set, validate and remove. The
status strip at the bottom shows the data directory and the number of stored keys, because the whole point
is that the key never leaves the machine.

## Where your data lives

`~/.freefield` by default, or `FREEFIELD_DATA_DIR` to move it.

```
~/.freefield/
  credentials.json      provider, timestamp, redacted hint. Never a secret.
  jobs/                 one JSON file per job
  artifacts/            the produced images and video
  artifact-meta/        provenance and evidence per artifact
  characters/           reusable identities
  projects/             shot lists and rendered shots
```

Secrets go to the macOS Keychain under the service `freefield`. On other platforms they go to
`secrets.json` inside the data directory with owner-only permissions. Set `FREEFIELD_KEYSTORE=file` to
force the file store, or `FREEFIELD_KEYSTORE=keychain` to force the Keychain.

## Documentation

- [docs/architecture.md](docs/architecture.md) — how the layers fit and why
- [docs/providers.md](docs/providers.md) — what each provider supports and how to add one
- [docs/agent.md](docs/agent.md) — the MCP tool reference

## Licence

MIT.
