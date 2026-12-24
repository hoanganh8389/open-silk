# ADR-0026 — One safe boundary for rich text in `@bizcity/web-shell`, and a new dependency (DOMPurify)

<!-- [2026-12-24 10:19 AM Johnny Chu - Chu Hoàng Anh] ADR-0026 — ADR đề xuất: một ranh giới an toàn cho nội dung giàu định dạng; lý do thêm DOMPurify (R-PLAT-5) -->

**Status:** Proposed (2026-12-24). The owner approved the dependency on 2026-12-24; the ADR becomes Accepted when its PR is merged.
**Related:** R-PLAT-3 (only what has a caller) · R-PLAT-5 (no new dependency without a reason in an ADR) · R-CORE-10 (core first) · [ADR-0005](ADR-0005-web-shell-react.md) (React peer, no bundler) · `tools/kiem-bao-mat.mjs` rule SEC-3 · trust properties SI-02 (authorization) and FP-01 (failure learning).

## Context

1. Apps render and edit user-authored rich text (help cards, templates, notes, reports). Today each app turns Markdown or HTML into DOM on its own, so each app decides alone what is safe.
2. Content that crosses into a DOM sink is data from users, tenants, imports or AI. Who wrote it (even an administrator) does not make it trusted, and sanitizing only when saving does not protect data already stored.
3. SEC-3 only looks for `dangerouslySetInnerHTML` under `packages/*/src`. It does not see direct DOM writes or app code.
4. Hand-written filters (regular expressions, tag lists) are a known source of bypasses. A maintained sanitizer with a DOM is the accepted practice (OWASP XSS Prevention Cheat Sheet).

## Decision

**D1 — One boundary in the core.** `@bizcity/web-shell` exports `sanitizeRichHtml`, `escapeRichText` and `isRichTextUrlAllowed` (`safe-rich-text`). Apps call it immediately before a DOM sink, after any Markdown rendering. Apps do not keep a second sanitizer (R-CORE-4).

**D2 — Strict allow-list, fail closed.** Fixed tag and attribute lists; no `style`, `class`, `id`, event handlers, SVG, MathML, forms or embeds; links only `http(s)`, root paths, `#`, `mailto:`; images only the same plus raster `data:` images. No DOM available (server rendering, unsupported browser) means the text is escaped, never passed through. A looser policy (for example verified CSS) is a later decision with its own tests.

**D3 — Dependency: `dompurify` 3.5.2 in `@bizcity/web-shell` `dependencies`; `jsdom` 28.1.0 only in `devDependencies` for tests.** Why: D1 needs a sanitizer that handles DOM re-parsing and mutation XSS; writing one ourselves is the thing to avoid (Context 4). DOMPurify is the widely used, actively maintained library for this; it has no runtime dependency of its own that we load, and it runs in the browser the app already uses. Pinned exactly; the version is re-checked against the registry and advisories before each release. `jsdom` is test-only and the sanitizer works without it (the DOM is passed in).

**D4 — Read must not be write.** `helpActions` / `mountHelpRoutes` refuse, at build time, a write permission that ends in `:read`. This protects every app that mounts the shared help routes (SI-02: a wrong permission has no effect).

**D5 — SEC-3 covers direct sinks.** Besides `dangerouslySetInnerHTML`: writes to `.innerHTML` / `.outerHTML`, `insertAdjacentHTML`, `document.write`, `'insertHTML'`; scope `packages/*/src` and `apps/*/src`. Existing hits are recorded in the debt ledger, which may only shrink; an intentional use carries a `kiem-bao-mat: bỏ qua — <reason>` comment.

## Consequences

- One new runtime dependency in `web-shell` (DOMPurify). Apps that consume the rich-text helper need the release that contains it.
- Formatting from pasted Word/web content that relied on `style` or `class` is dropped; semantic formatting is kept. A compatible policy is agreed with the owner after checking real documents.
- Browser-level checks (real events, paste, drag) belong to the browser gate of ADR-0025; until then the DOM tests run in jsdom and count as source-level evidence only.

## Not decided here

CSP tightening, moving the access token out of `localStorage`, a server-side validation layer for stored rich text, and a dedicated `help:write` permission. Each needs its own design.
