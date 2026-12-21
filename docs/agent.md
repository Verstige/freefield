# Agent reference

FreeField ships an MCP server so an agent can drive the studio. It speaks stdio and exposes 25 tools.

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

Build it first with `npm run build`. The data directory comes from `FREEFIELD_DATA_DIR`, or `~/.freefield`.

## How a generation works

`create_generation` returns immediately with a job. The provider work continues in the background.

```
create_generation  ->  job { id, state: "queued" }
get_job            ->  job { state: "running", progress: 0.4 }
get_job            ->  job { state: "succeeded", artifacts: [ { id, kind, uri } ] }
list_artifacts     ->  the full artifact record with provenance
```

`create_generation` takes a `wait` flag. With `wait: true` it blocks until the job reaches a terminal state
and returns the final job. Use it when you have nothing else to do; use polling when you want to report
progress.

## The tools

### Reading the catalogue

| Tool | What it does |
| --- | --- |
| `list_models` | List models with optional `operation`, `provider`, `animeOnly` and `modality` filters. |
| `describe_model` | One model's capabilities, price and limits. |
| `list_providers` | The provider adapters and whether each has a key stored. |
| `list_styles` | The anime style presets. |

`list_models` returns the whole catalogue. A model whose provider has no key is still listed — it is a
catalogue entry, not a promise. `list_providers` is where you find out which ones can actually run.

### Keys

| Tool | What it does |
| --- | --- |
| `list_credentials` | The stored keys as redacted records. Never returns a secret. |
| `set_credential` | Store a key. Overwrites the previous one for that provider. |
| `remove_credential` | Delete a stored key. |
| `validate_credential` | Check a key against the provider and record the result. |

A key never leaves the machine. `set_credential` writes to the macOS Keychain, or to an owner-only file
elsewhere. Only the redacted hint comes back out.

### Generating

| Tool | What it does |
| --- | --- |
| `create_generation` | Start one generation. |
| `get_job` | One job's state, attempts, artifacts and failure reason. |
| `list_jobs` | Recent jobs. Filter by `state` or `projectId`. |
| `cancel_job` | Cancel a running job. |
| `list_artifacts` | Everything produced, newest first. |

`create_generation` takes:

```json
{
  "operation": "video.image_to_video",
  "prompt": "a courier sprinting across neon rooftops",
  "negativePrompt": "blurry, low detail",
  "modelId": "fal-ai/kling-video/v2.1/master/image-to-video",
  "fallback": ["fal-ai/wan/v2.2-a14b/image-to-video"],
  "durationSeconds": 5,
  "aspectRatio": "16:9",
  "resolution": "1080p",
  "seed": 42,
  "style": "cyberpunk-neon",
  "intent": "anime",
  "camera": { "movement": "tracking", "lens": "35mm", "framing": "medium" },
  "references": [
    { "role": "first_frame", "source": "artifact", "artifactId": "art_..." }
  ],
  "label": "rooftop chase",
  "wait": false
}
```

`operation` is one of `image.generate`, `image.edit`, `video.generate`, `video.image_to_video`,
`video.lipsync`, `video.motion_control`.

`source` is one of `path`, `url` or `artifact`. A `path` is a file on this machine, a `url` is fetched by
the provider, and an `artifact` is something this studio already produced.

`role` tells the provider what the image is for: `subject`, `character`, `style`, `scene`, `pose`,
`first_frame`, `last_frame`, `product`, `logo`, `mask` or `audio`. Not every model accepts every role —
`describe_model` lists them.

`intent: "anime"` biases automatic model selection toward the anime-tuned catalogue.

Leave `modelId` out and FreeField chooses. It picks the first model that can actually serve the request:
the operation, the reference count, the reference roles, the duration, the frame ratio, the resolution and
the negative prompt all have to fit.

### Characters

| Tool | What it does |
| --- | --- |
| `create_character` | Create a reusable identity. |
| `build_character_sheet` | Render five angles of a character in one style. |
| `list_characters` | The characters this studio knows. |

