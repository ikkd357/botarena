(function () {
  "use strict";

  var Engine = window.BotArenaEngine;
  var BOTS = window.BotArenaBots;
  var BOT_IDS = Object.keys(BOTS);
  var root = document.getElementById("app");
  var toastTimer = null;
  var arenaTimer = null;
  var replayTimer = null;

  var state = {
    view: "arena",
    arena: null,
    replay: null,
    league: null,
    leagueSeed: "league-2026",
    leagueSeedDraft: "league-2026",
    comparison: null,
    compareSeed: "compare-2026",
    compareSeedDraft: "compare-2026",
    compareX: "taktik-v1",
    compareY: "taktik-v2",
    importText: "",
    importResult: null,
    importedLog: null
  };

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function bot(id) {
    return BOTS[id] || {
      id: id,
      name: id,
      role: "Unknown bot",
      mark: "?",
      accent: "#9ba6b8",
      description: "This bot is not installed."
    };
  }

  function shortHash(hash) {
    return String(hash || "").slice(0, 16);
  }

  function formatSigned(value) {
    return (value > 0 ? "+" : "") + value;
  }

  function options(selected, exclude) {
    return BOT_IDS.map(function (id) {
      var item = bot(id);
      var disabled = exclude && id === exclude ? " disabled" : "";
      return (
        '<option value="' +
        esc(id) +
        '"' +
        (id === selected ? " selected" : "") +
        disabled +
        ">" +
        esc(item.name) +
        " · " +
        esc(item.role) +
        "</option>"
      );
    }).join("");
  }

  function icon(name) {
    var paths = {
      back: '<path d="M15 5 8 12l7 7M8 12h12"/>',
      forward: '<path d="m9 5 7 7-7 7M16 12H4"/>',
      play: '<path d="m9 6 9 6-9 6V6Z" fill="currentColor" stroke="none"/>',
      pause: '<path d="M8 6v12M16 6v12"/>',
      reset: '<path d="M5 8V4m0 0h4M5 4l3 3a7 7 0 1 1-2 7"/>',
      arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
      check: '<path d="m5 12 4 4L19 6"/>',
      download: '<path d="M12 4v11m0 0 4-4m-4 4-4-4M5 19h14"/>',
      upload: '<path d="M12 16V5m0 0 4 4m-4-4L8 9M5 19h14"/>',
      dice: '<path d="M5 5h14v14H5zM8.5 8.5h.01m7 0h.01m-7 7h.01m7 0h.01M12 12h.01"/>',
      replay: '<path d="M5 8V4m0 0h4M5 4l3 3a7 7 0 1 1-2 7"/>'
    };
    var content =
      paths[name] ||
      '<circle cx="12" cy="12" r="7"/><path d="M12 9v4m0 3h.01"/>';
    return (
      '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      content +
      "</svg>"
    );
  }

  function showToast(message) {
    var toast = document.getElementById("toast");
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toast.classList.remove("is-visible");
    }, 2600);
  }

  function stopArenaPlayback() {
    if (arenaTimer) window.clearInterval(arenaTimer);
    arenaTimer = null;
    if (state.arena) state.arena.playing = false;
  }

  function stopReplayPlayback() {
    if (replayTimer) window.clearInterval(replayTimer);
    replayTimer = null;
    if (state.replay) state.replay.playing = false;
  }

  function stopAllPlayback() {
    stopArenaPlayback();
    stopReplayPlayback();
  }

  function makeLog(seed, botA, botB) {
    return Engine.runDuel({
      seed: seed,
      botA: botA,
      botB: botB,
      bots: BOTS
    });
  }

  function startArena(seed, botA, botB) {
    stopArenaPlayback();
    var safeA = BOTS[botA] ? botA : BOT_IDS[0];
    var safeB = BOTS[botB] && botB !== safeA ? botB : BOT_IDS.find(function (id) { return id !== safeA; });
    var normalized = Engine.normalizeSeed(seed);
    state.arena = {
      seed: normalized,
      seedDraft: normalized,
      botA: safeA,
      botB: safeB,
      log: makeLog(normalized, safeA, safeB),
      cursor: 0,
      playing: false
    };
  }

  function ensureReplay(seed, botA, botB, cursor) {
    stopReplayPlayback();
    var safeA = BOTS[botA] ? botA : BOT_IDS[0];
    var safeB = BOTS[botB] && botB !== safeA ? botB : BOT_IDS.find(function (id) { return id !== safeA; });
    var normalized = Engine.normalizeSeed(seed);
    var log = makeLog(normalized, safeA, safeB);
    state.replay = {
      seed: normalized,
      botA: safeA,
      botB: safeB,
      form: {
        seed: normalized,
        botA: safeA,
        botB: safeB
      },
      log: log,
      cursor: Math.max(0, Math.min(60, Number(cursor) || 0)),
      playing: false
    };
  }

  function computeLeague(seed) {
    var normalized = Engine.normalizeSeed(seed);
    var rows = {};
    BOT_IDS.forEach(function (id) {
      rows[id] = {
        id: id,
        played: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        points: 0,
        scoreTotal: 0,
        orderWins: 0,
        orderRevenue: 0
      };
    });
    var fixtures = [];

    /* Ordered pairs: each unordered pair appears once in each seat order. */
    BOT_IDS.forEach(function (botA) {
      BOT_IDS.forEach(function (botB) {
        if (botA === botB) return;
        var log = makeLog(normalized, botA, botB);
        var a = rows[botA];
        var b = rows[botB];
        a.played += 1;
        b.played += 1;
        a.scoreTotal += log.totals.A;
        b.scoreTotal += log.totals.B;

        var orderWins = { A: 0, B: 0 };
        var orderRevenue = { A: 0, B: 0 };
        log.playings.forEach(function (playing) {
          playing.steps.forEach(function (step) {
            if (step.winner) {
              orderWins[step.winner] += 1;
              orderRevenue[step.winner] += step.roundPoints[step.winner];
            }
          });
        });
        a.orderWins += orderWins.A;
        b.orderWins += orderWins.B;
        a.orderRevenue += orderRevenue.A;
        b.orderRevenue += orderRevenue.B;

        var result;
        if (log.result === "A") {
          a.wins += 1;
          b.losses += 1;
          a.points += 3;
          result = "win";
        } else if (log.result === "B") {
          b.wins += 1;
          a.losses += 1;
          b.points += 3;
          result = "loss";
        } else {
          a.draws += 1;
          b.draws += 1;
          a.points += 1;
          b.points += 1;
          result = "draw";
        }
        fixtures.push({
          botA: botA,
          botB: botB,
          scoreA: log.totals.A,
          scoreB: log.totals.B,
          result: result,
          hash: log.hash
        });
      });
    });

    var standings = BOT_IDS.map(function (id) {
      var row = rows[id];
      row.average = row.scoreTotal / row.played;
      row.ordersPlayed = row.played * 60;
      row.orderConversion = (row.orderWins / row.ordersPlayed) * 100;
      return row;
    }).sort(function (a, b) {
      return b.points - a.points || b.wins - a.wins || b.average - a.average || a.id.localeCompare(b.id);
    });
    standings.forEach(function (row, index) {
      row.rank = index + 1;
    });
    return {
      seed: normalized,
      standings: standings,
      fixtures: fixtures,
      duelCount: fixtures.length,
      actionCount: fixtures.length * 60
    };
  }

  function candidateOrderResult(log, playingIndex, orderIndex, seatOrder) {
    var originalBot = seatOrder === "A" ? log.bots.A : log.bots.B;
    var step = log.playings[playingIndex].steps[orderIndex];
    var candidateSeat = playingIndex === 0 ? seatOrder : seatOrder === "A" ? "B" : "A";
    return {
      won: step.winnerBotId === originalBot,
      points: step.roundPoints[candidateSeat],
      bid: step.bids[candidateSeat],
      opponentBid: step.bids[candidateSeat === "A" ? "B" : "A"],
      winnerBotId: step.winnerBotId
    };
  }

  function computeComparison(xId, yId, seedBase) {
    var safeX = BOTS[xId] ? xId : BOT_IDS[0];
    var safeY = BOTS[yId] && yId !== safeX ? yId : BOT_IDS.find(function (id) { return id !== safeX; });
    var opponents = BOT_IDS.filter(function (id) {
      return id !== safeX && id !== safeY;
    });
    var base = Engine.normalizeSeed(seedBase);
    var seeds = [1, 2, 3].map(function (number) {
      return base + "-" + number;
    });
    var byOpponent = opponents.map(function (opponentId) {
      return { id: opponentId, xScore: 0, yScore: 0, xDuelWins: 0, yDuelWins: 0, duels: 0 };
    });
    var changes = [];
    var totalX = 0;
    var totalY = 0;
    var duelCount = 0;

    opponents.forEach(function (opponentId, opponentIndex) {
      var bucket = byOpponent[opponentIndex];
      seeds.forEach(function (seed, seedIndex) {
        ["A", "B"].forEach(function (seatOrder) {
          var xFirst = seatOrder === "A";
          var logX = makeLog(seed, xFirst ? safeX : opponentId, xFirst ? opponentId : safeX);
          var logY = makeLog(seed, xFirst ? safeY : opponentId, xFirst ? opponentId : safeY);
          var xKey = xFirst ? "A" : "B";
          var yKey = xFirst ? "A" : "B";
          var xScore = logX.totals[xKey];
          var yScore = logY.totals[yKey];
          bucket.xScore += xScore;
          bucket.yScore += yScore;
          bucket.xDuelWins += logX.result === xKey ? 1 : 0;
          bucket.yDuelWins += logY.result === yKey ? 1 : 0;
          bucket.duels += 1;
          totalX += xScore;
          totalY += yScore;
          duelCount += 1;

          for (var playingIndex = 0; playingIndex < 2; playingIndex += 1) {
            for (var orderIndex = 0; orderIndex < 30; orderIndex += 1) {
              var rx = candidateOrderResult(logX, playingIndex, orderIndex, seatOrder);
              var ry = candidateOrderResult(logY, playingIndex, orderIndex, seatOrder);
              if (rx.won !== ry.won || rx.points !== ry.points) {
                var step = logX.playings[playingIndex].steps[orderIndex];
                changes.push({
                  seed: seed,
                  seedNumber: seedIndex + 1,
                  opponentId: opponentId,
                  seatOrder: seatOrder,
                  playing: playingIndex + 1,
                  orderNumber: orderIndex + 1,
                  size: step.size,
                  ceiling: step.ceiling,
                  xResult: rx,
                  yResult: ry
                });
              }
            }
          }
        });
      });
    });

    return {
      xId: safeX,
      yId: safeY,
      baseSeed: base,
      seeds: seeds,
      opponents: opponents,
      byOpponent: byOpponent,
      totalX: totalX,
      totalY: totalY,
      difference: totalX - totalY,
      duelCount: duelCount,
      changes: changes
    };
  }

  function renderTabSelection() {
    document.querySelectorAll("[data-action='navigate']").forEach(function (button) {
      var active = button.getAttribute("data-view") === state.view;
      if (button.closest(".tabs")) {
        button.classList.toggle("is-active", active);
        if (active) button.setAttribute("aria-current", "page");
        else button.removeAttribute("aria-current");
      }
    });
  }

  function botIdentity(id, seat, compact) {
    var item = bot(id);
    return (
      '<span class="bot-identity' +
      (compact ? " is-compact" : "") +
      '" style="--bot:' +
      item.accent +
      '">' +
      '<span class="bot-mark">' +
      esc(item.mark) +
      "</span>" +
      '<span class="bot-name-wrap"><strong>' +
      esc(item.name) +
      "</strong>" +
      (seat ? '<small>Seat ' + esc(seat) + "</small>" : "") +
      "</span></span>"
    );
  }

  function proofStrip(seed, hash, replayStyle) {
    return (
      '<div class="proof-strip' +
      (replayStyle ? " proof-strip-large" : "") +
      '">' +
      '<div class="proof-block proof-seed"><span class="proof-label"><i></i> Duel seed</span><strong class="proof-value">' +
      esc(seed) +
      "</strong></div>" +
      '<div class="proof-cross" aria-hidden="true">×</div>' +
      '<div class="proof-block proof-hash"><span class="proof-label"><i></i> SHA-256 duel fingerprint</span><strong class="proof-value">' +
      esc(shortHash(hash)) +
      '</strong><span class="proof-tail">…' +
      esc(String(hash).slice(-8)) +
      "</span></div>" +
      '<div class="proof-seal">' +
      icon("check") +
      '<span><strong>Replay locked</strong><small>Same seed, same 60 decisions</small></span></div>' +
      "</div>"
    );
  }

  function pageIntro(kicker, title, copy, extraClass) {
    return (
      '<div class="page-intro ' +
      (extraClass || "") +
      '"><div><span class="kicker"><i></i>' +
      esc(kicker) +
      "</span><h1>" +
      title +
      "</h1><p>" +
      copy +
      "</p></div></div>"
    );
  }

  function arenaRunningState(log, cursor) {
    var flat = Engine.flattenSteps(log);
    var totals = { A: 0, B: 0 }; // Keyed by the selected bots, not the current seat.
    for (var i = 0; i < cursor; i += 1) {
      var step = flat[i].step;
      if (step.winner) {
        var selectedKey = step.winnerBotId === log.bots.A ? "A" : "B";
        totals[selectedKey] += step.roundPoints[step.winner];
      }
    }
    return { flat: flat, totals: totals };
  }

  function bidMarkup(step, seat, cursor, previewOrder, log) {
    var id = step.seats[seat];
    var item = bot(id);
    var isWinner = cursor > 0 && step.winner === seat;
    var raw = step.bids[seat];
    var valid = cursor > 0 && step.valid && step.valid[seat];
    var main;
    var detail;
    if (cursor === 0) {
      main = '<span class="sealed-bid">SEALED</span>';
      detail = "Hidden until the step is revealed";
    } else if (raw === null) {
      main = '<span class="pass-bid">PASS</span>';
      detail = valid ? "Valid bidding" : step.bidStatus[seat] === "passed" ? "No bid submitted" : "Invalid · " + step.bidStatus[seat].replace(/-/g, " ");
    } else {
      main = '<span class="bid-number">' + esc(raw) + '</span><span class="bid-unit">PTS</span>';
      if (valid) {
        detail = step.cost + " < " + raw + " ≤ " + step.ceiling + " · cleared";
      } else {
        detail = "Invalid · " + step.bidStatus[seat].replace(/-/g, " ");
      }
    }
    return (
      '<article class="bid-card' +
      (isWinner ? " is-winner" : "") +
      (cursor > 0 && !valid ? " is-pass" : "") +
      '" style="--bot:' +
      item.accent +
      '">' +
      '<div class="bid-card-top">' +
      botIdentity(id, seat, true) +
      '<span class="bid-state">' +
      (isWinner
        ? icon("check") + " Winner"
        : cursor === 0
          ? "Awaiting reveal"
          : valid
            ? "Valid bid"
            : "Not eligible") +
      "</span></div>" +
      '<div class="bid-reading">' +
      main +
      "</div>" +
      '<div class="bid-detail">' +
      detail +
      "</div>" +
      "</article>"
    );
  }

  function orderTicket(step, cursor, previewOrder, log) {
    var order = cursor === 0 ? previewOrder : step;
    var playing = cursor === 0 ? 1 : step.playing;
    var orderNumber = cursor === 0 ? 1 : step.orderNumber;
    var seats = cursor === 0 ? log.bots : step.seats;
    return (
      '<article class="order-ticket">' +
      '<div class="ticket-top"><span>DELIVERY ORDER</span><strong>#' +
      String(orderNumber).padStart(2, "0") +
      "</strong></div>" +
      '<div class="ticket-metric"><strong>' +
      esc(order.size) +
      '</strong><span>units</span></div>' +
      '<div class="ticket-line"><span>Price ceiling</span><b>' +
      esc(order.ceiling) +
      " pts</b></div>" +
      '<div class="ticket-line"><span>Base cost</span><b>' +
      esc(order.size * Engine.COST_PER_UNIT) +
      " pts</b></div>" +
      '<div class="ticket-foot">Playing ' +
      playing +
      " of 2<br>" +
      esc(bot(seats.A).name) +
      " in A · " +
      esc(bot(seats.B).name) +
      " in B</div>" +
      "</article>"
    );
  }

  function outcomeCopy(step, cursor, log, total) {
    if (cursor === 0) {
      return {
        tone: "idle",
        eyebrow: "Sealed bids",
        title: "The next order is ready.",
        detail: "Press step or play. Neither bot can see the other's bid."
      };
    }
    var winnerName = step.winnerBotId ? bot(step.winnerBotId).name : "";
    if (step.reason === "no-valid-bid") {
      return {
        tone: "unsold",
        eyebrow: "No valid bid",
        title: "Nobody takes the order.",
        detail: "Both bids were passes or failed a rule. No capacity or score moves."
      };
    }
    if (step.reason === "tie-seat-a") {
      return {
        tone: "won",
        eyebrow: "Tie · Seat A prevails",
        title: winnerName + " wins at " + step.bids.A + " points.",
        detail:
          "Both bids were valid and equal. The standing rule gives this order to Seat A, " +
          winnerName +
          "."
      };
    }
    if (step.reason === "only-valid-bid") {
      return {
        tone: "won",
        eyebrow: "Only valid bid",
        title: winnerName + " wins at " + (step.winner === "A" ? step.bids.A : step.bids.B) + " points.",
        detail: "The other seat passed or submitted an invalid bid, so this bid takes the order."
      };
    }
    return {
      tone: "won",
      eyebrow: "Lowest valid bid",
      title: winnerName + " wins at " + (step.winner === "A" ? step.bids.A : step.bids.B) + " points.",
      detail:
        "Bid " +
        (step.winner === "A" ? step.bids.A : step.bids.B) +
        " beats " +
        (step.winner === "A" ? step.bids.B : step.bids.A) +
        " after both pass the cost, ceiling, and capacity tests."
    };
  }

  function renderArena() {
    var a = state.arena;
    var log = a.log;
    var cursor = a.cursor;
    var progress = arenaRunningState(log, cursor);
    var flat = progress.flat;
    var total = flat.length;
    var active = cursor > 0 ? flat[cursor - 1].step : null;
    var previewOrder = log.orders[0];
    var displayStep =
      active || {
        playing: 1,
        orderNumber: 1,
        size: previewOrder.size,
        ceiling: previewOrder.ceiling,
        cost: previewOrder.cost,
        seats: log.bots,
        bids: { A: null, B: null },
        valid: { A: false, B: false },
        bidStatus: { A: "passed", B: "passed" },
        winner: null,
        winnerBotId: null,
        capacityAfter: { A: Engine.START_CAPACITY, B: Engine.START_CAPACITY },
        scoresAfter: { A: 0, B: 0 },
        roundPoints: { A: 0, B: 0 }
      };
    var result = outcomeCopy(displayStep, cursor, log, total);
    var atEnd = cursor === total;
    var matchResult =
      log.result === "draw"
        ? "Draw"
        : bot(log.result === "A" ? log.bots.A : log.bots.B).name + " wins the duel";
    var progressPercent = (cursor / total) * 100;
    var capacityA = displayStep.capacityAfter.A;
    var capacityB = displayStep.capacityAfter.B;

    return (
      '<section class="view view-arena" aria-labelledby="arena-title">' +
      pageIntro(
        "REPLAY-PROVEN DUELS",
        '<span id="arena-title">Every point leaves a trace.</span>',
        "Two bots. Thirty delivery orders. One repeating order book, two swapped seats.",
        "arena-intro"
      ) +
      '<div class="arena-intro-side">' +
      proofStrip(log.seed, log.hash, false) +
      "</div>" +
      '<div class="arena-layout">' +
      '<section class="panel setup-panel" aria-label="Duel setup">' +
      '<div class="setup-bot setup-bot-a" style="--bot:' +
      bot(a.botA).accent +
      '"><span class="seat-tag">Seat A</span>' +
      botIdentity(a.botA, null, false) +
      '<label for="arena-bot-a">Choose bot</label><select id="arena-bot-a" aria-label="Bot in Seat A">' +
      options(a.botA, a.botB) +
      "</select></div>" +
      '<div class="setup-center"><span class="versus">VS</span><span class="tie-rule"><b>A</b> wins ties</span></div>' +
      '<div class="setup-bot setup-bot-b" style="--bot:' +
      bot(a.botB).accent +
      '"><span class="seat-tag">Seat B</span>' +
      botIdentity(a.botB, null, false) +
      '<label for="arena-bot-b">Choose bot</label><select id="arena-bot-b" aria-label="Bot in Seat B">' +
      options(a.botB, a.botA) +
      "</select></div>" +
      '<form class="seed-form" id="arena-seed-form"><label for="arena-seed">Duel seed</label><div class="seed-input-wrap">' +
      icon("dice") +
      '<input id="arena-seed" type="text" maxlength="48" autocomplete="off" spellcheck="false" value="' +
      esc(a.seedDraft) +
      '"></div><button class="btn btn-primary" type="submit">Load seed ' +
      icon("arrow") +
      "</button></form>" +
      "</section>" +

      '<section class="panel arena-stage" aria-label="Live order">' +
      '<header class="stage-header"><div><span class="stage-play">Playing ' +
      displayStep.playing +
      " / 2</span><strong>Order " +
      String(displayStep.orderNumber).padStart(2, "0") +
      " of 30</strong></div>" +
      '<div class="stage-progress" aria-label="Playback progress"><span style="width:' +
      progressPercent +
      '%"></span></div><div class="stage-count"><strong>' +
      String(cursor).padStart(2, "0") +
      '</strong><span>/ 60 actions</span></div></header>' +
      '<div class="stage-title"><span>' +
      bot(a.botA).name +
      " in Seat A</span><i></i><span>" +
      bot(a.botB).name +
      " in Seat B</span></div>" +
      '<div class="bid-arena">' +
      bidMarkup(displayStep, "A", cursor, previewOrder, log) +
      orderTicket(displayStep, cursor, previewOrder, log) +
      bidMarkup(displayStep, "B", cursor, previewOrder, log) +
      "</div>" +
      '<div class="verdict verdict-' +
      result.tone +
      '"><div class="verdict-icon">' +
      (result.tone === "idle" ? icon("play") : result.tone === "unsold" ? "—" : icon("check")) +
      '</div><div><span>' +
      esc(result.eyebrow) +
      "</span><strong>" +
      esc(result.title) +
      "</strong><small>" +
      esc(result.detail) +
      "</small></div>" +
      (atEnd
        ? '<div class="final-result"><small>Final result</small><strong>' + esc(matchResult) + "</strong><b>" + log.totals.A + "–" + log.totals.B + "</b></div>"
        : "") +
      "</div></section>" +

      '<section class="scoreboard-row" aria-label="Running score and capacity">' +
      scoreStrip(
        "A",
        a.botA,
        progress.totals.A,
        capacityA,
        cursor === total && log.result === "A",
        log
      ) +
      '<div class="score-divider"><span>LIVE<br>DUEL</span></div>' +
      scoreStrip(
        "B",
        a.botB,
        progress.totals.B,
        capacityB,
        cursor === total && log.result === "B",
        log
      ) +
      "</section>" +

      '<section class="panel transport" aria-label="Playback controls">' +
      '<button class="icon-btn" type="button" data-action="arena-back" aria-label="Step backward"' +
      (cursor === 0 ? " disabled" : "") +
      ">" +
      icon("back") +
      "</button>" +
      '<button class="play-btn" type="button" data-action="arena-toggle">' +
      icon(a.playing ? "pause" : "play") +
      "<span>" +
      (a.playing ? "Pause" : cursor === total ? "Play again" : "Play") +
      "</span></button>" +
      '<button class="icon-btn" type="button" data-action="arena-forward" aria-label="Step forward"' +
      (cursor === total ? " disabled" : "") +
      ">" +
      icon("forward") +
      "</button>" +
      '<div class="scrub-wrap"><input id="arena-scrub" type="range" min="0" max="60" step="1" value="' +
      cursor +
      '" aria-label="Playback position"><div class="scrub-labels"><span>Start</span><span>Playing 1</span><span>Swap seats</span><span>Result</span></div></div>' +
      '<button class="btn btn-ghost" type="button" data-action="arena-reset">' +
      icon("reset") +
      " Reset</button>" +
      '<button class="btn btn-ghost" type="button" data-action="arena-open-replay">' +
      icon("replay") +
      " Open replay</button>" +
      "</section>" +
      "</div></section>"
    );
  }

  function scoreStrip(key, botId, score, capacity, isWinner, log) {
    var item = bot(botId);
    var capPercent = (capacity / Engine.START_CAPACITY) * 100;
    return (
      '<article class="panel score-strip' +
      (isWinner ? " is-match-winner" : "") +
      '" style="--bot:' +
      item.accent +
      '">' +
      '<div>' +
      botIdentity(botId, key, true) +
      "</div>" +
      '<div class="running-score"><span>Running score</span><strong>' +
      score +
      '</strong><small>pts</small></div><div class="capacity-block"><div class="capacity-copy"><span>Capacity left</span><strong>' +
      capacity +
      " / " +
      Engine.START_CAPACITY +
      '</strong></div><div class="capacity-track"><span style="width:' +
      capPercent +
      '%"></span></div></div></article>'
    );
  }

  function timelineGroup(log, playingIndex, cursor, replaying) {
    var playing = log.playings[playingIndex];
    var startAction = playingIndex * 30;
    var seats = playing.seats;
    var buttons = "";
    for (var i = 0; i < 30; i += 1) {
      var step = playing.steps[i];
      var actionNumber = startAction + i + 1;
      var classes = ["timeline-order"];
      if (actionNumber === cursor) classes.push("is-current");
      if (actionNumber < cursor) {
        classes.push(step.winner === "A" ? "won-a" : step.winner === "B" ? "won-b" : "unsold");
      } else if (actionNumber > cursor) {
        classes.push("is-future");
      }
      var label = step.winner ? bot(step.winnerBotId).name : "No valid bid";
      buttons +=
        '<button type="button" class="' +
        classes.join(" ") +
        '" data-action="replay-jump" data-index="' +
        actionNumber +
        '" aria-label="Order ' +
        step.orderNumber +
        ", " +
        esc(label) +
        '" title="Order ' +
        step.orderNumber +
        " · " +
        esc(label) +
        '">' +
        String(step.orderNumber).padStart(2, "0") +
        "</button>";
    }
    return (
      '<div class="timeline-group"><div class="timeline-heading"><span class="playing-chip">Playing ' +
      (playingIndex + 1) +
      '</span><div class="timeline-seats">' +
      botIdentity(seats.A, "A", true) +
      '<span class="seat-swap">→</span>' +
      botIdentity(seats.B, "B", true) +
      '</div><span class="score-mini">' +
      playing.scores.A +
      "–" +
      playing.scores.B +
      "</span></div><div class=\"order-grid\">" +
      buttons +
      "</div></div>"
    );
  }

  function explainStep(log, cursor) {
    if (cursor === 0) {
      var first = log.orders[0];
      return {
        eyebrow: "ORDER 01 · READY",
        title: "Step into the first sealed bid.",
        detail: "Choose Forward to reveal what each bot offered. Every order is explained against the same four tests.",
        winnerName: "Waiting",
        rows: [
          ["01", "Bid legality", "Integer, above cost, at or below the ceiling, and capacity must cover the order size."],
          ["02", "Lowest valid bid", "If both bids are valid, the smaller one wins. Equal valid bids belong to Seat A."],
          ["03", "Settlement", "Winner spends " + first.size + " capacity and books bid − " + first.cost + " as contribution."]
        ]
      };
    }
    var flat = Engine.flattenSteps(log);
    var step = flat[cursor - 1].step;
    var winnerName = step.winnerBotId ? bot(step.winnerBotId).name : "Nobody";
    var title;
    var detail;
    if (!step.winner) {
      title = "Both seats leave the order unsold.";
      detail = "No valid bid survived the rules, so score stays unchanged and neither capacity balance moves.";
    } else if (step.reason === "tie-seat-a") {
      title = winnerName + " wins because Seat A owns every tie.";
      detail =
        "Both bots offered " +
        step.bids.A +
        ". The bids are valid and equal, so the seat rule decides the order in favor of " +
        winnerName +
        ".";
    } else if (step.reason === "only-valid-bid") {
      title = winnerName + " is the only valid bidder.";
      detail = "The other seat passed or failed a rule. The valid bid " + (step.winner === "A" ? step.bids.A : step.bids.B) + " takes the order.";
    } else {
      title = winnerName + " wins with the lowest valid bid.";
      detail =
        "Bid " +
        (step.winner === "A" ? step.bids.A : step.bids.B) +
        " undercuts " +
        (step.winner === "A" ? step.bids.B : step.bids.A) +
        ". Both passed the rules, so the lower offer is awarded the order.";
    }
    var gain = step.winner ? step.roundPoints[step.winner] : 0;
    return {
      eyebrow: "ORDER " + String(step.orderNumber).padStart(2, "0") + " · PLAYING " + step.playing,
      title: title,
      detail: detail,
      winnerName: winnerName,
      rows: [
        ["01", "Validate the bids", bidValidationLine(step, "A") + " · " + bidValidationLine(step, "B")],
        [
          "02",
          "Compare what remains",
          step.reason === "no-valid-bid"
            ? "No valid bid to rank."
            : step.reason === "tie-seat-a"
              ? "Equal valid bids → Seat A wins."
              : "Lowest valid integer bid wins."
        ],
        [
          "03",
          "Settle the order",
          step.winner
            ? winnerName + " pays " + step.size + " capacity and earns " + (step.winner === "A" ? step.bids.A : step.bids.B) + " − " + step.cost + " = " + gain + " points."
            : "No capacity spent; no points earned."
        ]
      ]
    };
  }

  function bidValidationLine(step, seat) {
    var raw = step.bids[seat];
    var label = "Seat " + seat + ": ";
    if (raw === null) return label + (step.bidStatus[seat] === "passed" ? "pass" : "invalid (" + step.bidStatus[seat] + ")");
    if (!step.valid[seat]) return label + raw + " invalid (" + step.bidStatus[seat] + ")";
    return label + step.cost + " < " + raw + " ≤ " + step.ceiling + " ✓";
  }

  function replayBidCard(step, seat, cursor) {
    var id = step.seats[seat];
    var raw = step.bids[seat];
    var valid = step.valid[seat];
    var won = step.winner === seat;
    return (
      '<article class="replay-bid' +
      (won ? " is-winner" : "") +
      '" style="--bot:' +
      bot(id).accent +
      '"><div>' +
      botIdentity(id, seat, true) +
      '<span class="replay-bid-state">' +
      (won ? icon("check") + " Took the order" : valid ? "Valid offer" : raw === null ? "Passed" : "Invalid") +
      '</span></div><div class="replay-bid-value"><strong>' +
      (raw === null ? "PASS" : esc(raw)) +
      "</strong>" +
      (raw === null ? "" : "<span>pts</span>") +
      "</div></article>"
    );
  }

  function renderReplay() {
    var r = state.replay;
    var log = r.log;
    var cursor = r.cursor;
    var flat = Engine.flattenSteps(log);
    var active = cursor > 0 ? flat[cursor - 1].step : null;
    var preview = log.orders[0];
    var explanation = explainStep(log, cursor);
    var inspectorStep =
      active || {
        playing: 1,
        orderNumber: 1,
        size: preview.size,
        ceiling: preview.ceiling,
        cost: preview.cost,
        seats: log.bots,
        bids: { A: null, B: null },
        valid: { A: false, B: false },
        bidStatus: { A: "passed", B: "passed" },
        winner: null,
        capacityAfter: { A: Engine.START_CAPACITY, B: Engine.START_CAPACITY },
        roundPoints: { A: 0, B: 0 }
      };
    var nextFirst = log.orders[0];
    return (
      '<section class="view view-replay">' +
      pageIntro(
        "FORENSIC PLAYBACK",
        "Open the black box.",
        "Choose a seed, reopen its finished duel, and inspect the rule that decided every single order."
      ) +
      '<div class="replay-top">' +
      proofStrip(log.seed, log.hash, true) +
      '<form class="panel replay-open" id="replay-open-form"><div class="field"><label for="replay-seed">Seed to reopen</label><input id="replay-seed" type="text" maxlength="48" autocomplete="off" spellcheck="false" value="' +
      esc(r.form.seed) +
      '"></div><div class="field"><label for="replay-bot-a">Seat A</label><select id="replay-bot-a">' +
      options(r.form.botA, r.form.botB) +
      '</select></div><div class="field"><label for="replay-bot-b">Seat B</label><select id="replay-bot-b">' +
      options(r.form.botB, r.form.botA) +
      '</select></div><button class="btn btn-primary" type="submit">' +
      icon("replay") +
      " Open duel</button></form></div>" +

      '<div class="replay-layout">' +
      '<section class="panel timeline-panel"><div class="panel-heading"><div><span class="kicker"><i></i>60 actions on the tape</span><h2>Order map</h2></div><div class="timeline-legend"><span><i class="legend-a"></i>Seat A win</span><span><i class="legend-b"></i>Seat B win</span><span><i class="legend-none"></i>Unsold</span></div></div>' +
      timelineGroup(log, 0, cursor, true) +
      '<div class="swap-divider"><span>SEATS SWAP</span><i></i><small>the same 30 orders run again</small><i></i></div>' +
      timelineGroup(log, 1, cursor, true) +
      '<div class="replay-transport"><button class="icon-btn" type="button" data-action="replay-back" aria-label="Previous action"' +
      (cursor === 0 ? " disabled" : "") +
      ">" +
      icon("back") +
      '</button><button class="play-btn play-btn-small" type="button" data-action="replay-toggle">' +
      icon(r.playing ? "pause" : "play") +
      "<span>" +
      (r.playing ? "Pause" : cursor === 60 ? "Replay" : "Play") +
      '</span></button><button class="icon-btn" type="button" data-action="replay-forward" aria-label="Next action"' +
      (cursor === 60 ? " disabled" : "") +
      ">" +
      icon("forward") +
      '</button><input id="replay-scrub" type="range" min="0" max="60" step="1" value="' +
      cursor +
      '" aria-label="Replay position"><span class="transport-count"><b>' +
      String(cursor).padStart(2, "0") +
      "</b> / 60</span></div></section>" +

      '<aside class="panel inspector-panel"><div class="inspector-top"><span>' +
      esc(explanation.eyebrow) +
      '</span><span class="inspector-outcome">' +
      esc(explanation.winnerName) +
      "</span></div><h2>" +
      esc(explanation.title) +
      "</h2><p>" +
      esc(explanation.detail) +
      "</p>" +
      '<div class="replay-ticket"><div class="replay-ticket-size"><small>Size</small><strong>' +
      esc(inspectorStep.size) +
      '</strong><span>capacity units</span></div><div class="replay-ticket-facts"><span>Ceiling <b>' +
      esc(inspectorStep.ceiling) +
      " pts</b></span><span>Cost <b>" +
      esc(inspectorStep.size * Engine.COST_PER_UNIT) +
      " pts</b></span></div></div>" +
      '<div class="replay-bids">' +
      replayBidCard(inspectorStep, "A", cursor) +
      replayBidCard(inspectorStep, "B", cursor) +
      "</div>" +
      '<div class="decision-trace">' +
      explanation.rows
        .map(function (row) {
          return (
            '<div class="trace-row"><span>' +
            row[0] +
            "</span><div><strong>" +
            esc(row[1]) +
            "</strong><p>" +
            esc(row[2]) +
            "</p></div></div>"
          );
        })
        .join("") +
      "</div>" +
      '<div class="inspector-balance"><div><span>Capacity after · Seat A</span><strong>' +
      inspectorStep.capacityAfter.A +
      " / " +
      Engine.START_CAPACITY +
      "</strong></div><div><span>Capacity after · Seat B</span><strong>" +
      inspectorStep.capacityAfter.B +
      " / " +
      Engine.START_CAPACITY +
      "</strong></div></div>" +
      "</aside></div></section>"
    );
  }

  function renderLeaderboard() {
    var league = state.league;
    var top = league.standings[0];
    var rows = league.standings
      .map(function (row) {
        var item = bot(row.id);
        return (
          '<tr style="--bot:' +
          item.accent +
          '"><td><span class="rank rank-' +
          row.rank +
          '">' +
          String(row.rank).padStart(2, "0") +
          "</span></td><td>" +
          botIdentity(row.id, null, false) +
          '<small class="table-role">' +
          esc(item.role) +
          "</small></td><td><strong>" +
          row.wins +
          "</strong></td><td><strong>" +
          row.draws +
          "</strong></td><td><strong>" +
          row.losses +
          "</strong></td><td><span class=\"points-pill\">" +
          row.points +
          "</span></td><td><strong class=\"avg-score\">" +
          row.average.toFixed(1) +
          '</strong><small> per duel</small></td><td><div class="form-bar"><span style="width:' +
          row.orderConversion +
          '%"></span></div><small>' +
          row.orderConversion.toFixed(0) +
          "% of " +
          row.ordersPlayed +
          " orders won</small></td></tr>"
        );
      })
      .join("");
    var fixtures = league.fixtures
      .slice(0, 10)
      .map(function (fixture) {
        var a = bot(fixture.botA);
        var b = bot(fixture.botB);
        return (
          '<article class="fixture" style="--a:' +
          a.accent +
          ";--b:" +
          b.accent +
          '"><div class="fixture-seat"><small>Seat A</small><strong>' +
          esc(a.name) +
          '</strong></div><div class="fixture-score"><span class="' +
          (fixture.result === "win" ? "score-win" : fixture.result === "loss" ? "score-loss" : "") +
          '">' +
          fixture.scoreA +
          '</span><i>:</i><span class="' +
          (fixture.result === "loss" ? "score-win" : fixture.result === "win" ? "score-loss" : "") +
          '">' +
          fixture.scoreB +
          '</span><small>#' +
          shortHash(fixture.hash).slice(0, 6) +
          "</small></div><div class=\"fixture-seat fixture-seat-b\"><small>Seat B</small><strong>" +
          esc(b.name) +
          "</strong></div></article>"
        );
      })
      .join("");
    return (
      '<section class="view view-leaderboard">' +
      pageIntro(
        "ROUND-ROBIN LEAGUE",
        "The table never blinks.",
        "Every pairing plays the full duel twice — once in each seat order. Three points for a duel win, one for a draw.",
        "league-intro"
      ) +
      '<div class="league-controls"><div class="league-stats"><div><span>Duels simulated</span><strong>' +
      league.duelCount +
      "</strong><small>10 pairings × 2 seat orders</small></div><div><span>Decisions ranked</span><strong>" +
      league.actionCount.toLocaleString("en-US") +
      "</strong><small>every action has a hash</small></div><div><span>League leader</span><strong class=\"leader-name\" style=\"color:" +
      bot(top.id).accent +
      '">' +
      esc(bot(top.id).name) +
      "</strong><small>" +
      top.points +
      " league points</small></div></div>" +
      '<form class="league-seed-form" id="league-seed-form"><label for="league-seed">League seed</label><input id="league-seed" type="text" maxlength="48" autocomplete="off" spellcheck="false" value="' +
      esc(state.leagueSeedDraft) +
      '"><button class="btn btn-primary" type="submit">Run table ' +
      icon("arrow") +
      "</button></form></div>" +
      '<div class="league-layout"><section class="panel standings-panel"><div class="panel-heading"><div><span class="kicker"><i></i>Current standings</span><h2>' +
      esc(league.seed) +
      '</h2></div><span class="computed-chip">' +
      icon("check") +
      " Computed locally</span></div>" +
      '<div class="table-scroll"><table class="standings-table"><thead><tr><th>Rank</th><th>Bot</th><th>W</th><th>D</th><th>L</th><th>League pts</th><th>Average score</th><th>Order conversion</th></tr></thead><tbody>' +
      rows +
      "</tbody></table></div>" +
      '<div class="table-note"><strong>How to read it</strong><span>Average score is duel points per match across both playings. Order conversion is the share of all 480 order decisions won across a bot\'s eight duels.</span></div></section>' +
      '<aside class="panel fixtures-panel"><div class="panel-heading"><div><span class="kicker"><i></i>Seat-order fixtures</span><h2>First ten duels</h2></div></div><div class="fixtures-list">' +
      fixtures +
      '</div><p class="fixtures-foot">The other ten fixtures reverse every pairing and are included in the table.</p></aside></div></section>'
    );
  }

  function compareOutcome(result, botId) {
    return result.won
      ? '<span class="change-result change-win">' + icon("check") + esc(bot(botId).name) + " won " + formatSigned(result.points) + "</span>"
      : '<span class="change-result change-loss">' + esc(result.winnerBotId ? bot(result.winnerBotId).name + " won" : "Unsold") + " · " + formatSigned(result.points) + " for candidate</span>";
  }

  function renderCompare() {
    var c = state.comparison;
    var x = bot(c.xId);
    var y = bot(c.yId);
    var diffTone = c.difference > 0 ? "positive" : c.difference < 0 ? "negative" : "neutral";
    var leaderText =
      c.difference > 0
        ? x.name + " adds " + c.difference + " more points"
        : c.difference < 0
          ? y.name + " adds " + Math.abs(c.difference) + " more points"
          : "Dead even on the same test";
    var opponentRows = c.byOpponent
      .map(function (row) {
        var opp = bot(row.id);
        var delta = row.xScore - row.yScore;
        return (
          '<tr style="--bot:' +
          opp.accent +
          '"><td>' +
          botIdentity(row.id, null, true) +
          "</td><td>" +
          row.xScore +
          "</td><td>" +
          row.yScore +
          '</td><td><strong class="' +
          (delta > 0 ? "delta-good" : delta < 0 ? "delta-bad" : "") +
          '">' +
          formatSigned(delta) +
          "</strong></td><td>" +
          row.duels +
          "</td></tr>"
        );
      })
      .join("");
    var changes = c.changes.length
      ? c.changes
          .map(function (change) {
            var opp = bot(change.opponentId);
            return (
              '<article class="change-row"><div class="change-context"><span class="change-seed">Seed ' +
              change.seedNumber +
              '</span><strong>Order ' +
              String(change.orderNumber).padStart(2, "0") +
              " · " +
              change.size +
              " units · ceiling " +
              change.ceiling +
              "</strong><small>vs " +
              esc(opp.name) +
              " · candidate opened in Seat " +
              change.seatOrder +
              " · playing " +
              change.playing +
              "</small></div><div class=\"change-version change-x\"><small>" +
              esc(x.name) +
              "</small>" +
              compareOutcome(change.xResult, c.xId) +
              '<span class="change-bids">bid ' +
              (change.xResult.bid === null ? "PASS" : change.xResult.bid) +
              " · opponent " +
              (change.xResult.opponentBid === null ? "PASS" : change.xResult.opponentBid) +
              "</span></div><div class=\"change-arrow\">→</div><div class=\"change-version change-y\"><small>" +
              esc(y.name) +
              "</small>" +
              compareOutcome(change.yResult, c.yId) +
              '<span class="change-bids">bid ' +
              (change.yResult.bid === null ? "PASS" : change.yResult.bid) +
              " · opponent " +
              (change.yResult.opponentBid === null ? "PASS" : change.yResult.opponentBid) +
              "</span></div></article>"
            );
          })
          .join("")
      : '<div class="empty-state"><strong>No order outcomes changed.</strong><span>These two versions made identical decisions on the shared test.</span></div>';
    return (
      '<section class="view view-compare">' +
      pageIntro(
        "CONTROLLED A/B LAB",
        "Change one version. Keep the world fixed.",
        "Bot X and Bot Y face the same three opponents, on the same three seeds, in both seat orders.",
        "compare-intro"
      ) +
      '<form class="panel compare-controls" id="compare-form"><div class="compare-pick compare-pick-x"><label for="compare-x">Version X</label><select id="compare-x">' +
      options(c.xId, c.yId) +
      '</select><span class="pick-line" style="--pick:' +
      x.accent +
      '"></span></div><div class="compare-vs">VS</div><div class="compare-pick compare-pick-y"><label for="compare-y">Version Y</label><select id="compare-y">' +
      options(c.yId, c.xId) +
      '</select><span class="pick-line" style="--pick:' +
      y.accent +
      '"></span></div><div class="compare-seed"><label for="compare-seed">Shared seed root</label><input id="compare-seed" type="text" maxlength="40" autocomplete="off" spellcheck="false" value="' +
      esc(state.compareSeedDraft) +
      '"><small>Three derived seeds: -1, -2, -3</small></div><button class="btn btn-primary" type="submit">Run experiment ' +
      icon("arrow") +
      '</button><div class="opponents-inline"><span>Shared opponents</span>' +
      c.opponents
        .map(function (id) {
          return botIdentity(id, null, true);
        })
        .join("") +
      "</div></form>" +

      '<section class="compare-hero"><article class="panel delta-card delta-' +
      diffTone +
      '"><span class="kicker"><i></i>Score difference</span><div class="delta-number">' +
      formatSigned(c.difference) +
      '<small>pts</small></div><strong>' +
      esc(leaderText) +
      "</strong><p>" +
      esc(x.name) +
      " " +
      c.totalX +
      " · " +
      esc(y.name) +
      " " +
      c.totalY +
      " across " +
      c.duelCount +
      " duels per version.</p></article>" +
      '<article class="panel experiment-card"><div class="experiment-grid"><div><span>Opponents</span><strong>3</strong><small>identical</small></div><div><span>Seeds</span><strong>3</strong><small>reused</small></div><div><span>Seat orders</span><strong>2</strong><small>both tested</small></div><div><span>Duels</span><strong>' +
      c.duelCount +
      "</strong><small>per version</small></div></div><div class=\"experiment-seeds\"><span>SEEDS IN PLAY</span>" +
      c.seeds
        .map(function (seed) {
          return "<code>" + esc(seed) + "</code>";
        })
        .join("") +
      "</div></article></section>" +

      '<div class="compare-layout"><section class="panel opponent-breakdown"><div class="panel-heading"><div><span class="kicker"><i></i>Head-to-head view</span><h2>Where the gap comes from</h2></div></div><table class="breakdown-table"><thead><tr><th>Shared opponent</th><th>' +
      esc(x.name) +
      "</th><th>" +
      esc(y.name) +
      "</th><th>Difference</th><th>Duels each</th></tr></thead><tbody>" +
      opponentRows +
      '</tbody></table><div class="delta-key"><span><i class="delta-plus"></i>Positive favors ' +
      esc(x.name) +
      '</span><span><i class="delta-minus"></i>Negative favors ' +
      esc(y.name) +
      "</span></div></section>" +
      '<section class="panel changes-panel"><div class="panel-heading"><div><span class="kicker"><i></i>Decision diff</span><h2>' +
      c.changes.length +
      " changed orders</h2></div><span class=\"changed-count\">" +
      (c.duelCount * 60).toLocaleString("en-US") +
      " order slots tested</span></div><div class=\"changes-list\">" +
      changes +
      "</div></section></div></section>"
    );
  }

  function renderDeveloper() {
    var exportLog = state.replay && state.replay.log ? state.replay.log : state.arena.log;
    var verification = state.importResult;
    var verificationMarkup = "";
    if (verification) {
      verificationMarkup =
        '<div class="verify-box ' +
        (verification.ok ? "is-ok" : "is-bad") +
        '" role="status"><div class="verify-icon">' +
        (verification.ok ? icon("check") : "!") +
        '</div><div><strong>' +
        (verification.ok ? "Hash verified. Replay matched the import." : "Import rejected. Integrity check failed.") +
        "</strong><p>" +
        esc(
          verification.ok
            ? "SHA-256 matches the JSON and the deterministic replay regenerated the same 60-step log."
            : verification.errors.join(" ")
        ) +
        "</p>" +
        (verification.ok
          ? '<div class="verified-meta"><span>Seed <b>' +
            esc(verification.log.seed) +
            "</b></span><span>Hash <code>" +
            esc(verification.log.hash) +
            "</code></span></div>"
          : verification.calculatedHash
            ? '<div class="verified-meta"><span>Calculated <code>' +
              esc(verification.calculatedHash) +
              "</code></span></div>"
            : "") +
        "</div></div>";
    }
    return (
      '<section class="view view-developer">' +
      pageIntro(
        "BUILD A BOT · VERIFY A LOG",
        "Small interface. Hard evidence.",
        "A bot is one deterministic function. A duel log is portable JSON whose fingerprint can be checked without trusting its author.",
        "developer-intro"
      ) +
      '<div class="developer-layout"><div class="developer-main"><section class="panel api-panel"><div class="panel-heading"><div><span class="kicker"><i></i>Bot interface</span><h2>One method, one public state</h2></div><span class="computed-chip">synchronous</span></div>' +
      '<div class="signature"><span>bid</span><b>(</b>state<b>)</b><i>→</i><strong>integer | null</strong></div>' +
      '<p class="api-lede">Return an integer <code>bid</code> or <code>null</code> to pass. Do not mutate <code>state</code>. The engine validates every offer before comparing it.</p>' +
      '<pre class="code-block"><code><span class="code-comment">// state contains only public facts for this seat</span>\n{\n  seed: <span class="code-string">"arena-042"</span>, playing: <span class="code-num">1</span>, totalPlayings: <span class="code-num">2</span>,\n  seat: <span class="code-string">"A"</span>, botId: <span class="code-string">"my-bot"</span>, opponentId: <span class="code-string">"marge"</span>,\n  orderIndex: <span class="code-num">0</span>, orderNumber: <span class="code-num">1</span>, ordersLeft: <span class="code-num">30</span>,\n  order: { size: <span class="code-num">3</span>, ceiling: <span class="code-num">18</span> }, costPerUnit: <span class="code-num">3</span>,\n  capacity: <span class="code-num">24</span>,   score: <span class="code-num">0</span>\n}\n\n<span class="code-comment">// example bot</span>\n{ id: <span class="code-string">"cash"</span>, name: <span class="code-string">"Cash"</span>,\n  bid(state) {\n    <span class="code-key">const</span> cost = state.order.size * state.costPerUnit;\n    <span class="code-key">if</span> (state.capacity &lt; state.order.size) <span class="code-key">return</span> null;\n    <span class="code-key">return</span> Math.min(state.order.ceiling, cost + <span class="code-num">2</span>);\n  }\n}</code></pre>' +
      '<div class="api-rules"><article><span>01</span><strong>Read only</strong><p>Bots see the current order, own capacity, own score, and no opponent bid.</p></article><article><span>02</span><strong>Engine validates</strong><p>A bid is valid only when it is an integer with cost &lt; bid ≤ ceiling and capacity ≥ size.</p></article><article><span>03</span><strong>Register once</strong><p>Add the object to <code>createBuiltinBots()</code> in <code>game/bots.js</code>. Its key becomes the bot ID.</p></article></div></section>' +
      '<section class="panel add-bot-panel"><div><span class="kicker"><i></i>Adding a bot</span><h2>Four edits, no build step</h2></div><ol><li><code>game/bots.js</code><span>Add metadata and a pure <code>bid(state)</code> function.</span></li><li><code>game/engine.js</code><span>Only edit it if the published rules themselves must change.</span></li><li><code>README.md</code><span>Describe the strategy and its assumptions.</span></li><li><code>node verify.js</code><span>Re-run invariants, determinism, hash checks, and league simulations.</span></li></ol></section></div>' +

      '<aside class="developer-side"><section class="panel json-panel"><div class="panel-heading"><div><span class="kicker"><i></i>Duel log I/O</span><h2>Export & verify</h2></div></div>' +
      '<div class="export-card"><div>' +
      botIdentity(exportLog.bots.A, "A", false) +
      botIdentity(exportLog.bots.B, "B", false) +
      '</div><dl><div><dt>Seed</dt><dd>' +
      esc(exportLog.seed) +
      "</dd></div><div><dt>Actions</dt><dd>60</dd></div><div><dt>Fingerprint</dt><dd><code>" +
      esc(exportLog.hash) +
      "</code></dd></div></dl><button class=\"btn btn-primary btn-wide\" type=\"button\" data-action=\"export-json\">" +
      icon("download") +
      " Export full JSON log</button><small>Exports the complete 30-order, two-playing log with its SHA-256 fingerprint.</small></div>" +
      '<div class="io-divider"><span>OR IMPORT A COMPLETE LOG</span></div>' +
      '<label class="file-drop" for="import-file">' +
      icon("upload") +
      '<span><strong>Choose a .json duel log</strong><small>Import is accepted only after hash and deterministic replay verification.</small></span></label>' +
      '<label class="textarea-label" for="import-json">Paste JSON</label><textarea id="import-json" spellcheck="false" placeholder="{ &quot;format&quot;: &quot;botarena.duel-log&quot;, ... }">' +
      esc(state.importText) +
      '</textarea><div class="import-actions"><button class="btn btn-primary" type="button" data-action="import-json">' +
      icon("check") +
      ' Verify import</button><button class="btn btn-ghost" type="button" data-action="import-clear">Clear</button></div>' +
      verificationMarkup +
      (verification && verification.ok
        ? '<button class="btn btn-wide btn-verified-replay" type="button" data-action="open-imported-replay">Open verified replay ' + icon("arrow") + "</button>"
        : "") +
      "</section>" +
      '<section class="panel schema-panel"><span class="kicker"><i></i>Log contract</span><h2>What travels in a log</h2><dl><div><dt><code>seed</code></dt><dd>Order source</dd></div><div><dt><code>bots</code></dt><dd>Both IDs and seats</dd></div><div><dt><code>orders</code></dt><dd>30 size + ceiling records</dd></div><div><dt><code>playings</code></dt><dd>Two 30-step traces</dd></div><div><dt><code>totals</code></dt><dd>Both final scores</dd></div><div><dt><code>hash</code></dt><dd>SHA-256 of canonical JSON without the hash key</dd></div></dl></section></aside></div></section>'
    );
  }

  function render() {
    stopAllPlaybackIfStale();
    renderTabSelection();
    if (state.view === "arena") root.innerHTML = renderArena();
    else if (state.view === "replay") root.innerHTML = renderReplay();
    else if (state.view === "leaderboard") root.innerHTML = renderLeaderboard();
    else if (state.view === "compare") root.innerHTML = renderCompare();
    else root.innerHTML = renderDeveloper();
  }

  function stopAllPlaybackIfStale() {
    /* Kept separate so render() never clears a live timer it is about to represent. */
  }

  function hashRoute(params) {
    var query = Object.keys(params)
      .filter(function (key) { return params[key] !== undefined && params[key] !== null; })
      .map(function (key) {
        return encodeURIComponent(key) + "=" + encodeURIComponent(params[key]);
      })
      .join("&");
    return "#" + state.view + (query ? "?" + query : "");
  }

  function syncHash(params) {
    var next = hashRoute(params || {});
    try {
      window.history.replaceState(null, "", next);
    } catch (error) {
      window.location.hash = next;
    }
  }

  function routeParams() {
    var hash = window.location.hash.replace(/^#\/?/, "");
    var split = hash.split("?");
    var view = split[0] || "arena";
    if (["arena", "replay", "leaderboard", "compare", "developer"].indexOf(view) === -1) view = "arena";
    var raw = split.slice(1).join("?");
    var map = {};
    raw.split("&").forEach(function (pair) {
      if (!pair) return;
      var pieces = pair.split("=");
      var key = decodeURIComponent(pieces.shift() || "");
      if (key) map[key] = decodeURIComponent(pieces.join("="));
    });
    return { view: view, params: map };
  }

  function navigate(view, params) {
    stopAllPlayback();
    state.view = view;
    params = params || {};
    if (view === "replay") {
      if (params.seed || !state.replay) {
        ensureReplay(
          params.seed || (state.arena && state.arena.seed) || "arena-042",
          params.a || (state.arena && state.arena.botA) || "sprint",
          params.b || (state.arena && state.arena.botB) || "zufall-fix",
          params.turn == null ? 0 : Number(params.turn)
        );
      }
      syncHash({
        seed: state.replay.log.seed,
        a: state.replay.log.bots.A,
        b: state.replay.log.bots.B,
        turn: state.replay.cursor
      });
    } else if (view === "arena") {
      syncHash({
        seed: state.arena.seed,
        a: state.arena.botA,
        b: state.arena.botB,
        turn: state.arena.cursor
      });
    } else if (view === "leaderboard") {
      if (!state.league) state.league = computeLeague(state.leagueSeed);
      syncHash({ seed: state.league.seed });
    } else if (view === "compare") {
      if (!state.comparison) {
        state.comparison = computeComparison(state.compareX, state.compareY, state.compareSeed);
      }
      syncHash({ x: state.compareX, y: state.compareY, seed: state.compareSeed });
    } else {
      syncHash({});
    }
    render();
    window.scrollTo(0, 0);
  }

  function toggleArenaPlay() {
    var a = state.arena;
    if (a.playing) {
      stopArenaPlayback();
      render();
      return;
    }
    if (a.cursor >= 60) a.cursor = 0;
    a.playing = true;
    render();
    arenaTimer = window.setInterval(function () {
      if (!state.arena || state.view !== "arena") {
        stopArenaPlayback();
        return;
      }
      state.arena.cursor = Math.min(60, state.arena.cursor + 1);
      if (state.arena.cursor >= 60) stopArenaPlayback();
      render();
    }, 760);
  }

  function toggleReplayPlay() {
    var r = state.replay;
    if (r.playing) {
      stopReplayPlayback();
      render();
      return;
    }
    if (r.cursor >= 60) r.cursor = 0;
    r.playing = true;
    render();
    replayTimer = window.setInterval(function () {
      if (!state.replay || state.view !== "replay") {
        stopReplayPlayback();
        return;
      }
      state.replay.cursor = Math.min(60, state.replay.cursor + 1);
      if (state.replay.cursor >= 60) stopReplayPlayback();
      render();
    }, 760);
  }

  function downloadExport() {
    var log = state.replay && state.replay.log ? state.replay.log : state.arena.log;
    var json = JSON.stringify(log, null, 2);
    var blob = new Blob([json], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "botarena-" + log.seed.replace(/[^a-z0-9_-]+/gi, "-") + ".json";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    showToast("Full duel log exported · " + shortHash(log.hash));
  }

  function runImport() {
    var text = state.importText.trim();
    if (!text) {
      state.importResult = {
        ok: false,
        errors: ["Paste JSON or choose a duel-log file first."],
        calculatedHash: null
      };
      state.importedLog = null;
      render();
      return;
    }
    var parsed;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      state.importResult = {
        ok: false,
        errors: ["The pasted text is not valid JSON: " + error.message],
        calculatedHash: null
      };
      state.importedLog = null;
      render();
      return;
    }
    var verified = Engine.verifyDuelLog(parsed, { bots: BOTS });
    verified.log = parsed;
    state.importResult = verified;
    state.importedLog = verified.ok ? parsed : null;
    render();
    showToast(verified.ok ? "Import verified · replay matched" : "Import rejected · integrity check failed");
  }

  document.addEventListener("click", function (event) {
    var target = event.target.closest("[data-action]");
    if (!target) return;
    var action = target.getAttribute("data-action");
    if (action === "navigate") {
      navigate(target.getAttribute("data-view"));
    } else if (action === "arena-toggle") {
      toggleArenaPlay();
    } else if (action === "arena-forward") {
      stopArenaPlayback();
      state.arena.cursor = Math.min(60, state.arena.cursor + 1);
      render();
    } else if (action === "arena-back") {
      stopArenaPlayback();
      state.arena.cursor = Math.max(0, state.arena.cursor - 1);
      render();
    } else if (action === "arena-reset") {
      stopArenaPlayback();
      state.arena.cursor = 0;
      render();
    } else if (action === "arena-open-replay") {
      navigate("replay", {
        seed: state.arena.log.seed,
        a: state.arena.botA,
        b: state.arena.botB,
        turn: state.arena.cursor
      });
    } else if (action === "replay-toggle") {
      toggleReplayPlay();
    } else if (action === "replay-forward") {
      stopReplayPlayback();
      state.replay.cursor = Math.min(60, state.replay.cursor + 1);
      render();
    } else if (action === "replay-back") {
      stopReplayPlayback();
      state.replay.cursor = Math.max(0, state.replay.cursor - 1);
      render();
    } else if (action === "replay-jump") {
      stopReplayPlayback();
      state.replay.cursor = Number(target.getAttribute("data-index"));
      render();
    } else if (action === "export-json") {
      downloadExport();
    } else if (action === "import-json") {
      runImport();
    } else if (action === "import-clear") {
      state.importText = "";
      state.importResult = null;
      state.importedLog = null;
      render();
    } else if (action === "open-imported-replay") {
      if (state.importedLog) {
        stopReplayPlayback();
        state.replay = {
          seed: state.importedLog.seed,
          botA: state.importedLog.bots.A,
          botB: state.importedLog.bots.B,
          form: {
            seed: state.importedLog.seed,
            botA: state.importedLog.bots.A,
            botB: state.importedLog.bots.B
          },
          log: state.importedLog,
          cursor: 0,
          playing: false
        };
        state.view = "replay";
        syncHash({ seed: state.replay.seed, a: state.replay.botA, b: state.replay.botB, turn: 0 });
        render();
        window.scrollTo(0, 0);
      }
    }
  });

  document.addEventListener("change", function (event) {
    var id = event.target.id;
    if (id === "arena-bot-a" || id === "arena-bot-b") {
      var a = state.arena;
      var nextA = id === "arena-bot-a" ? event.target.value : a.botA;
      var nextB = id === "arena-bot-b" ? event.target.value : a.botB;
      if (nextA === nextB) {
        if (id === "arena-bot-a") nextB = a.botA;
        else nextA = a.botB;
      }
      startArena(a.seedDraft, nextA, nextB);
      syncHash({ seed: state.arena.seed, a: state.arena.botA, b: state.arena.botB, turn: 0 });
      render();
    } else if (id === "replay-bot-a" || id === "replay-bot-b") {
      var form = state.replay.form;
      var selectedA = id === "replay-bot-a" ? event.target.value : form.botA;
      var selectedB = id === "replay-bot-b" ? event.target.value : form.botB;
      if (selectedA === selectedB) {
        if (id === "replay-bot-a") selectedB = form.botA;
        else selectedA = form.botB;
      }
      form.botA = selectedA;
      form.botB = selectedB;
      render();
    } else if (id === "arena-scrub") {
      stopArenaPlayback();
      state.arena.cursor = Number(event.target.value);
      render();
    } else if (id === "replay-scrub") {
      stopReplayPlayback();
      state.replay.cursor = Number(event.target.value);
      render();
    } else if (id === "compare-x" || id === "compare-y") {
      var cx = id === "compare-x" ? event.target.value : state.comparison.xId;
      var cy = id === "compare-y" ? event.target.value : state.comparison.yId;
      if (cx === cy) {
        if (id === "compare-x") cy = state.comparison.xId;
        else cx = state.comparison.yId;
      }
      state.compareX = cx;
      state.compareY = cy;
      state.comparison = computeComparison(cx, cy, state.compareSeedDraft);
      state.compareSeed = state.compareSeedDraft;
      syncHash({ x: cx, y: cy, seed: state.compareSeed });
      render();
    } else if (id === "import-file") {
      var file = event.target.files && event.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        state.importText = String(reader.result || "");
        state.importResult = null;
        state.importedLog = null;
        render();
        var textarea = document.getElementById("import-json");
        if (textarea) textarea.focus();
      };
      reader.readAsText(file);
    }
  });

  document.addEventListener("input", function (event) {
    var id = event.target.id;
    if (id === "arena-seed") state.arena.seedDraft = event.target.value;
    else if (id === "replay-seed" && state.replay) state.replay.form.seed = event.target.value;
    else if (id === "league-seed") state.leagueSeedDraft = event.target.value;
    else if (id === "compare-seed") state.compareSeedDraft = event.target.value;
    else if (id === "import-json") {
      state.importText = event.target.value;
      if (state.importResult) {
        state.importResult = null;
        state.importedLog = null;
      }
    } else if (id === "arena-scrub") {
      var number = Number(event.target.value);
      state.arena.cursor = number;
      var progress = document.querySelector(".stage-progress span");
      var count = document.querySelector(".stage-count strong");
      if (progress) progress.style.width = (number / 60) * 100 + "%";
      if (count) count.textContent = String(number).padStart(2, "0");
    } else if (id === "replay-scrub") {
      var replayNumber = Number(event.target.value);
      var replayCount = document.querySelector(".transport-count b");
      if (replayCount) replayCount.textContent = String(replayNumber).padStart(2, "0");
    }
  });

  document.addEventListener("submit", function (event) {
    event.preventDefault();
    var formId = event.target.id;
    if (formId === "arena-seed-form") {
      var seedInput = document.getElementById("arena-seed");
      startArena(seedInput.value, state.arena.botA, state.arena.botB);
      syncHash({ seed: state.arena.seed, a: state.arena.botA, b: state.arena.botB, turn: 0 });
      render();
      showToast("Duel loaded · " + shortHash(state.arena.log.hash));
    } else if (formId === "replay-open-form") {
      ensureReplay(state.replay.form.seed, state.replay.form.botA, state.replay.form.botB, 0);
      syncHash({ seed: state.replay.seed, a: state.replay.botA, b: state.replay.botB, turn: 0 });
      render();
      showToast("Finished duel reopened · " + shortHash(state.replay.log.hash));
    } else if (formId === "league-seed-form") {
      state.leagueSeed = Engine.normalizeSeed(state.leagueSeedDraft);
      state.leagueSeedDraft = state.leagueSeed;
      state.league = computeLeague(state.leagueSeed);
      syncHash({ seed: state.league.seed });
      render();
      showToast("League recomputed · " + state.league.duelCount + " duels");
    } else if (formId === "compare-form") {
      state.compareSeed = Engine.normalizeSeed(state.compareSeedDraft);
      state.compareSeedDraft = state.compareSeed;
      state.comparison = computeComparison(state.comparison.xId, state.comparison.yId, state.compareSeed);
      syncHash({
        x: state.comparison.xId,
        y: state.comparison.yId,
        seed: state.comparison.baseSeed
      });
      render();
      showToast("Experiment recomputed · " + state.comparison.changes.length + " changed orders");
    }
  });

  document.addEventListener("keydown", function (event) {
    if (event.target.matches("input, select, textarea, button")) return;
    if (state.view === "arena" && (event.key === "ArrowRight" || event.key === "ArrowLeft")) {
      event.preventDefault();
      stopArenaPlayback();
      state.arena.cursor = Math.max(0, Math.min(60, state.arena.cursor + (event.key === "ArrowRight" ? 1 : -1)));
      render();
    } else if (state.view === "replay" && (event.key === "ArrowRight" || event.key === "ArrowLeft")) {
      event.preventDefault();
      stopReplayPlayback();
      state.replay.cursor = Math.max(0, Math.min(60, state.replay.cursor + (event.key === "ArrowRight" ? 1 : -1)));
      render();
    } else if (event.key === " ") {
      event.preventDefault();
      if (state.view === "arena") toggleArenaPlay();
      else if (state.view === "replay") toggleReplayPlay();
    }
  });

  function boot() {
    startArena("arena-042", "sprint", "zufall-fix");
    state.league = computeLeague(state.leagueSeed);
    state.comparison = computeComparison(state.compareX, state.compareY, state.compareSeed);
    var route = routeParams();
    var p = route.params;
    state.view = route.view;
    if (route.view === "arena") {
      startArena(
        p.seed || "arena-042",
        p.a || "sprint",
        p.b || "zufall-fix"
      );
      state.arena.cursor = Math.max(0, Math.min(60, Number(p.turn) || 0));
    } else if (route.view === "replay") {
      ensureReplay(
        p.seed || "arena-042",
        p.a || "sprint",
        p.b || "zufall-fix",
        p.turn == null ? 0 : Number(p.turn)
      );
    } else if (route.view === "leaderboard") {
      state.leagueSeedDraft = p.seed || state.leagueSeed;
      state.leagueSeed = Engine.normalizeSeed(state.leagueSeedDraft);
      state.league = computeLeague(state.leagueSeed);
    } else if (route.view === "compare") {
      state.compareX = p.x && BOTS[p.x] ? p.x : "taktik-v1";
      state.compareY =
        p.y && BOTS[p.y] && p.y !== state.compareX
          ? p.y
          : state.compareX === "taktik-v2"
            ? "taktik-v1"
            : "taktik-v2";
      state.compareSeedDraft = p.seed || "compare-2026";
      state.compareSeed = Engine.normalizeSeed(state.compareSeedDraft);
      state.comparison = computeComparison(state.compareX, state.compareY, state.compareSeed);
    }
    render();
  }

  boot();
})();
