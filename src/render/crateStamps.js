import { tintOf } from "../core/color.js";
import { rotateLocalToWorld } from "../core/math/vector2.js";

/** Lado del ícono dentro de la placa, en m: 1 unidad normalizada de la geometría equivale a este largo. */
const ICON_SIDE_M = 0.4;

/** Grosor del contorno claro de las piezas oscuras, en m. */
const OUTLINE_WIDTH_M = 0.02;

/** Grosor del borde de la placa, en m. */
const PLATE_EDGE_WIDTH_M = 0.02;

/** Tramos con que se parte cada arco de la geometría de los íconos. */
const ARC_SEGMENTS = 16;

/** Radianes por grado, para escribir los arcos en grados. */
const RADIANS_PER_DEGREE = Math.PI / 180;

/** Grosor de las juntas del panal, en unidades normalizadas del ícono. */
const HONEYCOMB_JOINT_WIDTH = 0.06;

/** Grosor del brillo de la gota, en unidades normalizadas del ícono. */
const DROP_SHINE_WIDTH = 0.07;

/** Radio de cada celda del panal, en unidades normalizadas del ícono. */
const HONEYCOMB_CELL_RADIUS = 0.22;

/** Centros de las tres celdas del panal, en unidades normalizadas del ícono. */
const HONEYCOMB_CENTERS = [
    [-0.208, -0.18],
    [0.208, -0.18],
    [0, 0.18],
];

/** Vértices de un hexágono de punta arriba de radio 1, de arriba en sentido horario. */
const HEXAGON_UNIT_VERTICES = [
    [0, 1],
    [0.866, 0.5],
    [0.866, -0.5],
    [0, -1],
    [-0.866, -0.5],
    [-0.866, 0.5],
];

/** Giro de la llave sobre la placa, en grados. */
const WRENCH_TILT_DEGREES = 45;

const PLATE_FILL_COLOR = [20, 22, 32];
const PLATE_EDGE_COLOR = [200, 205, 215];
const OUTLINE_COLOR = [235, 240, 250];
const WRENCH_OUTLINE_COLOR = [230, 240, 255];
const ACID_TUBE_BOTTOM_ARC = { arc: { center: [0, -0.3], radius: 0.14, from: 180, to: 360 } };

/**
 * Placa de las marcas de embalaje (`docs/design/04-fluidos.md` §4.2): lado y radio de esquina en m, relleno y borde
 * `[r, g, b]`, lado del ícono en m y cómo se mezcla con la madera (`blendMode`: normal, sin teñirla). Se dibuja sin
 * transparencia y sin tinte de desgaste.
 */
export const CRATE_STAMP = {
    plateSide: 0.5,
    plateCorner: 0.06,
    plateEdgeWidth: PLATE_EDGE_WIDTH_M,
    plateFill: PLATE_FILL_COLOR,
    plateEdge: PLATE_EDGE_COLOR,
    iconSide: ICON_SIDE_M,
    blendMode: "normal",
};

/**
 * Polígono de un hexágono de panal con centro `center` y radio `radius`, en unidades normalizadas del ícono.
 * @param {number[]} center `[x, y]`
 * @param {number} radius
 * @returns {number[][]} puntos `[x, y]`
 */
function hexagonAt(center, radius) {
    return HEXAGON_UNIT_VERTICES.map(([x, y]) => [center[0] + x * radius, center[1] + y * radius]);
}

/**
 * Íconos de las marcas de embalaje, uno por clave de material (`WATER`, `HONEY`, `LAVA`, `ACID`) y `repair`. Geometría en
 * unidades normalizadas: un cuadrado de lado 1 centrado en el origen, Y hacia arriba. Cada ícono es una lista de piezas
 * en orden de pintado (primero las oscuras con contorno, después los rellenos de color y al final los detalles). Una pieza es
 * - `path`: un punto `[x, y]` o un arco `{ arc: { center, radius, from, to } }` (grados antihorarios desde +X, de `from`
 *   a `to` en el sentido en que crece o decrece el valor), o `circle`: `{ center, radius }`;
 * - `fill`: color `[r, g, b]` de relleno, y `stroke`: `{ color, width }` con el grosor en m; sin ellos no se rellena ni se traza;
 * - `open`: el trazo no cierra el polígono; `tiltDegrees`: giro de la pieza alrededor del origen.
 */
