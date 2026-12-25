import { RuleTester } from "eslint";

interface Plugin {
  rules: Record<"no-inline-redis-key", Parameters<RuleTester["run"]>[1]>;
}

const plugin = jest.requireActual<Plugin>("../../eslint/arch-plugin");
const errors = [{ messageId: "inline" }];

new RuleTester().run("arch/no-inline-redis-key", plugin.rules["no-inline-redis-key"], {
  valid: [
    "redis.get(redisKeys.adminList)",
    "const key = redisKeys.groupConfig(id); redis.set(key, 'value')",
    "const keyOf = id => redisKeys.groupConfig(id); redis.get(keyOf(id))",
    "function read(key) { return redis.get(key) }",
    "redis.keys(`${redisKeys.aliasPrefix}*`)",
    "redis.on('error', log)",
    "cache.get('adminList')",
  ],
  invalid: [
    { code: "redis.get('adminList')", errors },
    { code: "redisClient.del(`Sender_${id}`)", errors },
    { code: "redis.get('Sender_' + id)", errors },
    { code: "const KEY = 'adminList'; function read() { return redis.get(KEY) }", errors },
    { code: "const keyOf = id => `Sender_${id}`; redis.get(keyOf(id))", errors },
    { code: "function keyOf(id) { return `Sender_${id}` } redis.get(keyOf(id))", errors },
    { code: "redis.mGet([redisKeys.adminList, 'adminList'])", errors },
    { code: "redis.get(key ?? 'adminList')", errors },
    { code: "redis.get(named ? 'a' : redisKeys.adminList)", errors },
  ],
});
