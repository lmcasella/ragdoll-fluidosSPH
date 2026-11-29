/**
 * Mapa Sandbox (#361, docs/design/05-escenario.md §5.6): se elige en el menú con gamepad, no termina la ronda y sus
 * charcos se crean enteros también al reiniciar la ronda (después del primer paso, cuando ya se liberaron los slots).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadGame } from "./helpers/game.js";
import { MENU } from "../src/ui/menu.js";

const A = 0;
const START = 9;
const SETTLE_FRAMES = 10;
const ROUND_FRAMES = 120;
/** Fracción mínima de partículas de los charcos que tiene que haber después de reiniciar, respecto de la primera ronda. */
const REFILL_RATIO = 0.95;

const ROW = Object.fromEntries(MENU.rows.map((row, index) => [row.id, index]));

/** Aprieta un gamepad un frame y lo suelta otro. */
function tap(game, pad) {
    game.setPad(0, pad);
    game.frames(1);
    game.setPad(0);
    game.frames(1);
}

test("el Sandbox se elige con gamepad, no termina la ronda y vuelve a llenar sus charcos al reiniciar", async () => {
    globalThis.location = { search: "" };
    const game = await loadGame({ intro: true });
    game.setPad(0);
    game.frames(SETTLE_FRAMES);
    const { menu } = game.state;
    menu.cursor = ROW.map;
    while (menu.choice.map !== "sandbox") tap(game, { axes: [1, 0, 0, 0] });
    menu.cursor = ROW.play;
    tap(game, { buttons: [A] });
    tap(game, { buttons: [START] });
    game.frames(SETTLE_FRAMES);
    assert.equal(game.state.map, "sandbox");

    const particles = () => game.state.particleSystem.GetParticleCount();
    const firstRound = particles();
    assert.ok(firstRound > 0, "los charcos se crean");
    game.frames(ROUND_FRAMES);
    assert.notEqual(game.state.match.state, "roundEnd", "el Sandbox no termina la ronda");

    game.state.arrancarPartida();
    game.frames(SETTLE_FRAMES);
    assert.ok(particles() >= firstRound * REFILL_RATIO, `al reiniciar se vuelven a llenar (${particles()} de ${firstRound})`);
});
