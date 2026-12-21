# Architecture

FreeField borrows its shape from the REA reverse-engineering toolchain. That is deliberate. REA is a
local-only tool with shared CLI and MCP workflows, and it solved the same problem this project has: many
heterogeneous engines, one contract that agents can drive, and a refusal that always says what to do next.

## The rule that shapes everything

Dependencies flow inward.

```
domain  <-  providers  <-  application  <-  cli / mcp / web
```

Nothing in `domain` knows a provider exists. Nothing in `application` knows an HTTP status code. Nothing in
`cli`, `mcp` or `web` knows how a job is polled. Each layer owns one interpretation and hands the next
layer facts, not raw payloads.

The practical test: if you delete `packages/providers`, does the rest still compile and the domain still
make sense? It should. If you delete `packages/cli`, does the MCP server still work? It should.

## Layers

### `packages/core/src/domain`

The vocabulary. `GenerationRequest`, `Job`, `Artifact`, `CharacterProfile`, `CinemaProject`,
`ModelDescriptor`, `ProviderDescriptor`, and the `FreeFieldError` union.

Two ideas carry most of the weight.

**The Result algebra.** Nothing in the domain throws for an expected failure. Every fallible operation
returns `Result<T, FreeFieldError>`, which is `{ ok: true, value }` or `{ ok: false, error }`. A caller
cannot ignore a failure, because the failure is in the return type rather than in a stack trace three
frames away.

**The error owns its recovery.** `FreeFieldError` is a discriminated union, and each variant carries a
`recovery` with a `remediation` — a plain-words instruction naming the next action — and a `retry`
disposition that says whether an unchanged retry is safe (`idempotent`), whether the request has to change
(`changed_request`), or whether there is no point (`none`). The producer writes that text, because the
producer is the only layer that knows what actually went wrong. A shared projection cannot invent it.

```ts
{
  code: 'missing_credential',
  provider: 'fal',
  keyUrl: 'https://fal.ai/dashboard/keys',
  message: 'No fal key is stored, so Veo 3 cannot run.',
  recovery: {
    remediation: 'Create a key at https://fal.ai/dashboard/keys and store it with `freefield keys set fal`.',
    retry: 'changed_request',
  },
}
```

A refusal that conforms to the input contract never falls back to schema guidance. If the caller sent a
valid request that this studio cannot serve, the refusal explains the constraint. If the caller sent an
invalid request, the refusal names the field and the rule.

### `packages/core/src/providers`

One adapter per upstream API. Each owns a single boundary: translate the provider-neutral request into
that provider's call, and translate the reply back.

An adapter never interprets another provider's payload, and it never decides which model to use. It also
never sees a secret in an error message, a log line or a returned payload.

The `mock` adapter is a real adapter, not a test double: it renders a PNG with `node:zlib` and a clip with
ffmpeg, with no network and no key. That keeps the whole pipeline demonstrable offline and gives the test
suite a provider it can trust.

### `packages/core/src/application`

The workflows. `GenerationRunner` owns the attempt chain. `SelectionContext` owns model choice.
`CredentialVault` owns secrets. `ArtifactStore` owns files and digests. `Studio` implements the facade.

`packages/core/src/application/facade.ts` is the public contract: one interface, `FreeFieldApi`. The CLI,
the MCP server and the web app bind to exactly that and nothing else. It is the only thing a new adapter
needs to learn.

### `packages/core/src/application/selection.ts`

The interesting part of automatic model choice. For every model in the catalogue it answers one question:
*can this model serve this request?* A model is eligible when it supports the operation, its provider has
a key stored, the reference count fits, every reference role is one it accepts, the duration is in range,
the frame ratio and resolution are supported, and it takes a negative prompt if one was given.

Eligible models are then scored. Anime intent pushes anime-tuned catalogues to the front. A model that
takes a negative prompt beats one that does not. A camera-capable model beats one that is not. Then cost
breaks the tie.

The reports are kept, not thrown away. When nothing is eligible, the refusal names the models that were
dropped and why each one was dropped. "No model can serve this request" is not an acceptable answer.

### `packages/core/src/application/generate.ts`

One attempt chain per job. Submit, poll, complete, download, store. Every attempt keeps its own failure
context, so a later success never erases why an earlier model was dropped. A failure with
`retry: 'none'` stops the chain; anything else falls through to the next candidate.

