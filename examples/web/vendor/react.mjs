// [2026-11-30 07:54 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — nối ES module ⇒ React 18 UMD (window.React) cho trang chạy thử không bundler (ADR-0005: app tự bundle; app mẫu không có bundler)
const R = globalThis.React;
export default R;
export const { Children, Component, Fragment, StrictMode, createContext, createElement, forwardRef, isValidElement, memo,
  useCallback, useContext, useDebugValue, useDeferredValue, useEffect, useId, useImperativeHandle, useInsertionEffect, useLayoutEffect, useMemo, useReducer, useRef, useState,
  useSyncExternalStore, useTransition, startTransition, lazy, Suspense } = R; // [2026-12-09 08:17 PM Johnny Chu - Chu Hoàng Anh] phát hành beta.13 — thêm useSyncExternalStore (dock-kit, lát 6b) và các hook chuẩn còn thiếu: trang mẫu trắng vì thiếu export
