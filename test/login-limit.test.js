import test from "node:test";
import assert from "node:assert/strict";
import { boot, wait } from "../testlib/helpers.js";

// 用 X-Forwarded-For 模拟不同来源 IP（服务器按固定代理层数取真实 IP）
const post = async (ctx, path, body, ip) => {
  const r = await fetch(ctx.url + path, { method: "POST", headers: { "content-type": "application/json", ...(ip ? { "x-forwarded-for": ip } : {}) }, body: JSON.stringify(body) });
  let data = null; try { data = await r.json(); } catch {} return { status: r.status, data };
};
const login = (ctx, username, password, ip) => post(ctx, "/api/login", { username, password }, ip);

test("别人用错误密码猛试主管理员：只锁住他自己的 IP，主管理员从其他 IP 照常登录", async () => {
  const ctx = await boot();
  try {
    for (let i = 0; i < 8; i++) assert.equal((await login(ctx, "boss", "wrong" + i, "203.0.113.9")).status, 401);
    assert.equal((await login(ctx, "boss", "boss-secret", "203.0.113.9")).status, 429, "攻击者的 IP 被锁");
    const ok = await login(ctx, "boss", "boss-secret", "198.51.100.7");
    assert.equal(ok.status, 200, "主管理员从自己的 IP 登录不受影响"); assert.ok(ok.data.token);
  } finally { await ctx.close(); }
});

test("同一 IP 撞库（换很多用户名）也会被暂停", async () => {
  const ctx = await boot({ ipMaxFails: 5 });
  try {
    for (let i = 0; i < 5; i++) assert.equal((await login(ctx, "user" + i, "x", "203.0.113.20")).status, 401);
    assert.equal((await login(ctx, "boss", "boss-secret", "203.0.113.20")).status, 429);
    assert.equal((await login(ctx, "boss", "boss-secret", "203.0.113.21")).status, 200);
  } finally { await ctx.close(); }
});

test("超长/非法用户名不计数不占内存；计数器有上限、过期自动解锁", async () => {
  const ctx = await boot({ limiterCap: 50, loginWindowMs: 300, ipMaxFails: 1e9 });
  try {
    const big = "x".repeat(19000);
    for (let i = 0; i < 20; i++) assert.equal((await login(ctx, big + i, "a", "203.0.113.30")).status, 401);
    assert.equal(ctx.rateLimits.loginFails.size(), 0, "非法用户名不进计数器");
    for (let i = 0; i < 120; i++) await login(ctx, "user" + i, "a", "10.9.0." + (i % 250));
    assert.ok(ctx.rateLimits.loginFails.size() <= 50, "条目数不超过上限");
    for (let i = 0; i < 8; i++) await login(ctx, "boss", "bad", "203.0.113.31");
    assert.equal((await login(ctx, "boss", "boss-secret", "203.0.113.31")).status, 429);
    await wait(350);
    assert.equal((await login(ctx, "boss", "boss-secret", "203.0.113.31")).status, 200, "过期后自动解锁");
  } finally { await ctx.close(); }
});

test("伪造的 X-Forwarded-For 最左边不被采信（按 3 层代理取 IP）", async () => {
  const ctx = await boot();
  try {
    // 真实链路：玩家伪造最左边的 IP，后面依次是 Cloudflare 看到的真实 IP、两层代理地址（加上连进来的那一层共 3 层）
    for (let i = 0; i < 8; i++) await login(ctx, "boss", "bad" + i, `1.1.1.${i}, 203.0.113.50, 172.64.0.1, 10.0.0.1`);
    assert.equal((await login(ctx, "boss", "boss-secret", "9.9.9.9, 203.0.113.50, 172.64.0.1, 10.0.0.1")).status, 429, "换了伪造的最左边 IP 也还是同一个人");
    assert.equal((await login(ctx, "boss", "boss-secret", "203.0.113.51, 172.64.0.1, 10.0.0.1")).status, 200);
  } finally { await ctx.close(); }
});
