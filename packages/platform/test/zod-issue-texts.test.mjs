// [2026-12-01 02:28 PM Johnny Chu - Chu Hoàng Anh] SEC-1 — nâng zod 4 (khuôn issue đổi): câu lỗi tiếng Việt người dùng thấy giữ nguyên —
//   thiếu trường · sai kiểu · chuỗi rỗng / quá ngắn / quá dài · mảng ít dòng · giá trị ngoài danh sách · ngày sai · đường dẫn dòng.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';

const { zodIssueTexts } = await import('../dist/core/http.js');
const texts = (schema, input) => { const r = schema.safeParse(input); assert.equal(r.success, false); return zodIssueTexts(r.error); };

test('zod 4: câu lỗi tiếng Việt giữ nguyên cho các loại lỗi thường gặp', () => {
  const S = z.object({
    ten: z.string().min(1),
    ma: z.string().min(3).max(5),
    so: z.number(),
    loai: z.enum(['a', 'b']),
    ngay: z.date(),
    dong: z.array(z.object({ sl: z.number().min(1) })).min(1),
  });
  const t = texts(S, { ten: '', ma: 'abcdefg', so: 'x', loai: 'c', ngay: new Date('khong'), dong: [{ sl: 0 }] });
  for (const want of [/: không được để trống$/, /: tối đa 5 ký tự$/, /: sai kiểu \(cần number\)$/, /: phải là một trong: a, b$/, /: ngày không hợp lệ$/, /dòng 1 › .*: không được nhỏ hơn 1$/]) {
    assert.ok(t.some((x) => want.test(x)), `thiếu câu ${want} trong ${JSON.stringify(t)}`);
  }
  assert.ok(texts(S, {}).filter((x) => /: thiếu$/.test(x)).length >= 5, 'trường không gửi ⇒ "thiếu"');
  assert.deepEqual(texts(z.object({ dong: z.array(z.number()).min(2) }), { dong: [1] }).map((x) => x.replace(/^.*: /, '')), ['phải có ít nhất 2 dòng']);
  assert.ok(t.every((x) => !/[Ii]nvalid|[Ee]xpected/.test(x)), 'không lọt câu tiếng Anh của zod');
});
