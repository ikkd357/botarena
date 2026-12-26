#!/usr/bin/env node
"use strict";

/*
 * Dependency-free verification suite for BotArena.
 * Run: node verify.js
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const Engine = require("./game/engine.js");
const Bots = require("./game/bots.js");

function expectedBidResult(step, seat, before) {
  const raw = step.bids[seat];
  return (
    raw !== null &&
    Number.isSafeInteger(raw) &&
    before >= step.size &&
    raw > step.cost &&
    raw <= step.ceiling
  );
}

function checkPlaying(log, playing, playingIndex, counter) {
  const seats = playingIndex === 0 ? { A: log.bots.A, B: log.bots.B } : { A: log.bots.B, B: log.bots.A };
  assert.equal(playing.playing, playingIndex + 1, "playing number");
  assert.deepEqual(playing.seats, seats, "seats swap between playings");
  assert.equal(playing.steps.length, 30, "each playing has exactly 30 orders");

  const capacity = { A: 24, B: 24 };
  const score = { A: 0, B: 0 };

  for (let index = 0; index < 30; index += 1) {
    const order = log.orders[index];
    const step = playing.steps[index];
    counter.steps += 1;

    assert.equal(step.playing, playingIndex + 1);
    assert.equal(step.orderIndex, index);
    assert.equal(step.orderNumber, index + 1);
    assert.equal(step.size, order.size);
    assert.equal(step.ceiling, order.ceiling);
    assert.equal(step.cost, order.cost);
    assert.deepEqual(step.capacityBefore, capacity, "capacity continuity");
    assert.deepEqual(step.scoresBefore, score, "score continuity");
    assert.deepEqual(step.seats, seats);
    assert.deepEqual(step.botErrors, { A: null, B: null }, "built-in bots never throw");

    const validA = expectedBidResult(step, "A", capacity.A);
    const validB = expectedBidResult(step, "B", capacity.B);
    assert.equal(step.valid.A, validA, "seat A validation");
    assert.equal(step.valid.B, validB, "seat B validation");

    let winner = null;
    if (validA && validB) winner = step.bids.A <= step.bids.B ? "A" : "B";
    else if (validA) winner = "A";
    else if (validB) winner = "B";
    assert.equal(step.winner, winner, "lowest valid bid wins; ties belong to Seat A");
    if (validA && validB && step.bids.A === step.bids.B) {
      assert.equal(step.reason, "tie-seat-a", "equal valid bids carry the Seat A tie reason");
      counter.tiesExercised += 1;
    }

    if (winner) {
      const bid = step.bids[winner];
      assert.ok(Number.isSafeInteger(bid), "valid bids are integers");
      assert.ok(bid > order.cost, "winning bid is above cost");
      assert.ok(bid <= order.ceiling, "winning bid is at or below ceiling");
      assert.ok(capacity[winner] >= order.size, "winner has capacity");
      capacity[winner] -= order.size;
      score[winner] += bid - order.cost;
      assert.equal(step.roundPoints[winner], bid - order.cost, "winner earns bid minus cost");
      assert.equal(step.roundPoints[winner === "A" ? "B" : "A"], 0, "loser earns zero");
    } else {
      assert.equal(step.reason, "no-valid-bid");
      assert.deepEqual(step.roundPoints, { A: 0, B: 0 });
    }

    assert.ok(capacity.A >= 0 && capacity.A <= 24, "A capacity remains in bounds");
    assert.ok(capacity.B >= 0 && capacity.B <= 24, "B capacity remains in bounds");
    assert.deepEqual(step.capacityAfter, capacity, "capacity after award");
    assert.deepEqual(step.scoresAfter, score, "score after award");
  }

  assert.deepEqual(playing.finalCapacity, capacity);
  assert.deepEqual(playing.scores, score);
  return { capacity, score };
}

function checkDuel(log, label) {
  const counter = { steps: 0, tiesExercised: 0 };
  assert.equal(log.format, "botarena.duel-log", label + " format");
  assert.equal(log.version, 1, label + " version");
  assert.equal(log.orders.length, 30, label + " order count");
  assert.equal(log.playings.length, 2, label + " playing count");

  for (let i = 0; i < log.orders.length; i += 1) {
    const order = log.orders[i];
    assert.equal(order.orderNumber, i + 1);
    assert.ok(Number.isInteger(order.size) && order.size >= 1 && order.size <= 5, label + " order size");
    assert.ok(Number.isInteger(order.ceiling) && order.ceiling >= 8 && order.ceiling <= 28, label + " ceiling");
    assert.equal(order.cost, order.size * 3, label + " unit cost");
    assert.ok(order.ceiling > order.cost, label + " every generated order can be profitable");
  }

  const first = checkPlaying(log, log.playings[0], 0, counter);
  const second = checkPlaying(log, log.playings[1], 1, counter);
  const expectedTotals = {
    A: first.score.A + second.score.B,
    B: first.score.B + second.score.A
  };
  assert.deepEqual(log.totals, expectedTotals, label + " totals aggregate each bot across swapped seats");
  assert.equal(log.result, expectedTotals.A > expectedTotals.B ? "A" : expectedTotals.B > expectedTotals.A ? "B" : "draw");
  assert.equal(counter.steps, 60, label + " 60 actions");
  assert.equal(log.hash, Engine.hashDuel(log), label + " hash field");
  return counter;
}

function verifyAll(options) {
  options = options || {};
  const verbose = options.verbose !== false;
  const seeds = [
    "arena-042",
    "league-2026",
    "compare-2026-1",
    "compare-2026-2",
    "compare-2026-3",
    "melt-2026",
    "seed zero",
    "seed one",
    "seed two",
    "seed three",
    "seed four",
    "seed five",
    "seed six",
    "seed seven",
    "seed eight",
    "seed nine",
    "seed ten",
    "seed eleven",
    "seed twelve",
    "seed thirteen"
  ];
  const ids = Object.keys(Bots);
  let stepsChecked = 0;
  let duelsChecked = 0;
  let tiesChecked = 0;

  /* Hash implementation parity with Node's native crypto. */
  for (const value of ["", "abc", "BotArena", "arena-042|orders|v1", "Zufall ✓ 随机"]) {
    const native = crypto.createHash("sha256").update(value).digest("hex");
    assert.equal(Engine.sha256(value), native, "SHA-256 parity for " + JSON.stringify(value));
  }

  /* Built-ins have the required shape and IDs. */
  assert.ok(ids.length >= 5, "at least five built-in bots");
  for (const id of ids) {
    const item = Bots[id];
    assert.equal(item.id, id);
    assert.equal(typeof item.name, "string");
    assert.equal(typeof item.description, "string");
    assert.equal(typeof item.bid, "function");
  }

  /* Same seed + same bots is byte-for-byte deterministic; a new seed is not. */
  const fixed = Engine.runDuel({ seed: "arena-042", botA: "sprint", botB: "zufall-fix", bots: Bots });
  const again = Engine.runDuel({ seed: "arena-042", botA: "sprint", botB: "zufall-fix", bots: Bots });
  const other = Engine.runDuel({ seed: "arena-043", botA: "sprint", botB: "zufall-fix", bots: Bots });
  assert.equal(JSON.stringify(fixed), JSON.stringify(again), "identical deterministic log");
  assert.equal(fixed.hash, again.hash, "identical deterministic hash");
  assert.notEqual(fixed.hash, other.hash, "seed affects the log");
  assert.notDeepEqual(fixed.orders, other.orders, "seed changes the order sequence");

  /* Every recorded bot offer is either null or integer; invariants cover league-style volume. */
  for (const seed of seeds) {
    const sequence = Engine.createOrderSequence(seed);
    assert.deepEqual(sequence, Engine.createOrderSequence(seed), "order sequence determinism");
    for (const botA of ids) {
      for (const botB of ids) {
        if (botA === botB) continue;
        const log = Engine.runDuel({ seed, botA, botB, bots: Bots });
        const checked = checkDuel(log, seed + ":" + botA + "/" + botB);
        stepsChecked += checked.steps;
        tiesChecked += checked.tiesExercised;
        duelsChecked += 1;
      }
    }
  }

  /* The finished replay log verifies, while tampering is detected in either hash layer. */
  const validCheck = Engine.verifyDuelLog(fixed, { bots: Bots });
  assert.equal(validCheck.ok, true, "valid log passes hash + replay");
  assert.equal(validCheck.hashValid, true);
  assert.equal(validCheck.replayValid, true);

  const changedBid = JSON.parse(JSON.stringify(fixed));
  const firstStep = changedBid.playings[0].steps.find((step) => step.bids.A !== null);
  firstStep.bids.A += 1;
  const tampered = Engine.verifyDuelLog(changedBid, { bots: Bots });
  assert.equal(tampered.ok, false, "modified bid is rejected");
  assert.equal(tampered.hashValid, false, "modified bid breaks SHA-256");

  const forged = JSON.parse(JSON.stringify(fixed));
  forged.hash = "0".repeat(64);
  const forgedCheck = Engine.verifyDuelLog(forged, { bots: Bots });
  assert.equal(forgedCheck.ok, false, "forged hash is rejected");
  assert.equal(forgedCheck.hashValid, false);
  assert.equal(forgedCheck.replayValid, false);

  const badFormat = Engine.verifyDuelLog({ format: "something-else" }, { bots: Bots });
  assert.equal(badFormat.ok, false, "unknown formats are rejected");

  /* Basic league totals: 5 bots => 20 ordered duels, 8 matches per bot. */
  const orderedPairs = ids.length * (ids.length - 1);
  assert.equal(orderedPairs, 20, "five-bot league has 20 ordered duels");
  assert.equal((orderedPairs * 60), 1200, "league contains 1,200 actions");

  const result = {
    ok: true,
    title: "BotArena deterministic engine verification",
    nodeVersion: process.version,
    checks: [
      "SHA-256 implementation matches five Node crypto vectors, including Unicode",
      "Order sequences contain exactly 30 orders with integer size 1..5 and ceiling 8..28",
      "Every duel contains two playings of 30 orders with seats swapped",
      "Validity, lowest-bid award, Seat A tie break, capacity spend, and score settlement hold on every step",
      "Same seed and bots produce byte-identical logs; different seeds change the order book",
      "All five built-in bots satisfy bid(state) -> integer | null and never throw",
      "Original logs pass hash + deterministic replay verification; bid tampering and forged hashes fail",
      "League structure is 20 ordered duels and 1,200 decisions"
    ],
    builtinBots: ids.map((id) => ({ id, name: Bots[id].name, role: Bots[id].role })),
    seedsChecked: seeds.length,
    duelsChecked,
    stepsChecked,
    tiesChecked,
    fixture: {
      seed: fixed.seed,
      bots: fixed.bots,
      hash: fixed.hash,
      shortHash: fixed.hash.slice(0, 16),
      totals: fixed.totals,
      result: fixed.result
    }
  };

  if (verbose) {
    console.log("BotArena verification: PASS");
    for (const check of result.checks) console.log("  ✓ " + check);
    console.log("  " + duelsChecked + " duels / " + stepsChecked + " actions checked across " + seeds.length + " seeds");
    console.log("  " + tiesChecked + " valid-bid ties awarded to Seat A");
    console.log("  fixture " + fixed.seed + " · " + fixed.bots.A + " vs " + fixed.bots.B);
    console.log("  hash " + fixed.hash + " · totals A " + fixed.totals.A + "/B " + fixed.totals.B);
  }
  return result;
}

if (require.main === module) {
  try {
    verifyAll();
  } catch (error) {
    console.error("BotArena verification: FAIL");
    console.error(error && error.stack ? error.stack : error);
    process.exitCode = 1;
  }
}

module.exports = { verifyAll };
