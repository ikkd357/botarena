/*
 * BotArena deterministic duel engine.
 * This file is deliberately dependency-free and works in browsers and Node.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.BotArenaEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var FORMAT = "botarena.duel-log";
  var VERSION = 1;
  var TOTAL_ORDERS = 30;
  var START_CAPACITY = 24;
  var COST_PER_UNIT = 3;

  function normalizeSeed(seed) {
    var value = seed == null ? "" : String(seed).trim();
    return value || "botarena-001";
  }

  /* A small, fully specified 32-bit mixing PRNG. No Math.random is used. */
  function hashString(text) {
    var h = 2166136261 >>> 0;
    var value = String(text);
    for (var i = 0; i < value.length; i += 1) {
      h ^= value.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h ^= h >>> 16;
    h = Math.imul(h, 2246822507);
    h ^= h >>> 13;
    h = Math.imul(h, 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  }

  function mulberry32(seed) {
    var state = seed >>> 0;
    return function () {
      state = (state + 0x6d2b79f5) >>> 0;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createOrderSequence(seed) {
    var normalized = normalizeSeed(seed);
    var random = mulberry32(hashString(normalized + "|orders|v1"));
    var orders = [];
    for (var index = 0; index < TOTAL_ORDERS; index += 1) {
      var size = 1 + Math.floor(random() * 5);
      var cost = size * COST_PER_UNIT;
      /* Every order can be profitable at its ceiling: max(8, cost + 1)..28. */
      var minimumCeiling = Math.max(8, cost + 1);
      var ceiling =
        minimumCeiling + Math.floor(random() * (28 - minimumCeiling + 1));
      orders.push({
        orderNumber: index + 1,
        size: size,
        ceiling: ceiling,
        cost: cost
      });
    }
    return orders;
  }

  function botFunction(registry, botId) {
    if (!registry || !Object.prototype.hasOwnProperty.call(registry, botId)) {
      throw new Error("Unknown bot: " + botId);
    }
    var entry = registry[botId];
    if (typeof entry === "function") return entry;
    if (entry && typeof entry.bid === "function") return entry.bid.bind(entry);
    throw new Error("Bot has no bid(state) function: " + botId);
  }

  function publicState(seed, order, orderIndex, playingNumber, seat, botId, opponentId, capacity, score) {
    return {
      seed: seed,
      playing: playingNumber,
      totalPlayings: 2,
      seat: seat,
      botId: botId,
      opponentId: opponentId,
      orderIndex: orderIndex,
      orderNumber: orderIndex + 1,
      ordersLeft: TOTAL_ORDERS - orderIndex,
      totalOrders: TOTAL_ORDERS,
      order: { size: order.size, ceiling: order.ceiling },
      capacity: capacity,
      score: score,
      costPerUnit: COST_PER_UNIT
    };
  }

  function inspectBid(rawBid, order, capacity) {
    var cost = order.cost;
    var value = rawBid === null || rawBid === undefined ? null : rawBid;
    if (value === null) return { value: null, valid: false, reason: "passed" };
    if (typeof value !== "number" || !Number.isSafeInteger(value)) {
      return { value: value, valid: false, reason: "not-an-integer" };
    }
    if (capacity < order.size) {
      return { value: value, valid: false, reason: "insufficient-capacity" };
    }
    if (value <= cost) {
      return { value: value, valid: false, reason: "bid-not-above-cost" };
    }
    if (value > order.ceiling) {
      return { value: value, valid: false, reason: "bid-above-ceiling" };
    }
    return { value: value, valid: true, reason: "valid" };
  }

  function simulatePlaying(seed, orders, playingIndex, seats, registry) {
    var capacity = { A: START_CAPACITY, B: START_CAPACITY };
    var scores = { A: 0, B: 0 };
    var steps = [];
    var bidFns = {
      A: botFunction(registry, seats.A),
      B: botFunction(registry, seats.B)
    };

    for (var orderIndex = 0; orderIndex < orders.length; orderIndex += 1) {
      var order = orders[orderIndex];
      var capacityBefore = { A: capacity.A, B: capacity.B };
      var scoresBefore = { A: scores.A, B: scores.B };

      var stateA = publicState(
        seed,
        order,
        orderIndex,
        playingIndex + 1,
        "A",
        seats.A,
        seats.B,
        capacity.A,
        scores.A
      );
      var stateB = publicState(
        seed,
        order,
        orderIndex,
        playingIndex + 1,
        "B",
        seats.B,
        seats.A,
        capacity.B,
        scores.B
      );

      var rawA;
      var rawB;
      var errorA = null;
      var errorB = null;
      try {
        rawA = bidFns.A(stateA);
      } catch (error) {
        rawA = null;
        errorA = String(error && error.message ? error.message : error);
      }
      try {
        rawB = bidFns.B(stateB);
      } catch (error) {
        rawB = null;
        errorB = String(error && error.message ? error.message : error);
      }

      var bidA = inspectBid(rawA, order, capacity.A);
      var bidB = inspectBid(rawB, order, capacity.B);
      bidA.valid = bidA.valid && !errorA;
      bidB.valid = bidB.valid && !errorB;
      if (errorA) bidA.reason = "bot-error";
      if (errorB) bidB.reason = "bot-error";

      var winner = null;
      var reason = "no-valid-bid";
      if (bidA.valid && bidB.valid) {
        if (bidA.value <= bidB.value) {
          winner = "A";
          reason = bidA.value === bidB.value ? "tie-seat-a" : "lowest-valid-bid";
        } else {
          winner = "B";
          reason = "lowest-valid-bid";
        }
      } else if (bidA.valid) {
        winner = "A";
        reason = "only-valid-bid";
      } else if (bidB.valid) {
        winner = "B";
        reason = "only-valid-bid";
      }

      var roundPoints = { A: 0, B: 0 };
      if (winner) {
        capacity[winner] -= order.size;
        roundPoints[winner] = (winner === "A" ? bidA.value : bidB.value) - order.cost;
        scores[winner] += roundPoints[winner];
      }

      steps.push({
        playing: playingIndex + 1,
        orderIndex: orderIndex,
        orderNumber: orderIndex + 1,
        size: order.size,
        cost: order.cost,
        ceiling: order.ceiling,
        seats: { A: seats.A, B: seats.B },
        bids: {
          A: Number.isSafeInteger(bidA.value) ? bidA.value : null,
          B: Number.isSafeInteger(bidB.value) ? bidB.value : null
        },
        valid: { A: bidA.valid, B: bidB.valid },
        bidStatus: { A: bidA.reason, B: bidB.reason },
        winner: winner,
        winnerBotId: winner ? seats[winner] : null,
        reason: reason,
        roundPoints: roundPoints,
        capacityBefore: capacityBefore,
        capacityAfter: { A: capacity.A, B: capacity.B },
        scoresBefore: scoresBefore,
        scoresAfter: { A: scores.A, B: scores.B },
        botErrors: { A: errorA, B: errorB }
      });
    }

    return {
      playing: playingIndex + 1,
      seats: { A: seats.A, B: seats.B },
      startingCapacity: START_CAPACITY,
      steps: steps,
      finalCapacity: { A: capacity.A, B: capacity.B },
      scores: { A: scores.A, B: scores.B }
    };
  }

  /*
   * Run one complete duel: one 30-order sequence, played twice with seats swapped.
   * bots is a registry keyed by the IDs supplied as botA and botB.
   */
  function runDuel(options) {
    options = options || {};
    var seed = normalizeSeed(options.seed);
    var registry = options.bots || {};
    var botA = String(options.botA || "A");
    var botB = String(options.botB || "B");
    var orders = createOrderSequence(seed);
    var playings = [
      simulatePlaying(seed, orders, 0, { A: botA, B: botB }, registry),
      simulatePlaying(seed, orders, 1, { A: botB, B: botA }, registry)
    ];
    var first = playings[0].scores;
    var second = playings[1].scores;
    var totals = {
      A: first.A + second.B,
      B: first.B + second.A
    };
    var log = {
      format: FORMAT,
      version: VERSION,
      seed: seed,
      bots: { A: botA, B: botB },
      rules: {
        ordersPerPlaying: TOTAL_ORDERS,
        playings: 2,
        startingCapacity: START_CAPACITY,
        costPerUnit: COST_PER_UNIT,
        tieBreak: "seat-A"
      },
      orders: orders,
      playings: playings,
      totals: totals,
      result: totals.A > totals.B ? "A" : totals.B > totals.A ? "B" : "draw"
    };
    log.hash = hashDuel(log);
    return log;
  }

  function stableStringify(value) {
    if (value === null || typeof value !== "object") return JSON.stringify(value);
    if (Array.isArray(value)) {
      return "[" + value.map(function (item) {
        var encoded = stableStringify(item);
        return encoded === undefined ? "null" : encoded;
      }).join(",") + "]";
    }
    var keys = Object.keys(value).sort();
    var parts = [];
    keys.forEach(function (key) {
      if (typeof value[key] === "undefined" || typeof value[key] === "function") return;
      var encoded = stableStringify(value[key]);
      if (typeof encoded !== "undefined") parts.push(JSON.stringify(key) + ":" + encoded);
    });
    return "{" + parts.join(",") + "}";
  }

  function withoutHash(log) {
    var copy = {};
    Object.keys(log || {}).forEach(function (key) {
      if (key !== "hash") copy[key] = log[key];
    });
    return copy;
  }

  /* Minimal synchronous SHA-256 so file:// and Node use the same code path. */
  function sha256(text) {
    var bytes = [];
    var input = String(text);
    for (var position = 0; position < input.length; position += 1) {
      var code = input.charCodeAt(position);
      if (code >= 0xd800 && code <= 0xdbff && position + 1 < input.length) {
        var next = input.charCodeAt(position + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
          position += 1;
        }
      }
      if (code < 0x80) bytes.push(code);
      else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 63));
      else if (code < 0x10000) {
        bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
      } else {
        bytes.push(
          0xf0 | (code >> 18),
          0x80 | ((code >> 12) & 63),
          0x80 | ((code >> 6) & 63),
          0x80 | (code & 63)
        );
      }
    }
    var bitLength = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    var high = Math.floor(bitLength / 4294967296);
    var low = bitLength >>> 0;
    bytes.push(
      (high >>> 24) & 255,
      (high >>> 16) & 255,
      (high >>> 8) & 255,
      high & 255,
      (low >>> 24) & 255,
      (low >>> 16) & 255,
      (low >>> 8) & 255,
      low & 255
    );

    var constants = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
      0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
      0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
      0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
      0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
      0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
      0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
      0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
      0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    var hash = [
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    ];
    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }

    for (var offset = 0; offset < bytes.length; offset += 64) {
      var words = new Array(64);
      for (var i = 0; i < 16; i += 1) {
        var cursor = offset + i * 4;
        words[i] =
          ((bytes[cursor] << 24) |
            (bytes[cursor + 1] << 16) |
            (bytes[cursor + 2] << 8) |
            bytes[cursor + 3]) >>> 0;
      }
      for (var w = 16; w < 64; w += 1) {
        var s0 = rightRotate(words[w - 15], 7) ^ rightRotate(words[w - 15], 18) ^ (words[w - 15] >>> 3);
        var s1 = rightRotate(words[w - 2], 17) ^ rightRotate(words[w - 2], 19) ^ (words[w - 2] >>> 10);
        words[w] = (words[w - 16] + s0 + words[w - 7] + s1) >>> 0;
      }
      var a = hash[0], b = hash[1], c = hash[2], d = hash[3];
      var e = hash[4], f = hash[5], g = hash[6], h = hash[7];
      for (var round = 0; round < 64; round += 1) {
        var sum1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
        var choice = (e & f) ^ (~e & g);
        var temp1 = (h + sum1 + choice + constants[round] + words[round]) >>> 0;
        var sum0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
        var majority = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (sum0 + majority) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      hash[0] = (hash[0] + a) >>> 0; hash[1] = (hash[1] + b) >>> 0;
      hash[2] = (hash[2] + c) >>> 0; hash[3] = (hash[3] + d) >>> 0;
      hash[4] = (hash[4] + e) >>> 0; hash[5] = (hash[5] + f) >>> 0;
      hash[6] = (hash[6] + g) >>> 0; hash[7] = (hash[7] + h) >>> 0;
    }
    return hash.map(function (word) {
      return word.toString(16).padStart(8, "0");
    }).join("");
  }

  function hashDuel(log) {
    return sha256(stableStringify(withoutHash(log)));
  }

  function flattenSteps(log) {
    var steps = [];
    for (var p = 0; p < log.playings.length; p += 1) {
      for (var s = 0; s < log.playings[p].steps.length; s += 1) {
        var step = log.playings[p].steps[s];
        steps.push({
          actionNumber: steps.length + 1,
          playingIndex: p,
          step: step
        });
      }
    }
    return steps;
  }

  function verifyDuelLog(log, options) {
    var result = {
      ok: false,
      hashValid: false,
      replayValid: false,
      structureValid: false,
      calculatedHash: null,
      errors: []
    };
    try {
      if (!log || typeof log !== "object") throw new Error("The imported value is not a JSON object.");
      if (log.format !== FORMAT) throw new Error("Unsupported log format.");
      if (log.version !== VERSION) throw new Error("Unsupported log version.");
      result.structureValid = true;
      result.calculatedHash = hashDuel(log);
      result.hashValid =
        typeof log.hash === "string" &&
        /^[a-f0-9]{64}$/.test(log.hash) &&
        result.calculatedHash === log.hash;
      if (!result.hashValid) result.errors.push("SHA-256 does not match the log contents.");

      var replayed = runDuel({
        seed: log.seed,
        botA: log.bots && log.bots.A,
        botB: log.bots && log.bots.B,
        bots: options && options.bots
      });
      result.replayValid =
        stableStringify(withoutHash(log)) === stableStringify(withoutHash(replayed)) &&
        log.hash === replayed.hash;
      if (!result.replayValid) {
        result.errors.push("Replaying the seed with these bots produces a different log.");
      }
      result.ok = result.structureValid && result.hashValid && result.replayValid;
    } catch (error) {
      result.errors.push(String(error && error.message ? error.message : error));
    }
    return result;
  }

  return {
    FORMAT: FORMAT,
    VERSION: VERSION,
    TOTAL_ORDERS: TOTAL_ORDERS,
    START_CAPACITY: START_CAPACITY,
    COST_PER_UNIT: COST_PER_UNIT,
    normalizeSeed: normalizeSeed,
    hashString: hashString,
    mulberry32: mulberry32,
    createOrderSequence: createOrderSequence,
    runDuel: runDuel,
    flattenSteps: flattenSteps,
    stableStringify: stableStringify,
    sha256: sha256,
    hashDuel: hashDuel,
    verifyDuelLog: verifyDuelLog
  };
});
