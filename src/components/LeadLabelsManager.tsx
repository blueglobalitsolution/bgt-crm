import React, { useMemo, useState } from 'react';
import { Tag, Plus, Loader2, Trash2, X, Palette } from 'lucide-react';
import { useLeadLabels } from '../hooks/useLeadLabels';

const PRESET_COLORS = [
  '#0a84ff', // blue
  '#30b95c', // green
  '#ffcd00', // yellow
  '#ef3340', // red
  '#a34bff', // purple
  '#ff8000', // orange
  '#ff5ca8', // pink
  '#12b3a8', // teal
  '#5ac8fa', // light blue
  '#8e8e93', // gray
];

const ColorPicker: React.FC<{
  value: string;
  usedColors: Set<string>;
  onChange: (color: string) => void;
}> = ({ value, usedColors, onChange }) => {
  const isUsed = (c: string) => usedColors.has(c.toLowerCase());
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {PRESET_COLORS.map((c) => {
        const used = isUsed(c);
        return (
          <button
            key={c}
            type="button"
            onClick={() => !used && onChange(c)}
            disabled={used}
            title={used ? `Already used by another label` : c}
            className={`w-5 h-5 rounded-full border-2 transition-all ${used ? 'opacity-30 cursor-not-allowed' : ''} ${
              value.toLowerCase() === c.toLowerCase() ? 'border-slate-900 dark:border-white' : 'border-transparent'
            }`}
            style={{ background: c }}
          />
        );
      })}
      <label
        className="flex items-center gap-1 px-1.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer hover:border-blue-400 transition-colors"
        title="Custom color"
      >
        <Palette className="w-3.5 h-3.5 text-slate-400" />
        <input
          type="color"
          value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#0a84ff'}
          onChange={(e) => onChange(e.target.value)}
          className="w-6 h-6 border-0 bg-transparent cursor-pointer p-0"
        />
      </label>
    </div>
  );
};

export const LeadLabelsManager: React.FC = () => {
  const { labels, loading, createLabel, updateLabel, deleteLabel } = useLeadLabels();
  const [name, setName] = useState('');
  const [color, setColor] = useState(PRESET_COLORS[0]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState(PRESET_COLORS[0]);
  const [error, setError] = useState<string | null>(null);

  // Colors used by OTHER labels (the label being edited may keep its own color).
  const usedColors = useMemo(
    () => new Set(labels.filter((l) => l.id !== editingId).map((l) => l.color.toLowerCase())),
    [labels, editingId]
  );

  const handleAdd = async () => {
    const n = name.trim();
    if (!n) {
      setError('Please enter a label name.');
      return;
    }
    if (usedColors.has(color.toLowerCase())) {
      setError('This color is already used by another label. Please pick a different color.');
      return;
    }
    const err = await createLabel(n, color);
    if (err) {
      setError(err);
      return;
    }
    setName('');
    setColor(PRESET_COLORS[0]);
    setError(null);
  };

  const startEdit = (id: string, lblName: string, lblColor: string) => {
    setEditingId(id);
    setEditName(lblName);
    setEditColor(lblColor);
  };

  const handleSaveEdit = async () => {
    if (!editingId) return;
    const n = editName.trim();
    if (!n) {
      setError('Please enter a label name.');
      return;
    }
    if (usedColors.has(editColor.toLowerCase())) {
      setError('This color is already used by another label. Please pick a different color.');
      return;
    }
    const err = await updateLabel(editingId, n, editColor);
    if (err) setError(err);
    else setError(null);
    setEditingId(null);
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Delete this label? It will be removed from all leads.')) return;
    await deleteLabel(id);
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-5">
      <div className="flex items-center gap-3 mb-3">
        <div className="w-9 h-9 rounded-xl bg-fuchsia-50 dark:bg-fuchsia-950/50 text-fuchsia-600 dark:text-fuchsia-400 flex items-center justify-center">
          <Tag className="w-4 h-4" />
        </div>
        <div>
          <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">Lead Labels</h3>
          <p className="text-[11px] text-slate-500">
            Colored labels you can assign to leads (each color can only be used once)
          </p>
        </div>
      </div>

      {error && (
        <p className="text-[11px] text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg px-3 py-2 mb-3">
          {error}
        </p>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-6 text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin" />
        </div>
      ) : (
        <div className="space-y-1.5 mb-4">
          {labels.length === 0 && (
            <p className="text-[11px] text-slate-400">No labels yet. Add your first one below.</p>
          )}
          {labels.map((lbl) =>
            editingId === lbl.id ? (
              <div key={lbl.id} className="flex flex-col gap-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="flex-1 min-w-0 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1.5 focus:ring-2 focus:ring-blue-500 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={handleSaveEdit}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-500"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 dark:hover:bg-slate-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <ColorPicker value={editColor} usedColors={usedColors} onChange={setEditColor} />
              </div>
            ) : (
              <div key={lbl.id} className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2">
                <span className="w-4 h-4 rounded-full shrink-0 ring-1 ring-black/10" style={{ background: lbl.color }} />
                <span className="flex-1 text-xs font-semibold text-slate-800 dark:text-slate-200">{lbl.name}</span>
                <button
                  type="button"
                  onClick={() => startEdit(lbl.id, lbl.name, lbl.color)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-slate-200/60 dark:hover:bg-slate-700"
                  title="Edit"
                >
                  ✏️
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(lbl.id)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-200/60 dark:hover:bg-slate-700"
                  title="Delete"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )
          )}
        </div>
      )}

      <div className="flex flex-col gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
            placeholder="New label name…"
            className="flex-1 min-w-36 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2.5 focus:ring-2 focus:ring-blue-500 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={handleAdd}
            className="px-3 py-2 rounded-xl text-xs font-semibold bg-fuchsia-600 hover:bg-fuchsia-500 text-white flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Label
          </button>
        </div>
        <ColorPicker value={color} usedColors={usedColors} onChange={setColor} />
      </div>
    </div>
  );
};
