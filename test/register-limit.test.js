import test from "node:test";
import assert from "node:assert/strict";
import { boot } from "../testlib/helpers.js";

const reg = async (ctx, username, ip) => {
  const r = await fetch(ctx.url + "/api/register", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify({ username, password: "secret123" }) });
  return r.status;
};

test("注册按 IP 限流：同一 IP 每小时最多 5 个，其他 IP 不受影响；计数器有上限", async () => {
  const ctx = await boot({ registerPerHour: 5, limiterCap: 20 });
  try {
    for (let i = 0; i < 5; i++) assert.equal(await reg(ctx, "reg" + i, "203.0.113.70"), 200);
    assert.equal(await reg(ctx, "reg5", "203.0.113.70"), 429, "第 6 个被拒");
    assert.equal(await reg(ctx, "other1", "203.0.113.71"), 200, "别的 IP 照常注册");
    assert.equal(await reg(ctx, "a", "203.0.113.72"), 400, "格式不对的不计数");
    for (let i = 0; i < 40; i++) await reg(ctx, "zz" + i, "10.8.0." + i);
    assert.ok(ctx.rateLimits.registers.size() <= 20);
  } finally { await ctx.close(); }
});
