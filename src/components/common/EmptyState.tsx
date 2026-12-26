import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div
      className="mv-card flex flex-col items-center justify-center px-6 py-14 text-center"
      style={{ borderStyle: 'dashed' }}
    >
      <div
        className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl"
        style={{ backgroundColor: 'var(--bg-surface-2)', color: 'var(--text-muted)' }}
      >
        {icon}
      </div>
      <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
        {title}
      </h3>
      <p className="mt-1 max-w-md text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
        {description}
      </p>
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}
