# Providers

FreeField talks to four real providers. You add a key for whichever ones you use. A model whose provider
has no key stored is listed in the catalogue but cannot run, and FreeField says so plainly rather than
failing at the point of submission.

## Keys

```bash
freefield keys set fal            # prompts for the value
freefield keys set fal --stdin    # reads the value from a pipe
freefield keys list               # redacted records only
freefield keys validate fal       # checks it against the provider and records the result
freefield keys remove fal
```

On macOS the secret goes into the Keychain under the service `freefield`. Elsewhere it goes into
`secrets.json` inside the data directory with owner-only permissions.

---

## fal.ai

The widest catalogue and the best anime coverage. Also the only provider here that offers lipsync, FLUX
LoRA and a broad set of open video models.

**Key:** <https://fal.ai/dashboard/keys> — you need the Key ID and the Secret, joined with a colon:
`key-id:key-secret`.

**Video**

| Model id | Clip length | Notes |
| --- | --- | --- |
| `fal-ai/veo3` | 8s | Native audio. Native prompt adherence. |
| `fal-ai/veo3/fast` | 8s | Cheaper Veo, same shape. |
| `fal-ai/veo3/image-to-video` | 8s | One first frame. |
| `fal-ai/kling-video/v2.1/master/image-to-video` | 5s, 10s | First frame plus optional last frame. Strong on anime. |
| `fal-ai/kling-video/v2.1/pro/image-to-video` | 5s, 10s | Higher fidelity Kling. |
| `fal-ai/kling-video/v2.1/master/text-to-video` | 5s, 10s | Text only. |
| `fal-ai/wan/v2.2-a14b/image-to-video` | 5s | Open weights, cheapest route to anime motion. |
| `fal-ai/wan/v2.2-a14b/text-to-video` | 5s | Open weights. |
| `fal-ai/minimax/video-01` | 6s | Strong on subject motion. |
| `fal-ai/minimax/video-01/image-to-video` | 6s | Image conditioned. |
| `fal-ai/bytedance/seedance/v1/pro/image-to-video` | 5s, 10s | Cinematic. Pairs well with the mecha preset. |
| `fal-ai/ltx-video` | 5s, 8s | Open model, fast. |
| `fal-ai/sync-lipsync` | 5s, 10s, 20s, 30s | Takes a first frame and an audio reference. |

**Images**

| Model id | Notes |
| --- | --- |
| `fal-ai/flux/schnell` | Fast, cheap, good baseline. |
| `fal-ai/flux/dev` | Higher fidelity. |
| `fal-ai/nano-banana` | Gemini image. Strong multi-reference editing. |
| `fal-ai/bytedance/seedream/v4/text-to-image` | Anime-primary. Six references. |
| `fal-ai/qwen-image` | Anime-primary. Good text in image. |
| `fal-ai/recraft-v3` | Vector-leaning. Good for logos and products. |
| `fal-ai/flux-lora` | Takes a `lora_url`. The main route for anime style LoRAs. |
| `fal-ai/fast-sdxl`, `fal-ai/stable-diffusion-v35-large` | SDXL base for LoRA work. |

**Anime note.** `fal-ai/flux-lora` is the one to reach for when you have a specific style LoRA. Pass it in
the `extra` field:

```bash
freefield generate --prompt "a courier sprinting across neon rooftops" \
  --model fal-ai/flux-lora --intent anime \
  --extra '{"lora_url":"https://example.com/my-style.safetensors"}'
```

**Shape.** fal uses a durable queue. FreeField submits to `queue.fal.run`, polls the status URL, then
fetches the response URL. The status URL and response URL come back in the submit response and are used
as-is.

---

## Replicate

**Key:** <https://replicate.com/account/api-tokens> — an `r8_…` token.

| Model id | Notes |
| --- | --- |
| `black-forest-labs/flux-schnell` | Image. |
| `black-forest-labs/flux-dev` | Image. |
| `minimax/video-01` | Video, 6s. |
| `bytedance/seedance-1-pro` | Video, 5s or 10s. |

