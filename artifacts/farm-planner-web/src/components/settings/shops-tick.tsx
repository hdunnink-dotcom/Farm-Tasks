import { useEffect, useState } from 'react';

/** Whether somebody may tick off the shopping list. */
export function ShopsTick({ name, shops, onChange }: { name: string; shops: boolean; onChange: (shops: boolean) => Promise<void> }) {
  const [on, setOn] = useState(shops);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => setOn(shops), [shops]);
  const toggle = async () => {
    setOn(!on);
    setSaving(true);
    setMessage('');
    try {
      await onChange(!on);
    } catch (cause) {
      setOn(on);
      setMessage(cause instanceof Error && cause.message ? cause.message : 'Could not save that.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="mt-1 text-sm">
      <label className="inline-flex min-h-11 items-center gap-2"><input type="checkbox" checked={on} disabled={saving} onChange={() => void toggle()} aria-label={`${name} does the shopping`} />Does the shopping</label>
      {message && <p role="alert" className="text-destructive">{message}</p>}
    </div>
  );
}
