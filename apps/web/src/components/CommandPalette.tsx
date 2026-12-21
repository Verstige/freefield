'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from './Icon';
import type { ViewId } from './Rail';

interface CommandItem {
  id: string;
  label: string;
  hint: string;
  group: string;
  icon: IconName;
  accent?: string;
  action: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onView,
  modelCount,
  credentialCount,
}: {
  open: boolean;
  onClose: () => void;
  onView: (view: ViewId) => void;
  modelCount: number;
  credentialCount: number;
}) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const items = useMemo<CommandItem[]>(
    () => [
      {
        id: 'go-create',
        label: 'Go to Create',
        hint: 'Compose an image or clip',
        group: 'Navigation',
        icon: 'aperture',
        accent: 'text-accent',
        action: () => onView('create'),
      },
      {
        id: 'go-cinema',
        label: 'Go to Cinema',
        hint: 'Multi-shot storyboard & stitch',
        group: 'Navigation',
        icon: 'film',
        accent: 'text-cyan',
        action: () => onView('cinema'),
      },
      {
        id: 'go-anime',
        label: 'Go to Anime',
        hint: 'Presets & 5-angle character sheets',
        group: 'Navigation',
        icon: 'sparkle',
        accent: 'text-violet',
        action: () => onView('anime'),
      },
      {
        id: 'go-library',
        label: 'Go to Library',
        hint: 'Browse generated files & provenance',
        group: 'Navigation',
        icon: 'grid',
        accent: 'text-good',
        action: () => onView('library'),
      },
      {
        id: 'go-keys',
        label: 'Go to Keys Vault',
        hint: `${credentialCount} provider key${credentialCount === 1 ? '' : 's'} stored locally`,
        group: 'Navigation',
        icon: 'key',
        accent: 'text-magenta',
        action: () => onView('keys'),
      },
      {
        id: 'browse-models',
        label: `Browse ${modelCount} models`,
        hint: 'Open Create deck to inspect capabilities',
        group: 'Quick Actions',
        icon: 'layers',
        accent: 'text-cyan',
        action: () => onView('create'),
      },
      {
        id: 'add-key',
        label: 'Add a provider API key',
        hint: 'fal, Google Veo, Replicate, or OpenAI',
        group: 'Quick Actions',
        icon: 'lock',
        accent: 'text-accent',
        action: () => onView('keys'),
      },
    ],
    [onView, modelCount, credentialCount],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.hint.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q),
    );
  }, [items, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelected(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelected((s) => (s + 1) % Math.max(1, filtered.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelected((s) => (s - 1 + Math.max(1, filtered.length)) % Math.max(1, filtered.length));
      } else if (e.key === 'Enter' && filtered[selected]) {
        e.preventDefault();
        filtered[selected].action();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, filtered, selected, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-[14vh] backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="glass-panel w-full max-w-lg overflow-hidden rounded-xl border border-line shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-line px-3.5 py-3">
          <Icon name="sparkle" className="h-4 w-4 text-accent" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected(0);
            }}
            placeholder="Jump to view or run a studio action..."
            className="border-none! bg-transparent! p-0! text-sm text-ink shadow-none! focus:ring-0!"
          />
          <kbd className="rounded border border-line bg-raise px-1.5 py-0.5 font-mono text-[10px] text-ink-3">
            esc
          </kbd>
        </div>

        <div className="max-h-72 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-ink-3">No matching commands.</p>
          ) : (
            filtered.map((item, idx) => {
              const active = idx === selected;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelected(idx)}
                  onClick={() => {
                    item.action();
                    onClose();
                  }}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors ${
                    active ? 'bg-raise-2 text-ink ring-1 ring-accent/25' : 'text-ink-2 hover:bg-raise'
                  }`}
                >
                  <Icon name={item.icon} className={`h-4 w-4 shrink-0 ${item.accent ?? 'text-ink-3'}`} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-ink">{item.label}</p>
                    <p className="truncate text-[11px] text-ink-3">{item.hint}</p>
                  </div>
                  <span className="font-mono text-[10px] text-ink-3">{item.group}</span>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-line/80 bg-canvas/50 px-3.5 py-2 font-mono text-[10px] text-ink-3">
          <span>↑↓ navigate &middot; enter select</span>
          <span>⌘K command palette</span>
        </div>
      </div>
    </div>
  );
}
