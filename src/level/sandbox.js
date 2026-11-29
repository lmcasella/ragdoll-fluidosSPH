import { FLUID } from "../combat/weapons.js";
import { LEVEL } from "./level.js";

/**
 * Mapa Sandbox (`docs/design/05-escenario.md` §5.6): una muestra de todos los componentes de nivel para probar a mano, sin
 * orden ni simetría. Tiene la misma forma de datos que `LEVEL` y lo arma `buildLevel`, así que agregar una pieza es agregar
 * una fila. Comparte los límites de `LEVEL` (el campo de agua, la cámara y la limpieza de partículas los usan).
 * - `solids`: igual que en `LEVEL`; `material` es una clave de `SURFACES` (`src/level/surfaces.js`) y `breakable` los segundos
 *   de cuenta de una plataforma rompible. Los pisos elevados dejan huecos de lecho (y = 0) donde viven los charcos.
 * - `puddles`: rectángulos de líquido que se crean al empezar cada ronda, con `material` una clave de `FLUID`, `x` el
 *   centro y `bottom` la base (m), y `width` y `height` el tamaño (m); cada hueco lleva uno solo, separado de los demás por
 *   un piso elevado, para que arranquen en reposo.
 * - `flood`: la inundación de `LEVEL` con `start` infinito, así que nunca llueve ni hay aviso;
 * - `crates`, `pickups`, `spawns` y `knocksOut`: como en `LEVEL`; con `knocksOut` el robot a 0 de vida queda en nocaut
 *   y se levanta solo o con un ítem de reparación, como en Infinito, y no hay fin de ronda.
 * Sin rampas: el terreno de densidad solo tiene rectángulos y todavía no existe ese componente.
 */
export const SANDBOX = {
    bounds: LEVEL.bounds,
    solids: [
        { x: 28, y: -0.5, w: 56, h: 1, kind: "floor" },
        { x: 4.5, y: 1, w: 9, h: 2, kind: "floor", material: "steel" },
        { x: 14, y: 1, w: 2, h: 2, kind: "floor" },
        { x: 20, y: 1, w: 2, h: 2, kind: "floor" },
        { x: 29, y: 1, w: 8, h: 2, kind: "floor", material: "steel" },
        { x: 41, y: 1, w: 8, h: 2, kind: "floor" },
        { x: 52.5, y: 1, w: 7, h: 2, kind: "floor", material: "glass" },
        { x: -0.5, y: 16, w: 1, h: 32, kind: "wall" },
        { x: 56.5, y: 16, w: 1, h: 32, kind: "wall" },
        { x: 41, y: 3.5, w: 1, h: 3, kind: "wall" },
        { x: 6, y: 5.2, w: 5, h: 0.4, kind: "platform", oneWay: true },
        { x: 11, y: 8.4, w: 5, h: 0.4, kind: "platform", oneWay: true, material: "glass" },
        { x: 17, y: 5.2, w: 4, h: 0.4, kind: "platform", oneWay: true, material: "concrete" },
        { x: 23, y: 5.2, w: 3, h: 0.4, kind: "platform", oneWay: true, breakable: 2 },
        { x: 29, y: 8.4, w: 6, h: 0.4, kind: "platform", oneWay: true },
        { x: 35, y: 5.2, w: 4, h: 0.4, kind: "platform", oneWay: true },
        { x: 44, y: 8, w: 5, h: 0.4, kind: "platform", oneWay: true },
        { x: 51.5, y: 5.2, w: 4, h: 0.4, kind: "platform", oneWay: true, material: "glass" },
        { x: 28, y: 11.8, w: 8, h: 0.4, kind: "platform", oneWay: true, material: "concrete" },
        { x: 14, y: 11.6, w: 2, h: 0.4, kind: "platform", oneWay: true, breakable: 2 },
    ],
    puddles: [
        { material: "LAVA", x: 11, bottom: 0.1, width: 3.6, height: 1 },
        { material: "HONEY", x: 17, bottom: 0.1, width: 3.6, height: 1 },
        { material: "WATER", x: 23, bottom: 0.1, width: 3.6, height: 1 },
        { material: "ACID", x: 35, bottom: 0.1, width: 3.6, height: 1 },
        { material: "STONE", x: 47, bottom: 0.1, width: 3.6, height: 1 },
    ],
    flood: { ...LEVEL.flood, start: Infinity },
    spawns: [{ x: 2, flipX: false }, { x: 54.5, flipX: true }],
    crates: true,
    knocksOut: true,
    pickups: [
        { x: 6, y: 6, weapon: FLUID.HONEY },
        { x: 11, y: 9.2, weapon: FLUID.LAVA },
        { x: 17, y: 6, weapon: FLUID.WATER },
        { x: 29, y: 9.2, weapon: FLUID.ACID },
        { x: 44, y: 8.8, kind: "repair" },
    ],
};
