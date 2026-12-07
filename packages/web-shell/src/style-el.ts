// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-01 09:04 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-99 — MỘT chỗ chèn thẻ <style> cho mọi tệp CSS của gói (trước: năm chỗ, hai kiểu).
//   Chủ duyệt 2026-12-01 ("sửa cần thêm một chỗ chèn HTML thô ⇒ ok"): con chữ của <style> bị React thoát " và ' khi render máy chủ ⇒ font-family,
//   content:'…' hỏng; chèn nguyên văn qua một hàm duy nhất, sổ nợ bảo mật còn đúng một dòng ở đây thay vì nhiều chỗ.
import { createElement, type ReactElement } from 'react';

/**
 * Thẻ `<style data-bz="name">` mang chuỗi CSS HẰNG của gói, chèn nguyên văn.
 * CHỈ truyền hằng CSS khai trong gói — không bao giờ dữ liệu người dùng, máy chủ hay app; không ghép chuỗi lúc chạy.
 */
export function styleEl(name: string, css: string): ReactElement {
  return createElement('style', { 'data-bz': name, dangerouslySetInnerHTML: { __html: css } });
}
