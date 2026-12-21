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
    <section className={`border border-line bg-panel ${className ?? ''}`}>
      {title ? (
        <header className="flex items-center justify-between gap-3 border-b border-line px-3 py-2">
          <div className="flex min-w-0 items-baseline gap-2">
            <h2 className="label-xs text-ink-2">{title}</h2>
            {subtitle ? <span className="truncate text-xs text-ink-3">{subtitle}</span> : null}
          </div>
          {actions ? <div className="flex shrink-0 items-center gap-1.5">{actions}</div> : null}
        </header>
      ) : null}
      <div className={bodyClassName ?? 'p-3'}>{children}</div>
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
    'inline-flex items-center justify-center gap-1.5 rounded-sm border px-2.5 py-1.5 text-sm transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40';
  const variants: Record<string, string> = {
    default: 'border-line bg-raise text-ink hover:border-ink-3 hover:bg-raise-2',
    primary: 'border-accent bg-accent font-medium text-on-accent hover:border-accent-2 hover:bg-accent-2',
    ghost: 'border-transparent bg-transparent text-ink-2 hover:bg-raise hover:text-ink',
    danger: 'border-bad/50 bg-bad/10 text-bad hover:bg-bad/20',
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
    <div className="inline-flex rounded-sm border border-line bg-canvas p-0.5">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={active}
            className={`rounded-xs px-2.5 transition-colors duration-150 ${
              size === 'sm' ? 'py-0.5 text-xs' : 'py-1 text-sm'
            } ${
              active
                ? 'bg-raise-2 text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]'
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
    neutral: 'border-line bg-raise text-ink-2',
    accent: 'border-accent/40 bg-accent/10 text-accent',
    good: 'border-good/40 bg-good/10 text-good',
    bad: 'border-bad/40 bg-bad/10 text-bad',
    muted: 'border-line-soft bg-transparent text-ink-3',
  };
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 rounded-xs border px-1.5 py-0.5 font-mono text-[10px] leading-none ${tones[tone]}`}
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
    <div className="border border-bad/40 bg-bad/10 p-3">
      <div className="flex items-start gap-2">
        <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0 text-bad" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-ink">{title}</p>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-2">{message}</p>
          {remediation ? (
            <p className="mt-2 border-l-2 border-bad/40 pl-2 text-xs leading-relaxed text-ink">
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
    <div className="flex flex-col items-start gap-2 border border-dashed border-line bg-panel/40 p-4">
      <p className="text-sm text-ink-2">{title}</p>
      <p className="max-w-prose text-xs leading-relaxed text-ink-3">{body}</p>
      {action}
    </div>
  );
}

export function ProgressBar({ value }: { value: number | undefined }) {
  const pct = value === undefined ? undefined : Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className="h-1 w-full overflow-hidden rounded-xs bg-line">
      {pct === undefined ? (
        <div className="sweep h-full w-1/3 bg-accent/70" />
      ) : (
        <div
          className="h-full bg-accent transition-[width] duration-300 ease-out"
          style={{ width: `${pct}%` }}
        />
      )}
    </div>
  );
}
