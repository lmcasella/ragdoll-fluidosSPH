/**
 * Vista de las cajas (#358, docs/design/04-fluidos.md §4.2, docs/design/13-arte.md §13.2) con el `PIXI` falso: la madera y
 * la marca de embalaje siguen a la caja (posición y giro), cada caja y cada pedazo tiene su filtro, y los filtros se crean
 * una sola vez.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakePixi } from "./helpers/fake-pixi.js";

const { SURFACES } = await import("../src/level/surfaces.js");
const { CRATE } = await import("../src/level/crates.js");
const { FLUID } = await import("../src/combat/weapons.js");
const { SURFACE_FRAGMENT, SURFACE_ID_SCALE, encodeSurface } = await import("../src/render/surfaceFilter.js");
const { createLightSet } = await import("../src/render/lighting.js");
const { CrateView } = await import("../src/render/crateView.js");
const { CRATE_STAMP, CRATE_STAMP_ICONS } = await import("../src/render/crateStamps.js");
const { ITEM_ICON } = await import("../src/render/pickupView.js");
const { tintOf } = await import("../src/core/color.js");

const PIXELS_PER_METER = 32;
const SCREEN_SCALE = 40;
const SCREEN_ORIGIN = { x: 100, y: 300 };
const RED_SHIFT = 16;
const CHANNEL_MAX = 255;
const COORDINATE_TOLERANCE = 1e-5;
const POSE_A = { x: 4, y: 2, angle: 0.3 };
const POSE_B = { x: -7.5, y: 11, angle: -1.2 };
const CORNER = { x: CRATE.side / 2, y: CRATE.side / 2 };
const PIECE_SIZE = { width: CRATE.side * CRATE.pieceSize.width, height: CRATE.side * CRATE.pieceSize.height };
const WATCH_FRAMES = 3;
const FLUID_NAMES = Object.fromEntries(Object.entries(FLUID).map(([name, id]) => [id, name]));

/** Punto del marco de la caja (m) en el mundo, para una caja con la pose `pose`. */
function toWorld(point, pose) {
    const cosine = Math.cos(pose.angle);
    const sine = Math.sin(pose.angle);
    return { x: pose.x + cosine * point.x - sine * point.y, y: pose.y + sine * point.x + cosine * point.y };
}

/** Lo mismo que hace el shader (`frameOf`) con los uniforms del filtro. */
function toFrame(world, filter) {
    const { uFrameCenter: center, uFrameRotation: rotation, uFrameOffset: offset } = filter.resources.surfaceUniforms.uniforms;
    const relativeX = world.x - center[0];
    const relativeY = world.y - center[1];
    return {
        x: relativeX * rotation[0] + relativeY * rotation[1] + offset[0],
        y: relativeY * rotation[0] - relativeX * rotation[1] + offset[1],
    };
}

function newView() {
    const pixi = installFakePixi();
    const registered = [];
    const view = new CrateView({
        levelParent: new pixi.Container(),
        parent: new pixi.Container(),
        pixelsPerMeter: PIXELS_PER_METER,
        materialNames: FLUID_NAMES,
        crateSide: CRATE.side,
        pieceSize: PIECE_SIZE,
        registerOccluder: (filter) => registered.push(filter),
    });
    view.setLights(createLightSet());
    return { pixi, view, registered };
}

const crateAt = (pose, weapon) => ({ point: { weapon, kind: undefined }, ...pose, wear: 0 });

function update(view, crates, pieces = []) {
    view.update({ crates, pieces, screenOrigin: SCREEN_ORIGIN, screenScale: SCREEN_SCALE });
}

