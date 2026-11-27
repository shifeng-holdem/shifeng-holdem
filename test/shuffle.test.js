import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as E from "../engine.js";

test("德州洗牌用 crypto 随机数：不依赖 Math.random，每副牌都是 52 张不重复的完整排列", () => {
  const src = fs.readFileSync(new URL("../engine.js", import.meta.url), "utf8");
  const fn = src.split("\n").find((l) => l.startsWith("function shuffled"));
  assert.ok(fn && /randomInt\(/.test(fn) && !/Math\.random/.test(fn), "shuffled() 使用 crypto.randomInt");
  const orig = Math.random; Math.random = () => 0; // 就算 Math.random 被预测/固定，牌也不会跟着固定
  try {
    const seen = new Set();
    for (let k = 0; k < 50; k++) {
      const g = E.startHand(E.newGame([{ name: "a", bot: false }, { name: "b", bot: false }], { start: 1000, sb: 10, bb: 20 }), true);
      const cards = [...g.deck, ...g.board, ...g.players.flatMap((p) => p.hole)];
      assert.equal(cards.length, 52); assert.equal(new Set(cards).size, 52);
      seen.add(g.players.map((p) => p.hole.join(",")).join("|"));
    }
    assert.ok(seen.size > 40, "50 手牌的手牌几乎都不一样");
  } finally { Math.random = orig; }
});
