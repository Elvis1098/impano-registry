import { Download } from 'lucide-react';
import { useState } from 'react';
import { host } from '../lib/api';
import { copy } from '../lib/share';
import { type Col, toCsv } from './console';
import { Button, Sheet, useToast } from './index';
export function Export<T>({ cols, rows, name }: { cols: Col<T>[]; rows: T[]; name: string }) {
  const [text, set] = useState<string | null>(null),
    say = useToast();
  const go = () => {
    const csv = toCsv(cols, rows);
    if (host.preview) return set(csv);
    const a = document.createElement('a'),
      u = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv' }));
    a.href = u;
    a.download = `${name}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
  };
  return (
    <>
      <Button kind="secondary" className="btn-s" disabled={!rows.length} onClick={go}>
        <Download size={17} />
        Export CSV
      </Button>
      {text !== null && (
        <Sheet
          title="Export"
          onClose={() => set(null)}
          foot={
            <Button onClick={async () => say((await copy(text)) ? 'Copied' : 'Select the text and copy it')}>
              Copy
            </Button>
          }
        >
          <div className="stack">
            <p>This preview can’t save files, so here’s the data to paste into a spreadsheet.</p>
            <textarea className="input" rows={10} readOnly value={text} />
          </div>
        </Sheet>
      )}
    </>
  );
}
