import React, { useEffect, useState } from 'react';
import { Building2, User } from 'lucide-react';
import { resolveMediaUrl } from '../../utils/media';
import { WorkspaceType } from '../../types';

interface UserAvatarProps {
  name?: string | null;
  src?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const AVATAR_SIZE_CLS: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-7 h-7 text-xs',
  md: 'w-9 h-9 text-sm',
  lg: 'w-14 h-14 text-lg',
  xl: 'w-20 h-20 text-2xl',
};

function getInitials(name?: string | null): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  name,
  src,
  size = 'sm',
  className = '',
}) => {
  const resolved = resolveMediaUrl(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [resolved]);

  const sizeCls = AVATAR_SIZE_CLS[size];

  if (resolved && !failed) {
    return (
      <img
        src={resolved}
        alt={name ? `${name} profile photo` : 'User profile photo'}
        onError={() => setFailed(true)}
        className={`${sizeCls} rounded-full object-cover border border-slate-200/80 dark:border-slate-700 shrink-0 bg-slate-100 dark:bg-slate-800 ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={name ? `${name} initials` : 'User avatar'}
      className={`${sizeCls} rounded-full bg-emerald-600 text-white font-bold flex items-center justify-center shrink-0 select-none ${className}`}
    >
      {getInitials(name)}
    </div>
  );
};

interface OrganizationLogoProps {
  name?: string | null;
  src?: string | null;
  workspaceType?: WorkspaceType;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const ORG_SIZE_CLS: Record<NonNullable<OrganizationLogoProps['size']>, { box: string; icon: string }> = {
  xs: { box: 'w-6 h-6 rounded-lg', icon: 'w-3.5 h-3.5' },
  sm: { box: 'w-7 h-7 rounded-lg', icon: 'w-3.5 h-3.5' },
  md: { box: 'w-10 h-10 rounded-xl', icon: 'w-5 h-5' },
  lg: { box: 'w-16 h-16 rounded-2xl', icon: 'w-7 h-7' },
};

export const OrganizationLogo: React.FC<OrganizationLogoProps> = ({
  name,
  src,
  workspaceType = 'company',
  size = 'sm',
  className = '',
}) => {
  const resolved = workspaceType === 'personal' ? undefined : resolveMediaUrl(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [resolved]);

  const dims = ORG_SIZE_CLS[size];

  if (resolved && !failed) {
    return (
      <div
        className={`${dims.box} bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center overflow-hidden p-0.5 shrink-0 ${className}`}
      >
        <img
          src={resolved}
          alt={name ? `${name} logo` : 'Company logo'}
          onError={() => setFailed(true)}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`${dims.box} flex items-center justify-center shrink-0 ${
        workspaceType === 'personal'
          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300'
          : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300'
      } ${className}`}
    >
      {workspaceType === 'personal' ? (
        <User className={dims.icon} />
      ) : (
        <Building2 className={dims.icon} />
      )}
    </div>
  );
};
