import { useEffect, useRef, useState } from 'react';
import { ScanLine } from 'lucide-react';
import { useAdmin } from './ctx.jsx';
import { btnSecondary } from './ui.jsx';

const MAX_BYTES = 8 * 1024 * 1024;

export default function CardScanner({ onDraft, imageIn }) {
  const { call } = useAdmin();
  const [state, setState] = useState({ busy: false, error: '', warnings: [], kept: [], done: false });
  const [drag, setDrag] = useState(false);
  const input = useRef(null);
  const busy = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const scan = async (file) => {
    if (busy.current) return;
    const fail = (error) => setState({ busy: false, error, warnings: [], kept: [], done: false });
    if (!file) return fail('Your browser shared only a link. Copy the card image, select this box, then paste it.');
    if (file.size > MAX_BYTES) return fail('That image is over 8 MB. Choose a smaller one.');
    busy.current = true;
    setState({ busy: true, error: '', warnings: [], kept: [], done: false });
    try {
      const { draft, warnings } = await call('/admin/scan', { method: 'POST', raw: file, type: file.type || 'application/octet-stream' });
      if (alive.current) setState({ busy: false, error: '', warnings, kept: onDraft(draft), done: true });
    } catch (err) {
      if (alive.current) fail(err.message || 'The card could not be read.');
    } finally {
      busy.current = false;
    }
  };

  return (
    <section aria-labelledby="s-scan" className="space-y-3">
      <h2 id="s-scan" className="font-display text-xl">Scan a Fragrantica card</h2>
      <div
        tabIndex={0} role="group" aria-label="Card image. Drop or paste a card here."
        onPaste={(e) => {
          const f = imageIn(e.clipboardData);
          if (!f) return;
          // Stops the form from taking the same paste as the product photo.
          e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation();
          scan(f);
        }}
        onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setDrag(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false); }}
        onDrop={(e) => { e.preventDefault(); setDrag(false); scan(imageIn(e.dataTransfer)); }}
        className={`flex flex-col items-start gap-3 rounded border border-dashed p-4 sm:flex-row sm:items-center ${drag ? 'border-leaf bg-glass' : 'border-line'}`}
      >
        <ScanLine aria-hidden="true" className="shrink-0 text-slate" />
        <p className="flex-1">{state.busy ? 'Reading the card. This takes a few seconds.' : 'Drop the card here, or select this box and paste it. It fills the form for you to check.'}</p>
        <button type="button" className={btnSecondary} disabled={state.busy} onClick={() => input.current?.click()}>Choose a card</button>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="sr-only" tabIndex={-1} aria-label="Card file"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) scan(f); }} />
      </div>
      <div role="status">
        {state.done && <p>Card read. Check the values, then save.</p>}
        {state.kept.length > 0 && <p className="text-sm text-slate">Kept what you had already typed for: {state.kept.join(', ')}.</p>}
        {state.warnings.length > 0 && <ul className="list-disc pl-5 text-sm text-danger">{state.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
      </div>
      {state.error && <p role="alert" className="text-sm text-danger">{state.error}</p>}
      <p className="text-sm text-slate">The card is read on your own server and is not saved. Add the product photo separately below.</p>
    </section>
  );
}
