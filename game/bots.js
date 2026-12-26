/*
 * Built-in BotArena agents.
 * Add new bots to createBuiltinBots(); each needs metadata and bid(state) -> integer | null.
 */
(function (root, factory) {
  "use strict";
  var engine =
    root.BotArenaEngine ||
    (typeof require === "function" ? require("./engine.js") : null);
  var api = factory(engine);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.BotArenaBots = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (Engine) {
  "use strict";

  function clampBid(requested, order) {
    var cost = order.size * Engine.COST_PER_UNIT;
    return Math.max(cost + 1, Math.min(order.ceiling, Math.round(requested)));
  }

  function createBuiltinBots() {
    return {
      sprint: {
        id: "sprint",
        name: "Sprint",
        family: "Bid personality",
        version: "v1",
        role: "Volume striker",
        mark: "S",
        accent: "#ffb454",
        description: "Bids close to cost to win lots of volume and keep the conveyor moving.",
        bid: function (state) {
          var size = state.order.size;
          if (state.capacity < size) return null;
          var cost = size * state.costPerUnit;
          var push = state.playing === 2 ? 2 : 1;
          if (size <= 2 && state.ordersLeft > 5) push += 1;
          return clampBid(cost + push, state.order);
        }
      },

      marge: {
        id: "marge",
        name: "Marge",
        family: "Bid personality",
        version: "v1",
        role: "Margin keeper",
        mark: "M",
        accent: "#ff718f",
        description: "Protects contribution margin and passes on orders that cannot pay a healthy markup.",
        bid: function (state) {
          var size = state.order.size;
          if (state.capacity < size) return null;
          var cost = size * state.costPerUnit;
          var room = state.order.ceiling - cost;
          var averageCapacity = state.capacity / state.ordersLeft;
          var floorMargin = averageCapacity < size * 0.9 ? 5 : 3;
          if (room < floorMargin) return null;
          var targetMargin = Math.max(
            floorMargin,
            Math.floor(room * 0.72),
            Math.ceil(room * 0.5) + 1
          );
          if (targetMargin > room) return null;
          return cost + targetMargin;
        }
      },

      "taktik-v1": {
        id: "taktik-v1",
        name: "Taktik v1",
        family: "Bid personality",
        version: "v1",
        role: "Capacity scout",
        mark: "T1",
        accent: "#54d7f7",
        description: "Prices each order from the capacity left per remaining order; conserves stock under scarcity.",
        bid: function (state) {
          var size = state.order.size;
          if (state.capacity < size) return null;
          var cost = size * state.costPerUnit;
          var room = state.order.ceiling - cost;
          var capacityPerOrder = state.capacity / state.ordersLeft;
          var pressure = capacityPerOrder / size;

          /* When stock is tight, let thin-margin orders go rather than burn capacity. */
          if (pressure < 0.72 && room < 5) return null;
          if (pressure < 0.9 && room < 3) return null;

          var share;
          if (pressure >= 1.35) share = 0.18;
          else if (pressure >= 0.95) share = 0.3;
          else share = 0.46;
          var margin = Math.max(1, Math.ceil(room * share));
          return clampBid(cost + margin, state.order);
        }
      },

      "taktik-v2": {
        id: "taktik-v2",
        name: "Taktik v2",
        family: "Bid personality",
        version: "v2",
        role: "Load balancer",
        mark: "T2",
        accent: "#79e5a2",
        description: "A sharper Taktik variant that raises its bid when an order is heavy for the stock still on hand.",
        bid: function (state) {
          var size = state.order.size;
          if (state.capacity < size) return null;
          var cost = size * state.costPerUnit;
          var room = state.order.ceiling - cost;
          var capacityPerOrder = state.capacity / state.ordersLeft;
          var load = size / Math.max(0.25, capacityPerOrder);

          if (load > 1.32 && room < 6) return null;
          if (load > 1.08 && room < 4) return null;

          var share;
          if (load >= 1.18) share = 0.56;
          else if (load >= 0.82) share = 0.4;
          else share = 0.24;
          var margin = Math.max(1, Math.round(room * share));
          if (state.ordersLeft <= 6 && state.capacity >= size) margin += 1;
          return clampBid(cost + Math.min(room, margin), state.order);
        }
      },

      "zufall-fix": {
        id: "zufall-fix",
        name: "Zufall-fix",
        family: "Bid personality",
        version: "v1",
        role: "Seeded wildcard",
        mark: "Z",
        accent: "#b99aff",
        description: "Makes reproducible pseudo-random choices keyed to the duel seed, order, and seat.",
        bid: function (state) {
          var size = state.order.size;
          if (state.capacity < size) return null;
          var token =
            state.seed +
            "|zufall-fix|" +
            state.playing +
            "|" +
            state.seat +
            "|" +
            state.orderIndex;
          var random = Engine.mulberry32(Engine.hashString(token));
          var passRoll = random();
          if (passRoll < 0.1) return null;
          var cost = size * state.costPerUnit;
          var room = state.order.ceiling - cost;
          var share = random();
          /* Two draws keep the pass decision independent of the price decision. */
          return cost + 1 + Math.floor(share * room);
        }
      }
    };
  }

  return createBuiltinBots();
});
