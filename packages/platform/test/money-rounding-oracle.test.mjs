// [2026-12-12 03:24 PM Johnny Chu - Chu Hoàng Anh] LCL-ASSET — làm tròn tiền khớp một phép đối chiếu viết ĐỘC LẬP với phần hiện thực (Open Library, tuyên bố formatting.oracle.rounding).
//   Đối chiếu tính bằng BigInt trên chuỗi thập phân, không dùng số thực: |x| làm tròn nửa xa số 0 về bội của `unit` (R-MONEY-2).
//   Số sinh bằng bộ giả ngẫu nhiên có hạt cố định ⇒ chạy lại ra đúng các ca đó; ca nửa đơn vị (…,5) được sinh riêng vì là chỗ hay sai.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currencyDigits, roundCurrency, roundMoney } from '@bizcity/contracts';

/** Chuỗi thập phân "-12.345" ⇒ số nguyên theo `places` chữ số lẻ; thừa chữ số lẻ thì báo lỗi (ca sinh không bao giờ thừa). */
function scaled(text, places) {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
  assert.ok(m && (m[3] ?? '').length <= places, `ca sai khuôn: ${text}`);
  const v = BigInt(m[2] + (m[3] ?? '').padEnd(places, '0'));
  return m[1] ? -v : v;
}
/** Phép đối chiếu: nửa xa số 0, trên số nguyên. */
function halfAway(value, step) {
  const a = value < 0n ? -value : value;
  const r = ((a * 2n + step) / (step * 2n)) * step;
  return value < 0n ? -r : r;
}
const PLACES = 6;
const asScaled = (n) => { const t = n.toFixed(PLACES); return scaled(t, PLACES); };

let seed = 20261212;
const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
/** Số tiền tới 10 chữ số nguyên, `dp` chữ số lẻ, có dấu. */
function amount(dp) {
  const whole = String(rnd(10 ** (1 + rnd(9))));
  const frac = dp ? `.${String(rnd(10 ** dp)).padStart(dp, '0')}` : '';
  return `${rnd(4) === 0 ? '-' : ''}${whole}${frac}`;
}

test('roundCurrency khớp đối chiếu thập phân cho VND, USD, KWD (gồm mọi ca nửa đơn vị)', () => {
  const bad = [];
  for (const code of ['VND', 'USD', 'KWD']) {
    const digits = currencyDigits(code);
    const step = 10n ** BigInt(PLACES - digits);
    const cases = [];
    for (let i = 0; i < 4000; i++) cases.push(amount(rnd(digits + 3)));
    for (let i = 0; i < 4000; i++) cases.push(`${amount(digits)}${digits ? '' : '.'}5`); // đúng nửa đơn vị
    for (const text of ['0', '0.5', '1.005', '2.675', '8.345', '-1.005', '-2.5', '1234567.8945']) if ((text.split('.')[1] ?? '').length <= PLACES) cases.push(text);
    for (const text of cases) {
      const want = halfAway(scaled(text, PLACES), step);
      const got = asScaled(roundCurrency(Number(text), code));
      if (got !== want) bad.push(`${code} ${text}: được ${got}, đúng ${want}`);
    }
  }
  assert.deepEqual(bad.slice(0, 10), [], `${bad.length} ca lệch`);
});

test('roundMoney về bội của 1, 10, 100, 500, 1000 khớp đối chiếu', () => {
  const bad = [];
  for (const unit of [1, 10, 100, 500, 1000]) {
    const step = BigInt(unit) * 10n ** BigInt(PLACES);
    const cases = [];
    for (let i = 0; i < 3000; i++) cases.push(amount(rnd(3)));
    for (let i = 0; i < 1000; i++) { const k = BigInt(rnd(1_000_000)); const half = k * BigInt(unit) * 10n + BigInt(unit) * 5n; cases.push(`${rnd(2) ? '-' : ''}${half / 10n}.${half % 10n}`); }
    for (const text of cases) {
      const want = halfAway(scaled(text, PLACES), step);
      const got = asScaled(roundMoney(Number(text), unit));
      if (got !== want) bad.push(`unit ${unit} ${text}: được ${got}, đúng ${want}`);
    }
  }
  assert.deepEqual(bad.slice(0, 10), [], `${bad.length} ca lệch`);
});
