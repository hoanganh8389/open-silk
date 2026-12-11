// @bizcity-layer U web-shell
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 08:56 PM Johnny Chu - Chu Hoàng Anh] FOOTER-1 — chủ chốt: chân trang chỉ ghi "Open Silk phiên bản x", dưới cùng bên phải, chữ nhỏ
/**
 * Chân trang chung cho mọi app dùng Open Silk. App gắn ở cuối khung:
 *
 *   import { OpenSilkFooter } from '@bizcity/web-shell/footer';
 *   <OpenSilkFooter call={call} />
 *
 * Số phiên bản đọc từ action `core.meta.about` của lõi (app mount như `core.meta.menu`) — không app nào tự ghép chuỗi.
 * Chưa tải xong hoặc lỗi ⇒ giữ chỗ trống, không báo lỗi ở chân trang (chân trang không phải nơi làm người dùng lo).
 * className tiền tố `bz-` như các thành phần khác; kiểu mặc định nằm inline để app chưa có CSS vẫn đúng: nhỏ, góc dưới phải.
 *
 * Bàn soi gắn SẴN ngay trên chân trang (chủ chốt 2026-12-08: Bàn soi là tính năng mặc định của mọi app viết trên Open Silk).
 * Máy chủ tắt Bàn soi, chưa gắn `core.inspect.*`, hoặc người dùng không có `devtools:read` ⇒ thanh không vẽ gì.
 * App muốn tự đặt thanh chỗ khác: `<OpenSilkFooter call={call} inspector={false} />`.
 */
import { useEffect, useState, type ReactElement } from 'react';
import type { Call } from './components.js';
// [2026-12-08 11:48 PM Johnny Chu - Chu Hoàng Anh] S006-I5-4 — chân trang chung mang sẵn thanh Bàn soi
import { InspectorBar } from './inspector-bar.js';
// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — chữ chân trang qua khoá `footer.version` (hàm thuần nhận `t`, thành phần dùng useT)
import { shellT, type ShellT } from './i18n-core.js';
import { useT } from './i18n.js';

/**
 * Phần đọc được trong `core.meta.about` mà chân trang dùng.
 * @bizcity-role CTR UIX
 */
export interface AboutLike { openSilk?: { version?: string } }

/**
 * Hàm thuần: "Open Silk phiên bản 0.7.0"; thiếu số ⇒ chuỗi rỗng (không hiện "phiên bản undefined").
 * @bizcity-role UIX
 */
export function openSilkLabel(about: AboutLike | null | undefined, t: ShellT = shellT): string {
  const v = about?.openSilk?.version?.trim();
  return v ? t('footer.version', { version: v }) : '';
}

const STYLE = { display: 'flex', justifyContent: 'flex-end', padding: '4px 16px', fontSize: 12, lineHeight: '16px', color: 'var(--muted-foreground, #5c6b84)' } as const;

/**
 * Page footer showing the Open Silk version read from `core.meta.about` (or `initial`), preceded by the inspector bar unless `inspector` is false.
 * @bizcity-role UIX TRS
 */
export function OpenSilkFooter({ call, initial, inspector = true }: { call: Call; initial?: AboutLike; inspector?: boolean }): ReactElement {
  const { t } = useT();
  const [about, setAbout] = useState<AboutLike | null>(initial ?? null);
  useEffect(() => {
    if (initial) return;
    let live = true;
    call('core.meta.about', {}).then((r) => { if (live) setAbout((r?.data ?? r) as AboutLike); }).catch(() => { /* giữ chỗ trống */ });
    return () => { live = false; };
  }, [call, initial]);
  const label = openSilkLabel(about, t);
  return (
    <>
    {inspector ? <InspectorBar call={call} auto /> : null}
    <footer className="bz-footer" style={STYLE}>
      <small className="bz-version" title={label || undefined}>{label || ' '}</small>
    </footer>
    </>
  );
}
