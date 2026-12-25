import { pick } from "lodash";

/**
 * Public projections for achievement rows.
 *
 * `achievements` rows carry fields that must never reach a client:
 *   - `condition`       unlock rules, secret thresholds, eligibility user lists
 *   - `notify_message`  wording that can reveal how an achievement is earned
 *   - `notify_on_unlock` internal delivery flag
 *   - `category_id`, `created_at`, `updated_at` internal bookkeeping
 *
 * Players datamine this codebase, so anything shipped to the browser is public.
 * These projections are allowlists, not blocklists: a column added to the table
 * later stays private by default instead of silently leaking on the next deploy.
 *
 * Internal consumers (achievementNotifier needs `notify_message` /
 * `notify_on_unlock`) keep using the raw rows and must NOT go through here.
 */

// Everything the achievement browser legitimately renders.
export const PUBLIC_FIELDS = [
  "id",
  "key",
  "name",
  "icon",
  "type",
  "rarity",
  "target_value",
  "reward_stones",
  "order",
  "category_key",
  "category_name",
  "category_icon",
] as const;

// Composite/joined fields assembled by the callers on top of a base row.
const DERIVED_FIELDS = [
  "isUnlocked",
  "currentValue",
  "unlockedAt",
  "unlocked_at",
  "current_value",
  "percentage",
] as const;

// A freshly unlocked achievement only needs enough to render a toast.
export const UNLOCK_NOTICE_FIELDS = [
  "id",
  "key",
  "name",
  "icon",
  "rarity",
  "reward_stones",
  "category_key",
] as const;

type PublicField = (typeof PUBLIC_FIELDS)[number] | (typeof DERIVED_FIELDS)[number];
type NoticeField = (typeof UNLOCK_NOTICE_FIELDS)[number];

export interface PublicViewOptions {
  includeDescription?: boolean;
}

export type PublicView<T> = Pick<T, PublicField & keyof T> & { description?: unknown };
export type UnlockNotice<T> = Pick<T, NoticeField & keyof T>;

/** Only the `fields` that `row` has. */
function project<T extends object, F extends string>(
  row: T,
  fields: readonly F[]
): Pick<T, F & keyof T> {
  return pick(
    row,
    fields.filter((field): field is F & keyof T => field in row)
  );
}

export function toPublic<T extends object>(
  achievement: T,
  { includeDescription = false }: PublicViewOptions = {}
): PublicView<T> {
  return {
    ...project(achievement, [...PUBLIC_FIELDS, ...DERIVED_FIELDS]),
    ...(includeDescription ? project(achievement, ["description"]) : {}),
  };
}

export function toPublicList<T extends object>(
  rows: readonly T[] | null | undefined,
  options?: PublicViewOptions
): PublicView<T>[] {
  return rows ? rows.map(row => toPublic(row, options)) : [];
}

/**
 * Shape used when telling a client "you just unlocked this".
 * Deliberately narrower than toPublic — no description/target_value, since the
 * unlock toast does not need the criteria and they may be secret.
 */
export function toUnlockNotice<T extends object>(achievement: T): UnlockNotice<T> {
  return project(achievement, UNLOCK_NOTICE_FIELDS);
}

export function toUnlockNoticeList<T extends object>(
  rows: readonly T[] | null | undefined
): UnlockNotice<T>[] {
  return rows ? rows.map(toUnlockNotice) : [];
}
