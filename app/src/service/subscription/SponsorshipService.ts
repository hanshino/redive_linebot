import crypto from "node:crypto";
import moment from "moment";
import * as Sponsorship from "../../model/subscription/Sponsorship";
import type {
  SponsorshipPage,
  SponsorshipRow,
  SponsorshipType,
} from "../../model/subscription/Sponsorship";
import * as SponsorshipAudit from "../../model/subscription/SponsorshipAudit";
import * as SubscribeCard from "../../model/subscription/SubscribeCard";
import type { SubscribeCardRow } from "../../model/subscription/SubscribeCard";
import * as SubscribeCardCoupon from "../../model/subscription/SubscribeCardCoupon";
import type { SponsorshipCoupon } from "../../model/subscription/SubscribeCardCoupon";
import * as UserModel from "../../model/user/User";
import type { UserDisplay } from "../../model/user/User";
import { transaction } from "../../model/queryBuilder";
import { driverErrorCode, errorInfo } from "../../util/errorInfo";
import { DefaultLogger } from "../../util/Logger";
import * as SubscribeCardCouponService from "./SubscribeCardCouponService";

// 與 SubscribeCardCouponService 的既有 CLI 門檻對齊（見 app/bin/IssueSubscribeCard.ts）。
// V1 規格 §2.1：card_count 上限需與此對齊，不另訂數字。
export const MAX_CARD_COUNT = SubscribeCardCouponService.MAX_ISSUE_COUNT;

export const AMOUNT_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;
// 嚴格 ISO 8601、秒（或至多 3 位小數秒）精度、且必須帶時區標記（Z 或 ±HH:mm）。
// 拒絕 moment() 對 undefined/array/object 的隱性寬容解析（那會默默吃到「現在時間」）。
const RECEIVED_AT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;
const CURRENCY = "TWD";

// 與各欄位的既有 schema 長度對齊（見 20260909102822_create_sponsorship_table.js），
// 在 trust boundary 上就近拒絕超長輸入，不留給 DB 層才報錯。
const REQUEST_ID_MAX_LENGTH = 64;
const PAYMENT_METHOD_MAX_LENGTH = 50;
const EXTERNAL_REF_MAX_LENGTH = 100;

// sponsorship.request_id 的既有唯一鍵（見 20260909102822_create_sponsorship_table.js）。
const REQUEST_ID_UNIQUE = "sponsorship_request_id_unique";

/** 正規化後的建立輸入：入庫與指紋計算共用同一份值。 */
export interface NormalizedSponsorship {
  type: SponsorshipType;
  user_id: number | null;
  currency: typeof CURRENCY;
  /** 固定兩位小數的十進位字串 */
  amount: string;
  /** UTC 秒精度 ISO 字串 */
  received_at: string;
  payment_method: string | null;
  external_ref: string | null;
  note: string | null;
  card_key: string | null;
  card_count: number;
}

export interface CreateResult {
  /** false：同一 request_id 重送，回的是原本那筆 */
  created: boolean;
  sponsorship: SponsorshipRow;
  coupons: { serial_number: string }[];
}

export interface BindResult {
  /** false：本來就綁在同一位玩家 */
  bound: boolean;
  sponsorship: SponsorshipRow;
}

type Player = UserDisplay & { id: number };

