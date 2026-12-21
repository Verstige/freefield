# Contributing to FreeField

## The rule that shapes the code

Dependencies flow inward.

```
domain  <-  providers  <-  application  <-  cli / mcp / web
```

Nothing in `domain` knows a provider exists. Nothing in `application` knows an HTTP status code. Nothing in
`cli`, `mcp` or `web` knows how a job is polled. If a change makes an outer layer reach past its neighbour,
the layering is wrong, not the change.

The test: delete `packages/providers` and the rest should still compile and the domain should still make
sense.

## Conventions

- TypeScript, NodeNext ESM. Every relative import carries the `.js` extension.
- `strict` is on. `noImplicitOverride` and `noFallthroughCasesInSwitch` are on.
- 2-space indent, single quotes, semicolons, trailing commas.
- `readonly` on interface members.
- Explicit return types on exported functions.
- Comments explain **why**, never **what**. Do not add prose comments, JSDoc blocks or trailing notes to
  code that reads plainly. Keep the rationale in the pull request instead.
- No new runtime dependency in `packages/core` without a reason in the pull request. It is the layer every
  other layer depends on.

## Errors

The domain never throws for an expected failure. Every fallible operation returns
`Result<T, FreeFieldError>`.

`FreeFieldError` is a discriminated union and each variant carries:

- a `code` that names the class of failure,
- a `message` that says what happened in plain words,
- a `recovery` with a `remediation` — a plain-words instruction naming the next action — and a `retry`
  disposition of `idempotent`, `changed_request` or `none`.

The producer writes the recovery text, because the producer is the only layer that knows what actually went
wrong. Do not write a shared table that maps a code to generic advice.

A refusal that conforms to the input contract never falls back to schema guidance. A valid request that
this studio cannot serve gets a refusal that explains the constraint.

## Provider adapters

One adapter per upstream API. An adapter:

- translates the provider-neutral request into that provider's call, and the reply back;
- never interprets another provider's payload;
- never decides which model to use;
- never puts the secret into an error message, a log line or a returned payload;
- respects `context.signal` and uses `context.fetchImpl ?? globalThis.fetch`.

The `poll` / `complete` split: `poll` reports the upstream state and returns `succeeded` when the upstream
job has finished. `complete` fetches the finished payload. Do not collapse them, and do not fetch the
payload inside `poll`.

## Adding a model

Edit `packages/core/src/providers/catalog.ts`. Declare the real capabilities — the operations, the
reference count and roles, the durations, the frame ratios, the resolutions, whether it takes a negative
prompt or a seed. `selection.ts` reads that block directly, so an inaccurate entry produces an inaccurate
refusal.

Set `animeAffinity` honestly. `primary` means the model is one you would actually reach for on anime work.

Set `local: true` for anything that runs on the machine with no provider key. Local models rank last: they
are a fallback so the studio is demonstrable, not a competitor to a real model.

## Tests

`packages/core/test` runs against the local provider. No network, no key, no fixtures on disk.

```bash
cd packages/core && npx vitest run
```

A test that needs a real API key does not belong in the default suite. If you add a provider, write a test
that pins its request shape against a fake `fetchImpl`, not a test that burns a real key.

## Before you open a pull request

```bash
npm run build
npm run typecheck
npm test
```

Then actually run the thing:

```bash
npm run cli -- models --anime
npm run cli -- generate --prompt "a lighthouse at dawn" --wait --json
npm run dev:web   # http://localhost:4321
```

A stub that compiles is not a finished feature. Prove it produces a real file.
