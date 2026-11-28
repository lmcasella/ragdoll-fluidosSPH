/**
 * El bot y las cajas de los ítems (#358) en el Clásico, con LiquidFun real: `?bot=2`, J1 quieto e inmortal, semillas 1 a 10.
 * En cada una, el bot rompe la primera caja que elige, recoge su ítem y lo dispara al menos una vez, sin que la caja caiga
 * al agua ni fuera del mapa. Desde que recoge el ítem, J1 se mantiene a `FOE_DISTANCE` m del bot y a su altura, para que
 * haya línea de vista sin depender de por dónde se mueva el bot.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadGame } from "./helpers/game.js";
import { place } from "./helpers/place.js";

const { weaponById } = await import("../src/combat/weapons.js");
const { LEVEL } = await import("../src/level/level.js");
const { PAD } = await import("../src/input/Input.js");

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const FRAMES_PER_SECOND = 60;
const MAX_SECONDS = 90;
const REQUIRED_SEEDS = 10;
const BOT_INDEX = 1;
const FOE_INDEX = 0;
const noop = () => {};

/** Distancia horizontal (m) a la que se mantiene a J1 del bot: dentro del alcance de tiro del bot (`BOT.shoot`). */
const FOE_DISTANCE = 6;

/** Centro horizontal (m) del mapa Clásico: J1 se pone del lado del bot que mira hacia él. */
const MAP_CENTER_X = (LEVEL.bounds.minX + LEVEL.bounds.maxX) / 2;

/** Posición x (m) a `FOE_DISTANCE` m de `botX`, hacia el centro del mapa. */
function foePositionFor(botX) {
    return botX + (botX < MAP_CENTER_X ? FOE_DISTANCE : -FOE_DISTANCE);
}

/**
 * Corre la partida de la semilla `seed` hasta que el bot dispara el ítem de la primera caja que golpea o pasan `MAX_SECONDS` s.
 * Devuelve `{ seed, chosen, broken, sunk, collected, fired, seconds }` (`sunk`: la caja se rompió en el agua o fuera del mapa).
 * Los robots se leen de `players` en cada frame: al girar, el juego reemplaza el objeto del robot por uno nuevo.
 */
async function playSeed(seed) {
    globalThis.location = { search: `?bot=2&seed=${seed}` };
    const game = await loadGame();
    const { players, bots, crates, match } = game.state;
    Object.assign(players[FOE_INDEX], { drown: noop, hurt: noop, burn: noop, takeDamage: noop });
    game.setPad(FOE_INDEX);
    const bot = bots.get(BOT_INDEX);
    const result = { seed, chosen: false, broken: false, sunk: false, collected: false, fired: false, seconds: 0 };
    let chosen = null;
    let weapon = null;
    let pressedFire = false;
    const strikeCrate = bot.breakCrate.bind(bot);
    bot.breakCrate = (me, current, crate, now) => {
        if (chosen === null) {
            chosen = crate;
            weapon = weaponById(crate.point.weapon);
            result.chosen = true;
        }
        return strikeCrate(me, current, crate, now);
    };
    for (let frame = 0; frame < MAX_SECONDS * FRAMES_PER_SECOND && match.state === "playing"; frame++) {
        game.frame();
        const player = players[BOT_INDEX];
        result.seconds = frame / FRAMES_PER_SECOND;
        if (chosen === null) continue;
        if (!result.broken && chosen.point.crate !== chosen) {
            result.broken = true;
            result.sunk = crates.isLost(chosen.x, chosen.y) || chosen.y < crates.surfaceAt(chosen.x);
        }
        if (!result.broken) continue;
        if ((player.tanks.get(weapon.id) ?? 0) > 0) result.collected = true;
        if (!result.collected) continue;
        const torso = player.torso.GetPosition();
        place(game, FOE_INDEX, foePositionFor(torso.get_x()), torso.get_y());
        pressedFire ||= player.weapon === weapon.id && bot.pad.buttons[PAD.fire].pressed;
        if (pressedFire && player.tanks.get(weapon.id) < weapon.tank) {
            result.fired = true;
            break;
        }
    }
    globalThis.location = { search: "" };
    return result;
}

test("el bot rompe la primera caja que elige, recoge su ítem y lo dispara, sin que la caja caiga al agua, en 10 de 10 semillas", async () => {
    const failures = [];
    let passed = 0;
    for (const seed of SEEDS) {
        const result = await playSeed(seed);
        console.log(
            `semilla ${seed}: caja elegida ${result.chosen}, rota ${result.broken}, en el agua ${result.sunk}, ítem recogido ${result.collected}, disparado ${result.fired} (${result.seconds.toFixed(1)} s)`,
        );
        if (result.chosen && result.broken && !result.sunk && result.collected && result.fired) passed++;
        else failures.push(`semilla ${seed}: ${JSON.stringify(result)}`);
    }
    assert.equal(passed, REQUIRED_SEEDS, failures.join("; "));
});
