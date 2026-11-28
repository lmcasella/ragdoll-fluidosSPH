/**
 * Sonidos de las cajas (#358, docs/design/04-fluidos.md §4.2): eventos de golpe y rotura de `Crates` con LiquidFun real, y el
 * tono (`pitch`) de `SOUNDS` con el `AudioContext` falso.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadGame } from "./helpers/game.js";
import { createFakeAudioContext } from "./helpers/fake-audio.js";

const { FLUID } = await import("../src/combat/weapons.js");
const { ORIGIN } = await import("../src/fluids/particleStore.js");
const { CRATE } = await import("../src/level/crates.js");
const { GameAudio, SOUNDS } = await import("../src/audio/audio.js");

const SETTLED_FRAMES = 120;
const HIT_COUNT = 4;
const ACID_PARTICLES = 50;
const MIDDLE_RANDOM = 0.5;
const TOLERANCE = 1e-9;

async function start() {
    globalThis.location = { search: "" };
    const game = await loadGame();
    game.frames(SETTLED_FRAMES);
    return game;
}

const countOf = (events, kind) => events.filter((event) => event.kind === kind).length;

test("romper una caja a golpes da un evento de golpe por golpe y uno de rotura, con la clave de su punto", async () => {
    const game = await start();
    const { crates, pickups } = game.state;
    const crate = crates.crates[0];
    const key = pickups.points.indexOf(crate.point);
    for (let hit = 0; hit < HIT_COUNT; hit++) crates.enqueueDamage(crate, CRATE.strength / HIT_COUNT);
    crates.process(0);
    assert.equal(countOf(crates.events, "crateHit"), HIT_COUNT);
    assert.equal(countOf(crates.events, "crateBreak"), 1);
    assert.ok(crates.events.every((event) => event.key === key));
});

test("un choque por debajo del umbral no suena y uno por encima suena una vez", async () => {
    const game = await start();
    const { crates } = game.state;
    const crate = crates.crates[0];
    const pointer = Box2D.getPointer(crate.body);
    crates.enqueueImpact(pointer, 0, CRATE.impactSpeed - 1);
    crates.process(0);
    assert.equal(crates.events.length, 0);
    crates.enqueueImpact(pointer, 0, CRATE.impactSpeed + 1);
    crates.process(0);
    assert.equal(countOf(crates.events, "crateHit"), 1);
});

test("las partículas de ácido dañan la caja sin sumar eventos de golpe", async () => {
    const game = await start();
    const { crates, store } = game.state;
    const crate = crates.crates[0];
    const pointer = Box2D.getPointer(crate.body);
    const def = new Box2D.b2ParticleDef();
    const at = new Box2D.b2Vec2(crate.x, crate.y);
    def.set_position(at);
    for (let particle = 0; particle < ACID_PARTICLES; particle++) {
        const index = store.create(def, { kind: FLUID.ACID, origin: ORIGIN.SHOT });
        crates.enqueueParticle(pointer, index);
    }
    Box2D.destroy(def);
    Box2D.destroy(at);
    crates.process(0);
    assert.equal(countOf(crates.events, "crateHit"), 0);
    assert.ok(crate.damage > 0, "el ácido sí gasta resistencia");
});

test("un frame de la partida entrega los eventos de la caja al sonido y los vacía", async () => {
    const game = await start();
    const { crates } = game.state;
    crates.enqueueDamage(crates.crates[0], CRATE.strength);
    game.frame();
    assert.equal(crates.events.length, 0);
});

test("el tono de cada efecto se combina con la variación aleatoria: sin variación suena a su `pitch`", async () => {
    const fake = createFakeAudioContext();
    const audio = new GameAudio(fake.FakeAudioContext, () => MIDDLE_RANDOM);
    await audio.context.resume();
    for (const event of ["crateHit", "crateBreak", "hit"]) {
        for (const file of SOUNDS[event].files) audio.buffers.set(`./audio/sfx/${file}.ogg`, { url: file });
    }
    for (const event of ["crateHit", "crateBreak", "hit"]) assert.equal(audio.play(event, 0, 0), true);
    const rates = fake.plays.map((source) => source.playbackRate.value);
    assert.ok(Math.abs(rates[0] - SOUNDS.crateHit.pitch) < TOLERANCE);
    assert.ok(Math.abs(rates[1] - SOUNDS.crateBreak.pitch) < TOLERANCE);
    assert.ok(Math.abs(rates[2] - 1) < TOLERANCE, "sin `pitch` queda en 1");
});

test("el golpe de caja respeta su enfriamiento por caja", async () => {
    const fake = createFakeAudioContext();
    const audio = new GameAudio(fake.FakeAudioContext, () => MIDDLE_RANDOM);
    await audio.context.resume();
    for (const file of SOUNDS.crateHit.files) audio.buffers.set(`./audio/sfx/${file}.ogg`, { url: file });
    assert.equal(audio.play("crateHit", 0, 1), true);
    assert.equal(audio.play("crateHit", 0, 1 + SOUNDS.crateHit.cooldown / 2), false, "misma caja, dentro del enfriamiento");
    assert.equal(audio.play("crateHit", 1, 1 + SOUNDS.crateHit.cooldown / 2), true, "otra caja");
    assert.equal(audio.play("crateHit", 0, 1 + SOUNDS.crateHit.cooldown), true, "pasado el enfriamiento");
});