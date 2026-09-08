import React from 'react';
import { groupColor } from '../utils/leadGroups';

interface LeadGroupTagProps {
  group?: string | null;
  className?: string;
  size?: 'sm' | 'xs';
}

/** Colored pill showing a lead's group/category. Renders nothing when ungrouped. */
export const LeadGroupTag: React.FC<LeadGroupTagProps> = ({ group, className = '', size = 'sm' }) => {
  const name = group?.trim();
  if (!name) return null;

  const c = groupColor(name);
  return (
    <span
      title={name}
      className={`inline-flex items-center gap-1.5 rounded-full font-semibold whitespace-nowrap ${
        size === 'xs' ? 'px-1.5 py-px text-[10px]' : 'px-2 py-0.5 text-[11px]'
      } ${className}`}
      style={{ color: c, backgroundColor: `${c}1f`, border: `1px solid ${c}40` }}
    >
      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: c }} />
      {name}
    </span>
  );
};
