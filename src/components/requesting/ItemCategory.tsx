import { useRef, useState } from 'react';
import { OTHER } from '@/validation/request-draft.schema';
import { requesterFieldClass, requesterPrimaryClass, requesterSecondaryClass } from './RequesterUI';
import { confirmCategory, customLabel, ITEM_CATEGORIES, type PurchaseItemState } from './request-items';

export function ItemCategory({ item, update }: {
  item: PurchaseItemState;
  update: (patch: Partial<PurchaseItemState>) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const select = useRef<HTMLSelectElement>(null);
  const [error, setError] = useState('');
  const editing = item.editingCategory !== undefined;
  const custom = item.category === OTHER;
  const close = (patch: Partial<PurchaseItemState>) => {
    setError('');
    update({ editingCategory: undefined, ...patch });
    select.current?.focus();
  };
  const confirm = () => {
    const result = confirmCategory(item.editingCategory ?? '');
    if (result) close(result);
    else {
      setError('Enter a category name or choose an existing category.');
      input.current?.focus();
    }
  };

  return <div className="min-w-0">
    <label htmlFor={item.id + '-category'} className="mb-2 block text-sm font-medium text-slate-800">Category *</label>
    <select ref={select} id={item.id + '-category'} className={requesterFieldClass}
      value={editing ? OTHER : item.category} onChange={event => {
        const category = event.target.value;
        if (category === OTHER) update({ editingCategory: '' });
        else close({ category, legacyUncategorized: undefined, customCategory: undefined });
      }}>
      {ITEM_CATEGORIES.map(category => <option key={category} value={category}>
        {category === OTHER ? custom && !editing ? item.customCategory || 'Uncategorized (saved item)' : customLabel : category}
      </option>)}
    </select>
    {custom && !editing && <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-xs">
      <span className="min-w-0 break-words [overflow-wrap:anywhere]">{item.customCategory || 'No category was saved.'}</span>
      <button type="button" className="min-h-10 font-semibold text-emerald-800 underline"
        onClick={() => update({ editingCategory: item.customCategory ?? '' })}>Edit category</button>
    </div>}
    {editing && <div className="mt-3">
      <label htmlFor={item.id + '-custom'} className="mb-1 block text-sm font-medium">Custom category *</label>
      <input id={item.id + '-custom'} ref={input} className={requesterFieldClass} maxLength={100}
        placeholder="Laboratory Equipment" value={item.editingCategory}
        aria-invalid={!!error} aria-describedby={error ? item.id + '-category-error' : undefined}
        onChange={e => { setError(''); update({ editingCategory: e.target.value }); }}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Enter') { e.preventDefault(); confirm(); }
          if (e.key === 'Escape') { e.preventDefault(); close({}); }
        }} />
      {error && <p role="alert" id={item.id + '-category-error'} className="text-sm text-rose-700">{error}</p>}
      <div className="mt-2 flex flex-wrap justify-end gap-2">
        <button type="button" className={requesterSecondaryClass} onClick={() => close({})}>Cancel</button>
        <button type="button" className={requesterPrimaryClass} onClick={confirm}>OK</button>
      </div>
    </div>}
  </div>;
}
