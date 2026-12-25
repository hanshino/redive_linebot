// Delivers what util/broadcastQueue holds, through reply tokens only.
import { getClient } from "../../lib/bot";
import * as broadcastQueue from "../../util/broadcastQueue";
import type { BroadcastMessage, DrainResult } from "../../util/broadcastQueue";
import { DefaultLogger } from "../../util/Logger";
import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";
import * as replyTokenQueue from "../../util/replyTokenQueue";

interface ReplyClient {
  reply: (token: string, messages: BroadcastMessage[]) => Promise<unknown>;
}

// Resolve the shared LINE client once, outside the hot per-event path.
const client: unknown = getClient("line");

function canReply(value: unknown): value is ReplyClient {
  return (
    typeof value === "object" &&
    value !== null &&
    "reply" in value &&
    typeof value.reply === "function"
  );
}

const lineClient: ReplyClient = {
  reply: async (token, messages) => {
    if (!canReply(client)) throw new TypeError("The LINE client cannot reply");
    return await client.reply(token, messages);
  },
};

/** Sends the oldest queued announcements of a group or room, if a fresh reply token is there. */
export async function drainSource(sourceId: string | undefined): Promise<DrainResult> {
  return await broadcastQueue.drain(sourceId, {
    lineClient,
    replyTokenQueue,
    logger: DefaultLogger,
  });
}

/** The same for every group and room with something queued. */
export async function drainAll(): Promise<void> {
  // The client yields the keys of one SCAN page at a time.
  for await (const page of redis.scanIterator({
    MATCH: `${redisKeys.broadcastQueuePrefix}*`,
    COUNT: 100,
  })) {
    for (const key of [page].flat()) {
      const sourceId = key.slice(redisKeys.broadcastQueuePrefix.length);
      try {
        await drainSource(sourceId);
      } catch (err) {
        // One bad key must not abort the sweep — other groups still need draining.
        DefaultLogger.error(`[BroadcastQueueDrainer] drain failed for ${sourceId}`, err);
      }
    }
  }
}
