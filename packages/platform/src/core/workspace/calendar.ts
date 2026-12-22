// @bizcity-layer P view
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-21 11:27 PM Johnny Chu - Chu Hoàng Anh] BA-C4 (ADR-0024 amendment 2), L-232 — the business day of a place: its own time zone and cut-off, supplied by the app
/**
 * The app owns the calendar (settings, history, who may change it); the core only asks which rule is in force at a moment and does the arithmetic, so desks, due times and a module's own records agree.
 * No provider = the platform's day (Vietnam, 00:00), exactly as before. A provider that cannot answer is an unknown day: said, never replaced by a guess.
 */
import { WORKSPACE_REASONS as R, type WorkspaceCalendarInfo, type WorkspacePlace } from '@bizcity/contracts';
import type { Db } from '../../db/client.js';
import { definePort, findPort } from '../ports.js';
import { guarded, workspaceError } from './guard.js';

/**
 * When the business day of a place begins: `cutoff` (`HH:MM`, 24 hours) on that date in `timeZone` (IANA name). `version` names the setting that gave it, for the record.
 * @bizcity-role CTR
 */
export interface BusinessDayRule { timeZone: string; cutoff: string; version?: string }
/**
 * The app's store calendar. `rules` answers for each place, in the same order, with the rule in force at that moment; `null` = cannot tell.
 * @bizcity-role CTR INT
 */
export interface WorkspaceCalendar { rules(places: readonly WorkspacePlace[], at: Date): Promise<readonly (BusinessDayRule | null)[]> }
/**
 * Port `workspace-calendar`: time zone and cut-off of each place. Not provided = one day for every place, Vietnam, from 00:00.
 * @bizcity-role CTR INT
 */
export const WORKSPACE_CALENDAR = definePort<WorkspaceCalendar>('workspace-calendar');

/**
 * Calendar day in Vietnam, the platform's business day.
 * @bizcity-role FND
 */
export const businessDay = (d: Date): string => new Date(d.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

const clocks = new Map<string, Intl.DateTimeFormat>();
/** Local wall clock of an instant, written as if it were UTC. Throws on an unknown zone. */
function wall(timeZone: string, t: number): number {
  let f = clocks.get(timeZone);
  if (!f) clocks.set(timeZone, f = new Intl.DateTimeFormat('en-US', { timeZone, calendar: 'gregory', numberingSystem: 'latn', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }));
  const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!);
}
const DAY_MS = 86_400_000;
const nextDay = (date: string, by = 1): string => new Date(Date.parse(date) + by * DAY_MS).toISOString().slice(0, 10);
/**
 * First moment of a business date. Where the clock jumps over the cut-off, the day starts that much later; where it is shown twice, at the first.
 * @bizcity-role FND
 */
export function businessDayStart(rule: BusinessDayRule, date: string): Date {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(rule.cutoff)) throw new Error(`cutoff "${rule.cutoff}" is not HH:MM`);
  const want = Date.parse(`${date}T${rule.cutoff}:00Z`);
  const [early, late] = [want - DAY_MS, want + DAY_MS].map((t) => want - (wall(rule.timeZone, t) - t)) as [number, number];
  const hit = [early, late].filter((t) => wall(rule.timeZone, t) === want);
  return new Date(hit.length ? Math.min(...hit) : early);
}
/**
 * Business date an instant belongs to: from the start of that date until the start of the next.
 * @bizcity-role FND
 */
export function businessDayOf(rule: BusinessDayRule, at: Date): string {
  const date = new Date(wall(rule.timeZone, Math.floor(at.getTime() / 1000) * 1000)).toISOString().slice(0, 10);
  return at < businessDayStart(rule, date) ? nextDay(date, -1) : date;
}

/** Rules for several places; `undefined` = no calendar connected, `null` entry = cannot tell. A rule that cannot be computed with counts as cannot tell. */
async function rulesFor(tx: Db, tenantId: string, places: readonly WorkspacePlace[], at: Date): Promise<(BusinessDayRule | null)[] | undefined> {
  const got = await guarded(tx, async () => {
    const port = findPort<WorkspaceCalendar>(WORKSPACE_CALENDAR.name, { tx, auth: undefined, tenantId, actionId: 'core.workspace.open', effect: 'read', dryRun: false });
    return port && (places.length ? await port.rules(places, at) : []);
  });
  if (got.ok && !got.value) return undefined;
  return places.map((_, i) => { const r = got.ok ? got.value![i] : null; try { return r && businessDayOf(r, at) ? r : null; } catch { return null; } });
}
/**
 * The day of a place now, and what it was computed with. When the calendar cannot answer, `date` is the platform's day and `info.state` is `unknown`: use the date only as a label.
 * @bizcity-role RNT
 */
export async function calendarAt(tx: Db, tenantId: string, place: WorkspacePlace, at: Date): Promise<{ date: string; info: WorkspaceCalendarInfo }> {
  const rules = await rulesFor(tx, tenantId, [place], at), r = rules?.[0];
  if (r) return { date: businessDayOf(r, at), info: { state: 'place', timeZone: r.timeZone, cutoff: r.cutoff, version: r.version ?? null } };
  return { date: businessDay(at), info: rules ? { state: 'unknown', timeZone: null, cutoff: null, version: null } : { state: 'default', timeZone: 'Asia/Ho_Chi_Minh', cutoff: '00:00', version: null } };
}
/**
 * The error for a day that cannot be told.
 * @bizcity-role GRD
 */
export const calendarUnavailable = () => workspaceError('not_ready', R.CALENDAR_UNAVAILABLE, 'Chưa đọc được lịch (múi giờ, giờ cắt ngày) của nơi này — thử lại sau, hoặc chọn rõ ngày');
/**
 * Business date of an event at a place, for the module's own records (`business_date`). `at` is when it happened, not when it was received. Throws `NOT_READY` when the calendar cannot answer.
 * @bizcity-role RNT
 */
export async function placeDay(tx: Db, tenantId: string, place: WorkspacePlace, at: Date): Promise<string> {
  const got = await calendarAt(tx, tenantId, place, at);
  if (got.info.state === 'unknown') throw calendarUnavailable();
  return got.date;
}
/**
 * End of a business date at several places, for due times. `undefined` = no calendar connected; `null` = that place cannot tell now.
 * @bizcity-role RNT EVT
 */
export async function dayEnds(tx: Db, tenantId: string, places: readonly WorkspacePlace[], date: string): Promise<(string | null)[] | undefined> {
  const rules = await rulesFor(tx, tenantId, places, new Date(`${date}T12:00:00Z`));
  return rules?.map((r) => r && businessDayStart(r, nextDay(date)).toISOString());
}
