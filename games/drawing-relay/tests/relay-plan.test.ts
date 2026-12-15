import assert from "node:assert/strict";
import { test } from "node:test";
import { ChainId, PlayerId } from "@jackbox/types";
import { planRelay } from "../src/relay-plan.ts";

for (const mode of ["shared", "parallel"] as const) {
  test(`${mode} relay rotates every seat without self handoffs for 2 to 12 players`, () => {
    for (let n = 2; n <= 12; n++) {
      const roster = Array.from({ length: n }, () => PlayerId.parse(crypto.randomUUID()));
      const chains = Array.from({ length: mode === "shared" ? 1 : n }, () => ChainId.parse(crypto.randomUUID()));
      const plan = planRelay(roster, chains, { mode, lockPrevious: true });
      assert.equal(plan.length, n);
      for (const [step, assignments] of plan.entries()) {
        assert.equal(assignments.length, chains.length);
        assert.equal(new Set(assignments.map((a) => a.describerId)).size, chains.length);
        assert.equal(new Set(assignments.map((a) => a.drawerId)).size, chains.length);
        for (const [j, assignment] of assignments.entries()) {
          assert.equal(assignment.step, step);
          assert.equal(assignment.chainId, chains[j]);
          assert.notEqual(assignment.describerId, assignment.drawerId);
          assert.equal(assignment.lockPrevious, true);
        }
      }
      for (const chain of chains) {
        const turns = plan.flat().filter((a) => a.chainId === chain);
        assert.deepEqual(new Set(turns.map((a) => a.describerId)), new Set(roster));
        assert.deepEqual(new Set(turns.map((a) => a.drawerId)), new Set(roster));
      }
      assert.deepEqual(planRelay(roster, chains, { mode, lockPrevious: true }), plan);
      roster.reverse();
      chains.reverse();
      assert.ok(Object.isFrozen(plan) && Object.isFrozen(plan[0]) && Object.isFrozen(plan[0]?.[0]));
    }
  });
}

test("relay rejects invalid sizes, repeated seats and invalid chain counts", () => {
  const players = Array.from({ length: 13 }, () => PlayerId.parse(crypto.randomUUID()));
  const chain = ChainId.parse(crypto.randomUUID());
  const settings = { mode: "shared", lockPrevious: false } as const;
  assert.throws(() => planRelay(players.slice(0, 1), [chain], settings));
  assert.throws(() => planRelay(players, [chain], settings));
  const first = players[0];
  assert.ok(first);
  assert.throws(() => planRelay([first, first], [chain], settings));
  assert.throws(() => planRelay(players.slice(0, 2), [chain, chain], { ...settings, mode: "parallel" }));
  assert.throws(() => planRelay(players.slice(0, 2), [], settings));
  assert.equal(planRelay(players.slice(0, 2), [chain], settings)[0]?.[0]?.lockPrevious, false);
});
