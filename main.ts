#!/usr/bin/env node
"use strict";

/*
 * BotArena output builder.
 * Uses plain JavaScript syntax so Node 22 can run this .ts file directly with
 * type stripping enabled (and Node 24 runs it without flags).
 *
 * Usage:
 *   node main.ts
 *   OUTPUT_DIR=dist node main.ts
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { verifyAll } = require("./verify.js");

const ROOT = __dirname;
const SOURCE_GAME = path.join(ROOT, "game");
const SOURCE_SCREENSHOTS = path.join(ROOT, "screenshots");
const outputDir = path.resolve(process.env.MAKEFUN_OUTPUT_DIR || process.env.OUTPUT_DIR || "/output");
const destinationGame = path.join(outputDir, "game");
const destinationScreenshots = path.join(outputDir, "screenshots");
const dossierPath = path.join(outputDir, "dossier.json");

function fail(message) {
  console.error("BotArena output error: " + message);
  process.exit(1);
}

function sha256File(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function listFiles(directory, prefix) {
  const files = [];
  if (!fs.existsSync(directory)) return files;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const absolute = path.join(directory, entry.name);
    const relative = prefix ? prefix + "/" + entry.name : entry.name;
    if (entry.isDirectory()) files.push(...listFiles(absolute, relative));
    else if (entry.isFile()) files.push({ path: relative, absolute });
  }
  return files;
}

function copyDirectory(sourceDirectory, destinationDirectory) {
  fs.mkdirSync(destinationDirectory, { recursive: true });
  const entries = fs.readdirSync(sourceDirectory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const sourcePath = path.join(sourceDirectory, entry.name);
    const destinationPath = path.join(destinationDirectory, entry.name);
    if (entry.isDirectory()) copyDirectory(sourcePath, destinationPath);
    else if (entry.isFile()) fs.copyFileSync(sourcePath, destinationPath);
  }
}

function pngDimensions(filePath) {
  const handle = fs.openSync(filePath, "r");
  const header = Buffer.alloc(24);
  try {
    fs.readSync(handle, header, 0, 24, 0);
  } finally {
    fs.closeSync(handle);
  }
  const signature = header.subarray(0, 8).toString("hex");
  if (signature !== "89504e470d0a1a0a") throw new Error("Not a PNG: " + filePath);
  return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) };
}

function describeFiles(outputDirectory, rootDirectory, group) {
  return listFiles(outputDirectory, group).map((entry) => {
    const sourceRelative = entry.path.replace(/^game\//, "").replace(/^screenshots\//, "");
    const sourceBase = group === "game" ? SOURCE_GAME : SOURCE_SCREENSHOTS;
    const original = path.join(sourceBase, sourceRelative);
    const bytes = fs.statSync(entry.absolute).size;
    return {
      path: entry.path,
      bytes,
      sha256: sha256File(entry.absolute),
      sourceMatches: fs.existsSync(original) && sha256File(original) === sha256File(entry.absolute)
    };
  });
}

async function main() {
  if (path.resolve(outputDir) === path.resolve(ROOT)) {
    fail("OUTPUT_DIR must not be the source repository root.");
  }
  if (!fs.existsSync(path.join(SOURCE_GAME, "index.html"))) {
    fail("Source app is missing game/index.html.");
  }

  const verification = verifyAll({ verbose: false });
  const screenshotScenarios = [
    {
      file: "1-arena.png",
      view: "Arena",
      route: "#arena?seed=arena-042&a=sprint&b=zufall-fix&turn=18",
      description: "Live duel at action 18 with bids, winner, capacities, running score, seed, and short hash."
    },
    {
      file: "2-replay.png",
      view: "Replay",
      route: "#replay?seed=arena-042&a=sprint&b=zufall-fix&turn=18",
      description: "Forensic replay of the same duel with the 50px seed and short hash, order map, and decision trace."
    },
    {
      file: "3-leaderboard.png",
      view: "Leaderboard",
      route: "#leaderboard",
      description: "Round-robin table for seed league-2026: 20 ordered duels and 1,200 decisions."
    },
    {
      file: "4-compare.png",
      view: "Version lab",
      route: "#compare",
      description: "Taktik v1 and Taktik v2 against Sprint, Marge, and Zufall-fix on three shared seeds."
    }
  ];

  for (const scenario of screenshotScenarios) {
    const screenshot = path.join(SOURCE_SCREENSHOTS, scenario.file);
    if (!fs.existsSync(screenshot)) fail("Missing source screenshot: screenshots/" + scenario.file);
  }

  fs.mkdirSync(outputDir, { recursive: true });
  fs.rmSync(destinationGame, { recursive: true, force: true });
  fs.rmSync(destinationScreenshots, { recursive: true, force: true });
  copyDirectory(SOURCE_GAME, destinationGame);
  copyDirectory(SOURCE_SCREENSHOTS, destinationScreenshots);

  const gameFiles = describeFiles(destinationGame, ROOT, "game");
  const screenshotFiles = describeFiles(destinationScreenshots, ROOT, "screenshots");
  for (const file of [...gameFiles, ...screenshotFiles]) {
    if (!file.sourceMatches) fail("Copied file does not match its source: " + file.path);
  }

  const screenshots = screenshotScenarios.map((scenario) => {
    const filePath = path.join(destinationScreenshots, scenario.file);
    const dimensions = pngDimensions(filePath);
    if (dimensions.width !== 1280) fail("Screenshot must be 1280px wide: " + scenario.file);
    return {
      path: "screenshots/" + scenario.file,
      view: scenario.view,
      route: scenario.route,
      description: scenario.description,
      width: dimensions.width,
      height: dimensions.height,
      bytes: fs.statSync(filePath).size,
      sha256: sha256File(filePath)
    };
  });

  const dossier = {
    schema: "botarena.dossier/1",
    name: "BotArena",
    tagline: "Replayable duel arena for delivery-order bidding bots",
    entryPoint: "game/index.html",
    runtime: {
      staticOnly: true,
      buildStep: false,
      externalResources: false,
      networkRequests: false,
      classicScripts: ["game/engine.js", "game/bots.js", "game/app.js"]
    },
    rules: {
      ordersPerPlaying: 30,
      playingsPerDuel: 2,
      seatOrders: ["A then B", "B then A"],
      orderSizeUnits: [1, 5],
      priceCeilingPoints: [8, 28],
      costPerUnitPoints: 3,
      startingCapacityUnits: 24,
      bidRule: "integer bid with cost < bid <= ceiling and capacity >= size",
      awardRule: "lowest valid bid wins; equal valid bids belong to Seat A",
      scoreRule: "winner earns bid - cost; loser earns zero",
      duelRule: "higher aggregate points across both playings wins; equal totals draw"
    },
    botInterface: {
      method: "bid(state)",
      returns: "safe integer bid or null to pass",
      stateFields: [
        "seed",
        "playing",
        "totalPlayings",
        "seat",
        "botId",
        "opponentId",
        "orderIndex",
        "orderNumber",
        "ordersLeft",
        "totalOrders",
        "order.size",
        "order.ceiling",
        "capacity",
        "score",
        "costPerUnit"
      ]
    },
    builtinBots: verification.builtinBots,
    views: ["Arena", "Replay", "Leaderboard", "Version comparison", "Developer"],
    verification,
    screenshots,
    files: {
      game: gameFiles,
      screenshots: screenshotFiles
    },
    sourceRepository: {
      builder: "main.ts",
      verifier: "verify.js",
      readme: "README.md",
      license: "MIT"
    }
  };

  const { buildDossier } = await import("./vendor/makefun-game.ts");
  const caps = { text_max_bytes: 163840, screenshots: { max: 4, max_bytes: 262144 }, game_max_files: 993, game_max_bytes: 50331648, game_path_max_bytes: 1000 };
  fs.writeFileSync(dossierPath, buildDossier(outputDir, caps), "utf8");

  console.log("BotArena output written to " + outputDir);
  console.log("  game/        " + gameFiles.length + " files");
  console.log("  screenshots/ " + screenshots.length + " PNG files (1280px wide)");
  console.log("  dossier.json " + fs.statSync(dossierPath).size + " bytes");
  console.log("  verification " + verification.duelsChecked + " duels / " + verification.stepsChecked + " actions");
}

main().catch((error) => fail(error && error.stack ? error.stack : String(error)));
