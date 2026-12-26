import React, { useState } from 'react';
import { Bookmark, Save, Trash2, X } from 'lucide-react';

export interface LeadViewFilters {
  searchTerm: string;
  selectedStatus: string;
  selectedService: string;
  selectedSource: string;
  selectedPriority: string;
  selectedSalesperson: string;
  selectedGroup: string;
  selectedWebsite: string;
  selectedIndustry: string;
  dateField: 'created' | 'followup';
  dateFrom: string;
  dateTo: string;
}

export interface SavedLeadView {
  id: string;
  name: string;
  filters: LeadViewFilters;
}

interface SavedViewsBarProps {
  storageKey: string;
  current: LeadViewFilters;
  onApply: (filters: LeadViewFilters) => void;
}

/**
 * Per-user saved filter "views" (segments) persisted in localStorage.
 * One-click apply, save the current filter combination, or delete a view.
 */
export const SavedViewsBar: React.FC<SavedViewsBarProps> = ({ storageKey, current, onApply }) => {
  const [views, setViews] = useState<SavedLeadView[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch {
      /* ignore */
    }
    return [];
  });

  const [saving, setSaving] = useState(false);
  const [viewName, setViewName] = useState('');

  const persist = (next: SavedLeadView[]) => {
    setViews(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  const saveView = () => {
    const name = viewName.trim();
    if (!name) return;
    const view: SavedLeadView = { id: `view-${Date.now()}`, name, filters: { ...current } };
    persist([view, ...views]);
    setViewName('');
    setSaving(false);
  };

  const isDefault = !current.searchTerm && current.selectedStatus === 'all' && current.selectedService === 'all' &&
    current.selectedSource === 'all' && current.selectedPriority === 'all' && current.selectedSalesperson === 'all' &&
    current.selectedGroup === 'all' && (current.selectedWebsite || 'all') === 'all' &&
    (current.selectedIndustry || 'all') === 'all' &&
    !current.dateFrom && !current.dateTo;

  return (
    <div className="bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
          <Bookmark className="w-3.5 h-3.5" />
          Saved Views
        </span>

        {views.map((v) => (
          <div
            key={v.id}
            className="group inline-flex items-center gap-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 pl-2 pr-1 py-1 hover:border-blue-300 dark:hover:border-blue-700 transition-colors cursor-pointer"
            onClick={() => onApply({ ...v.filters })}
            title="Apply this saved view"
          >
            {v.name}
            <button
              onClick={(e) => {
                e.stopPropagation();
                if (confirm(`Delete saved view "${v.name}"?`)) persist(views.filter((x) => x.id !== v.id));
              }}
              className="text-slate-300 hover:text-rose-500 p-0.5 rounded transition-colors cursor-pointer"
              title="Delete view"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        ))}

        {views.length === 0 && (
          <span className="text-[11px] text-slate-400 italic mr-1">
            No saved views yet — bookmark filter combinations you reuse.
          </span>
        )}

        {saving ? (
          <div className="inline-flex items-center gap-1.5">
            <input
              autoFocus
              value={viewName}
              onChange={(e) => setViewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') saveView();
                if (e.key === 'Escape') setSaving(false);
              }}
              placeholder="View name e.g. Hot doctors in Mumbai"
              className="text-[11px] rounded-lg border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-800 px-2 py-1.5 w-52 focus:ring-2 focus:ring-blue-500 dark:text-slate-100"
            />
            <button
              onClick={saveView}
              disabled={!viewName.trim()}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-40 transition-colors cursor-pointer"
            >
              Save
            </button>
            <button
              onClick={() => setSaving(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            onClick={() => setSaving(true)}
            disabled={isDefault}
            title={isDefault ? 'Set some filters first, then save this view' : 'Save the current filter combination'}
            className="inline-flex items-center gap-1 rounded-lg text-[11px] font-semibold border border-dashed border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:border-blue-400 px-2 py-1 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <Save className="w-3 h-3" />
            Save current view
          </button>
        )}
      </div>
    </div>
  );
};
