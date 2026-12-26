import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock,
  Globe,
  HardDrive,
  HelpCircle,
  Lock
} from 'lucide-react';
import type { CompletionStatus, DisplayAvailability, Visibility } from '@shared/types';

export function AvailabilityBadge({ status }: { status: DisplayAvailability }) {
  if (status === 'available_offline') {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
        style={{ backgroundColor: 'var(--success-soft)', color: 'var(--success)' }}
      >
        <HardDrive className="h-3 w-3" aria-hidden="true" />
        Available offline
      </span>
    );
  }
  if (status === 'online_only') {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
        style={{ backgroundColor: 'var(--online-soft)', color: 'var(--online)' }}
      >
        <Globe className="h-3 w-3" aria-hidden="true" />
        Online only
      </span>
    );
  }
  if (status === 'missing_file') {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
        style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
      >
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        Missing file
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
      style={{ backgroundColor: 'var(--bg-surface-2)', color: 'var(--text-muted)' }}
    >
      <HelpCircle className="h-3 w-3" aria-hidden="true" />
      Unknown
    </span>
  );
}

export function VisibilityBadge({ visibility }: { visibility: Visibility }) {
  if (visibility === 'members_only') {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
        style={{ backgroundColor: 'var(--members-soft)', color: 'var(--members)' }}
      >
        <Lock className="h-3 w-3" aria-hidden="true" />
        Members-only
      </span>
    );
  }
  if (visibility === 'public') {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
        style={{ backgroundColor: 'var(--bg-surface-2)', color: 'var(--text-secondary)' }}
      >
        <Globe className="h-3 w-3" aria-hidden="true" />
        Public
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
      style={{ backgroundColor: 'var(--bg-surface-2)', color: 'var(--text-muted)' }}
    >
      <HelpCircle className="h-3 w-3" aria-hidden="true" />
      Unknown
    </span>
  );
}

export function CompletionBadge({ status }: { status: CompletionStatus }) {
  if (status === 'completed') {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
        style={{ backgroundColor: 'var(--success-soft)', color: 'var(--success)' }}
      >
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
        Completed
      </span>
    );
  }
  if (status === 'in_progress') {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
        style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }}
      >
        <Clock className="h-3 w-3" aria-hidden="true" />
        In progress
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
      style={{ backgroundColor: 'var(--bg-surface-2)', color: 'var(--text-muted)' }}
    >
      <Circle className="h-3 w-3" aria-hidden="true" />
      Not started
    </span>
  );
}