export const CRATE_STAMP_ICONS = {
    WATER: [
        {
            path: [[0, 0.46], [0.26, 0.01], { arc: { center: [0, -0.14], radius: 0.3, from: 30, to: -210 } }, [-0.26, 0.01]],
            fill: [100, 195, 255],
        },
        {
            path: [{ arc: { center: [0, -0.14], radius: 0.17, from: 160, to: 220 } }],
            open: true,
            stroke: { color: [235, 248, 255], width: DROP_SHINE_WIDTH * ICON_SIDE_M },
        },
    ],
    HONEY: HONEYCOMB_CENTERS.map((center) => ({
        path: hexagonAt(center, HONEYCOMB_CELL_RADIUS),
        fill: [255, 200, 50],
        stroke: { color: PLATE_FILL_COLOR, width: HONEYCOMB_JOINT_WIDTH * ICON_SIDE_M },
    })),
    LAVA: [
        {
            path: [[-0.46, -0.44], [0.46, -0.44], [0.15, 0.08], [0.08, 0.03], [-0.08, 0.03], [-0.15, 0.08]],
            fill: [95, 80, 75],
            stroke: { color: OUTLINE_COLOR, width: OUTLINE_WIDTH_M },
        },
        {
            path: [[-0.08, 0.03], [0.08, 0.03], [0.1, -0.08], [0.03, -0.2], [0.07, -0.44], [-0.07, -0.44], [-0.03, -0.22], [-0.09, -0.1]],
            fill: [255, 130, 30],
        },
        { circle: { center: [0, 0.16], radius: 0.1 }, fill: [255, 150, 40] },
        { circle: { center: [-0.17, 0.3], radius: 0.075 }, fill: [255, 150, 40] },
        { circle: { center: [0.16, 0.36], radius: 0.065 }, fill: [255, 150, 40] },
        { circle: { center: [0, 0.15], radius: 0.05 }, fill: [255, 220, 110] },
    ],
    ACID: [
        {
            path: [[-0.14, 0.18], [-0.14, -0.3], ACID_TUBE_BOTTOM_ARC, [0.14, 0.18]],
            fill: PLATE_FILL_COLOR,
            stroke: { color: OUTLINE_COLOR, width: OUTLINE_WIDTH_M },
        },
        {
            path: [[-0.19, 0.18], [0.19, 0.18], [0.19, 0.25], [-0.19, 0.25]],
            fill: PLATE_FILL_COLOR,
            stroke: { color: OUTLINE_COLOR, width: OUTLINE_WIDTH_M },
        },
        { path: [[-0.14, -0.02], [-0.14, -0.3], ACID_TUBE_BOTTOM_ARC, [0.14, -0.02]], fill: [50, 255, 50] },
        { circle: { center: [-0.04, -0.14], radius: 0.045 }, fill: [20, 60, 20] },
        { circle: { center: [0.06, 0.34], radius: 0.06 }, fill: [170, 255, 170] },
        { circle: { center: [-0.07, 0.435], radius: 0.045 }, fill: [170, 255, 170] },
    ],
    repair: [
        {
            path: [
                [-0.4, 0.09],
                [0.173, 0.09],
                { arc: { center: [0.34, 0], radius: 0.19, from: 151.7, to: 28.3 } },
                [0.507, 0.09],
                [0.3, 0.09],
                [0.3, -0.09],
                [0.507, -0.09],
                { arc: { center: [0.34, 0], radius: 0.19, from: -28.3, to: -151.7 } },
                [0.173, -0.09],
                [-0.4, -0.09],
                { arc: { center: [-0.4, 0], radius: 0.09, from: -90, to: -270 } },
            ],
            tiltDegrees: WRENCH_TILT_DEGREES,
            fill: [95, 120, 160],
            stroke: { color: WRENCH_OUTLINE_COLOR, width: OUTLINE_WIDTH_M },
        },
    ],
};