/** 贊助紀錄的 API 形狀。 */
export interface SponsorshipView {
  id: number;
  requestId: string;
  type: SponsorshipType;
  userId: number | null;
  currency: string;
  amount: string;
  receivedAt: Date;
  paymentMethod: string | null;
  externalRef: string | null;
  note: string | null;
  cardKey: string | null;
  cardCount: number;
  operatorUserId: string;
  boundAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

type SponsorshipWithPlayer = SponsorshipView & { player: Player | null };

export interface CouponView {
  serialNumber: string;
  status: number;
  usedAt: Date | null;
}

export interface PlayerSummary {
  userId: number;
  player: Player | null;
  totalAmount: string;
  currency: string;
  sponsorships: (SponsorshipView & { coupons: CouponView[] })[];
}

export interface LedgerOverview {
  totalAmount: string;
  monthAmount: string;
  count: number;
  unboundCount: number;
  currency: string;
}

export interface SponsorshipList {
  items: SponsorshipWithPlayer[];
  page: number;
  perPage: number;
  total: number;
}

export type SponsorshipDetail = SponsorshipWithPlayer & {
  coupons: (CouponView & { usedBy: string | null })[];
};

function fail(code: string, extra: { fields?: string[] } = {}): Error & { code: string } {
  return Object.assign(new Error(code), { code, ...extra });
}

function isType(value: unknown): value is SponsorshipType {
  return value === "new" || value === "history";
}

/**
 * 金額字串正規化：固定兩位小數、無前導零（"0" 除外）。純字串處理，不經
 * `Number()`/`toFixed()`——decimal(12,2) 的精確金額不该過一趟浮點數。
 * 拒絕非法格式；入庫值與指紋計算共用同一份結果。
 */
export function normalizeAmount(raw: unknown): string {
  if (typeof raw !== "string" || !AMOUNT_PATTERN.test(raw)) throw fail("INVALID_AMOUNT");
  const amount = twoDecimals(raw);
  // 正數檢查：純字元比對，全零即非正數。
  if (/^0+\.0+$/.test(amount)) throw fail("INVALID_AMOUNT");
  return amount;
}

/**
 * received_at 正規化：嚴格要求非空、帶時區的 ISO 字串，轉為 UTC 秒精度 ISO 字串。
 * 明確拒絕 undefined/array/object/空字串——這些丟給 `moment()` 都會被善意解讀成
 * 「現在時間」或其他非預期值，而不是丟出驗證錯誤。
 */
function normalizeReceivedAt(raw: unknown): string {
  if (typeof raw !== "string" || !RECEIVED_AT_PATTERN.test(raw)) {
    throw fail("INVALID_RECEIVED_AT");
  }
  // parseZone 先按輸入自帶的 offset 解析，避免經過 local timezone 的中繼轉換再轉 UTC。
  const m = moment.parseZone(raw);
  if (!m.isValid()) throw fail("INVALID_RECEIVED_AT");
  return m.utc().format("YYYY-MM-DDTHH:mm:ss[Z]");
}

/**
 * 缺省 / null / 空字串一律 normalize 為 null，其餘保留原字串。
 * @param maxLength 與 schema 欄位長度對齊時傳入，超長一律拒絕（trust boundary）。
 */
function normalizeNullableString(raw: unknown, maxLength = Infinity): string | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "string" || raw.length > maxLength) throw fail("INVALID_INPUT");
  return raw;
}

function normalizeUserId(raw: unknown): number | null {
  if (raw === undefined || raw === null) return null;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) throw fail("INVALID_USER_ID");
  return value;
}

function normalizeCardCount(raw: unknown): number {
  if (raw === undefined || raw === null) return 0;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0 || value > MAX_CARD_COUNT) {
    throw fail("INVALID_CARD_COUNT");
  }
  return value;
}

const ALLOWED_FIELDS: ReadonlySet<string> = new Set([
  "type",
  "user_id",
  "currency",
  "amount",
  "received_at",
  "payment_method",
  "external_ref",
  "note",
  "card_key",
  "card_count",
]);

/**
 * 驗證並正規化建立請求的輸入。只接受規格 §2.1 列出的固定欄位，多餘欄位一律拒絕
 * （reject unknown fields，不靜默忽略）。
 * @returns 正規化後的欄位，供入庫與指紋計算共用
 */
export function normalizeCreateInput(input: unknown): NormalizedSponsorship {
  if (typeof input !== "object" || input === null) throw fail("INVALID_INPUT");
  const fields: Readonly<Record<string, unknown>> = { ...input };

  const unknown = Object.keys(fields).filter(key => !ALLOWED_FIELDS.has(key));
  if (unknown.length > 0) throw fail("UNKNOWN_FIELD", { fields: unknown });

  const type = fields["type"];
  if (!isType(type)) throw fail("INVALID_TYPE");
  if (fields["currency"] !== CURRENCY) throw fail("INVALID_CURRENCY");

  const userId = normalizeUserId(fields["user_id"]);
  if (type === "new" && userId === null) throw fail("USER_REQUIRED");

  const cardCount = normalizeCardCount(fields["card_count"]);
  const cardKey = normalizeNullableString(fields["card_key"]);

  if (type === "history" && (cardCount !== 0 || cardKey !== null)) {
    throw fail("HISTORY_CANNOT_ISSUE_CARD");
  }
  if (cardCount > 0 && cardKey === null) throw fail("CARD_KEY_REQUIRED");
  // card_count=0 必須 card_key=null——不允許「選了卡種但張數 0」這種曖昧輸入
  // 留下一半發卡意圖卻不發卡（regression：先前只擋 history，new 型漏了這條）。
  if (cardCount === 0 && cardKey !== null) throw fail("INVALID_CARD_KEY");
  if (cardKey !== null && !SubscribeCardCouponService.ALLOWED_KEYS.has(cardKey)) {
    throw fail("INVALID_CARD_KEY");
  }

  return {
    type,
    user_id: userId,
    currency: CURRENCY,
    amount: normalizeAmount(fields["amount"]),
    received_at: normalizeReceivedAt(fields["received_at"]),
    payment_method: normalizeNullableString(fields["payment_method"], PAYMENT_METHOD_MAX_LENGTH),
    external_ref: normalizeNullableString(fields["external_ref"], EXTERNAL_REF_MAX_LENGTH),
    note: normalizeNullableString(fields["note"]),
    card_key: cardKey,
    card_count: cardCount,
  };
}

