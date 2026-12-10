import assert from 'node:assert/strict';
import { evaluate, compareHands, comparePoints, Room, applyMsg, seededRng, BET_MS, DEAL_MS, REVEAL_MS, RESULT_MS, SETUP_MS, betChips } from '../engine.mjs';

// c(rank 1..9, suit 'b'|'t'|'c'|'r')
const S = { b: 0, t: 1, c: 2, r: 3 };
const c = (s) => (Number(s[0]) - 1) * 4 + S[s[1]];
const H = (...xs) => xs.map(c);
let n = 0; const t = (name, fn) => { fn(); n++; };

t('điểm: 0 tính là 10, A = 1', () => {
  assert.equal(evaluate(H('1b', '2t', '7b')).points, 10);
  assert.equal(evaluate(H('1b', '2t', '3b')).points, 6);
  assert.equal(evaluate(H('9b', '9t', '3b')).points, 1);
});
t('10 đỏ cần ít nhất một lá Rô/Cơ', () => {
  assert.equal(evaluate(H('1b', '2t', '7b')).cat, 0);
  assert.equal(evaluate(H('1b', '2t', '7c')).cat, 1);
  assert.equal(evaluate(H('5r', '2t', '3b')).cat, 1);
  assert.equal(evaluate(H('5r', '2t', '3b')).mult, 2);
});
t('liêng không vòng, sáp', () => {
  assert.equal(evaluate(H('1b', '2t', '3b')).cat, 2);
  assert.equal(evaluate(H('7b', '9t', '8b')).cat, 2);
  assert.equal(evaluate(H('8b', '9t', '1b')).cat, 0);
  assert.equal(evaluate(H('4b', '4t', '4r')).cat, 3);
  assert.equal(evaluate(H('4b', '4t', '4r')).mult, 4);
});
t('bài đặc biệt luôn thắng điểm', () => {
  assert.ok(compareHands(H('1b', '2t', '3b'), H('1r', '2r', '7r')) > 0); // liêng 6đ > 10 đỏ
  assert.ok(compareHands(H('7b', '7t', '7r'), H('7c', '8b', '9t')) > 0); // sáp > liêng
  assert.ok(compareHands(H('1r', '2b', '7b'), H('9b', '9t', '1t')) > 0); // 10 đỏ > 9 thường
});
t('hòa điểm so lá chất cao nhất: Rô > Cơ > Tép > Bích', () => {
  // cùng 5 điểm: bài A có 2♦ (Rô), bài B cao nhất là 9♥ (Cơ) → A thắng
  assert.ok(compareHands(H('2r', '1b', '2b'), H('9c', '5b', '1t')) > 0);
  // cùng chất cao nhất (Rô): số lớn hơn thắng
  assert.ok(compareHands(H('8r', '1b', '6b'), H('3r', '1t', '1c')) > 0);
});
t('kèo phụ chỉ so điểm thuần', () => {
  // liêng 123 = 6 điểm thua 8 điểm thường
  assert.ok(comparePoints(H('1b', '2t', '3b'), H('4b', '4t', '9b')) < 0);
  assert.ok(compareHands(H('1b', '2t', '3b'), H('4b', '5t', '9b')) > 0);
});
t('nút cược nhanh luôn có min và max', () => {
  const xs = betChips(10000, 200000);
  assert.equal(xs[0], 10000); assert.equal(xs.at(-1), 200000); assert.ok(xs.length <= 6);
});

// ---------- luồng phòng ----------
function room3() {
  const r = new Room('t'); let now = 1000;
  for (const [id, nm] of [['a', 'Tùng'], ['b', 'Việt'], ['c', 'VA']]) assert.ok(applyMsg(r, id, { type: 'join', name: nm }, now).ok);
  return { r, now };
}
t('cả bàn đồng thuận mới bắt đầu, bốc ngẫu nhiên cái', () => {
  const { r } = room3(); const rng = seededRng(1);
  applyMsg(r, 'a', { type: 'ready' }, 1000, rng);
  applyMsg(r, 'b', { type: 'ready' }, 1000, rng);
  assert.equal(r.phase, 'lobby');
  applyMsg(r, 'c', { type: 'ready' }, 1000, rng);
  assert.equal(r.phase, 'setup');
  assert.ok(['a', 'b', 'c'].includes(r.dealer));
});
t('người mới vào làm mất đồng thuận cũ', () => {
  const { r } = room3();
  applyMsg(r, 'a', { type: 'ready' }, 1000); applyMsg(r, 'b', { type: 'ready' }, 1000);
  applyMsg(r, 'd', { type: 'join', name: 'Duy' }, 1000);
  applyMsg(r, 'c', { type: 'ready' }, 1000);
  assert.equal(r.phase, 'lobby');
});
t('trùng tên đang online bị chặn', () => {
  const { r } = room3();
  assert.equal(applyMsg(r, 'x', { type: 'join', name: 'tùng' }, 1000).code, 'NAME_TAKEN');
});

