import { useState } from 'react';
import { isAxiosError } from 'axios';
import api from '@/lib/api';
import Dialog from '@/components/ui/Dialog';
import { readSales } from './readSales';
import s from './sales.module.scss';

type Preview = {
  confirmation: string;
  sales: {
    importRef: string;
    patientName: string;
    date: string;
    amount: number;
    pendingAmount: number;
    status: string;
    paymentMode: string;
    therapyPrice: number;
    discount: number;
    notes: string;
    items: {
      productId: number;
      name: string;
      quantity: number;
      unitPrice: number;
    }[];
  }[];
};
const money = (v: number) =>
  v.toLocaleString('en-IN', { style: 'currency', currency: 'INR' });

export default function SalesImport({ onSaved }: { onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(0);
  const [preview, setPreview] = useState<
    (Preview & { rows: string[][] }) | null
  >(null);

  async function submit(file?: File) {
    setBusy(true);
    setError('');
    try {
      if (file) {
        setPreview(null);
        const rows = await readSales(await file.arrayBuffer());
        const { data } = await api.post<Preview>('/sales/import', { rows });
        setPreview({ ...data, rows });
      } else if (preview) {
        const { data } = await api.post<{ count: number }>('/sales/import', {
          rows: preview.rows,
          confirmation: preview.confirmation,
        });
        setSaved(data.count);
        setPreview(null);
        onSaved();
      }
    } catch (e) {
      const message = isAxiosError(e)
        ? e.response?.data?.message ||
          'Could not confirm the result. Check Sales before retrying with the same references.'
        : (e as Error).message;
      setError(Array.isArray(message) ? message.join('\n') : message);
      setPreview(null);
    } finally {
      setBusy(false);
    }
  }
  const close = () => {
    setOpen(false);
    setPreview(null);
    setError('');
    setSaved(0);
  };
  return (
    <>
      <button className={s.exportBtn} onClick={() => setOpen(true)}>
        Import Excel
      </button>
      {open && (
        <Dialog
          className={s.importOverlay}
          onClose={close}
          closeDisabled={busy}
        >
          <section className={s.importPanel}>
            <h2>Import sales</h2>
            {saved ? (
              <p role="status">
                Saved {saved} {saved === 1 ? 'sale' : 'sales'}. Your current
                filters still apply.
              </p>
            ) : (
              <>
                <p>
                  <a href="/sales-template.xlsx" download>
                    Download Excel template
                  </a>{' '}
                  and fill in the Sales sheet. Use the Examples tab for
                  guidance. Include up to 200 rows per file.
                </p>
                <p>
                  Use a new Sale Ref for each bill. For extra medicines repeat
                  the reference and fill only the medicine, quantity and
                  optional price. Blank prices use current product prices.
                </p>
                <input
                  type="file"
                  aria-label="Choose Excel file"
                  accept=".xlsx"
                  disabled={busy}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void submit(file);
                  }}
                />
                {busy && (
                  <p role="status">
                    {preview ? 'Saving sales…' : 'Checking rows…'}
                  </p>
                )}
                {error && <div role="alert">{error}</div>}
                {preview && (
                  <>
                    <strong>
                      {preview.sales.length} new sales ·{' '}
                      {money(preview.sales.reduce((n, x) => n + x.amount, 0))}{' '}
                      total
                    </strong>
                    <div className={s.importRows}>
                      {preview.sales.map((x) => (
                        <article key={x.importRef}>
                          <strong>
                            {x.importRef} · {x.patientName} · {x.date}
                          </strong>
                          {x.items.map((i) => (
                            <div key={i.productId}>
                              {i.name} × {i.quantity} at {money(i.unitPrice)}
                            </div>
                          ))}
                          <div>
                            Therapy {money(x.therapyPrice)} · Discount{' '}
                            {money(x.discount)}
                          </div>
                          <div>
                            {x.paymentMode} · {x.status} · Pending{' '}
                            {money(x.pendingAmount)} ·{' '}
                            <b>Total {money(x.amount)}</b>
                          </div>
                          {x.notes && <div>{x.notes}</div>}
                        </article>
                      ))}
                    </div>
                    <small>
                      Check these sales against existing records. Duplicate
                      checks cover previously imported references only.
                    </small>
                  </>
                )}
              </>
            )}
            <div className={s.headerActions}>
              <button className={s.cancelBtn} disabled={busy} onClick={close}>
                {saved ? 'Done' : 'Cancel'}
              </button>
              {preview && (
                <button
                  className={s.addBtn}
                  disabled={busy}
                  onClick={() => void submit()}
                >
                  Confirm import
                </button>
              )}
            </div>
          </section>
        </Dialog>
      )}
    </>
  );
}
