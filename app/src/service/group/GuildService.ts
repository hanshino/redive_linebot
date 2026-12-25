import * as line from "../../lib/line";
import * as Guild from "../../model/group/Guild";
import * as GuildMember from "../../model/group/GroupSpeakRecord";
import type { MemberSpeakRecord } from "../../model/group/GroupSpeakRecord";
import { fieldsOf } from "../../util/requestBody";

/** A group as LINE describes it, with how much the user has said there. */
export type GuildSummary = Readonly<Record<string, unknown>> & {
  speakTimes: number;
  lastSpeakTS: number | null;
};

export type SpeakRank = Omit<MemberSpeakRecord, "joinedTS" | "leftTS" | "lastSpeakTS"> & {
  rank: number;
  displayName: unknown;
  pictureUrl: string | null;
  joinedTS: number | null;
  leftTS: number | null;
  lastSpeakTS: number;
};

/** What LINE says about a group, member count included. Rejects when LINE cannot see it. */
export async function getGuildSummary(guildId: string): Promise<Record<string, unknown>> {
  return {
    ...fieldsOf(await line.getGroupSummary(guildId)),
    ...fieldsOf(await line.getGroupCount(guildId)),
  };
}

const timeOf = (date: Date | null): number | null =>
  date === null ? null : new Date(date).getTime();

/** 取得用戶群組列表 */
export async function getGuildListByUser(userId: string): Promise<GuildSummary[]> {
  const guilds = await Guild.fetchGuildInfoByUser(userId);
  const results = await Promise.allSettled(
    guilds.map(({ groupId }) => line.getGroupSummary(groupId))
  );

  // 帶上我在這群的發言數與最後發言時間；最近有說話的群排前面
  return guilds
    .flatMap(({ speakTimes, lastSpeakDTM }, index) => {
      const result = results[index];
      if (result?.status !== "fulfilled") return [];
      const summary = fieldsOf(result.value);
      if (summary["message"] !== undefined) return [];
      return [{ ...summary, speakTimes: speakTimes ?? 0, lastSpeakTS: timeOf(lastSpeakDTM) }];
    })
    .sort((a, b) => (b.lastSpeakTS ?? 0) - (a.lastSpeakTS ?? 0));
}

/** 群組說話排行，附上 LINE 的名稱與頭像 */
export async function getSpeakRank(groupId: string): Promise<SpeakRank[]> {
  const records = await GuildMember.getGroupSpeakRank(groupId);
  return await Promise.all(
    records.map(async (record, index) => {
      // Cached for an hour per member: a big group would otherwise hit LINE once per row.
      const profile: unknown = await line
        .getGroupMemberProfile(groupId, record.userId)
        .catch(() => ({ displayName: "路人甲" }));
      const { displayName, pictureUrl } = fieldsOf(profile);
      const isUnknown = displayName === null || displayName === undefined;

      return {
        ...record,
        rank: index + 1,
        displayName,
        pictureUrl: typeof pictureUrl === "string" && pictureUrl !== "" ? pictureUrl : null,
        lastSpeakTS: timeOf(record.lastSpeakTS) ?? 0,
        joinedTS: timeOf(record.joinedTS),
        leftTS: timeOf(record.leftTS),
        ...(isUnknown ? { status: 0, speakTimes: 0 } : {}),
      };
    })
  );
}
