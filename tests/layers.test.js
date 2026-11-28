import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { loadGame } from "./helpers/game.js";

const { FLUID } = await import("../src/combat/weapons.js");
const { ORIGIN } = await import("../src/fluids/particleStore.js");

const thresholdFilterSource = readFileSync(new URL("../src/render/thresholdFilter.js", import.meta.url), "utf8");
const liquidFilterSource = readFileSync(new URL("../src/render/liquidFilter.js", import.meta.url), "utf8");
const renderDirectory = new URL("../src/render/", import.meta.url);

/** Crea 20 gotas de agua en el aire para que aparezca una capa de fluido. */
function spawnWater(game) {
    const def = new Box2D.b2ParticleDef();
    const at = new Box2D.b2Vec2(0, 0);
    for (let k = 0; k < 20; k++) {
        at.set_x(k * 0.1);
        at.set_y(5);
        def.set_position(at);
        game.state.store.create(def, { kind: FLUID.WATER, origin: ORIGIN.SHOT });
    }
    Box2D.destroy(def);
    Box2D.destroy(at);
}

/** Nombres de las capas de `scene.world` de abajo a arriba. */
function worldOrder(scene) {
    const names = new Map([
        [scene.levelLayer, "level"],
        [scene.ragdollLayer, "ragdoll"],
        [scene.effectsLayer, "effects"],
        [scene.pickupLayer, "pickups"],
        [scene.waterLayer, "water"],
        [scene.fluidParent, "fluid"],
        [scene.overlayLayer, "overlay"],
    ]);
    return scene.world.children.map((child) => names.get(child));
}

const WORLD_ORDER = ["level", "ragdoll", "effects", "pickups", "fluid", "water", "overlay"];

/** #53: la mira, los golpes y el debug se dibujan por encima de las partículas, y estas por encima del nivel y los robots y debajo del agua del nivel, que las refracta. */
test("de abajo a arriba: nivel, robots, fluidos, agua y capa superpuesta", async () => {
    const game = await loadGame();
    const { scene } = game.state;
    assert.deepEqual(worldOrder(scene), WORLD_ORDER);
    assert.deepEqual(
        scene.application.stage.children,
        [scene.backgroundLayer, scene.world],
        "el fondo con parallax va debajo de `world`; todo lo demás se dibuja dentro de `world`, con una sola cámara",
    );
});

test("la mira y los golpes se dibujan en gráficos de la capa superpuesta, no en un canvas aparte", async () => {
    const game = await loadGame();
    const { scene, aimLaserView, hitEffectsView, weaponWheelView } = game.state;
    for (const graphics of aimLaserView.graphics) assert.equal(graphics.parent, scene.overlayLayer);
    assert.equal(hitEffectsView.graphics.parent, scene.overlayLayer);
    const order = scene.overlayLayer.children;
    const [lastLaser] = aimLaserView.graphics.slice(-1);
    assert.ok(order.indexOf(hitEffectsView.graphics) > order.indexOf(lastLaser), "los golpes van después de la mira");
    assert.ok(order.indexOf(weaponWheelView.wheels[0].node) > order.indexOf(hitEffectsView.graphics), "la rueda de armas va después de la mira y los golpes");
});

test("los ítems sueltos van en su capa, debajo del agua que los refracta", async () => {
    const game = await loadGame();
    const { scene, pickupView } = game.state;
    assert.equal(pickupView.container.parent, scene.pickupLayer);
    assert.deepEqual(scene.pickupLayer.children, [pickupView.container]);
});

test("la capa superpuesta apila miras, golpes, debug y rueda de armas, en ese orden", async () => {
    const game = await loadGame();
    const { scene, aimLaserView, hitEffectsView, debugView, weaponWheelView } = game.state;
    const expected = [
        ...aimLaserView.graphics,
        hitEffectsView.graphics,
        debugView.pointsGraphics,
        ...Object.values(debugView.layerGraphics),
        ...weaponWheelView.wheels.map((wheel) => wheel.node),
    ];
    assert.deepEqual(scene.overlayLayer.children, expected);
});

test("las capas de fluido van entre el mundo (nivel, robots y agua) y la superpuesta, con el filtro de líquido (umbral) y sin desenfoque", async () => {
    const game = await loadGame();
    const { scene, fluidLayers } = game.state;
    spawnWater(game);
    game.frames(2);
    assert.ok(fluidLayers.layers.size > 0, "hay capas de fluido");
    assert.equal(scene.fluidParent.sortableChildren, true, "las capas de fluido se ordenan por material");
    for (const { node } of fluidLayers.layers.values()) {
        assert.equal(node.filters.length, 1);
        assert.ok(node.filters[0].options.glProgram.fragment.includes("clamp"), "el filtro corta con el umbral");
    }
    assert.doesNotMatch(thresholdFilterSource, /gaussian|blur/i);
    assert.doesNotMatch(liquidFilterSource, /gaussian|blur/i);
    assert.deepEqual(worldOrder(scene), WORLD_ORDER);
});

test("nada de src/render/ usa un canvas fuera de pantalla ni un contexto 2D", () => {
    const files = readdirSync(renderDirectory).filter((name) => name.endsWith(".js"));
    assert.ok(files.length > 0);
    for (const name of files) {
        const source = readFileSync(new URL(name, renderDirectory), "utf8");
        assert.doesNotMatch(source, /createElement|getContext|OffscreenCanvas|CanvasLayer/, name);
    }
    const page = readFileSync(new URL("../index.js", import.meta.url), "utf8");
    assert.doesNotMatch(page, /FluidLayers\(\{\s*doc/);
    assert.doesNotMatch(page, /getContext|overlayCtx|panelCtx/);
});
