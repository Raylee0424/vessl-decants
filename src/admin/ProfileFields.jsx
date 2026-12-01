import { Plus, Trash2 } from 'lucide-react';
import { SEASONS } from '../../shared/constants.js';
import { Field, btnSecondary, inputCls } from './ui.jsx';

// The form holds text while typing. These convert to and from the saved shape.
export const blankProfile = () => ({ accords: [], longevity: '', sillage: '', day: '', levels: Object.fromEntries(SEASONS.map((s) => [s, ''])) });

export const profileToForm = (p) => ({
  accords: (p?.accords || []).map((a) => ({ name: a.name, strength: String(a.strength) })),
  longevity: p?.longevity || '', sillage: p?.sillage || '',
  day: p?.day == null ? '' : String(p.day),
  levels: Object.fromEntries(SEASONS.map((s) => [s, p?.seasonLevels ? String(p.seasonLevels[s]) : ''])),
});

const percent = (v, min) => (/^\d{1,3}$/.test(v.trim()) && Number(v) >= min && Number(v) <= 100 ? Number(v) : null);

export function profileFromForm(p) {
  const rows = p.accords.filter((a) => a.name.trim() || a.strength.trim());
  const accords = rows.map((a) => ({ name: a.name.trim(), strength: percent(a.strength, 1) }));
  if (accords.some((a) => !a.name || a.strength === null)) return { error: 'Each accord needs a name and a strength from 1 to 100.' };
  const day = p.day.trim() ? percent(p.day, 0) : null;
  if (p.day.trim() && day === null) return { error: 'Day must be a whole number from 0 to 100.' };
  const some = SEASONS.some((s) => p.levels[s].trim());
  const levels = Object.fromEntries(SEASONS.map((s) => [s, percent(p.levels[s], 0)]));
  if (some && SEASONS.some((s) => levels[s] === null)) return { error: 'Give every season a number from 0 to 100, or leave all four blank.' };
  return { profile: { accords, longevity: p.longevity.trim(), sillage: p.sillage.trim(), day, seasonLevels: some ? levels : null } };
}

export default function ProfileFields({ value, onChange, error }) {
  const set = (patch) => onChange({ ...value, ...patch });
  const setAccord = (i, patch) => set({ accords: value.accords.map((a, n) => (n === i ? { ...a, ...patch } : a)) });
  const text = (label, val, change, props) => (
    <Field label={label}>{(p) => <input {...p} {...props} className={inputCls} value={val} onChange={(e) => change(e.target.value)} />}</Field>
  );
  const num = { inputMode: 'numeric', maxLength: 3 };
  return (
    <section className="space-y-4" aria-labelledby="s-profile">
      <h2 id="s-profile" className="font-display text-xl">Fragrance profile</h2>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <fieldset className="space-y-3">
        <legend className="mb-2 font-medium">Main accords</legend>
        {value.accords.map((a, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,1fr)_5.5rem_2.75rem] items-end gap-3">
            {text(`Accord ${i + 1}`, a.name, (name) => setAccord(i, { name }), { maxLength: 40 })}
            {text('Strength', a.strength, (strength) => setAccord(i, { strength }), num)}
            <button type="button" className="flex h-11 items-center justify-center" aria-label={`Remove accord ${i + 1}`}
              onClick={() => set({ accords: value.accords.filter((_, n) => n !== i) })}><Trash2 size={18} aria-hidden="true" /></button>
          </div>
        ))}
        {value.accords.length < 12 && (
          <button type="button" className={btnSecondary} onClick={() => set({ accords: [...value.accords, { name: '', strength: '' }] })}>
            <Plus size={18} aria-hidden="true" />Add accord
          </button>
        )}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        {text('Longevity, such as 6 h', value.longevity, (longevity) => set({ longevity }), { maxLength: 20 })}
        {text('Sillage, such as Strong', value.sillage, (sillage) => set({ sillage }), { maxLength: 20 })}
        {text('Day, 0 to 100', value.day, (day) => set({ day }), num)}
      </div>
      <fieldset>
        <legend className="mb-2 font-medium">Season strength, 0 to 100</legend>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {SEASONS.map((s) => <div key={s}>{text(`${s} strength`, value.levels[s], (v) => set({ levels: { ...value.levels, [s]: v } }), num)}</div>)}
        </div>
      </fieldset>
    </section>
  );
}
