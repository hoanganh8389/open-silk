// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-19 01:39 AM Võ Hoàng] PHASE-008 VFER-018 — câu lỗi hai ngôn ngữ theo mã: đủ bản tiếng Anh cho mã lõi, errorText lùi về tiếng Việt (đóng góp)
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { ERROR_CATALOG, MCP_ERROR_CATALOG, errorText } = await import('../../contracts/dist/errors.js');

test('mọi mã lõi và mã MCP có câu tiếng Anh riêng, không trùng câu tiếng Việt', () => {
  for (const [code, spec] of [...Object.entries(ERROR_CATALOG), ...Object.entries(MCP_ERROR_CATALOG)]) {
    const en = errorText(code, 'en');
    assert.ok(en.message.trim() && en.hint.trim(), `${code}: thiếu câu tiếng Anh`);
    assert.notEqual(en.message, spec.message, `${code}: thiếu message_en (đang lùi về tiếng Việt)`);
    assert.notEqual(en.hint, spec.hint, `${code}: thiếu hint_en (đang lùi về tiếng Việt)`);
    assert.doesNotMatch(en.message + en.hint, /[ạảãàáâầấậẩẫăằắặẳẵđêềếệểễơờớợởỡưừứựửữ]/i, `${code}: bản tiếng Anh còn chữ có dấu tiếng Việt`);
  }
});

test('errorText: en / en-US lấy tiếng Anh; vi, ngôn ngữ khác, không truyền lấy tiếng Việt', () => {
  const s = ERROR_CATALOG.PERIOD_LOCKED;
  assert.deepEqual(errorText('PERIOD_LOCKED', 'en'), { message: s.message_en, hint: s.hint_en });
  assert.deepEqual(errorText('PERIOD_LOCKED', 'EN-us'), { message: s.message_en, hint: s.hint_en });
  for (const lang of ['vi', 'vi-VN', 'fr', 'eng', undefined]) assert.deepEqual(errorText('PERIOD_LOCKED', lang), { message: s.message, hint: s.hint }, String(lang));
  assert.match(errorText('MCP_CONFIRM_INVALID', 'en').message, /confirmation token/);
  assert.equal(errorText('MCP_CONFIRM_INVALID', 'vi').message, MCP_ERROR_CATALOG.MCP_CONFIRM_INVALID.message);
});

test('errorText: mã lạ ⇒ undefined (giữ câu máy chủ gửi); thiếu bản tiếng Anh ⇒ lùi về tiếng Việt', () => {
  assert.equal(errorText('KHONG_CO_MA_NAY', 'en'), undefined);
  const spec = ERROR_CATALOG.NOT_FOUND;
  const { message_en, hint_en } = spec;
  try {
    delete spec.message_en; delete spec.hint_en;
    assert.deepEqual(errorText('NOT_FOUND', 'en'), { message: spec.message, hint: spec.hint });
  } finally {
    Object.assign(spec, { message_en, hint_en });
  }
});
