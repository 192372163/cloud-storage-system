import test from 'node:test';
import assert from 'node:assert/strict';
import { GB, effectiveLimit, baseLimit, nextMonth, checkout, isReviewer, startOrder, submitOrder, reviewOrder } from '../services/billing.service.js';

const buyer = { uid:'buyer', emailVerified:true, email:'test@example.com', provider:'google.com' };
const reviewer = { ...buyer, uid:'reviewer', email:process.env.TEST_REVIEWER_EMAIL };
const ref = '123456789012';
function fixture() {
  const rows = new Map([['users/buyer',{storageLimit:GB,storageUsed:GB}]]);
  const db = {
    collection: name => ({doc: id => name + '/' + id}),
    runTransaction: async fn => {
      const next = new Map(rows);
      await fn({
        get: async key => ({exists:next.has(key), data:()=>next.get(key)}),
        set: (key,data) => next.set(key,data),
        create: (key,data) => { assert.ok(!next.has(key)); next.set(key,data); },
        update: (key,data) => next.set(key,{...next.get(key),...data}),
        delete: key => next.delete(key)
      });
      rows.clear();
      next.forEach((v,k)=>rows.set(k,v));
    }
  };
  return { db, rows, current:()=>rows.get('storageOrders/buyer'), profile:()=>rows.get('users/buyer') };
}
test('legacy and new users get 5 GB or retain larger allowances', () => {
  assert.equal(baseLimit({}), 5*GB);
  assert.equal(baseLimit({ storageLimit:GB }),5*GB);
  assert.equal(baseLimit({ storageLimit:15*GB }),15*GB);
  for (const gb of [5,7]) {
    const user = {storageLimit:GB,storagePlan:{gb,until:1000}};
    assert.equal(effectiveLimit(user,999),(5+gb)*GB);
    assert.equal(effectiveLimit(user,1000),5*GB);
  }
});
test('monthly expiry clamps to the last day in India', () => {
  for (const [year, day] of [[2024,29],[2025,28]]) {
    assert.equal(nextMonth(Date.parse(year+'-01-31T01:00:00+05:30')),Date.parse(year+'-02-'+day+'T01:00:00+05:30'));
  }
});
test('UPI orders enforce plan prices, payee, currency and order notes', () => {
  for (const [gb,price] of [[5,49],[7,69]]) {
    const order=checkout(buyer,{},gb);
    const url=new URL(order.uri);
    assert.equal(url.protocol,'upi:');
    assert.equal(url.searchParams.get('pa'),order.payee);
    assert.equal(url.searchParams.get('am'),String(price));
    assert.equal(url.searchParams.get('cu'),'INR');
    assert.equal(url.searchParams.get('tn'),order.order);
  }
  assert.throws(()=>checkout(buyer,{},8));
  assert.throws(()=>checkout({...buyer,emailVerified:false},{},5));
});
test('a receipt alone cannot increase quota or authorize a review', async () => {
  const {db,profile,current}=fixture();
  await startOrder(buyer,5,db);
  const order=current().order;
  await assert.rejects(startOrder(buyer,7,db));
  await assert.rejects(submitOrder(buyer,{order,utr:'invalid'},db));
  await submitOrder(buyer,{order,utr:ref,amount:1,gb:99},db);
  assert.equal(current().status,'pending');
  assert.equal(current().amount,49);
  assert.equal(effectiveLimit(profile()),5*GB);
  await assert.rejects(reviewOrder(buyer,{},db),/restricted/);
  assert.equal(isReviewer({...reviewer,provider:'password'}),false);
  assert.equal(isReviewer({...reviewer,emailVerified:false}),false);
});
test('verified reviewer can credit once, renew, reject and prevent UTR reuse',
  {skip:!reviewer.email},async()=>{
    const {db,profile,current}=fixture();
    const request=async utr=>{
      await startOrder(buyer,7,db);
      const order=current().order;
      await submitOrder(buyer,{order,utr},db);
      return {order,uid:buyer.uid,decision:'approve',utr,amount:69};
    };
    const first=await request(ref);
    await assert.rejects(reviewOrder(reviewer,{...first,amount:49},db),/match/);
    await reviewOrder(reviewer,first,db);
    assert.equal(effectiveLimit(profile()),12*GB);
    const until=profile().storagePlan.until;
    await assert.rejects(reviewOrder(reviewer,first,db));
    const duplicate=await request(ref);
    await assert.rejects(reviewOrder(reviewer,duplicate,db),/already credited/);
    await reviewOrder(reviewer,{...duplicate,decision:'reject'},db);
    assert.equal(current().status,'rejected');
    await reviewOrder(reviewer,await request('234567890123'),db);
    assert.equal(profile().storagePlan.until,nextMonth(until));
    assert.equal(profile().storageUsed,GB);
  });