/**
 * Parte un arco en puntos, de `from` a `to` inclusive.
 * @param {{center: number[], radius: number, from: number, to: number}} arc centro en unidades del ícono, ángulos en grados
 * @returns {number[][]} puntos `[x, y]`
 */
function arcPoints({ center, radius, from, to }) {
    const points = [];
    for (let segment = 0; segment <= ARC_SEGMENTS; segment++) {
        const angle = (from + ((to - from) * segment) / ARC_SEGMENTS) * RADIANS_PER_DEGREE;
        points.push([center[0] + Math.cos(angle) * radius, center[1] + Math.sin(angle) * radius]);
    }
    return points;
}

/**
 * Lista plana `[x0, y0, x1, y1, …]` en px de un contorno de `CRATE_STAMP_ICONS`, con los arcos ya partidos y el giro aplicado.
 * @param {Array} path puntos y arcos de la pieza
 * @param {number} tiltDegrees giro alrededor del origen, en grados
 * @param {number} scale px por unidad normalizada
 * @returns {number[]}
 */
function pathToPixels(path, tiltDegrees, scale) {
    const tilt = tiltDegrees * RADIANS_PER_DEGREE;
    const cosine = Math.cos(tilt);
    const sine = Math.sin(tilt);
    const rotated = { x: 0, y: 0 };
    const pixels = [];
    for (const segment of path) {
        const points = Array.isArray(segment) ? [segment] : arcPoints(segment.arc);
        for (const [x, y] of points) {
            rotateLocalToWorld(x, y, cosine, sine, 0, 0, rotated);
            pixels.push(rotated.x * scale, rotated.y * scale);
        }
    }
    return pixels;
}

/**
 * Dibuja una pieza de un ícono: su forma, el relleno y el trazo, en ese orden.
 * @param {PIXI.Graphics} graphics
 * @param {object} part pieza de `CRATE_STAMP_ICONS`
 * @param {number} pixelsPerMeter px por metro de la geometría
 */
function drawPart(graphics, part, pixelsPerMeter) {
    const scale = ICON_SIDE_M * pixelsPerMeter;
    if (part.circle) {
        const { center, radius } = part.circle;
        graphics.circle(center[0] * scale, center[1] * scale, radius * scale);
    } else {
        graphics.poly(pathToPixels(part.path, part.tiltDegrees ?? 0, scale), !part.open);
    }
    if (part.fill) graphics.fill({ color: tintOf(...part.fill) });
    if (part.stroke) graphics.stroke({ width: part.stroke.width * pixelsPerMeter, color: tintOf(...part.stroke.color) });
}

/**
 * Dibuja la marca de embalaje (placa e ícono) centrada en el origen del gráfico, sin transparencia. Se pinta una vez.
 * @param {PIXI.Graphics} graphics gráfico ya vaciado
 * @param {object} stamp
 * @param {object[]} stamp.icon piezas de una entrada de `CRATE_STAMP_ICONS`
 * @param {number} stamp.pixelsPerMeter px por metro de la geometría
 */
export function drawCrateStamp(graphics, { icon, pixelsPerMeter }) {
    const side = CRATE_STAMP.plateSide * pixelsPerMeter;
    graphics
        .roundRect(-side / 2, -side / 2, side, side, CRATE_STAMP.plateCorner * pixelsPerMeter)
        .fill({ color: tintOf(...CRATE_STAMP.plateFill) })
        .stroke({ width: CRATE_STAMP.plateEdgeWidth * pixelsPerMeter, color: tintOf(...CRATE_STAMP.plateEdge) });
    for (const part of icon) drawPart(graphics, part, pixelsPerMeter);
}