/**
 * 指紋：固定順序陣列 canonical JSON.stringify 後取 SHA-256 hex。
 * 陣列元素固定 10 個，與正規化後的入庫欄位同一份值。
 * @param normalized normalizeCreateInput 的回傳值
 */
export function computeFingerprint(normalized: NormalizedSponsorship): string {
  const ordered = [
    normalized.type,
    normalized.user_id,
    normalized.currency,
    normalized.amount,
    normalized.received_at,
    normalized.payment_method,
    normalized.external_ref,
    normalized.note,
    normalized.card_key,
    normalized.card_count,
  ];
  return crypto.createHash("sha256").update(JSON.stringify(ordered)).digest("hex");
}

/**
 * 建立一筆贊助（新贊助或歷史補登）。
 *
 * 冪等：`requestId` + `Idempotency-Key` 由呼叫端保證一致（handler 層檢查），這裡只認
 * `requestId`。同一 `requestId` 重送：內容相同（fingerprint 相同）回原結果；
 * 內容不同回 409（CONFLICT）。
 *
 * 發卡型贊助在同一交易內：寫入 sponsorship → SubscribeCardCouponService.issue(trx)
 * → 寫入 sponsorship_audit(create)。任一步失敗整筆回滾。
 *
 * @param input 見 normalizeCreateInput
 * @param requestId Idempotency-Key，必須與 header 一致（由呼叫端保證）
 * @param operatorUserId 執行登記的本人 LINE userId
 */
export async function create(
  input: unknown,
  requestId: unknown,
  operatorUserId: unknown
): Promise<CreateResult> {
  if (
    typeof requestId !== "string" ||
    requestId === "" ||
    requestId.length > REQUEST_ID_MAX_LENGTH
  ) {
    throw fail("INVALID_REQUEST_ID");
  }
  if (typeof operatorUserId !== "string" || operatorUserId === "") throw fail("INVALID_OPERATOR");

  const normalized = normalizeCreateInput(input);
  const fingerprint = computeFingerprint(normalized);

  // new 型必須是既有玩家；history 型 user_id 若有填也必須是既有玩家（history 補綁
  // 才是唯一的「事後指定玩家」入口，但建立時若已知玩家仍要求真實存在）。
  if (normalized.user_id !== null) {
    const user = await UserModel.findById(normalized.user_id);
    if (!user) throw fail("USER_NOT_FOUND");
  }

  let written: { sponsorshipId: number; coupons: { serial_number: string }[] };

  try {
    written = await transaction(async trx => {
      const sponsorshipId = await Sponsorship.create(
        {
          request_id: requestId,
          fingerprint,
          ...normalized,
          // received_at 入庫需為 Date instance：normalized.received_at 是 canonical UTC
          // ISO 字串（"YYYY-MM-DDTHH:mm:ssZ"），mysql2 在 strict mode 下直接把這種字串
          // 塞進 DATETIME 欄位會拋 ER_TRUNCATED_WRONG_VALUE（1292）。fingerprint/audit
          // 仍然吃 normalized 的原始字串，只有這個 insert payload 需要轉型。
          received_at: new Date(normalized.received_at),
          operator_user_id: operatorUserId,
          bound_at: null,
        },
        trx
      );

      const coupons =
        normalized.card_count > 0
          ? await SubscribeCardCouponService.issue(
              {
                cardKey: normalized.card_key,
                count: normalized.card_count,
                issuedBy: operatorUserId,
                sponsorshipId,
              },
              trx
            )
          : [];

      await SponsorshipAudit.create(
        {
          sponsorship_id: sponsorshipId,
          action: "create",
          operator_user_id: operatorUserId,
          payload_snapshot: JSON.stringify({
            ...normalized,
            serial_numbers: coupons.map(coupon => coupon.serial_number),
          }),
        },
        trx
      );

      return { sponsorshipId, coupons };
    });
  } catch (error) {
    if (isDuplicateRequest(error)) return await resolveIdempotentConflict(requestId, fingerprint);
    // Knex/mysql2 例外的 .message／.sqlMessage 可能夾帶 SQL 語句與 bindings（含金額、序號等
    // 敏感值），一律不得寫進 log，只記錄 allowlist 內的 driver 錯誤碼。
    DefaultLogger.error("sponsorship.create.failed", { code: driverErrorCode(error, "UNKNOWN") });
    throw error;
  }

  const sponsorship = await Sponsorship.find(written.sponsorshipId);
  if (!sponsorship) throw new Error("The sponsorship just created cannot be read back");
  return { created: true, sponsorship, coupons: written.coupons };
}

