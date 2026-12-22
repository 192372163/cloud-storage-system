import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { api, dataOf, getErrorMessage } from '../api/client';
import { Dialog } from './UI';
import { formatBytes } from '../utils/format';

const date = ms => new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST';

function Review({ row, busy, submit }) {
  const [utr, setUtr] = useState('');
  const [amount, setAmount] = useState('');
  return <article className="rounded-xl border border-slate-200 p-4 space-y-3">
    <p className="font-semibold break-all">{row.email} · +{row.gb} GB · ₹{row.amount}</p>
    <p>Order {row.order}<br/>UPI reference {row.utr}<br/>Submitted {date(row.submittedAt)}</p>
    <p>Check the incoming credit in PhonePe. Match the order note, date, amount and reference before approving. A screenshot alone is insufficient.</p>
    <input className="text-field" aria-label="Received UPI reference" placeholder="Reference from PhonePe" inputMode="numeric" value={utr} onChange={e => setUtr(e.target.value)} />
    <input className="text-field" aria-label="Received rupees" placeholder="Amount received in ₹" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} />
    <div className="flex flex-wrap gap-2">
      <button className="btn-primary" disabled={busy || utr !== row.utr || Number(amount) !== row.amount}
        onClick={() => submit('review', { uid: row.id, order: row.order, decision: 'approve', utr, amount: Number(amount) })}>Approve one month</button>
      <button className="btn-secondary" disabled={busy} onClick={() => {
        if (window.confirm('Reject this request? No storage will be added.')) submit('review', { uid: row.id, order: row.order, decision: 'reject' });
      }}>Reject</button>
    </div>
  </article>;
}

export default function StoragePlans({ uid, profile, refresh, close }) {
  const [busy, setBusy] = useState(false);
  const [utr, setUtr] = useState('');
  const { data, error, refetch, isFetching } = useQuery({
    queryKey: ['billing', uid], queryFn: async () => dataOf(await api.get('/billing')),
    retry: false, gcTime: 0, refetchOnMount: 'always'
  });
  const order = data?.order;
  const update = async () => { await Promise.all([refetch(), refresh()]); };
  const submit = async (action, payload) => {
    setBusy(true);
    try {
      await api.post('/billing/' + action, payload);
      setUtr('');
      if (action === 'review') toast.success('Review saved');
    } catch (cause) { toast.error(getErrorMessage(cause)); }
    finally { await update(); setBusy(false); }
  };
  const waiting = order?.status === 'pending';
  const ready = order?.status === 'ready';
  const active = data?.active;
  const base = profile.includedStorage ?? profile.storageLimit;
  return <Dialog open wide title="Storage & payments" onClose={close}
    description={formatBytes(profile.storageUsed) + ' used of ' + formatBytes(profile.storageLimit)}>
    <div className="max-h-[65vh] overflow-y-auto space-y-4 text-sm leading-6">
      <div className="flex justify-between items-center">
        <span className="font-semibold">{formatBytes(base)} included</span>
        <button className="btn-secondary" disabled={busy || isFetching} onClick={update}>{isFetching ? 'Checking…' : 'Refresh status'}</button>
      </div>
      {error ? <p role="alert">{getErrorMessage(error)}</p> : data && <>
        {active && <p className="rounded-lg bg-emerald-50 p-3 text-emerald-900">+{active.gb} GB active until {date(active.until)}</p>}
        {data.reviewer ? <>
          <p>Customer plans · {data.plans.map(p => '+' + p.gb + ' GB for ₹' + p.amount + '/month').join(' · ')}</p>
          <h3 className="font-semibold">PhonePe payment reviews ({data.queue.length})</h3>
          {!data.queue.length && <p>No payments awaiting review.</p>}
          {data.queue.map(row => <Review key={row.order} row={row} submit={submit} busy={busy}/>)}
        </> : <>
          {order?.status === 'rejected' && <p role="alert">Reference {order.utr} was rejected. If debited, contact the owner with your order number {order.order} before paying again.</p>}
          {waiting ? <div role="status" className="rounded-xl bg-amber-50 p-4 text-amber-900">
            <strong>Awaiting manual verification</strong>
            <p>₹{order.amount} · +{order.gb} GB · Reference {order.utr}</p>
            <p>Do not pay again. Refresh here after the owner confirms receipt.</p>
          </div> : ready ? <div className="space-y-3">
            <p className="font-semibold">Pay ₹{order.amount} for +{order.gb} GB for one month</p>
            <p>Open PhonePe or enter this UPI ID manually. Check the recipient and amount before paying. Include the order number in the payment note.</p>
            <div className="rounded-xl border p-3">
              <p className="font-semibold select-all">{order.payee}</p>
              <p className="select-all break-all">Order {order.order}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a className="btn-primary" href={order.uri}>Pay ₹{order.amount} via UPI</a>
              <button className="btn-secondary" onClick={async () => {
                try { await navigator.clipboard.writeText(order.payee); toast.success('UPI ID copied'); }
                catch { toast.error('Select and copy the UPI ID above.'); }
              }}>Copy UPI ID</button>
            </div>
            <label className="block">After payment, enter the 12-digit UPI reference (UTR)
              <input className="text-field mt-1" inputMode="numeric" maxLength={12} value={utr} onChange={e => setUtr(e.target.value.replace(/\D/g,''))} placeholder="12-digit reference" />
            </label>
            <p className="text-xs">Never enter a PIN or OTP here. Storage activates after manual verification.</p>
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary" disabled={busy || utr.length !== 12} onClick={() => submit('submit', {order:order.order, utr})}>Submit for verification</button>
              <button className="btn-secondary" disabled={busy} onClick={() => {
                if (window.confirm('Cancel this unpaid order? If you paid, submit the reference instead.')) submit('submit',{order:order.order,cancel:true});
              }}>Cancel unpaid order</button>
            </div>
          </div> : <>
            <p>Choose extra space for one month. Pay with PhonePe or another UPI app.</p>
            {!data.verified && <p>Verify your account email before purchasing.</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              {data.plans.map(p => <button key={p.gb} disabled={busy || !data.verified || Boolean(active && active.gb !== p.gb)}
                onClick={() => submit('start', { gb:p.gb })}
                className="rounded-xl border border-slate-200 p-4 text-left hover:border-brand-600 disabled:opacity-50">
                <strong className="block text-lg">+{p.gb} GB</strong>
                <span>{formatBytes(base + p.gb * 1024 ** 3)} total</span>
                <strong className="block text-brand-600">₹{p.amount} / month</strong>
                <span className="text-xs">{active ? active.gb === p.gb ? 'Renew this plan' : 'Available after expiry' : 'Continue to payment →'}</span>
              </button>)}
            </div>
          </>}
          <p className="text-xs leading-5 text-slate-500">Manual renewal only. No automatic debit. Your month starts on approval or at the end of your current plan for early renewals. After expiry, existing files stay available. New uploads must fit within your included space.</p>
        </>}
      </>}
    </div>
  </Dialog>;
}
