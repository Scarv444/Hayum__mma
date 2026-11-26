'use client';
import { useEffect, useState } from 'react';
import { STOCK_LABEL, stockStatus } from '@/lib/catalogue';
import { fetchStock, setSizeStock, setStock, type StockRow } from '@/lib/admin';

/* One line = either a whole product, or one size of it (shown indented underneath). Same layout, same Edit button. */
type Line = { key: string; productId: string; size: string | null; title: string; sub?: string; stock: number | null; allSizesOut?: boolean };

export default function AdminStock() {
  const [rows, setRows] = useState<StockRow[] | null>(null);
  const [err, setErr] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    setRows(null); setErr('');
    fetchStock().then((r) => { if (!live) return; if ('err' in r) setErr(r.err); else setRows(r.value); });
    return () => { live = false; };
  }, [attempt]);

  function edit(l: Line) { setEditing(l.key); setValue(l.stock == null ? '' : String(l.stock)); setMsg(null); }

  async function save(l: Line) {
    if (busy) return;
    setBusy(true); setMsg(null);
    const res = l.size === null ? await setStock(l.productId, value) : await setSizeStock(l.productId, l.size, value);
    setBusy(false);
    if ('err' in res) { setMsg({ ok: false, text: res.err }); return; }
    const n = res.value;
    setRows((all) => (all ?? []).map((p) => p.id !== l.productId ? p
      : l.size === null ? { ...p, stock: n } : { ...p, sizes: p.sizes.map((s) => (s.label === l.size ? { ...s, stock: n } : s)) }));   // status updates immediately
    setEditing(null);
    setMsg({ ok: true, text: `${l.title}: stock set to ${n} (${STOCK_LABEL[stockStatus(n)]}).` });
  }

  const lines = (p: StockRow): Line[] => [
    { key: p.id, productId: p.id, size: null, title: p.name, sub: p.type_label, stock: p.stock,
      allSizesOut: p.stock !== 0 && p.sizes.length > 0 && p.sizes.every((s) => s.stock === 0) },
    ...p.sizes.map((s): Line => ({ key: p.id + '|' + s.label, productId: p.id, size: s.label, title: `${p.name} — ${s.label}`, stock: s.stock })),
  ];

  return (
    <>
      <div className="pagehead adm-head"><p className="eyebrow">Admin</p><h1 className="gold-text">Stock</h1>
        <p>Type the exact number you have. 0 = Out of Stock · 1–5 = Low Stock · 6 or more = In Stock.</p></div>
      <main><div className="wrap adm single">
        {msg && <p className={'msg ' + (msg.ok ? 'ok' : 'err')} role="status" style={{ marginBottom: 18 }}>{msg.text}</p>}
        {err && <div className="empty"><h2>Couldn’t load products</h2><p>{err}</p><button className="btn gold" onClick={() => setAttempt((n) => n + 1)}>Try again</button></div>}
        {!err && !rows && <div className="empty"><p>Loading products…</p></div>}
        {!err && rows && !rows.length && <div className="empty"><h2>No products</h2></div>}
        {!err && rows && rows.length > 0 && (
          <div className="adm-table" role="table">
            <div className="adm-row stk-row head" role="row"><span>Product / size</span><span>Stock</span><span>Status</span><span /></div>
            {rows.flatMap((p) => lines(p)).map((l) => {
              const st = stockStatus(l.stock);
              const isSize = l.size !== null;
              return (
                <div className={'adm-row stk-row' + (isSize ? ' stk-size' : '')} role="row" key={l.key}>
                  <span data-l={isSize ? 'Size' : 'Product'}>{isSize ? <>↳ {l.size}</> : <><b>{l.title}</b><small>{l.sub}</small></>}</span>
                  {editing === l.key ? (
                    <form className="stk-edit" onSubmit={(e) => { e.preventDefault(); void save(l); }} noValidate>
                      <input value={value} onChange={(e) => setValue(e.target.value)} inputMode="numeric" autoFocus aria-label={'New stock for ' + l.title} placeholder="e.g. 20" />
                      <button className="btn gold" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
                      <button className="btn line" type="button" disabled={busy} onClick={() => { setEditing(null); setMsg(null); }}>Cancel</button>
                    </form>
                  ) : <>
                    <span data-l="Stock"><b>{l.stock == null ? 'Not set' : l.stock}</b></span>
                    <span data-l="Status">{l.allSizesOut ? <em className="pill s-out" title="Every size is at 0, so customers see this product as sold out">Out of Stock · all sizes</em> : l.stock == null ? <em className="pill p-awaiting_payment">Not tracked</em> : <em className={'pill s-' + st}>{STOCK_LABEL[st]}</em>}</span>
                    <span><button className="adm-edit" onClick={() => edit(l)}>Edit Stock</button></span>
                  </>}
                </div>
              );
            })}
          </div>
        )}
        <p className="adm-mute" style={{ marginTop: 18, fontSize: 13, lineHeight: 1.7 }}>
          The product line is its total; each size line limits that size. A customer can buy only up to the smaller of the two.
          “Not set” means no limit. Stock is not reduced automatically when orders come in.
        </p>
      </div></main>
    </>
  );
}
