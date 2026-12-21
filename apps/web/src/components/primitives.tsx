import type { ReactNode } from 'react';

import { Icon, type IconName } from './Icon';

export function Panel({
  title,
  subtitle,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      className={`glass-panel overflow-hidden rounded-lg border border-line/90 ${className ?? ''}`}
    >
      {title ? (
        <header className="flex items-center justify-between gap-3 border-b border-line/80 bg-white/[0.015] px-4 py-2.5">
          <div className="flex min-w-0 items-baseline gap-2.5">
            <h2 className="label-xs text-ink-2">{title}</h2>
            {subtitle ? <span className="truncate text-xs text-ink-3">{subtitle}</span> : null}
          </div>
          {actions ? <div className="flex shrink-0 items-center gap-1.5">{actions}</div> : null}
        </header>
      ) : null}
      <div className={bodyClassName ?? 'p-4'}>{children}</div>
    </section>
  );
}

export function Field({
  label,
  hint,
  children,
  htmlFor,
  className,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  htmlFor?: string;
  className?: string;
}) {
  return (
    <div className={className ?? ''}>
      <label htmlFor={htmlFor} className="label-xs mb-1.5 block">
        {label}
      </label>
      {children}
      {hint ? <p className="mt-1 text-xs text-ink-3">{hint}</p> : null}
    </div>
  );
}

export function Button({
  children,
  onClick,
  variant = 'default',
  icon,
  disabled,
  type = 'button',
  className,
  title,
}: {
  children?: ReactNode;
  onClick?: () => void;
  variant?: 'default' | 'primary' | 'ghost' | 'danger';
  icon?: IconName;
  disabled?: boolean;
  type?: 'button' | 'submit';
  className?: string;
  title?: string;
}) {
  const base =
    'inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-40';
  const variants: Record<string, string> = {
    default:
      'border-line bg-raise/90 text-ink hover:border-cyan/40 hover:bg-raise-2 hover:shadow-[0_0_16px_rgba(0,229,255,0.08)]',
    primary:
      'border-accent/80 bg-accent font-semibold text-on-accent shadow-[0_0_20px_rgba(200,255,0,0.22)] hover:border-accent-2 hover:bg-accent-2 hover:shadow-[0_0_26px_rgba(200,255,0,0.36)] active:scale-[0.98]',
    ghost: 'border-transparent bg-transparent text-ink-2 hover:bg-raise hover:text-ink',
    danger: 'border-bad/45 bg-bad/12 text-bad hover:bg-bad/22',
  };

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`${base} ${variants[variant]} ${className ?? ''}`}
    >
      {icon ? <Icon name={icon} className="h-3.5 w-3.5" /> : null}
      {children}
    </button>
  );
}

export function Toggle({
  options,
  value,
  onChange,
  size = 'md',
}: {
  options: readonly { readonly value: string; readonly label: string }[];
  value: string;
  onChange: (value: string) => void;
  size?: 'sm' | 'md';
}) {
  return (
    <div className="inline-flex rounded-md border border-line bg-canvas/90 p-0.5">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={active}
            className={`rounded-sm px-3 font-medium transition-all duration-150 ${
              size === 'sm' ? 'py-1 text-xs' : 'py-1.5 text-sm'
            } ${
              active
                ? 'bg-gradient-to-r from-accent/20 to-cyan/20 text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] ring-1 ring-accent/30'
                : 'text-ink-3 hover:text-ink-2'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function Chip({
  children,
  tone = 'neutral',
  title,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'accent' | 'good' | 'bad' | 'muted';
  title?: string;
}) {
  const tones: Record<string, string> = {
    neutral: 'border-line bg-raise/90 text-ink-2',
    accent: 'border-accent/40 bg-accent/12 text-accent',
    good: 'border-good/40 bg-good/12 text-good',
    bad: 'border-bad/40 bg-bad/12 text-bad',
    muted: 'border-line-soft bg-transparent text-ink-3',
  };
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium leading-none ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line-soft py-1.5 last:border-b-0">
      <span className="label-xs">{label}</span>
      <span className="tnum truncate font-mono text-xs text-ink-2">{value}</span>
    </div>
  );
}

export function KeyValue({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[104px_minmax(0,1fr)] gap-2 border-b border-line-soft py-1.5 last:border-b-0">
      <dt className="label-xs pt-px">{label}</dt>
      <dd className="min-w-0 break-words font-mono text-xs text-ink-2">{children}</dd>
    </div>
  );
}

export function ErrorNotice({
  title,
  message,
  remediation,
  retry,
  onRetry,
}: {
  title: string;
  message: string;
  remediation?: string;
  retry?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rounded-lg border border-bad/45 bg-bad/10 p-3.5 shadow-[0_0_24px_rgba(255,92,114,0.08)]">
      <div className="flex items-start gap-2.5">
        <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0 text-bad" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">{title}</p>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-2">{message}</p>
          {remediation ? (
            <p className="mt-2 border-l-2 border-bad/50 pl-2.5 text-xs leading-relaxed text-ink">
              {remediation}
            </p>
          ) : null}
          <div className="mt-2 flex items-center gap-2">
            {retry ? (
              <span className="font-mono text-[10px] uppercase tracking-wider text-ink-3">
                retry: {retry.replace('_', ' ')}
              </span>
            ) : null}
            {onRetry ? (
              <Button variant="ghost" icon="refresh" onClick={onRetry}>
                Try again
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed border-line bg-raise/30 p-5">
      <p className="text-sm font-medium text-ink">{title}</p>
      <p className="max-w-prose text-xs leading-relaxed text-ink-3">{body}</p>
      {action}
    </div>
  );
}

export function ProgressBar({ value }: { value: number | undefined }) {
  const pct = value === undefined ? undefined : Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-raise">
      {pct === undefined ? (
        <div
          className="sweep h-full w-1/2 rounded-full"
          style={{ background: 'linear-gradient(90deg, #c8ff00, #00e5ff, #b26bff)' }}
        />
      ) : (
        <div
          className="h-full rounded-full transition-[width] duration-300 ease-out"
          style={{
            width: `${pct}%`,
            background: 'linear-gradient(90deg, #c8ff00, #00e5ff, #b26bff)',
          }}
        />
      )}
    </div>
  );
}