function started(seed = 7) {
  const { r } = room3(); const rng = seededRng(seed); let now = 1000;
  for (const id of ['a', 'b', 'c']) applyMsg(r, id, { type: 'ready' }, now, rng);
  return { r, rng, now };
}
t('cái chốt mức, cược ngoài khoảng bị chặn, chưa cược → mức tối thiểu', () => {
  const { r, rng } = started(); let now = 1000;
  const D = r.dealer, others = ['a', 'b', 'c'].filter((x) => x !== D);
  assert.equal(applyMsg(r, others[0], { type: 'limits', min: 10000, max: 50000 }, now).code, 'NOT_DEALER');
  assert.ok(applyMsg(r, D, { type: 'limits', min: 20000, max: 100000 }, now).ok);
  assert.equal(r.phase, 'bet');
  assert.equal(applyMsg(r, others[0], { type: 'bet', amount: 200000 }, now).code, 'BAD_BET');
  assert.equal(applyMsg(r, D, { type: 'bet', amount: 50000 }, now).code, 'DEALER_NO_BET');
  assert.ok(applyMsg(r, others[0], { type: 'bet', amount: 50000 }, now).ok);
  now += BET_MS; applyMsg(r, D, { type: 'tick' }, now, rng);
  assert.equal(r.phase, 'reveal');
  assert.equal(r.round.bets[others[1]], 20000);
  assert.equal(Object.values(r.round.hands).flat().length, 9);
  assert.equal(new Set(Object.values(r.round.hands).flat()).size, 9);
});
t('quá giờ chốt mức thì giữ mức cũ', () => {
  const { r, rng } = started(); let now = 1000 + SETUP_MS;
  applyMsg(r, 'a', { type: 'tick' }, now, rng);
  assert.equal(r.phase, 'bet');
  assert.deepEqual(r.limits, { min: 10000, max: 100000 });
});
t('lật bài: người khác chỉ thấy lá đã hạ; hạ hết cả làng thì tính tiền ngay', () => {
  const { r, rng } = started(); let now = 1000;
  applyMsg(r, r.dealer, { type: 'limits', min: 10000, max: 100000 }, now);
  now += BET_MS; applyMsg(r, 'a', { type: 'tick' }, now, rng);
  applyMsg(r, 'a', { type: 'show', idx: 1 }, now);
  const v = r.viewFor('b', now);
  assert.deepEqual(v.round.hands.a.map((x) => x !== null), [false, true, false]);
  assert.equal(v.round.hands.b.filter((x) => x !== null).length, 3);
  for (const id of ['a', 'b', 'c']) applyMsg(r, id, { type: 'show', idx: 'all' }, now);
  assert.equal(r.phase, 'result');
});
t('tiền: hệ số theo bài người thắng, tổng bằng 0, kèo phụ so điểm', () => {
  const r = new Room('m'); const now = 0;
  ['a', 'b', 'c'].forEach((id, i) => r.join(id, 'P' + i));
  r.dealer = 'a'; r.phase = 'reveal'; r.limits = { min: 10000, max: 100000 };
  r.round = { no: 1, ids: ['a', 'b', 'c'], dealer: 'a', bets: { b: 20000, c: 50000 }, sides: [{ k: 'b|c', a: 'b', b: 'c', amt: 30000, ok: true }],
    hands: { a: H('9b', '9t', '1b'), b: H('1b', '2t', '3t'), c: H('5c', '2r', '3c') }, shown: {} };
  // a: 9 thường (9+9+1=19 → 9); b: liêng 6đ (x3) thắng cái → +60k; c: 10 điểm có đỏ = 10 đỏ (x2) thắng cái → +100k
  r.settle(now);
  const net = r.round.result.net;
  assert.equal(net.b, 60000 + -30000); // kèo phụ: b 6đ thua c 10đ
  assert.equal(net.c, 100000 + 30000);
  assert.equal(net.a, -160000);
  assert.equal(net.a + net.b + net.c, 0);
  // c được 10 đỏ, cái không → c cướp cái
  assert.equal(r.round.result.nextDealer, 'c');
});
t('cái thắng bằng sáp thì nhà con mất x4', () => {
  const r = new Room('m');
  ['a', 'b'].forEach((id, i) => r.join(id, 'P' + i));
  r.dealer = 'a'; r.phase = 'reveal'; r.limits = { min: 10000, max: 100000 };
  r.round = { no: 1, ids: ['a', 'b'], dealer: 'a', bets: { b: 20000 }, sides: [], hands: { a: H('2b', '2t', '2c'), b: H('1r', '2r', '7r') }, shown: {} };
  r.settle(0);
  assert.equal(r.round.result.net.b, -80000);
  assert.equal(r.round.result.nextDealer, 'b'); // b có 10 đỏ, cái không có → vẫn cướp cái dù thua
});
t('cái tự được 10 đỏ thì giữ cái; nhiều người 10 đỏ → bài cao hơn', () => {
  const r = new Room('m');
  ['a', 'b', 'c'].forEach((id, i) => r.join(id, 'P' + i));
  r.dealer = 'a'; r.phase = 'reveal';
  r.round = { no: 1, ids: ['a', 'b', 'c'], dealer: 'a', bets: { b: 10000, c: 10000 }, sides: [], hands: { a: H('1c', '2b', '7b'), b: H('3r', '3t', '4b'), c: H('5c', '1t', '4t') }, shown: {} };
  r.settle(0);
  assert.equal(r.round.result.nextDealer, 'a');
  r.phase = 'reveal'; r.round.hands.a = H('9b', '8t', '1b'); r.round.result = null;
  r.settle(0);
  assert.equal(r.round.result.nextDealer, 'b'); // b có 3♦ (Rô) > c có 5♥ (Cơ)
});
t('đổi cái → đợt mới (cái mới chốt mức); giữ cái → sang ván luôn', () => {
  const { r, rng } = started(3); let now = 1000;
  applyMsg(r, r.dealer, { type: 'limits', min: 10000, max: 100000 }, now);
  now += BET_MS; r.tick(now, rng); now += DEAL_MS + REVEAL_MS; r.tick(now, rng);
  assert.equal(r.phase, 'result');
  const nd = r.round.result.nextDealer, od = r.dealer;
  now += RESULT_MS; r.tick(now, rng);
  assert.equal(r.phase, nd === od ? 'bet' : 'setup');
});
t('chỉ còn 1 người → về phòng chờ, giữ bảng tiền', () => {
  const { r, rng } = started(5); let now = 1000;
  applyMsg(r, r.dealer, { type: 'limits', min: 10000, max: 100000 }, now);
  now += BET_MS; r.tick(now, rng); now += DEAL_MS + REVEAL_MS; r.tick(now, rng);
  const total = Object.values(r.ledger).reduce((a, b) => a + b, 0);
  assert.equal(total, 0);
  r.setOnline('a', false); r.setOnline('b', false);
  now += RESULT_MS; r.tick(now, rng);
  assert.equal(r.phase, 'lobby');
  assert.equal(Object.values(r.ledger).reduce((a, b) => a + b, 0), 0);
});
t('gạ kèo: chưa nhận thì bỏ lúc chia; đã nhận thì không gạ lại được', () => {
  const { r, rng } = started(9); let now = 1000;
  applyMsg(r, r.dealer, { type: 'limits', min: 10000, max: 100000 }, now);
  assert.ok(applyMsg(r, 'a', { type: 'side', to: 'b', amount: 50000 }, now).ok);
  assert.ok(applyMsg(r, 'c', { type: 'side', to: 'a', amount: 20000 }, now).ok);
  assert.equal(applyMsg(r, 'a', { type: 'sideAns', from: 'b', accept: true }, now).code, 'BAD_SIDE'); // a là người gạ, không tự nhận
  assert.ok(applyMsg(r, 'b', { type: 'sideAns', from: 'a', accept: true }, now).ok);
  assert.equal(applyMsg(r, 'b', { type: 'side', to: 'a', amount: 10000 }, now).code, 'SIDE_EXISTS');
  now += BET_MS; r.tick(now, rng);
  assert.equal(r.round.sides.length, 1);
});
t('vào lại cùng tên từ máy khác: giữ tiền', () => {
  const { r } = room3();
  r.ledger.a = 50000; r.setOnline('a', false);
  assert.ok(applyMsg(r, 'z', { type: 'join', name: 'Tùng' }, 0).ok);
  assert.equal(r.ledger.z, 50000);
  assert.ok(!('a' in r.ledger));
});
t('mô phỏng 500 ván: tổng tiền luôn bằng 0', () => {
  const { r, rng } = started(11); let now = 1000;
  applyMsg(r, r.dealer, { type: 'limits', min: 10000, max: 200000 }, now);
  for (let k = 0; k < 2000; k++) {
    if (r.phase === 'bet') for (const id of r.round.ids) if (id !== r.dealer) applyMsg(r, id, { type: 'bet', amount: 10000 * (1 + Math.floor(rng() * 20)) }, now);
    if (r.phase === 'setup') applyMsg(r, r.dealer, { type: 'limits', min: 10000, max: 200000 }, now);
    now = Math.max(now, r.deadline); r.tick(now, rng);
  }
  assert.ok(r.roundNo > 400);
  assert.equal(Object.values(r.ledger).reduce((a, b) => a + b, 0), 0);
});
console.log(`OK ${n} test`);
