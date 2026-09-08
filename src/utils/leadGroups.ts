export const GROUP_PALETTE = [
  '#3B82F6',
  '#10B981',
  '#F59E0B',
  '#8B5CF6',
  '#EC4899',
  '#06B6D4',
  '#F97316',
  '#84CC16',
  '#EF4444',
  '#14B8A6',
  '#6366F1',
  '#D946EF',
];

export function groupColor(group?: string | null): string {
  if (!group || !group.trim()) return '#64748B';
  let h = 0;
  for (let i = 0; i < group.length; i++) {
    h = (h * 31 + group.charCodeAt(i)) >>> 0;
  }
  return GROUP_PALETTE[h % GROUP_PALETTE.length];
}

/** Distinct, alphabetically-sorted group names currently used across the given leads. */
export function collectGroups(leads: Array<{ group?: string }>): string[] {
  const set = new Set<string>();
  leads.forEach((l) => {
    const g = l.group?.trim();
    if (g) set.add(g);
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}