**Shape.** Replicate predictions are asynchronous. FreeField posts to
`/v1/models/{owner}/{name}/predictions` and polls `urls.get`. The `output` field can be a string, a list
of strings, a list of objects or an object, so the adapter normalises all four shapes.

---

## Google

**Key:** <https://aistudio.google.com/apikey> — an `AIza…` key.

| Model id | Notes |
| --- | --- |
| `veo-3.1-generate-preview` | Video, 4s/6s/8s. Native audio. |
| `veo-3.0-generate-001` | Video, 8s. |
| `veo-3.0-fast-generate-001` | Video, 8s, cheaper. |
| `gemini-3-pro-image-preview` | Nano Banana Pro. Anime-primary. Six references. |
| `gemini-2.5-flash-image` | Nano Banana. Cheaper. |

**Shape.** Images go through `generateContent` with `responseModalities: ['IMAGE']` and come back as inline
base64 parts. Video goes through `predictLongRunning`, which returns an operation name; FreeField polls
that operation until `done`, then fetches the sample bytes.

---

## OpenAI

**Key:** <https://platform.openai.com/api-keys> — an `sk-…` project key.

| Model id | Notes |
| --- | --- |
| `gpt-image-2.6-sunburst` | Image. Higher fidelity. |
| `gpt-image-2.6-flare` | Image. Cheaper. |

**OpenAI is an image-only provider here.** OpenAI retired the Videos API and the Sora models on 24
September 2026, so there is no OpenAI video adapter. If you need Sora, it is available through other
aggregators as a fal or Replicate model.

---

## mock

No key, no network. Renders a deterministic PNG with `node:zlib` and, when ffmpeg is on the PATH, a short
clip with a colour field and a tone. The colour is derived from a hash of the prompt, so the same prompt
always gives the same placeholder.

It exists so the studio is fully demonstrable with nothing configured, and so the test suite exercises the
real pipeline rather than a stub.

---

## Adding a provider

A provider is two things: a descriptor and an adapter.

**1. Add the descriptor** to `packages/core/src/providers/catalog.ts`. Declare the real capabilities, not
the ones you wish the model had. The eligibility rules in `selection.ts` read this block directly, so an
inaccurate entry produces an inaccurate refusal.

```ts
model({
  id: 'my-provider/some-model',
  provider: 'my-provider',
  label: 'Some Model',
  family: 'some-family',
  modality: 'video',
  animeAffinity: 'primary',
  costPerSecondUsd: 0.04,
  capabilities: {
    operations: ['video.image_to_video'],
    references: refs(1, ['first_frame']),
    durations: [5],
    aspectRatios: ALL_RATIOS,
    resolutions: ['720p'],
    supportsNegativePrompt: true,
    supportsSeed: true,
    supportsCameraControl: true,
  },
}),
```

**2. Write the adapter** in `packages/core/src/providers/`. Implement `GenerationProvider`:

- `submit` translates the request and returns a submission. Return `state: 'complete'` with artifacts if
  the API answered synchronously.
- `poll` returns the current state. Return `state: 'running'` on success so `complete` can fetch the
  payload — that keeps the fetch in one place.
- `complete` returns the finished artifacts.
- `validateKey` is optional but worth writing. It is what the Keys screen calls.

The adapter must not leak the secret into an error message, a log line or a returned payload. It must
respect `context.signal` and use `context.fetchImpl ?? globalThis.fetch`.

**3. Register it** in `packages/core/src/providers/index.ts` and in `buildProviders()` in
`packages/core/src/application/studio.ts`.

---

## Cost

The catalogue carries a price hint per model. FreeField reports an estimate, not a bill — the provider is
the only thing that knows what it actually charged. Treat the numbers as a ranking signal for automatic
selection, not as accounting.