```
create_character    ->  { name: "Kite", kind: "anime", description: "a young courier with a red scarf" }
build_character_sheet { characterId, styleId: "studio-truetoon" }
                    ->  five views: front, three_quarter, profile, back, expression
```

The five views become the reference set for every later scene, which is what keeps a character recognisable
across shots.

### Cinema

| Tool | What it does |
| --- | --- |
| `create_project` | A shot list. |
| `render_project` | Render every shot: keyframe image, then image-to-video clip. |
| `assemble_project` | Stitch the rendered shots into one file. |
| `list_projects` | The projects this studio knows. |

```
create_project { title: "Neon Courier", shots: [
  { prompt: "a courier wakes in a dusty lab", camera: { movement: "static", framing: "medium" } },
  { prompt: "the courier steps into the rain", camera: { movement: "tracking", framing: "wide" } }
], aspectRatio: "16:9", styleId: "cyberpunk-neon" }
```

`render_project` is slow — it is two generations per shot. `assemble_project` needs ffmpeg on the PATH.

### Ads

| Tool | What it does |
| --- | --- |
| `create_ad_campaign` | Create an ad campaign from a product description and a set of hooks. |
| `get_ad_campaign` | One campaign with the state and artifact of every variant. |
| `render_ad_campaign` | Render every variant: a product shot, then a clip from that shot in video mode. |
| `list_ad_campaigns` | The campaigns this studio knows. |

Each variant gets its own product shot, so the variants can be compared side by side.

### Reporting

| Tool | What it does |
| --- | --- |
| `stats` | Job counts, success rate and spend by provider. |

## Failures

A failed call returns the error, not a stack trace:

```json
{
  "error": {
    "code": "missing_credential",
    "message": "No fal key is stored, so Kling 2.1 Master cannot run.",
    "recovery": {
      "remediation": "Create a key at https://fal.ai/dashboard/keys and store it with `freefield keys set fal`.",
      "retry": "changed_request"
    }
  }
}
```

`retry` says whether an unchanged retry is safe:

| Value | Meaning |
| --- | --- |
| `idempotent` | Run it again unchanged. Nothing happened, or nothing was billed. |
| `changed_request` | The request has to change first. Read the remediation. |
| `none` | Do not retry. Something outside FreeField has to change. |

The common codes:

| Code | What happened |
| --- | --- |
| `invalid_request` | The request was malformed. The `field` names it. |
| `missing_credential` | The provider has no key stored. |
| `credential_rejected` | The provider refused the key. |
| `provider_unavailable` | The provider is down or returned a server error. |
| `provider_rate_limited` | Too many requests. Wait and retry. |
| `provider_rejected` | The provider refused this request. |
| `provider_timeout` | The provider did not answer in time. |
| `unsupported_capability` | No model in the catalogue can serve this request. `alternatives` lists the ones that can. |
| `job_not_found` | No job with that id. |
| `artifact_missing` | No artifact with that id. |

`unsupported_capability` is the one worth reading carefully. It means the request was valid and no model
could take it. The `alternatives` array holds the models that could.

## A worked example

An agent asked to "make a 10 second anime clip of a courier running through neon rain":

1. `list_providers` — find out which provider has a key.
2. `list_styles` — pick `cyberpunk-neon`, read its prompt fragment.
3. `create_character` — "Kite, a young courier with a red scarf and a chipped delivery pack".
4. `build_character_sheet` with `styleId: "cyberpunk-neon"` — five views.
5. `create_generation` with `operation: "image.generate"`, the style fragment composed into the prompt,
   `intent: "anime"`, and the character sheet's front view as a `character` reference.
6. `create_generation` with `operation: "video.image_to_video"`, `durationSeconds: 10`,
   the keyframe as a `first_frame` reference, and `camera: { movement: "tracking" }`.
7. `get_job` until it succeeds, then `list_artifacts` for the file path and provenance.

Every step reports a real failure with a real next action, so the agent never has to guess whether a
missing key means "try again" or "this model cannot do that".