Artifacts are materialized locally. A remote URL is fetched, a data URI is decoded, a local path is read —
and in all three cases the bytes are written into the artifact store with a SHA-256 digest, a provenance
record and an evidence list.

### Adapters: `packages/cli`, `packages/mcp`, `apps/web`

All three call `FreeFieldApi` and nothing else.

The CLI prints compact human output by default and machine JSON with `--json`. A domain failure prints the
code, the message and the remediation on stderr and exits 1. It never prints a stack trace for a domain
failure, and it never prints a stored secret.

The MCP server exposes 21 tools over stdio. Tool descriptions are written for selection: the first sentence
names the operation and states the deciding boundary between neighbouring tools, because that is all a
client sees in a listing.

The web app is Next.js. Its route handlers are a thin projection over `FreeFieldApi`; the mapping from an
error code to an HTTP status lives in one place.

## Storage

Everything is a plain file under the data directory. No database.

```
~/.freefield/
  credentials.json     provider, addedAt, status, redacted hint
  secrets.json         only on platforms without a keychain, mode 0600
  jobs/<id>.json       one file per job
  artifacts/<id>.png   the produced bytes
  artifact-meta/<id>.json
  characters/<id>.json
  projects/<id>.json
```

One file per record means a single corrupted file cannot take a collection down with it. `JsonFileCollection`
skips a record it cannot parse rather than throwing.

### Writes are atomic

A record is written to a temporary file and renamed into place. A plain `writeFile` is not atomic, and a
reader that lands mid-write observes a truncated file — which reads as "the record does not exist" rather
than "the record is being updated". That bug is invisible in a single-threaded test and fires constantly
the moment a background job runner and a poller touch the same file.

### Two rules the selection layer enforces

**An explicitly named model is never silently substituted.** When a caller names a model, they get that
model or an explanation. Swapping in a different one would produce an output the caller did not ask for,
from a provider they may not have paid for. An explicit model whose provider has no key stored returns
`missing_credential` with the provider's key URL, not a quietly cheaper stand-in.

**A preference is not a choice.** The `fallback` chain is a preference: the listed models are tried first
when they are eligible, and the ranking takes over when they are not. Style presets use `fallback`, not
`modelId`, for exactly this reason — a preset should prefer the Seedream model for that style, but it
should not refuse to run when the operator has no fal key.

## Secrets

`CredentialVault` owns a metadata index and delegates secret storage to a `SecretStore`.

On macOS the `KeychainSecretStore` shells out to `security` and the secret never touches the filesystem.
Elsewhere the `FileSecretStore` writes `secrets.json` with mode `0600`. `FREEFIELD_KEYSTORE=file` or
`FREEFIELD_KEYSTORE=keychain` forces the choice.

The domain only ever sees a `CredentialRecord`, which carries a redacted hint like `****7890`. There is no
code path that puts a secret into a `Job`, an `Artifact`, a provenance record or an evidence list.

## Why the anime focus is architectural and not a filter

Anime support is not a dropdown that adds `anime: true` to a prompt. It is three things:

1. **Catalogue facts.** Every model declares an `animeAffinity` of `none`, `secondary` or `primary`. FLUX
   with LoRA, Qwen Image, Seedream 4 and Nano Banana Pro are `primary` because they are the models that
   actually serve anime work.
2. **A request intent.** `intent: 'anime'` is part of the request contract, so the bias survives from the
   UI through the CLI and the MCP server into model selection.
3. **Style presets as owned facts.** A preset carries a prompt fragment, a negative fragment, a palette and
   the models that suit it. The fragment is composed into the prompt rather than sent as a provider-specific
   style parameter, so a preset works on a provider that has no style concept at all.

Character sheets close the loop: five angles rendered in one style become the reference set for every later
scene, which is what keeps a character recognisable across shots.

## Testing

`packages/core/test` runs against the local provider. No network, no key, no fixtures on disk.

- `studio.test.ts` drives the real facade: generate, wait, inspect provenance, render a two-shot project,
  assemble it, build a five-view character sheet, store and remove a credential, read the stats.
- `selection.test.ts` pins the eligibility rules: a provider without a key is dropped, a keyless provider is
  kept, an explicit model comes first, anime intent reorders the ranking, an out-of-range duration and an
  unsupported reference role are both refused.

A test that needs an API key belongs in a separate lane, not in the default suite.