function isDuplicateRequest(error: unknown): boolean {
  const { code, sqlMessage, message } = errorInfo(error);
  return code === "ER_DUP_ENTRY" && `${sqlMessage} ${message ?? ""}`.includes(REQUEST_ID_UNIQUE);
}

/**
 * request_id 唯一鍵衝突時，在交易外查回既有紀錄比對內容再決定回應。
 */
async function resolveIdempotentConflict(
  requestId: string,
  fingerprint: string
): Promise<CreateResult> {
  const existing = await Sponsorship.findByRequestId(requestId);
  if (existing?.fingerprint !== fingerprint) throw fail("CONFLICT");

  const coupons =
    existing.card_count > 0 ? await SubscribeCardCoupon.listBySponsorships([existing.id]) : [];

  return { created: false, sponsorship: existing, coupons };
}

/**
 * 補綁：未綁定的歷史紀錄補綁玩家。已綁定的紀錄不得換人。
 * 重送同一 target 不得產生第二筆 audit；已綁其他 target 回 409。
 */
export async function bind(
  id: number,
  targetUserId: unknown,
  operatorUserId: unknown
): Promise<BindResult> {
  const userId = normalizeUserId(targetUserId);
  if (userId === null) throw fail("INVALID_USER_ID");
  if (typeof operatorUserId !== "string" || operatorUserId === "") throw fail("INVALID_OPERATOR");

  const user = await UserModel.findById(userId);
  if (!user) throw fail("USER_NOT_FOUND");

  return await transaction(async trx => {
    const sponsorship = await Sponsorship.lockById(id, trx);
    if (!sponsorship) throw fail("SPONSORSHIP_NOT_FOUND");
    if (sponsorship.type !== "history") throw fail("NOT_HISTORY_TYPE");

    if (sponsorship.user_id !== null) {
      // 已綁同一 target：不產生第二筆 audit，直接回傳現況。
      if (sponsorship.user_id === userId) return { bound: false, sponsorship };
      throw fail("ALREADY_BOUND_OTHER");
    }

    const boundAt = new Date();
    await Sponsorship.bindUser(id, { userId, boundAt }, trx);

    await SponsorshipAudit.create(
      {
        sponsorship_id: id,
        action: "bind",
        operator_user_id: operatorUserId,
        payload_snapshot: JSON.stringify({ user_id: userId, bound_at: boundAt }),
      },
      trx
    );

    return { bound: true, sponsorship: { ...sponsorship, user_id: userId, bound_at: boundAt } };
  });
}

/** 贊助後台選人用：platform_id 精確比對或名字模糊比對，最多 20 位。 */
export async function searchPlayers(q: string): Promise<(Player & { userId: string })[]> {
  return await UserModel.search(q, 20);
}

/**
 * 玩家詳情：累積登記贊助金額（TWD，decimal SUM）＋贊助/序號清單。
 */
export async function getPlayerSummary(userId: unknown): Promise<PlayerSummary> {
  const id = normalizeUserId(userId);
  if (id === null) throw fail("INVALID_USER_ID");

  const [sumRow, sponsorships, players] = await Promise.all([
    Sponsorship.sumAmountByUser(id),
    Sponsorship.listByUser(id),
    UserModel.findDisplayByIds([id]),
  ]);

  const couponsBySponsorship = new Map<number | null, CouponView[]>();
  for (const coupon of await SubscribeCardCoupon.listBySponsorships(sponsorships.map(s => s.id))) {
    const coupons = couponsBySponsorship.get(coupon.sponsorship_id) ?? [];
    coupons.push(shapeCoupon(coupon));
    couponsBySponsorship.set(coupon.sponsorship_id, coupons);
  }

  return {
    userId: id,
    player: players.get(id) ?? null,
    totalAmount: sumRow?.total ?? "0.00",
    currency: CURRENCY,
    sponsorships: sponsorships.map(s => ({
      ...shapeSponsorship(s),
      coupons: couponsBySponsorship.get(s.id) ?? [],
    })),
  };
}

