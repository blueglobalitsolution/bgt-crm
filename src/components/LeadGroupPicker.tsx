import React from 'react';
import { X, Tag } from 'lucide-react';
import { groupColor } from '../utils/leadGroups';

interface LeadGroupPickerProps {
  value: string;
  onChange: (value: string) => void;
  suggestions?: string[];
  placeholder?: string;
  className?: string;
  id?: string;
}

/**
 * Free-form lead group/category input. Shows the deterministic color dot of the
 * current value and offers previously-used group names as suggestions (datalist).
 */
export const LeadGroupPicker: React.FC<LeadGroupPickerProps> = ({
  value,
  onChange,
  suggestions = [],
  placeholder = 'e.g. Doctors, Hospitals, Hotels…',
  className = '',
  id,
}) => {
  const listId = id ? `${id}-groups` : undefined;
  const color = groupColor(value);

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <Tag className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      <input
        id={id}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        list={listId}
        className="flex-1 min-w-0 w-full text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2 focus:ring-2 focus:ring-blue-500 dark:text-slate-100"
      />
      {suggestions.length > 0 && (
        <datalist id={listId}>
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}
      {value ? (
        <>
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: color }}
            title="Group color preview"
          />
          <button
            type="button"
            onClick={() => onChange('')}
            title="Remove group"
            className="text-slate-400 hover:text-rose-500 p-0.5 rounded shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </>
      ) : null}
    </div>
  );
};
