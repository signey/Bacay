// Ba Cây (3 cây) — luật chơi + máy trạng thái phòng. Không phụ thuộc DOM/Firebase: chạy được cả trong Node để test.
//
// Luật nhà mình (chế độ có cái):
//  - Bộ 36 lá A–9 (A = 1). Điểm = hàng đơn vị của tổng 3 lá, 0 tính là 10 → điểm từ 1 đến 10.
//  - Thứ hạng: Sáp (3 lá cùng số, x4) > Liêng (3 lá liên tiếp A23…789, không vòng, x3) > 10 đỏ (10 điểm, có lá Rô/Cơ, x2) > thường (x1).
//    Cùng loại: so điểm, rồi so lá "chất cao nhất" của mỗi bài (Rô > Cơ > Tép > Bích, cùng chất thì số lớn hơn).
//    36 lá không trùng nhau → luôn phân thắng thua, không có hòa.
//  - Nhà con thắng cái: cái trả cược × hệ số bài nhà con. Cái thắng: nhà con mất cược × hệ số bài cái (cả hai chiều).
//  - Kèo phụ (gạ cược) giữa hai người bất kỳ: chỉ so điểm thuần (không tính Sáp/Liêng/10 đỏ), hòa điểm thì so chất. Ăn đúng số đã gạ.
//  - Ai được 10 đỏ thì ván sau làm cái (nhiều người → bài cao hơn). Cái tự được 10 đỏ thì giữ cái.

export const APP_V = '20261210a';

// ---------- bài ----------
// id = hạng*4 + chất. hạng 0..8 = A..9; chất 0..3 = Bích, Tép, Cơ, Rô (số lớn = chất cao)
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9'];
export const SUITS = ['♠', '♣', '♥', '♦'];
export const SUIT_NAMES = ['Bích', 'Tép', 'Cơ', 'Rô'];
export const DECK_SIZE = 36;
export const rankOf = (c) => c >> 2;
export const suitOf = (c) => c & 3;
export const valueOf = (c) => rankOf(c) + 1;
export const isRed = (c) => suitOf(c) >= 2;
export const cardLabel = (c) => RANKS[rankOf(c)] + SUITS[suitOf(c)];
export const makeDeck = () => Array.from({ length: DECK_SIZE }, (_, i) => i);

