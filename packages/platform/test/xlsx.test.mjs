// [2026-12-03 12:20 AM Johnny Chu - Chu Hoàng Anh] KHUNG-REPORT-2 — tệp .xlsx không thư viện ngoài: đọc ngược zip bằng zlib (CRC, cỡ, tên phần),
//   ô số thật từ chuỗi thập phân (không qua Number), số > 15 chữ số có nghĩa ghi chữ (không làm tròn), ô chữ không thành công thức, ký tự điều khiển bị bỏ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc32 as zcrc } from 'node:zlib';
import { unzip } from './_unzip.mjs';

const X = await import('../dist/core/xlsx.js');

test('crc32 khớp zlib; tên cột A…Z, AA, AZ, BA, XFD', () => {
  for (const s of ['', 'a', 'Bánh mì 🍞', 'x'.repeat(10_000)]) assert.equal(X.crc32(Buffer.from(s)), zcrc(Buffer.from(s)));
  assert.deepEqual([0, 25, 26, 51, 52, 16383].map(X.colName), ['A', 'Z', 'AA', 'AZ', 'BA', 'XFD']);
});

test('excelExactNumber: ≤ 15 chữ số có nghĩa mới ghi số', () => {
  assert.deepEqual(['0.10', '-5', '999999999999.99', '1000000000000.00', '0.000000000000001', '1e5', '1.5.2', '', '9999999999999999'].map(X.excelExactNumber),
    [true, true, true, true, true, false, false, false, false]);
  assert.equal(X.excelExactNumber('4503599627370497.5'), false, '17 chữ số có nghĩa ⇒ chữ, không làm tròn');
});

test('xlsxWorkbook: đủ phần OOXML; tiêu đề in đậm + cố định; ô số thật; số dài ⇒ chữ; chữ không thành công thức; dòng tổng', () => {
  const book = X.xlsxWorkbook({ sheet: 'Bán hàng: tháng 12/2026 [thử] quá dài quá dài quá dài', columns: [{ label: 'Mặt hàng', kind: 'text' }, { label: 'Thành tiền', kind: 'number' }, { label: 'Số dòng', kind: 'number' }],
    rows: [['Bánh mì', '0.30', 2], ['=HYPERLINK("x")', '4503599627370497.5', 1], ['a\u0001b<&>', null, undefined]], footer: ['Tổng', '4503599627370497.80', 3] });
  const f = unzip(book);
  assert.deepEqual(Object.keys(f).sort(), ['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml']);
  const wb = f['xl/workbook.xml'].toString();
  const ten = /sheet name="([^"]*)"/.exec(wb)[1];
  assert.ok(ten.length <= 31 && !/[\\/?*[\]:]/.test(ten), `tên trang hợp lệ: ${ten}`);
  const s = f['xl/worksheets/sheet1.xml'].toString();
  assert.match(s, /<c r="A1" t="inlineStr" s="1"><is><t xml:space="preserve">Mặt hàng<\/t><\/is><\/c>/);
  assert.match(s, /<pane ySplit="1"/);
  // [2026-12-03 12:31 AM Johnny Chu - Chu Hoàng Anh] KHUNG-REPORT-2 — kiểu ô theo số chữ số lẻ của cột (2 + d), dòng tổng đậm (18 + d)
  assert.match(s, /<c r="B2" s="4"><v>0.30<\/v><\/c><c r="C2" s="2"><v>2<\/v><\/c>/, 'ô số thật từ chuỗi; định dạng theo chữ số lẻ của cột');
  const st = f['xl/styles.xml'].toString();
  assert.match(st, /<numFmt numFmtId="166" formatCode="#,##0.00"\/>/, 'cột tiền 2 chữ số lẻ, phân cách nghìn — không hiện 1E+12');
  assert.match(st, /<cellXfs count="34">/);
  assert.match(s, /<c r="A3" t="inlineStr"><is><t xml:space="preserve">=HYPERLINK\(&quot;x&quot;\)<\/t><\/is><\/c>/, 'chữ dạng inlineStr — không phải công thức');
  assert.ok(!/<f>/.test(s), 'không có công thức nào');
  assert.match(s, /<c r="B3" t="inlineStr"><is><t xml:space="preserve">4503599627370497.5<\/t>/, 'số > 15 chữ số ⇒ chữ, giữ nguyên');
  assert.match(s, /<c r="A4" t="inlineStr"><is><t xml:space="preserve">ab&lt;&amp;&gt;<\/t>/, 'bỏ ký tự điều khiển, thoát XML');
  assert.match(s, /<row r="4"><c r="A4"[^]*?<\/row>/);
  assert.ok(!/r="B4"|r="C4"/.test(s), 'ô rỗng không ghi');
  assert.match(s, /<row r="5"><c r="A5" t="inlineStr" s="1">.*Tổng.*<c r="C5" s="18"><v>3<\/v><\/c><\/row>/);
});
