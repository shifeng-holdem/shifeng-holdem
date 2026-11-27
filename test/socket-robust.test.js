import test from "node:test";
import assert from "node:assert/strict";
import { boot, player, ack, until, wait, economy, api } from "../testlib/helpers.js";

test("socket 乱发参数（null / 字符串 / 数组）不会让服务器崩溃，牌局照常进行，筹码守恒", async () => {
  const ctx = await boot();
  try {
    const a = await player(ctx, "alice"); const b = await player(ctx, "bobby");
    const eco0 = await economy(ctx);
    // 不在房间时乱发
    for (const ev of ["create", "join", "action", "rebuy", "sitOut", "watchRooms", "listRooms", "start", "nextHand", "leave"]) {
      a.emit(ev, null); a.emit(ev, "x"); a.emit(ev, [1, 2]); a.emit(ev, 123);
    }
    a.emit("create", null, () => {}); a.emit("join", null, () => {});
    await wait(100);
    const r = await ack(a, "create", { cfg: { start: 1000, sb: 10, bb: 20 } });
    assert.ok(r.ok, JSON.stringify(r));
    assert.ok((await ack(b, "join", { code: r.code })).ok);
    a.emit("start");
    await until(() => a.last?.game?.legal || b.last?.game?.legal);
    const cur = a.last.game.legal ? a : b;
    const hand = cur.last.game.handNo, current = cur.last.game.current;
    // 轮到自己时乱发：以前 action 传 null 会直接让进程崩溃
    for (const bad of [null, "fold", [1], 5, true, { type: null }, { type: "raise", to: "abc" }]) cur.emit("action", bad);
    cur.emit("rebuy", null); cur.emit("rebuy", "x"); cur.emit("sitOut", null);
    await wait(150);
    assert.equal((await api(ctx, "GET", "/health")).status, 200, "服务器还活着");
    // 乱发的 raise 被夹到合法范围或忽略；之后用正常操作继续打
    const live = a.last.game.legal ? a : b.last.game.legal ? b : null;
    if (live && live.last.game.handNo === hand) live.emit("action", { type: "fold" });
    await until(() => a.last.game.stage === "handover" || a.last.game.stage === "gameover" || a.last.game.handNo !== hand);
    assert.ok(current >= 0);
    assert.equal(await economy(ctx), eco0, "整个经济体筹码守恒");
  } finally { await ctx.close(); }
});