export function shuffle(deck, rng) {
  const d = [...deck];
  for (let i = d.length - 1; i > 0; i--) {
    const j = rng.int ? rng.int(i + 1) : Math.floor(rng() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}
export function secureRng() {
  const c = globalThis.crypto;
  const buf = new Uint32Array(64);
  let pos = buf.length;
  const u32 = () => { if (pos >= buf.length) { c.getRandomValues(buf); pos = 0; } return buf[pos++]; };
  const rng = () => u32() / 4294967296;
  rng.int = (n) => { const lim = 4294967296 - (4294967296 % n); let x; do x = u32(); while (x >= lim); return x % n; };
  return rng;
}
export function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- chấm bài ----------
export const CATS = [
  { key: 'thuong', name: '', mult: 1 },
  { key: 'muoido', name: '10 đỏ', mult: 2 },
  { key: 'lieng', name: 'Liêng', mult: 3 },
  { key: 'sap', name: 'Sáp', mult: 4 },
];
// lá "chất cao nhất": so chất trước, cùng chất thì số lớn hơn → điểm so sánh = chất*9 + hạng
const topKey = (c) => suitOf(c) * 9 + rankOf(c);
export function evaluate(hand) {
  const cs = hand.map(Number);
  const rs = cs.map(rankOf).sort((a, b) => a - b);
  const sum = cs.reduce((s, c) => s + valueOf(c), 0);
  const points = sum % 10 || 10;
  const top = cs.reduce((b, c) => (topKey(c) > topKey(b) ? c : b), cs[0]);
  let cat = 0;
  if (rs[0] === rs[1] && rs[1] === rs[2]) cat = 3;
  else if (rs[1] === rs[0] + 1 && rs[2] === rs[1] + 1) cat = 2;
  else if (points === 10 && cs.some(isRed)) cat = 1;
  return { cat, points, top, mult: CATS[cat].mult, name: CATS[cat].name, red10: points === 10 && cs.some(isRed) };
}
// >0: a thắng. Bài đầy đủ (Sáp/Liêng/10 đỏ tính hạng)
export function compareHands(a, b) {
  const x = evaluate(a), y = evaluate(b);
  return x.cat - y.cat || x.points - y.points || topKey(x.top) - topKey(y.top);
}
// Kèo phụ: chỉ so điểm thuần, hòa điểm thì so chất
export function comparePoints(a, b) {
  const x = evaluate(a), y = evaluate(b);
  return x.points - y.points || topKey(x.top) - topKey(y.top);
}
export function handLabel(hand) {
  const e = evaluate(hand);
  return e.cat ? (e.cat === 1 ? '10 đỏ' : `${e.name} · ${e.points} điểm`) : `${e.points} điểm`;
}

export const formatMoney = (v, sign = true) => {
  const s = !sign ? '' : v < 0 ? '-' : v > 0 ? '+' : '';
  const a = Math.abs(v);
  if (a >= 1e6) return `${s}${(a / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}tr`;
  return `${s}${(a / 1000).toLocaleString('vi-VN')}k`;
};

// ---------- thông số phòng ----------
export const MAX_PLAYERS = 8;
export const SETUP_MS = 30000;   // cái chốt mức cược (quá giờ: giữ mức cũ / mặc định)
export const BET_MS = 15000;     // chuẩn bị: đặt cược + gạ kèo
export const DEAL_MS = 2400;     // hiệu ứng xào + chia (cộng vào thời gian lật cho công bằng)
export const REVEAL_MS = 10000;  // lật bài; hết giờ hạ hết cả làng
export const RESULT_MS = 7000;   // xem kết quả rồi tự sang ván mới
export const HISTORY_MAX = 60;
export const LIMIT_STEPS = [5000, 10000, 20000, 50000, 100000, 200000, 500000, 1000000];
export const DEFAULT_LIMITS = { min: 10000, max: 100000 };
// Mức cược đặt nhanh trong khoảng [min, max]
// Mức cược đặt nhanh trong khoảng [min, max]: ưu tiên số tròn (10k, 20k, 50k, 100k…), thiếu mới thêm 30k/150k/300k
const PRIMARY = [5000, 10000, 20000, 50000, 100000, 200000, 500000, 1000000, 2000000, 5000000];
const SECONDARY = [30000, 150000, 300000, 3000000];
export function betChips(min, max) {
  let mid = PRIMARY.filter((v) => v > min && v < max);
  const want = 4;
  if (mid.length > want) mid = Array.from({ length: want }, (_, i) => mid[Math.round((i * (mid.length - 1)) / (want - 1))]);
  for (const v of SECONDARY) if (mid.length < want && v > min && v < max && !mid.includes(v)) mid.push(v);
  return [...new Set([min, ...mid.sort((a, b) => a - b), max])];
}
export const SIDE_CHIPS = [10000, 20000, 50000, 100000, 200000, 500000];

export const ERRORS = {
  NOT_IN_ROOM: 'Bạn chưa vào phòng',
  ROOM_FULL: `Phòng đã đủ ${MAX_PLAYERS} người`,
  BAD_NAME: 'Tên không hợp lệ',
  NAME_TAKEN: 'Tên này đã có người dùng',
  WRONG_PHASE: 'Chưa tới lúc làm việc này',
  NOT_DEALER: 'Chỉ nhà cái mới làm được',
  BAD_LIMITS: 'Mức cược không hợp lệ',
  BAD_BET: 'Số cược nằm ngoài mức cái cho phép',
  NOT_PLAYING: 'Bạn không chơi ván này',
  DEALER_NO_BET: 'Nhà cái không đặt cược',
  BAD_SIDE: 'Kèo không hợp lệ',
  SIDE_EXISTS: 'Hai người đã có kèo với nhau rồi',
  NEED_2: 'Cần ít nhất 2 người chơi',
  UNKNOWN: 'Thao tác không hợp lệ',
};

// ================= MÁY TRẠNG THÁI PHÒNG =================
// players: [{ id, name, online, sit (ngồi ngoài) }] — theo thứ tự vào phòng = thứ tự ngồi quanh bàn
// phase: lobby → setup (cái chốt mức) → bet → reveal → result → (bet | setup | lobby)
export class Room {
  constructor(id) {
    this.id = id;
    this.mode = 'cai';
    this.players = [];
    this.ledger = {};        // id → tiền thắng/thua cả phiên
    this.ready = {};         // id → true (đồng thuận bắt đầu, ở phòng chờ)
    this.phase = 'lobby';
    this.dealer = null;
    this.limits = { ...DEFAULT_LIMITS };
    this.tenure = 0;         // số đợt làm cái (đổi cái → +1)
    this.roundNo = 0;
    this.round = null;
    this.history = [];
    this.deadline = 0;
    this.event = null;       // sự kiện gần nhất để giao diện thông báo (cướp cái, đổi cái…)
    this.version = 0;
  }
  static from(obj, id) { return Object.assign(new Room(id), obj || {}).normalize(); }
  normalize() {
    if (!Array.isArray(this.players)) this.players = [];
    if (!this.ledger || typeof this.ledger !== 'object') this.ledger = {};
    if (!this.ready || typeof this.ready !== 'object') this.ready = {};
    if (!Array.isArray(this.history)) this.history = [];
    if (!this.limits) this.limits = { ...DEFAULT_LIMITS };
    return this;
  }
  toJSON() { const o = { ...this }; return o; }
  bump(event) { this.version++; if (event) this.event = { ...event, v: this.version }; }
  err(code) { return { ok: false, code, message: ERRORS[code] || code }; }
  p(id) { return this.players.find((x) => x.id === id); }
  name(id) { const x = this.p(id); return x ? x.name : '?'; }
  // người sẽ chơi ván tới: online, không ngồi ngoài
  present() { return this.players.filter((x) => x.online && !x.sit).map((x) => x.id); }
  inRound(id) { return !!(this.round && this.round.ids.includes(id)); }

  // ---------- vào/ra phòng ----------
  join(id, name) {
    name = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 14);
    if (!id || !name) return this.err('BAD_NAME');
    const me = this.p(id);
    if (this.players.some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) {
      // cùng tên mà người kia đang offline → coi như người đó vào lại từ máy khác (giữ tiền theo tên)
      const other = this.players.find((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase());
      if (other.online || me) return this.err('NAME_TAKEN');
      this.rekey(other.id, id);
      other.online = true;
      this.bump({ kind: 'info', text: `${other.name} đã vào lại` });
      return { ok: true };
    }
    if (me) { me.name = name; this.bump(); return { ok: true }; }
    if (this.players.length >= MAX_PLAYERS) {
      // dọn chỗ của người đã offline, không còn trong ván
      const gone = this.players.find((x) => !x.online && !this.inRound(x.id) && x.id !== this.dealer);
      if (!gone) return this.err('ROOM_FULL');
      this.players = this.players.filter((x) => x !== gone);
    }
    this.players.push({ id, name, online: true, sit: false });
    if (!(id in this.ledger)) this.ledger[id] = 0;
    this.bump({ kind: 'info', text: `${name} vào phòng` });
    return { ok: true };
  }
  // chuyển dữ liệu của id cũ sang id mới (vào lại bằng máy/khác trình duyệt, cùng tên)
  rekey(oldId, newId) {
    const x = this.p(oldId); if (!x) return;
    x.id = newId;
    this.ledger[newId] = (this.ledger[newId] || 0) + (this.ledger[oldId] || 0); delete this.ledger[oldId];
    if (this.ready[oldId]) { this.ready[newId] = this.ready[oldId]; delete this.ready[oldId]; }
    if (this.dealer === oldId) this.dealer = newId;
    const r = this.round;
    if (r) {
      r.ids = r.ids.map((i) => (i === oldId ? newId : i));
      for (const k of ['bets', 'hands', 'shown']) if (r[k] && oldId in r[k]) { r[k][newId] = r[k][oldId]; delete r[k][oldId]; }
      (r.sides || []).forEach((s) => { if (s.a === oldId) s.a = newId; if (s.b === oldId) s.b = newId; });
    }
    this.history.forEach((h) => { if (h.net && oldId in h.net) { h.net[newId] = h.net[oldId]; delete h.net[oldId]; } });
  }
  leave(id) {
    const x = this.p(id); if (!x) return this.err('NOT_IN_ROOM');
    if (this.inRound(id) || this.dealer === id && this.phase !== 'lobby') { x.sit = true; this.bump(); return { ok: true, kept: true }; }
    this.players = this.players.filter((y) => y.id !== id);
    delete this.ready[id];
    this.bump({ kind: 'info', text: `${x.name} rời phòng` });
    return { ok: true };
  }
  setSit(id, on) {
    const x = this.p(id); if (!x) return this.err('NOT_IN_ROOM');
    x.sit = !!on;
    if (this.phase === 'lobby') this.ready = {};
    this.bump({ kind: 'info', text: on ? `${x.name} ngồi ngoài` : `${x.name} vào chơi` });
    return { ok: true };
  }
  setOnline(id, on) {
    const x = this.p(id); if (!x || x.online === on) return;
    x.online = on;
    if (!on && this.phase === 'lobby') delete this.ready[id];
    this.bump();
  }

  // ---------- phòng chờ: đồng thuận bắt đầu ----------
  // ready[id] = danh sách người mà id đồng ý chơi cùng; ai vào/ra thì phải xác nhận lại
  readyKey() { return this.present().slice().sort().join('|'); }
  setReady(id, on, now, rng) {
    if (this.phase !== 'lobby') return this.err('WRONG_PHASE');
    const x = this.p(id); if (!x) return this.err('NOT_IN_ROOM');
    if (x.sit) x.sit = false;
    if (on) this.ready[id] = this.readyKey(); else delete this.ready[id];
    this.bump();
    if (this.canStart()) this.startSession(now, rng);
    return { ok: true };
  }
  readyOk(id) { return this.ready[id] === this.readyKey(); }
  canStart() {
    const ids = this.present();
    return this.phase === 'lobby' && ids.length >= 2 && ids.every((i) => this.readyOk(i));
  }
  startSession(now, rng) {
    const ids = this.present();
    const r = rng || secureRng();
    this.dealer = ids[r.int ? r.int(ids.length) : Math.floor(r() * ids.length)];
    this.ready = {};
    this.beginTenure(now, 'random');
  }
  beginTenure(now, why) {
    this.tenure++;
    this.phase = 'setup';
    this.round = null;
    this.deadline = now + SETUP_MS;
    const n = this.name(this.dealer);
    this.bump({ kind: 'dealer', who: this.dealer, why, text: why === 'random' ? `Bốc ngẫu nhiên: ${n} làm cái` : why === 'red10' ? `${n} được 10 đỏ — cướp cái!` : `${n} làm cái` });
  }

  // ---------- cái chốt mức cược ----------
  setLimits(id, min, max, now) {
    if (this.phase !== 'setup') return this.err('WRONG_PHASE');
    if (id !== this.dealer) return this.err('NOT_DEALER');
    min = Number(min); max = Number(max);
    if (!(min > 0 && max >= min && max <= 100 * 1000000 && min % 1000 === 0 && max % 1000 === 0)) return this.err('BAD_LIMITS');
    this.limits = { min, max };
    this.startBetting(now);
    return { ok: true };
  }

  // ---------- chuẩn bị (15s): đặt cược + gạ kèo ----------
  startBetting(now) {
    const ids = this.present();
    if (!ids.includes(this.dealer) || ids.length < 2) return this.toLobbyOrNewDealer(now);
    this.roundNo++;
    this.phase = 'bet';
    this.deadline = now + BET_MS;
    this.round = { no: this.roundNo, ids, dealer: this.dealer, bets: {}, sides: [], hands: null, shown: null, result: null };
    this.bump({ kind: 'round', text: `Ván ${this.roundNo} — đặt cược` });
  }
  placeBet(id, amount) {
    if (this.phase !== 'bet') return this.err('WRONG_PHASE');
    if (!this.inRound(id)) return this.err('NOT_PLAYING');
    if (id === this.dealer) return this.err('DEALER_NO_BET');
    amount = Number(amount);
    if (!(amount >= this.limits.min && amount <= this.limits.max) || amount % 1000) return this.err('BAD_BET');
    this.round.bets[id] = amount;
    this.bump();
    return { ok: true };
  }
  sideKey(a, b) { return a < b ? `${a}|${b}` : `${b}|${a}`; }
  proposeSide(from, to, amount) {
    if (this.phase !== 'bet') return this.err('WRONG_PHASE');
    amount = Number(amount);
    if (from === to || !this.inRound(from) || !this.inRound(to) || !(amount > 0) || amount % 1000 || amount > 100 * 1000000) return this.err('BAD_SIDE');
    const r = this.round, k = this.sideKey(from, to);
    const ex = r.sides.find((s) => s.k === k);
    if (ex && ex.ok) return this.err('SIDE_EXISTS');
    if (ex) r.sides = r.sides.filter((s) => s !== ex); // gạ lại mức khác thay cho lời gạ cũ
    r.sides.push({ k, a: from, b: to, amt: amount, ok: false });
    this.bump({ kind: 'side', from, to, amt: amount, text: `${this.name(from)} gạ ${this.name(to)} kèo ${formatMoney(amount, false)}` });
    return { ok: true };
  }
  answerSide(id, from, accept) {
    if (this.phase !== 'bet') return this.err('WRONG_PHASE');
    const r = this.round, s = r.sides.find((x) => x.k === this.sideKey(id, from) && x.b === id && !x.ok);
    if (!s) return this.err('BAD_SIDE');
    if (accept) s.ok = true; else r.sides = r.sides.filter((x) => x !== s);
    this.bump({ kind: 'side-ans', from, to: id, ok: !!accept, text: accept ? `${this.name(id)} nhận kèo ${formatMoney(s.amt, false)} với ${this.name(from)}` : `${this.name(id)} từ chối kèo của ${this.name(from)}` });
    return { ok: true };
  }
  cancelSide(id, to) {
    if (this.phase !== 'bet') return this.err('WRONG_PHASE');
    const r = this.round, n = r.sides.length;
    r.sides = r.sides.filter((x) => !(x.k === this.sideKey(id, to) && x.a === id && !x.ok));
    if (r.sides.length !== n) this.bump();
    return { ok: true };
  }

  // ---------- chia bài + lật ----------
  deal(now, rng) {
    const r = this.round;
    r.ids.forEach((i) => { if (i !== this.dealer && !(i in r.bets)) r.bets[i] = this.limits.min; }); // chưa đặt → mức tối thiểu
    r.sides = r.sides.filter((s) => s.ok); // lời gạ chưa ai nhận thì bỏ
    const deck = shuffle(makeDeck(), rng || secureRng());
    r.hands = {}; r.shown = {};
    // chia vòng như thật: mỗi vòng một lá, bắt đầu từ người sau cái
    const order = this.dealOrder();
    order.forEach((i) => { r.hands[i] = []; r.shown[i] = [false, false, false]; });
    for (let k = 0; k < 3; k++) order.forEach((i) => r.hands[i].push(deck.pop()));
    this.phase = 'reveal';
    this.deadline = now + DEAL_MS + REVEAL_MS;
    this.bump({ kind: 'deal', text: 'Chia bài' });
  }
  dealOrder() {
    const ids = this.round.ids, d = ids.indexOf(this.dealer);
    return ids.map((_, k) => ids[(d + 1 + k) % ids.length]);
  }
  show(id, idx, now) {
    if (this.phase !== 'reveal') return this.err('WRONG_PHASE');
    if (!this.inRound(id)) return this.err('NOT_PLAYING');
    const sh = this.round.shown[id];
    const list = idx === 'all' ? [0, 1, 2] : [Number(idx)];
    let ch = false;
    for (const i of list) if (i >= 0 && i < 3 && !sh[i]) { sh[i] = true; ch = true; }
    if (!ch) return { ok: true };
    // cả làng đã hạ hết → tính tiền luôn, khỏi chờ hết giờ
    if (this.round.ids.every((i) => this.round.shown[i].every(Boolean))) this.settle(now);
    else this.bump();
    return { ok: true };
  }

  // ---------- tính tiền ----------
  settle(now) {
    const r = this.round, D = this.dealer;
    r.ids.forEach((i) => (r.shown[i] = [true, true, true]));
    const net = {}; r.ids.forEach((i) => (net[i] = 0));
    const lines = [];
    const evals = {}; r.ids.forEach((i) => (evals[i] = evaluate(r.hands[i])));
    for (const i of r.ids) {
      if (i === D) continue;
      const bet = r.bets[i] || this.limits.min;
      const c = compareHands(r.hands[i], r.hands[D]);
      const w = c > 0 ? i : D;
      const mult = evals[w].mult, amt = bet * mult;
      const delta = c > 0 ? amt : -amt;
      net[i] += delta; net[D] -= delta;
      lines.push({ kind: 'cai', p: i, bet, mult, win: c > 0, amt });
    }
    for (const s of r.sides) {
      const c = comparePoints(r.hands[s.a], r.hands[s.b]);
      const w = c > 0 ? s.a : s.b, l = c > 0 ? s.b : s.a;
      net[w] += s.amt; net[l] -= s.amt;
      lines.push({ kind: 'side', w, l, amt: s.amt });
    }
    for (const i of r.ids) this.ledger[i] = (this.ledger[i] || 0) + net[i];
    // cướp cái
    let next = D, why = null;
    if (!evals[D].red10) {
      const c = r.ids.filter((i) => i !== D && evals[i].red10).sort((a, b) => compareHands(r.hands[b], r.hands[a]));
      if (c.length) { next = c[0]; why = 'red10'; }
    }
    r.result = { net, lines, evals, nextDealer: next, why };
    this.history.unshift({ no: r.no, dealer: D, net, at: now });
    if (this.history.length > HISTORY_MAX) this.history.length = HISTORY_MAX;
    this.phase = 'result';
    this.deadline = now + RESULT_MS;
    this.bump({ kind: 'result', text: `Hạ bài ván ${r.no}` });
  }

  // ---------- sau kết quả ----------
  afterResult(now) {
    const res = this.round && this.round.result;
    const ids = this.present();
    if (res && res.nextDealer !== this.dealer && ids.includes(res.nextDealer)) {
      this.dealer = res.nextDealer;
      return this.beginTenure(now, res.why || 'next');
    }
    if (!ids.includes(this.dealer)) return this.toLobbyOrNewDealer(now);
    this.startBetting(now);
  }
  // cái nghỉ / rớt mạng giữa phiên → bốc ngẫu nhiên cái mới; không đủ 2 người → về phòng chờ
  toLobbyOrNewDealer(now, rng) {
    const ids = this.present();
    if (ids.length < 2) {
      this.phase = 'lobby'; this.round = null; this.deadline = 0; this.ready = {};
      this.bump({ kind: 'info', text: 'Không đủ người — về phòng chờ' });
      return;
    }
    const r = rng || secureRng();
    this.dealer = ids[r.int ? r.int(ids.length) : Math.floor(r() * ids.length)];
    this.beginTenure(now, 'random');
  }
  // cái chủ động trả cái (giữa hai ván) → bốc ngẫu nhiên người khác
  quitDealer(id, now, rng) {
    if (id !== this.dealer) return this.err('NOT_DEALER');
    if (this.phase !== 'setup' && this.phase !== 'result') return this.err('WRONG_PHASE');
    const ids = this.present().filter((i) => i !== id);
    if (!ids.length) return this.err('NEED_2');
    const r = rng || secureRng();
    this.dealer = ids[r.int ? r.int(ids.length) : Math.floor(r() * ids.length)];
    this.beginTenure(now, 'random');
    return { ok: true };
  }
  // về phòng chờ (ai cũng bấm được giữa hai ván): dừng phiên, giữ bảng tiền
  stop(id) {
    if (!this.p(id)) return this.err('NOT_IN_ROOM');
    if (this.phase === 'bet' || this.phase === 'reveal') return this.err('WRONG_PHASE');
    this.phase = 'lobby'; this.round = null; this.deadline = 0; this.ready = {};
    this.bump({ kind: 'info', text: `${this.name(id)} dừng chơi — về phòng chờ` });
    return { ok: true };
  }

  // ---------- đồng hồ ----------
  // Không có server: máy nào thấy tới hạn thì gọi tick; chưa tới hạn thì không đổi gì → gọi trùng vô hại.
  tick(now, rng) {
    if (!this.deadline || now < this.deadline) return false;
    switch (this.phase) {
      case 'setup': this.startBetting(now); return true; // cái chưa chốt → giữ mức cũ
      case 'bet': this.deal(now, rng); return true;
      case 'reveal': this.settle(now); return true;
      case 'result': this.afterResult(now); return true;
    }
    return false;
  }

  // ---------- góc nhìn của một người ----------
  // Bài người khác chỉ thấy lá đã hạ (tới lúc kết quả thì thấy hết).
  viewFor(id, now) {
    const r = this.round;
    let round = null;
    if (r) {
      const hands = {};
      if (r.hands) for (const i of r.ids) hands[i] = i === id || this.phase === 'result' ? r.hands[i] : r.hands[i].map((c, k) => (r.shown[i][k] ? c : null));
      round = { ...r, hands };
    }
    return {
      id: this.id, me: id, mode: this.mode, players: this.players, ledger: this.ledger, phase: this.phase,
      ready: Object.fromEntries(Object.keys(this.ready).map((k) => [k, this.readyOk(k)])),
      dealer: this.dealer, limits: this.limits, tenure: this.tenure, roundNo: this.roundNo, round, history: this.history,
      deadline: this.deadline, now, event: this.event, version: this.version, inRoom: !!this.p(id),
    };
  }
}

// Áp một thao tác lên phòng. Trả về { ok, ... }.
export function applyMsg(room, id, msg, now, rng) {
  switch (msg.type) {
    case 'join': return room.join(id, msg.name);
    case 'leave': return room.leave(id);
    case 'sit': return room.setSit(id, msg.on !== false);
    case 'ready': return room.setReady(id, msg.on !== false, now, rng);
    case 'limits': return room.setLimits(id, msg.min, msg.max, now);
    case 'bet': return room.placeBet(id, msg.amount);
    case 'side': return room.proposeSide(id, msg.to, msg.amount);
    case 'sideAns': return room.answerSide(id, msg.from, !!msg.accept);
    case 'sideCancel': return room.cancelSide(id, msg.to);
    case 'show': return room.show(id, msg.idx, now);
    case 'quitDealer': return room.quitDealer(id, now, rng);
    case 'stop': return room.stop(id);
    case 'tick': room.tick(now, rng); return { ok: true };
    default: return room.err('UNKNOWN');
  }
}
