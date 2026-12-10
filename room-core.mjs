// Đồng bộ cho Firebase gói Spark (không có Cloud Functions) — cùng cách làm với Tiến Lên:
// mỗi máy tự áp thao tác của mình bằng transaction trên node bacay/rooms/{room}; engine.mjs kiểm luật.
// Node = { state: "<JSON nén>", appV } — lưu dạng chuỗi để RTDB không làm rơi mảng rỗng / null.
// Ai đăng nhập cũng đọc được state (kể cả bài úp của người khác) — chấp nhận được khi chơi với người quen.
import { Room, applyMsg, secureRng, seededRng, ERRORS, APP_V } from './engine.mjs?v=20261210a';

export const DEFAULT_ROOM = 'bacay-nha';
export const cleanRoomId = (r) => String(r || DEFAULT_ROOM).replace(/[^a-z0-9-]/gi, '').slice(0, 40) || DEFAULT_ROOM;

// ===== Nén dữ liệu phòng (giảm ~5 lần dung lượng mỗi lần đồng bộ) =====
// state = '{"appV":"…","z":"<chuỗi nén>"}' — vẫn là JSON hợp lệ, nên máy chạy bản cũ đọc không bị lỗi,
// chỉ thấy phòng trống rồi bị chặn ghi (appV mới hơn) và tự tải lại.
// LZW kiểu lz-string: mã có độ rộng tăng dần, ký tự mới ghi dạng literal 8/16 bit, xuất ra 64 ký tự an toàn cho URL/JSON.
const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-';
function pack(input) {
  if (input == null) return '';
  const dict = new Map(), fresh = new Set();
  let w = '', enlargeIn = 2, dictSize = 3, numBits = 2;
  const out = []; let val = 0, pos = 0;
  const bit = (b) => { val = (val << 1) | b; if (++pos === 6) { out.push(ALPHA[val]); val = 0; pos = 0; } };
  const bits = (v, n) => { for (let i = 0; i < n; i++) { bit(v & 1); v >>= 1; } };
  const grow = () => { if (--enlargeIn === 0) { enlargeIn = 1 << numBits; numBits++; } };
  const emit = (s) => {
    if (fresh.has(s)) {
      const cc = s.charCodeAt(0);
      if (cc < 256) { bits(0, numBits); bits(cc, 8); } else { bits(1, numBits); bits(cc, 16); }
      grow(); fresh.delete(s);
    } else bits(dict.get(s), numBits);
    grow();
  };
  for (const c of input.split('')) {
    if (!dict.has(c)) { dict.set(c, dictSize++); fresh.add(c); }
    const wc = w + c;
    if (dict.has(wc)) w = wc;
    else { emit(w); dict.set(wc, dictSize++); w = c; }
  }
  if (w !== '') emit(w);
  bits(2, numBits);
  while (pos !== 0) bit(0);
  return out.join('');
}
function unpack(str) {
  if (!str) return '';
  const rev = new Int8Array(128).fill(-1); for (let i = 0; i < 64; i++) rev[ALPHA.charCodeAt(i)] = i;
  let idx = 0, cur = 0, left = 0;
  const bit = () => { if (left === 0) { cur = rev[str.charCodeAt(idx++)]; left = 6; } left--; return (cur >> left) & 1; };
  const bits = (n) => { let v = 0; for (let i = 0; i < n; i++) v |= bit() << i; return v; };
  const dict = ['', '', ''];
  let enlargeIn = 4, numBits = 3, w, c, entry;
  const first = bits(2);
  if (first === 2) return '';
  c = String.fromCharCode(bits(first === 0 ? 8 : 16));
  dict.push(c); w = c; const out = [c];
  for (;;) {
    if (idx > str.length) throw new Error('unpack: dữ liệu hỏng');
    let code = bits(numBits);
    if (code === 0 || code === 1) {
      dict.push(String.fromCharCode(bits(code === 0 ? 8 : 16)));
      code = dict.length - 1;
      if (--enlargeIn === 0) { enlargeIn = 1 << numBits; numBits++; }
    } else if (code === 2) return out.join('');
    if (code < dict.length) entry = dict[code];
    else if (code === dict.length) entry = w + w[0];
    else throw new Error('unpack: mã không hợp lệ');
    out.push(entry);
    dict.push(w + entry[0]);
    if (--enlargeIn === 0) { enlargeIn = 1 << numBits; numBits++; }
    w = entry;
  }
}

export function hydrate(node, room) {
  let obj = null;
  if (node && node.state) {
    obj = JSON.parse(node.state);
    if (obj && typeof obj.z === 'string') obj = JSON.parse(unpack(obj.z));
  }
  return Room.from(obj, room);
}
export const serialize = (r) => ({ state: JSON.stringify({ appV: APP_V, z: pack(JSON.stringify(r.toJSON())) }), appV: APP_V });
export const _lz = { pack, unpack };
export const isOutdated = (node) => !!(node && node.appV && String(node.appV) > APP_V);
const err = (code) => ({ ok: false, code, message: ERRORS[code] || code });

// ctx: { room, uid, msg, now, seed, online } — now theo giờ server
export function applyAction(node, { room, uid, msg, now, seed, online }) {
  if (isOutdated(node)) return { changed: false, node, result: err('OUTDATED'), outdated: true };
  const r = hydrate(node, room);
  const v0 = r.version;
  const rng = typeof seed === 'string' && seed.startsWith('test:') ? seededRng(Number(seed.slice(5))) : secureRng();
  const result = applyMsg(r, uid, msg, now, rng);
  if (msg.type === 'join' && result.ok && online === false) r.setOnline(uid, false);
  const changed = !node || r.version !== v0;
  return { changed, node: changed ? serialize(r) : node, result, v: v0 };
}

// Đồng bộ online/offline theo danh sách uid đang có presence. keepUids = vừa rớt vài giây (đang tự nối lại) → chưa tính offline.
export function applyPresenceAll(node, { room, onlineUids, keepUids = [] }) {
  if (!node || isOutdated(node)) return { changed: false, node };
  const r = hydrate(node, room);
  const v0 = r.version, on = new Set(onlineUids), keep = new Set(keepUids);
  r.players.forEach((p) => { if (p.online && !on.has(p.id) && !keep.has(p.id)) r.setOnline(p.id, false); });
  r.players.forEach((p) => { if (!p.online && on.has(p.id)) r.setOnline(p.id, true); });
  const changed = r.version !== v0;
  return { changed, node: changed ? serialize(r) : node };
}
