import { getGroupCount, getGroupSummary } from "../lib/line";
import {
  readProfileFromRedis,
  rememberProfile,
  resolveUserRowId,
  writeProfileToRedis,
} from "../service/user/ProfileService";
import { errorInfo } from "../util/errorInfo";
import { DefaultLogger } from "../util/Logger";
import { fieldsOf } from "../util/requestBody";

interface Source {
  type: string;
  userId?: string;
  groupId?: string;
}

/** What this middleware uses of the bot context. */
interface BotContext {
  platform: string;
  event: { source: Source; _rawEvent: { source: Source & { id?: number | string } } };
  state: { userDatas: Readonly<Record<string, object>>; groupDatas: object };
  setState: (patch: object) => void;
  getUserProfile: () => Promise<object | null>;
}

// Cap LINE API stalls so total reply time stays under ~1s.
const LINE_PROFILE_TIMEOUT_MS = 200;

/**
 * 設置用戶、群組資料
 */
export async function setProfile(context: BotContext, props: { next?: unknown }): Promise<unknown> {
  // 不處理無userId的用戶
  if (context.platform === "line" && context.event.source.userId !== undefined) {
    await Promise.all([
      setLineProfile(context),
      setLineGroupSummary(context),
      setUserId(context, context.event.source.userId),
    ]);
  }
  return props.next;
}

/**
 * 設定Line個人資料至State。三層 cache：in-session userDatas → redis
 * `profile:{userId}` (30 分鐘) → LINE API（200ms timeout）。
 */
async function setLineProfile(context: BotContext): Promise<void> {
  const { userDatas } = context.state;
  const { userId } = context.event.source;

  if (userId === undefined || Object.hasOwn(userDatas, userId)) return;

  let profile: object | null = await readProfileFromRedis(userId);

  if (!profile) {
    profile = await fetchLineProfileWithTimeout(context);
    if (profile) void writeProfileToRedis(userId, profile);
  }

  if (!profile) return;

  context.setState({
    userDatas: { ...userDatas, [userId]: profile },
  });

  void rememberProfile(userId, profile);
}

async function fetchLineProfileWithTimeout(context: BotContext): Promise<object | null> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`getUserProfile timeout (${String(LINE_PROFILE_TIMEOUT_MS)}ms)`));
    }, LINE_PROFILE_TIMEOUT_MS);
  });
  try {
    return await Promise.race([context.getUserProfile(), timeout]);
  } catch (err) {
    DefaultLogger.warn(`setLineProfile: ${String(errorInfo(err).message)}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function setLineGroupSummary(context: BotContext): Promise<void> {
  const { type, groupId } = context.event.source;
  if (type !== "group" || groupId === undefined) return;

  if (Object.keys(context.state.groupDatas).length === 0) {
    const [summary, groupCount] = await Promise.all([
      getGroupSummary(groupId),
      getGroupCount(groupId),
    ]);
    context.setState({
      groupDatas: { ...fieldsOf(summary), ...fieldsOf(groupCount) },
    });
  }
}

/** Puts the id of the player's user row on the event source. */
async function setUserId(context: BotContext, platformId: string): Promise<void> {
  const id = await resolveUserRowId(platformId);
  context.event._rawEvent.source = { ...context.event.source, id };
}

export const _internal = { setLineProfile };
