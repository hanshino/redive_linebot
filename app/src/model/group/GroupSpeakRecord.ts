import { queryBuilder, type Executor } from "../queryBuilder";

/** What a member has sent in a group. */
export interface MemberSpeakRecord {
  userId: string;
  status: number;
  joinedTS: Date | null;
  leftTS: Date | null;
  speakTimes: number | null;
  lastSpeakTS: Date | null;
  textCnt: number | null;
  imageCnt: number | null;
  stickerCnt: number | null;
  videoCnt: number | null;
  unsendCnt: number | null;
}

/** 獲取群組說話排行 */
export async function getGroupSpeakRank(
  groupId: string,
  trx?: Executor | null
): Promise<MemberSpeakRecord[]> {
  return await queryBuilder(trx)
    .selectFrom("guild_members")
    .innerJoin("message_record", "message_record.ID", "guild_members.ID")
    .select([
      "guild_members.UserId as userId",
      "guild_members.Status as status",
      "guild_members.JoinedDTM as joinedTS",
      "guild_members.LeftDTM as leftTS",
      "guild_members.SpeakTimes as speakTimes",
      "guild_members.LastSpeakDTM as lastSpeakTS",
      "message_record.MR_TEXT as textCnt",
      "message_record.MR_IMAGE as imageCnt",
      "message_record.MR_STICKER as stickerCnt",
      "message_record.MR_VIDEO as videoCnt",
      "message_record.MR_UNSEND as unsendCnt",
    ])
    .where("guild_members.GuildId", "=", groupId)
    .orderBy("guild_members.SpeakTimes", "desc")
    .execute();
}
