import { HTTPFetchError, messagingApi } from "@line/bot-sdk";

export interface ReplyRequest {
  replyToken: string | null | undefined;
  messages: readonly object[];
}

/** What the adapter calls on the SDK's client. */
interface LineApi {
  getProfile: (userId: string) => Promise<messagingApi.UserProfileResponse>;
  getGroupMemberProfile: (
    groupId: string,
    userId: string
  ) => Promise<messagingApi.GroupUserProfileResponse>;
  getRoomMemberProfile: (
    roomId: string,
    userId: string
  ) => Promise<messagingApi.RoomUserProfileResponse>;
  getGroupSummary: (groupId: string) => Promise<messagingApi.GroupSummaryResponse>;
  getGroupMemberCount: (groupId: string) => Promise<messagingApi.GroupMemberCountResponse>;
  /** Takes the SDK's message types. LINE, not this adapter, validates what is sent. */
  replyMessage: (request: never) => Promise<unknown>;
}

export interface LineClient {
  /** null when LINE knows no such user. */
  getUserProfile: (userId: string) => Promise<messagingApi.UserProfileResponse | null>;
  /** The same function as getUserProfile. */
  getProfile: (userId: string) => Promise<messagingApi.UserProfileResponse | null>;
  getGroupMemberProfile: LineApi["getGroupMemberProfile"];
  getRoomMemberProfile: LineApi["getRoomMemberProfile"];
  getGroupSummary: LineApi["getGroupSummary"];
  getGroupCount: LineApi["getGroupMemberCount"];
  getGroupMembersCount: (groupId: string) => Promise<number>;
  getMessageContent: (messageId: string) => Promise<Buffer>;
  reply: (replyToken: ReplyRequest["replyToken"], messages: object) => Promise<unknown>;
  replyMessage: (request: ReplyRequest) => Promise<unknown>;
}

export interface LineClientOptions {
  channelAccessToken: string;
  api?: LineApi;
  fetch?: typeof globalThis.fetch;
}

export function createLineClient({
  channelAccessToken,
  api = new messagingApi.MessagingApiClient({ channelAccessToken }),
  fetch: fetchContent = globalThis.fetch,
}: LineClientOptions): LineClient {
  async function getUserProfile(userId: string): Promise<messagingApi.UserProfileResponse | null> {
    try {
      return await api.getProfile(userId);
    } catch (error) {
      if (error instanceof HTTPFetchError && error.status === 404) return null;
      throw error;
    }
  }

  const client: LineClient = {
    getUserProfile,
    getProfile: getUserProfile,
    getGroupMemberProfile: (groupId, userId) => api.getGroupMemberProfile(groupId, userId),
    getRoomMemberProfile: (roomId, userId) => api.getRoomMemberProfile(roomId, userId),
    getGroupSummary: groupId => api.getGroupSummary(groupId),
    getGroupCount: groupId => api.getGroupMemberCount(groupId),
    getGroupMembersCount: async groupId => (await client.getGroupCount(groupId)).count,
    getMessageContent: async messageId => {
      // SDK 11's Web-to-Node stream bridge loses reader rejections. Consume the Web body directly.
      const response = await fetchContent(
        `https://api-data.line.me/v2/bot/message/${encodeURIComponent(messageId)}/content`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${channelAccessToken}` },
          signal: AbortSignal.timeout(10_000),
        }
      );
      if (!response.ok) {
        response.body?.cancel().catch(() => undefined);
        // Neither request headers nor the remote response body belongs in this error.
        throw Object.assign(
          new Error(`LINE message content request failed (${String(response.status)})`),
          { status: response.status }
        );
      }
      return Buffer.from(await response.arrayBuffer());
    },
    // Through client.replyMessage, which util/timing replaces to time the call.
    reply: (replyToken, messages) =>
      client.replyMessage({
        replyToken,
        messages: Array.isArray(messages) ? messages : [messages],
      }),
    replyMessage: async request => {
      const response: unknown = await Reflect.apply(api.replyMessage, api, [request]);
      return response;
    },
  };
  return client;
}

let lineClient: LineClient | undefined;

export function getClient(name: string): LineClient {
  if (name !== "line") throw new Error(`Unknown bot client: ${name}`);
  lineClient ??= createLineClient({
    channelAccessToken: String(process.env["LINE_ACCESS_TOKEN"]),
  });
  return lineClient;
}