/** 補上玩家顯示資訊。未綁定或查無 → player: null。 */
function withPlayer(
  view: SponsorshipView,
  players: ReadonlyMap<number, Player>
): SponsorshipWithPlayer {
  return { ...view, player: view.userId === null ? null : (players.get(view.userId) ?? null) };
}

/** 台北時間本月 1 日 00:00 的 Date（DB 連線以 +08:00 序列化，見 util/mysql.ts）。 */
export function taipeiMonthStart(now = new Date()): Date {
  const TAIPEI_OFFSET_MS = 8 * 3600 * 1000;
  const local = new Date(now.getTime() + TAIPEI_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - TAIPEI_OFFSET_MS);
}

/** 帳本總覽：累計、本月、筆數、未綁定筆數。金額一律字串（decimal 不過浮點）。 */
export async function overview(now?: Date): Promise<LedgerOverview> {
  const row = await Sponsorship.overview(taipeiMonthStart(now));
  return {
    totalAmount: normalizeSum(row?.total),
    monthAmount: normalizeSum(row?.month),
    count: row?.c ?? 0,
    unboundCount: Number(row?.unbound ?? 0),
    currency: CURRENCY,
  };
}

function normalizeSum(raw: string | null | undefined): string {
  return twoDecimals(raw ?? "0");
}

/** 十進位字串（"1500"、"1500.5"、"007"）整成無前導零、固定兩位小數；不檢查正數。 */
function twoDecimals(raw: string): string {
  const [rawInt = "", rawDec = ""] = raw.split(".");
  return `${rawInt.replace(/^0+(?=\d)/, "")}.${rawDec.padEnd(2, "0").slice(0, 2)}`;
}

/** 列表查詢：依 type / 是否已綁定篩選，分頁。 */
export async function list({
  type,
  bound,
  page = 1,
  perPage = 20,
}: SponsorshipPage = {}): Promise<SponsorshipList> {
  const [rows, total] = await Promise.all([
    Sponsorship.search({ type, bound, page, perPage }),
    Sponsorship.countSearch({ type, bound }),
  ]);
  const players = await UserModel.findDisplayByIds(rows.map(row => row.user_id));
  return {
    items: rows.map(row => withPlayer(shapeSponsorship(row), players)),
    page,
    perPage,
    total,
  };
}

/** 單筆詳情，含關聯序號清單；查無此筆回 null。 */
export async function detail(id: number): Promise<SponsorshipDetail | null> {
  const sponsorship = await Sponsorship.find(id);
  if (!sponsorship) return null;

  const coupons = await SubscribeCardCoupon.listBySponsorships([id]);
  const players = await UserModel.findDisplayByIds([sponsorship.user_id]);
  return {
    ...withPlayer(shapeSponsorship(sponsorship), players),
    coupons: coupons.map(coupon => ({ ...shapeCoupon(coupon), usedBy: coupon.used_by })),
  };
}

/** 可用卡種清單，供發卡表單選卡種/張數。讀既有 SubscribeCard，不新增卡種管理。 */
export async function listCards(): Promise<
  Pick<SubscribeCardRow, "key" | "name" | "price" | "duration">[]
> {
  const cards = await SubscribeCard.all();
  return cards.map(({ key, name, price, duration }) => ({ key, name, price, duration }));
}

function shapeCoupon(row: SponsorshipCoupon): CouponView {
  return { serialNumber: row.serial_number, status: row.status, usedAt: row.used_at };
}

/** 把 DB row 整成 API 形狀（camelCase）。不外流 fingerprint（僅內部冪等比對用）。 */
export function shapeSponsorship(row: SponsorshipRow): SponsorshipView {
  return {
    id: row.id,
    requestId: row.request_id,
    type: row.type,
    userId: row.user_id,
    currency: row.currency,
    amount: row.amount,
    receivedAt: row.received_at,
    paymentMethod: row.payment_method,
    externalRef: row.external_ref,
    note: row.note,
    cardKey: row.card_key,
    cardCount: row.card_count,
    operatorUserId: row.operator_user_id,
    boundAt: row.bound_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