test("la madera es el material 5: el shader la reconoce, la dibuja en el marco local y el código de color entra en el canal", () => {
    assert.equal(SURFACES.wood.id, 5);
    assert.equal(SURFACES.wood.patternSize, CRATE.side, "el patrón de la madera es el lado de la caja");
    assert.ok(SURFACE_FRAGMENT.includes("id == WOOD_ID"));
    assert.ok(SURFACE_FRAGMENT.includes("woodColor(frameOf(world), code.g)"), "la madera usa el marco local");
    assert.ok(!/steelColor\(frameOf|concreteColor\(frameOf|plateColor\(frameOf/.test(SURFACE_FRAGMENT), "solo la madera usa el marco");
    assert.ok(SURFACE_FRAGMENT.includes("vec3(world, 0.0)"), "la luz sigue en coordenadas de mundo");
    for (const surface of Object.keys(SURFACES)) {
        const code = encodeSurface({ surface, wear: 0.5 });
        const red = (code >> RED_SHIFT) & CHANNEL_MAX;
        assert.ok(red <= CHANNEL_MAX);
        assert.equal(Math.round((red / CHANNEL_MAX) * SURFACE_ID_SCALE), SURFACES[surface].id, `id de ${surface}`);
    }
});

test("cada caja y cada pedazo tiene su filtro, creado una sola vez y registrado como oclusor", () => {
    const { pixi, view, registered } = newView();
    const crates = [crateAt(POSE_A, FLUID.LAVA), crateAt(POSE_B, FLUID.ACID)];
    const pieces = [{ ...POSE_A, offsetX: 0, offsetY: 0.2 }];
    update(view, crates, pieces);
    assert.equal(registered.length, 3);
    assert.equal(new Set(registered).size, 3, "ninguno compartido");
    const created = pixi.Filter.constructed;
    for (let frame = 0; frame < WATCH_FRAMES; frame++) update(view, crates, pieces);
    assert.equal(pixi.Filter.constructed, created, "ningún filtro nuevo");
    assert.equal(registered.length, 3);
    assert.deepEqual(view.crateEntries[0].body.filters, [view.crateEntries[0].filter]);
});

test("la veta va pegada a la caja: un mismo punto de la caja da el mismo resultado en el marco local con dos posiciones y giros", () => {
    const { view } = newView();
    update(view, [crateAt(POSE_A, FLUID.LAVA), crateAt(POSE_B, FLUID.LAVA)]);
    const [first, second] = view.crateEntries.map((entry) => entry.filter);
    const fromA = toFrame(toWorld(CORNER, POSE_A), first);
    const fromB = toFrame(toWorld(CORNER, POSE_B), second);
    assert.ok(Math.abs(fromA.x - CORNER.x) < COORDINATE_TOLERANCE && Math.abs(fromA.y - CORNER.y) < COORDINATE_TOLERANCE);
    assert.ok(Math.abs(fromB.x - fromA.x) < COORDINATE_TOLERANCE && Math.abs(fromB.y - fromA.y) < COORDINATE_TOLERANCE);
    const moved = { ...POSE_A, x: POSE_A.x + 3, angle: POSE_A.angle + 0.9 };
    update(view, [crateAt(moved, FLUID.LAVA)]);
    const afterMove = toFrame(toWorld(CORNER, moved), view.crateEntries[0].filter);
    assert.ok(Math.abs(afterMove.x - CORNER.x) < COORDINATE_TOLERANCE && Math.abs(afterMove.y - CORNER.y) < COORDINATE_TOLERANCE, "la misma caja movida");
});

test("un pedazo muestra su tramo de la caja: su centro cae en su desplazamiento dentro de la caja entera", () => {
    const { view } = newView();
    const piece = { ...POSE_B, offsetX: 0, offsetY: -0.2625 };
    update(view, [], [piece]);
    const center = toFrame({ x: piece.x, y: piece.y }, view.pieceEntries[0].filter);
    assert.ok(Math.abs(center.x - piece.offsetX) < COORDINATE_TOLERANCE && Math.abs(center.y - piece.offsetY) < COORDINATE_TOLERANCE);
});

const repairCrate = { point: { kind: "repair" }, ...POSE_B, wear: 0.5 };
const STAMPED_CRATES = [
    { name: "agua", crate: { ...crateAt(POSE_A, FLUID.WATER), wear: 0.5 }, polygons: 2, circles: 0 },
    { name: "miel", crate: { ...crateAt(POSE_A, FLUID.HONEY), wear: 0.5 }, polygons: 3, circles: 0 },
    { name: "lava", crate: { ...crateAt(POSE_A, FLUID.LAVA), wear: 0.5 }, polygons: 2, circles: 4 },
    { name: "ácido", crate: { ...crateAt(POSE_A, FLUID.ACID), wear: 0.5 }, polygons: 3, circles: 3 },
    { name: "reparación", crate: repairCrate, polygons: 1, circles: 0 },
];

test("la marca de embalaje es una placa oscura con borde claro y un ícono distinto por material, con mezcla normal y sin tinte de desgaste", () => {
    const { view } = newView();
    update(view, STAMPED_CRATES.map((row) => row.crate));
    const stamps = view.crateEntries.map((entry) => entry.stamp);
    const plateSide = CRATE_STAMP.plateSide * PIXELS_PER_METER;
    for (const [index, row] of STAMPED_CRATES.entries()) {
        const stamp = stamps[index];
        assert.deepEqual(stamp.roundRects, [{ x: -plateSide / 2, y: -plateSide / 2, width: plateSide, height: plateSide, radius: CRATE_STAMP.plateCorner * PIXELS_PER_METER }], `placa de ${row.name}`);
        assert.deepEqual(stamp.fills[0], { color: tintOf(...CRATE_STAMP.plateFill) }, `relleno de la placa de ${row.name}`);
        assert.deepEqual(stamp.strokes[0], { width: CRATE_STAMP.plateEdgeWidth * PIXELS_PER_METER, color: tintOf(...CRATE_STAMP.plateEdge) }, `borde de la placa de ${row.name}`);
        assert.equal(stamp.polygons.length, row.polygons, `polígonos de ${row.name}`);
        assert.equal(stamp.circles.length, row.circles, `círculos de ${row.name}`);
        assert.equal(stamp.blendMode, "normal", `mezcla de ${row.name}`);
        assert.equal(stamp.tint, 0xffffff, `sin tinte de desgaste en ${row.name}`);
        assert.ok(view.crateEntries[index].body.tint !== 0xffffff, "la madera sí se oscurece con el desgaste");
        assert.equal(stamp.visible, true);
    }
    const icons = stamps.map((stamp) => JSON.stringify([stamp.polygons, stamp.circles, stamp.fills]));
    assert.equal(new Set(icons).size, STAMPED_CRATES.length, "cada material tiene su ícono");
});

test("la llave de la marca va en acero con contorno claro, girada, y el agua lleva su brillo sin relleno", () => {
    const { view } = newView();
    update(view, [crateAt(POSE_A, FLUID.WATER), repairCrate]);
    const [water, repair] = view.crateEntries.map((entry) => entry.stamp);
    assert.deepEqual(repair.fills[1], { color: tintOf(...ITEM_ICON.repair.wrenchColor) });
    assert.equal(repair.strokes[1].color, tintOf(...CRATE_STAMP_ICONS.repair[0].stroke.color));
    assert.equal(repair.strokes[1].width, CRATE_STAMP_ICONS.repair[0].stroke.width * PIXELS_PER_METER);
    const heights = repair.polygons[0].filter((_, index) => index % 2 === 1);
    const verticalReach = Math.max(...heights) - Math.min(...heights);
    const iconSidePixels = CRATE_STAMP.iconSide * PIXELS_PER_METER;
    assert.ok(verticalReach > iconSidePixels / 2, "girada 45 grados: la llave horizontal (de alto 0,38) sube en diagonal");
    assert.equal(water.fills.length, 2, "placa y gota; el brillo no se rellena");
    assert.equal(water.strokes.length, 2, "borde de la placa y brillo");
});

test("la marca se pinta una sola vez y un arma sin ícono no lleva marca", () => {
    const { view } = newView();
    const crates = [crateAt(POSE_A, FLUID.LAVA), crateAt(POSE_B, FLUID.STONE)];
    update(view, crates);
    const [lava, unknown] = view.crateEntries.map((entry) => entry.stamp);
    assert.equal(unknown.visible, false);
    assert.equal(unknown.polygons.length, 0);
    const clears = [lava.clears, unknown.clears];
    for (let frame = 0; frame < WATCH_FRAMES; frame++) update(view, crates);
    assert.deepEqual([lava.clears, unknown.clears], clears, "no se vuelve a pintar");
});

test("la marca queda quieta sobre la caja: sigue su posición y su giro", () => {
    const { view } = newView();
    for (const pose of [POSE_A, POSE_B]) {
        update(view, [crateAt(pose, FLUID.ACID)]);
        const { stamp, body } = view.crateEntries[0];
        assert.deepEqual([stamp.position.x, stamp.position.y, stamp.rotation], [pose.x * PIXELS_PER_METER, pose.y * PIXELS_PER_METER, pose.angle]);
        assert.deepEqual([stamp.position.x, stamp.position.y, stamp.rotation], [body.position.x, body.position.y, body.rotation]);
    }
});