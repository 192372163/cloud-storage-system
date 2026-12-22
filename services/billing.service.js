import { createHash, randomBytes } from 'node:crypto';
import { config } from '../config/env.js';
import AppError from '../utils/AppError.js';
import { database, documentData, COLLECTIONS } from './firestore.service.js';

export const GB = 1024 ** 3;
export const plans = Object.freeze([{ gb: 5, amount: 49 }, { gb: 7, amount: 69 }]);
const payee = '9949881730-2@ybl';
const digest = value => createHash('sha256').update(value).digest('hex');
const adminHash = '8331c5b0f970eaf5a8fd63fbbdef2464a95540497f7ffeef16fb64b7bcbf9b26';
export function isReviewer(user) {
  return user.provider === 'google.com' && user.emailVerified === true &&
    digest(user.email || '') === adminHash;
}

export function baseLimit(user) {
  return Math.max(config.storageLimitBytes, Number.isSafeInteger(user.storageLimit) ? user.storageLimit : 0);
}

export function activePlan(user, now = Date.now()) {
  const plan = user.storagePlan;
  return plan?.until > now && plans.some(p => p.gb === plan.gb) ? plan : null;
}

export function effectiveLimit(user, now = Date.now()) {
  return baseLimit(user) + (activePlan(user, now)?.gb || 0) * GB;
}

// Clamp month ends in India Standard Time, including leap years.
export function nextMonth(ms) {
  const offset = 330 * 60000;
  const d = new Date(ms + offset);
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + 2, 0);
  d.setUTCDate(Math.min(day, d.getUTCDate()));
  return d.getTime() - offset;
}

function requireBuyer(user) {
  if (!user.emailVerified || !user.email || isReviewer(user))
    throw new AppError('Use a verified customer account to purchase storage.', 403);
}

export function checkout(user, profile, gb) {
  requireBuyer(user);
  const plan = plans.find(p => p.gb === gb);
  if (!plan) throw new AppError('Choose a storage plan.', 400);
  const active = activePlan(profile);
  if (active && active.gb !== gb) throw new AppError('Wait for the active plan to expire before switching.', 409);
  const order = 'CS' + randomBytes(10).toString('hex');
  const params = new URLSearchParams({ pa: payee, pn: 'CloudSpace', tr: order, tn: order,
    am: String(plan.amount), cu: 'INR' });
  return { ...plan, order, payee, uri: 'upi://pay?' + params.toString() };
}

export async function billingStatus(user, profile, db = database()) {
  const reviewer = isReviewer(user);
  const own = await db.collection('storageOrders').doc(user.uid).get();
  const queue = reviewer ? await db.collection('storageOrders').where('status', '==', 'pending').limit(50).get() : null;
  return { plans, reviewer, verified: user.emailVerified, active: activePlan(profile),
    order: own.exists ? documentData(own) : null, queue: queue?.docs.map(documentData) || [] };
}

export async function startOrder(user, gb, db = database()) {
  requireBuyer(user);
  const ref = db.collection('storageOrders').doc(user.uid);
  return db.runTransaction(async tx => {
    const existing = (await tx.get(ref)).data();
    if (existing?.status === 'pending' || existing?.status === 'ready')
      throw new AppError('An order is already open. Refresh to continue.', 409);
    const profile = (await tx.get(db.collection(COLLECTIONS.USERS).doc(user.uid))).data();
    const order = checkout(user, profile, gb);
    tx.set(ref, { ...order, email: user.email, status: 'ready', createdAt: Date.now() });
  });
}

export async function submitOrder(user, body, db = database()) {
  requireBuyer(user);
  const ref = db.collection('storageOrders').doc(user.uid);
  return db.runTransaction(async tx => {
    const current = (await tx.get(ref)).data();
    if (!current || current.status !== "ready" || current.order !== body?.order)
      throw new AppError('Refresh to check the current order.', 409);
    if (body.cancel === true) {
      tx.delete(ref);
      return;
    }
    if (typeof body.utr !== 'string' || !/^\d{12}$/.test(body.utr))
      throw new AppError('Enter the 12-digit UPI reference from your receipt.', 400);
    tx.update(ref, { status: 'pending', utr: body.utr, submittedAt: Date.now() });
  });
}

export function requireReviewer(user) {
  if (!isReviewer(user)) throw new AppError('Payment review is restricted.', 403);
}

export async function reviewOrder(user, body, db = database()) {
  requireReviewer(user);
  const { uid, order, decision, utr, amount } = body || {};
  if (typeof uid !== 'string' || !/^[\w-]{1,128}$/.test(uid) || uid === user.uid ||
      !['approve', 'reject'].includes(decision)) throw new AppError('Invalid review.', 400);
  const ref = db.collection('storageOrders').doc(uid);
  return db.runTransaction(async tx => {
    const current = (await tx.get(ref)).data();
    if (!current || current.status !== 'pending' || current.order !== order)
      throw new AppError('This order is no longer awaiting review.', 409);
    const result = { reviewedBy: user.uid, reviewedAt: Date.now(),
      status: decision === 'approve' ? 'approved' : 'rejected' };
    if (decision === 'approve') {
      if (current.utr !== utr || current.amount !== amount ||
          !plans.some(p => p.gb === current.gb && p.amount === amount))
        throw new AppError('The received amount or UPI reference does not match.', 400);
      const payment = db.collection('creditedStoragePayments').doc(digest(utr));
      if ((await tx.get(payment)).exists) throw new AppError('This payment was already credited.', 409);
      const profile = db.collection(COLLECTIONS.USERS).doc(uid);
      const snapshot = await tx.get(profile);
      if (!snapshot.exists) throw new AppError('Customer no longer exists.', 404);
      const active = activePlan(snapshot.data());
      if (active && active.gb !== current.gb) throw new AppError('A different plan is active.', 409);
      result.until = nextMonth(active?.until || result.reviewedAt);
      tx.update(profile, { storagePlan: { gb: current.gb, until: result.until } });
      tx.create(payment, { uid, order, amount, ...result });
    }
    tx.create(db.collection('storageOrderHistory').doc(current.order), { ...current, ...result, uid });
    tx.update(ref, result);
  });
}
