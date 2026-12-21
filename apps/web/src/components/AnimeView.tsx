import { useCallback, useEffect, useState } from 'react';
import type { AnimeStyle, CharacterProfile, CharacterView, ModelDescriptor } from '@freefield/core';

import { ApiError, api, artifactFileUrl } from '@/lib/api';
import { Icon } from './Icon';
import { Button, Chip, EmptyState, ErrorNotice, Field, Panel } from './primitives';

interface Failure {
  readonly title: string;
  readonly message: string;
  readonly remediation?: string;
  readonly retry?: string;
}

function toFailure(error: unknown): Failure {
  if (error instanceof ApiError) {
    return {
      title: error.code.replace(/_/g, ' '),
      message: error.message,
      remediation: error.recovery.remediation,
      retry: error.recovery.retry,
    };
  }
  return {
    title: 'request failed',
    message: error instanceof Error ? error.message : String(error),
  };
}

const ANGLE_LABELS: Record<string, string> = {
  front: 'Front',
  three_quarter: 'Three quarter',
  profile: 'Profile',
  back: 'Back',
  expression: 'Expression',
};

export function AnimeView({ models }: { models: readonly ModelDescriptor[] }) {
  const [styles, setStyles] = useState<readonly AnimeStyle[]>([]);
  const [characters, setCharacters] = useState<readonly CharacterProfile[]>([]);
  const [activeCharacterId, setActiveCharacterId] = useState<string | null>(null);
  const [views, setViews] = useState<readonly CharacterView[]>([]);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [kind, setKind] = useState<'human' | 'anime' | 'product' | 'creature'>('anime');
  const [description, setDescription] = useState('');
  const [negativeDescriptor, setNegativeDescriptor] = useState('');
  const [styleId, setStyleId] = useState('shonen-hero');

  const refresh = useCallback(async () => {
    try {
      const [{ styles: styleList }, { characters: characterList }] = await Promise.all([
        api.listStyles(),
        api.listCharacters(),
      ]);
      setStyles(styleList);
      setCharacters(characterList);
      setActiveCharacterId((current) => current ?? characterList[0]?.id ?? null);
      if (styleList.length > 0 && !styleList.some((style) => style.id === styleId)) {
        setStyleId(styleList[0].id);
      }
    } catch (error) {
      setFailure(toFailure(error));
    }
  }, [styleId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const activeCharacter =
    characters.find((character) => character.id === activeCharacterId) ?? null;

  useEffect(() => {
    if (activeCharacter && activeCharacter.views.length > 0) {
      setViews(activeCharacter.views);
    }
  }, [activeCharacter]);

  const createCharacter = useCallback(async () => {
    setBusy('create');
    setFailure(null);
    try {
      const { character } = await api.createCharacter({
        name: name.trim(),
        kind,
        description: description.trim(),
        ...(negativeDescriptor.trim() ? { negativeDescriptor: negativeDescriptor.trim() } : {}),
        ...(styleId ? { styleId } : {}),
      });
      setCharacters((current) => [character, ...current]);
      setActiveCharacterId(character.id);
      setViews([]);
      setName('');
      setDescription('');
      setNegativeDescriptor('');
    } catch (error) {
      setFailure(toFailure(error));
    } finally {
      setBusy(null);
    }
  }, [name, kind, description, negativeDescriptor, styleId]);

  const buildSheet = useCallback(async () => {
    if (!activeCharacter) {
      return;
    }
    setBusy('sheet');
    setFailure(null);
    try {
      const result = await api.buildCharacterSheet(activeCharacter.id, styleId);
      setViews(result.views);
      setCharacters((current) =>
        current.map((character) =>
          character.id === result.character.id ? result.character : character,
        ),
      );
    } catch (error) {
      setFailure(toFailure(error));
    } finally {
      setBusy(null);
    }
  }, [activeCharacter, styleId]);

  const modelLabel = (id: string) => models.find((model) => model.id === id)?.label ?? id;

  return (
    <div className="flex flex-col gap-3">
      {failure ? (
        <ErrorNotice
          title={failure.title}
          message={failure.message}
          {...(failure.remediation ? { remediation: failure.remediation } : {})}
          {...(failure.retry ? { retry: failure.retry } : {})}
        />
      ) : null}

      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-[360px_minmax(0,1fr)]">
        <Panel title="Character builder">
          <div className="flex flex-col gap-3">
            <Field label="Name">
              <input
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Rin Aoyama"
              />
            </Field>
            <Field label="Kind">
              <select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
                <option value="anime">anime</option>
                <option value="human">human</option>
                <option value="product">product</option>
                <option value="creature">creature</option>
              </select>
            </Field>
            <Field
              label="Description"
              hint="What a later generation needs to keep this character recognisable."
            >
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={4}
                placeholder="short silver hair, amber eyes, a long charcoal coat, a chipped brass ring"
                className="font-mono text-xs leading-relaxed"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {['Three-Quarter', 'Side Profile', 'Action Pose', 'Close-Up', 'Smirk', 'Rim Light', 'Windy Hair'].map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() =>
                      setDescription((current) =>
                        current.trim()
                          ? current.includes(tag.toLowerCase())
                            ? current
                            : `${current.trim()}, ${tag.toLowerCase()}`
                          : tag.toLowerCase(),
                      )
                    }
                    className="rounded-full border border-violet/35 bg-violet/10 px-2 py-0.5 font-mono text-[10px] text-violet transition-colors hover:bg-violet/20"
                  >
                    + {tag}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Negative descriptor">
              <input
                type="text"
                value={negativeDescriptor}
                onChange={(event) => setNegativeDescriptor(event.target.value)}
                placeholder="long hair, bright colours"
              />
            </Field>
            <Button
              variant="primary"
              icon="plus"
              disabled={busy !== null || name.trim().length === 0}
              onClick={() => void createCharacter()}
            >
              {busy === 'create' ? 'Creating…' : 'Create character'}
            </Button>
          </div>
        </Panel>

        <div className="flex min-w-0 flex-col gap-3">
          <Panel
            title="Character sheet"
            subtitle={activeCharacter ? activeCharacter.name : undefined}
            actions={
              activeCharacter ? (
                <Button
                  variant="primary"
                  icon="sparkle"
                  disabled={busy !== null}
                  onClick={() => void buildSheet()}
                >
                  {busy === 'sheet' ? 'Rendering five views…' : 'Render sheet'}
                </Button>
              ) : null
            }
          >
            {!activeCharacter ? (
              <EmptyState
                title="No character selected"
                body="Create a character on the left, then render a five-angle sheet. The sheet becomes the reference set for every later scene."
              />
            ) : (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2 border border-line bg-canvas px-2.5 py-2">
                  <span className="text-sm text-ink">{activeCharacter.name}</span>
                  <Chip tone="muted">{activeCharacter.kind}</Chip>
                  <Chip tone="accent">{activeCharacter.styleId ?? 'no style'}</Chip>
                  <span className="text-xs text-ink-3">{activeCharacter.description}</span>
                </div>

                {views.length > 0 ? (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                    {views.map((view) => (
                      <figure key={view.angle} className="flex flex-col gap-1">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={artifactFileUrl(view.artifactId)}
                          alt={`${activeCharacter.name}, ${ANGLE_LABELS[view.angle] ?? view.angle}`}
                          className="w-full border border-line bg-black"
                        />
                        <figcaption className="text-[10px] uppercase tracking-[0.09em] text-ink-3">
                          {ANGLE_LABELS[view.angle] ?? view.angle}
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    title="No sheet rendered yet"
                    body="Five angles come back from one request: front, three-quarter, profile, back and expression."
                  />
                )}
              </div>
            )}
          </Panel>

          <Panel title="Characters" subtitle={`${characters.length} stored`}>
            {characters.length === 0 ? (
              <p className="text-xs text-ink-3">No characters in the local store yet.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {characters.map((character) => (
                  <li key={character.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveCharacterId(character.id);
                        setViews(character.views);
                      }}
                      className={`flex w-full items-baseline justify-between gap-2 border px-2.5 py-1.5 text-left transition-colors duration-150 ${
                        character.id === activeCharacterId
                          ? 'border-accent/60 bg-accent/8'
                          : 'border-line bg-canvas hover:border-ink-3 hover:bg-raise'
                      }`}
                    >
                      <span className="truncate text-sm text-ink">{character.name}</span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        <Chip tone="muted">{character.kind}</Chip>
                        <span className="font-mono text-[10px] text-ink-3">
                          {character.views.length} views
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <Panel title="Style presets" subtitle={`${styles.length} presets`}>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2 2xl:grid-cols-3">
          {styles.map((style) => (
            <article key={style.id} className="flex flex-col gap-2 border border-line bg-canvas p-3">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-medium text-ink">{style.label}</h3>
                <span className="font-mono text-[10px] text-ink-3">{style.id}</span>
              </div>
              <p className="text-xs leading-relaxed text-ink-2">{style.promptFragment}</p>
              {style.negativeFragment ? (
                <p className="text-[11px] leading-relaxed text-ink-3">
                  <span className="text-ink-2">negative: </span>
                  {style.negativeFragment}
                </p>
              ) : null}
              {style.palette && style.palette.length > 0 ? (
                <div className="flex items-center gap-1">
                  <span className="label-xs mr-1">palette</span>
                  {style.palette.map((colour) => (
                    <span
                      key={colour}
                      title={colour}
                      className="h-4 w-4 border border-line"
                      style={{ backgroundColor: colour }}
                    />
                  ))}
                </div>
              ) : null}
              {style.preferredModelIds.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {style.preferredModelIds.map((id) => (
                    <Chip key={id} tone="muted" title={id}>
                      {modelLabel(id)}
                    </Chip>
                  ))}
                </div>
              ) : null}
              {style.notes ? (
                <p className="text-[11px] leading-relaxed text-ink-3">{style.notes}</p>
              ) : null}
              <button
                type="button"
                onClick={() => setStyleId(style.id)}
                className={`mt-auto self-start border px-2 py-1 text-xs transition-colors duration-150 ${
                  styleId === style.id
                    ? 'border-accent/60 bg-accent/10 text-accent'
                    : 'border-line bg-raise text-ink-2 hover:border-ink-3 hover:text-ink'
                }`}
              >
                {styleId === style.id ? 'selected for the sheet' : 'use for the sheet'}
              </button>
            </article>
          ))}
        </div>
      </Panel>
    </div>
  );
}
