'use client';

import { useCallback, useEffect, useState } from 'react';
import type { CredentialRecord, ProviderDescriptor } from '@freefield/core';

import { ApiError, api } from '@/lib/api';
import { Icon } from './Icon';
import { Button, Chip, ErrorNotice, Panel } from './primitives';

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

const STATUS_TONE = {
  valid: 'good',
  invalid: 'bad',
  unverified: 'neutral',
} as const;

export function KeysView({
  providers,
  credentials,
  onCredentialsChanged,
}: {
  providers: readonly ProviderDescriptor[];
  credentials: readonly CredentialRecord[];
  onCredentialsChanged: (records: readonly CredentialRecord[]) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const { credentials: list } = await api.listCredentials();
      onCredentialsChanged(list);
    } catch (error) {
      setFailure(toFailure(error));
    }
  }, [onCredentialsChanged]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const setKey = useCallback(
    async (provider: string) => {
      const secret = (drafts[provider] ?? '').trim();
      if (secret.length === 0) {
        setFailure({
          title: 'invalid request',
          message: 'The key field is empty.',
          remediation: 'Paste the provider key into the field, then store it again.',
          retry: 'changed_request',
        });
        return;
      }
      setBusy(`set:${provider}`);
      setFailure(null);
      setNotice(null);
      try {
        const { credential } = await api.setCredential(provider, secret);
        setDrafts((current) => ({ ...current, [provider]: '' }));
        setNotice(`${credential.provider} key stored as ${credential.keyHint}.`);
        await refresh();
      } catch (error) {
        setFailure(toFailure(error));
      } finally {
        setBusy(null);
      }
    },
    [drafts, refresh],
  );

  const validate = useCallback(
    async (provider: string) => {
      setBusy(`validate:${provider}`);
      setFailure(null);
      setNotice(null);
      try {
        const { credential } = await api.validateCredential(provider);
        setNotice(
          credential.status === 'valid'
            ? `${credential.provider} key is valid.`
            : `${credential.provider} key could not be validated: ${credential.message ?? 'the provider did not confirm it'}`,
        );
        await refresh();
      } catch (error) {
        setFailure(toFailure(error));
      } finally {
        setBusy(null);
      }
    },
    [refresh],
  );

  const remove = useCallback(
    async (provider: string) => {
      setBusy(`remove:${provider}`);
      setFailure(null);
      setNotice(null);
      try {
        await api.removeCredential(provider);
        setDrafts((current) => ({ ...current, [provider]: '' }));
        setNotice(`${provider} key removed from the local vault.`);
        await refresh();
      } catch (error) {
        setFailure(toFailure(error));
      } finally {
        setBusy(null);
      }
    },
    [refresh],
  );

  const byProvider = new Map(credentials.map((record) => [record.provider, record]));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-2.5 border border-accent/30 bg-accent/8 p-3">
        <Icon name="lock" className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
        <div className="min-w-0">
          <p className="text-sm text-ink">
            A key is written to this machine&rsquo;s vault and never travels anywhere else.
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-2">
            The studio sends it only to the provider that issued it, only when you run a job that
            needs that provider. The value itself is never returned to the browser &mdash; you only
            ever see a redacted hint.
          </p>
        </div>
      </div>

      {failure ? (
        <ErrorNotice
          title={failure.title}
          message={failure.message}
          {...(failure.remediation ? { remediation: failure.remediation } : {})}
          {...(failure.retry ? { retry: failure.retry } : {})}
        />
      ) : null}

      {notice ? (
        <div className="flex items-center gap-2 border border-good/30 bg-good/10 px-3 py-2 text-xs text-ink">
          <Icon name="check" className="h-3.5 w-3.5 text-good" />
          {notice}
        </div>
      ) : null}

      <Panel title="Provider keys" subtitle={`${credentials.length} stored`}>
        <div className="flex flex-col gap-2">
          {providers.map((provider) => {
            const record = byProvider.get(provider.id);
            const stored = Boolean(record);
            return (
              <div key={provider.id} className="border border-line bg-canvas p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-2">
                    <span className="text-sm font-medium text-ink">{provider.label}</span>
                    <span className="font-mono text-[10px] text-ink-3">{provider.id}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {provider.requiresKey ? (
                      <Chip tone={stored ? 'good' : 'bad'}>
                        {stored ? 'key stored' : 'no key'}
                      </Chip>
                    ) : (
                      <Chip tone="accent">no key required</Chip>
                    )}
                    {record ? (
                      <Chip tone={STATUS_TONE[record.status]}>{record.status}</Chip>
                    ) : null}
                  </div>
                </div>

                {provider.requiresKey ? (
                  <>
                    <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
                      {provider.keyHint}
                      {provider.keyScopes && provider.keyScopes.length > 0
                        ? ` · scopes: ${provider.keyScopes.join(', ')}`
                        : ''}
                    </p>
                    {provider.keyUrl ? (
                      <a
                        href={provider.keyUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1 font-mono text-[11px] text-accent hover:underline"
                      >
                        {provider.keyUrl}
                        <Icon name="external" className="h-3 w-3" />
                      </a>
                    ) : null}
                    {record ? (
                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[10px] text-ink-3">
                        <span title="The stored value, redacted">hint {record.keyHint}</span>
                        <span title="When the key was first stored">
                          added {new Date(record.addedAt).toISOString().slice(0, 10)}
                        </span>
                        {record.lastValidatedAt ? (
                          <span title="When the key was last checked against the provider">
                            checked {new Date(record.lastValidatedAt).toISOString().slice(0, 10)}
                          </span>
                        ) : null}
                      </div>
                    ) : null}

                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <input
                        type="password"
                        value={drafts[provider.id] ?? ''}
                        onChange={(event) =>
                          setDrafts((current) => ({ ...current, [provider.id]: event.target.value }))
                        }
                        placeholder="paste the provider key"
                        autoComplete="off"
                        spellCheck={false}
                        className="min-w-[220px] flex-1 font-mono text-xs"
                        aria-label={`${provider.label} key`}
                      />
                      <Button
                        variant="primary"
                        icon="lock"
                        disabled={busy !== null}
                        onClick={() => void setKey(provider.id)}
                      >
                        {busy === `set:${provider.id}` ? 'Storing…' : 'Store key'}
                      </Button>
                      <Button
                        icon="check"
                        disabled={busy !== null || !stored}
                        onClick={() => void validate(provider.id)}
                      >
                        Validate
                      </Button>
                      <Button
                        variant="danger"
                        icon="close"
                        disabled={busy !== null || !stored}
                        onClick={() => void remove(provider.id)}
                      >
                        Remove
                      </Button>
                    </div>
                  </>
                ) : (
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
                    {provider.label} runs on this machine with no network call and no key. Its models
                    are always available.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </Panel>
    </div>
  );
}
