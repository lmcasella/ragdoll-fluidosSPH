import { ROW_KIND, stepOption } from "./optionRows.js";

/**
 * Monitor de física y menú de debug con los trucos (#29, docs/design/14-agua.md §14.12 y §14.17). Módulo hoja: no importa ningún sistema del juego;
 * `index.js` le pasa datos planos una vez por frame. Solo lleva el estado y los textos del panel: las capas del mundo las
 * dibuja `src/render/debugView.js` y el panel es HTML (`src/ui/debugPanel.js`).
 *
 * - `alpha`: peso de la muestra nueva en el promedio móvil exponencial de todo número del panel;
 * - `maxArrows`: tope de flechas de velocidad de partículas por frame;
 * - `arrowTime`: segundos de movimiento que representa la flecha de una velocidad (m/s → m);
 * - `forceScale`: largo (m) de la flecha de una fuerza igual al peso de su pieza;
 * - `maxColumns`: tope de columnas del campo que se dibujan;
 * - `materials`: nombre que muestra el panel para cada clave de `FLUID`.
 */
export const DEBUG = {
    alpha: 0.1,
    maxArrows: 300,
    arrowTime: 0.1,
    forceScale: 0.5,
    maxColumns: 200,
    materials: { ACID: "ácido", LAVA: "lava", HONEY: "miel", WATER: "agua", STONE: "piedra", STEAM: "vapor" },
};

/**
 * Modos de dibujo de los fluidos, en el orden en que los recorre la fila "Fluidos" del menú: `"metaball"` (como el juego), `"puntos"` (un círculo
 * por partícula) y `"ambos"`.
 */
export const FLUID_MODES = ["metaball", "puntos", "ambos"];

/** Título de la sección de vista del menú de debug. */
const VIEW_SECTION = "Vista";

/**
 * Filas de la sección de vista del menú de debug, en orden: `id` (clave del estado), `label`, `icon` y `kind` (interruptor o
 * selector con sus `options`; "Fluidos" da la vuelta en los extremos, `wrap`). Desde la tercera son capas: las cuatro de
 * vectores y la del terreno de densidad (`docs/design/05-escenario.md` §5.5).
 */
export const DEBUG_ROWS = [
    { section: VIEW_SECTION, id: "stats", label: "Estadísticas", icon: "chart", kind: ROW_KIND.SWITCH },
    {
        section: VIEW_SECTION,
        id: "fluidos",
        label: "Fluidos",
        icon: "eye",
        kind: ROW_KIND.SELECT,
        options: FLUID_MODES.map((mode) => ({ id: mode, label: mode })),
        wrap: true,
    },
    { section: VIEW_SECTION, id: "velocidades", label: "Velocidades", icon: "vec", kind: ROW_KIND.SWITCH },
    { section: VIEW_SECTION, id: "fuerzas", label: "Fuerzas", icon: "vec", kind: ROW_KIND.SWITCH },
    { section: VIEW_SECTION, id: "columnas", label: "Columnas", icon: "chart", kind: ROW_KIND.SWITCH },
    { section: VIEW_SECTION, id: "bots", label: "Bots", icon: "bot", kind: ROW_KIND.SWITCH },
    { section: VIEW_SECTION, id: "terreno", label: "Terreno", icon: "plate", kind: ROW_KIND.SWITCH },
];

/**
 * Error relativo `|medido − referencia| / |referencia|`. Es la fórmula de la deriva de volumen del test W1 (`tests/slow/shallow-water.test.js`) y
 * la del panel.
 */
export function relativeError(measured, reference) {
    return Math.abs(measured - reference) / Math.abs(reference);
}

const fixed = (value, digits) => (Number.isFinite(value) ? value.toFixed(digits) : "-");
const point = (position) => (position ? `${fixed(position.x, 1)}, ${fixed(position.y, 1)}` : "-");

/**
 * Estado del monitor: el menú de debug (`open`, fila `cursor`) y sus opciones: `stats` (panel de estadísticas, que se
 * dibuja solo con el menú abierto), `fluidMode` y `layers` (vectores y terreno en metros con la cámara, siempre que estén en sí).
 * `cheats` es el estado de los trucos (algo con `rows`, `valueOf` y `step`, como `Cheats` de `src/cheats/cheats.js`), que el menú cambia y el juego
 * consulta; lo inyecta la raíz de composición. `rows` son las filas del menú en el orden en que se recorren: los trucos y después la vista.
 * Mide con `mark` solo con `stats` en sí; con todo apagado cada método sale en la primera línea.
 */
export class Debug {
    constructor({ alpha = DEBUG.alpha, now = () => performance.now(), cheats = null } = {}) {
        this.alpha = alpha;
        this.now = now;
        this.cheats = cheats;
        this.rows = [...(cheats?.rows ?? []), ...DEBUG_ROWS];
        this.open = false;
        this.cursor = 0;
        this.stats = false;
        this.fluidMode = FLUID_MODES[0];
        this.layers = { velocidades: false, fuerzas: false, columnas: false, bots: false, terreno: false };
        this.laps = {};
        this.stepLaps = {};
        this.last = 0;
        this.avg = { fps: 0, contacts: 0, cflSubsteps: 0, drift: 0, ms: {}, particles: {}, terrain: {} };
        this.volume0 = null;
        this.bots = [];
    }

    /** Verdadero si las estadísticas o alguna capa están en sí: `index.js` arma los datos solo entonces. */
    get active() {
        return this.stats || this.anyLayer;
    }

    /** Verdadero si alguna capa (de vectores o del terreno) está en sí. */
    get anyLayer() {
        const layers = this.layers;
        return layers.velocidades || layers.fuerzas || layers.columnas || layers.bots || layers.terreno;
    }

    /** Falso en el modo `"puntos"`: `index.js` no dibuja entonces los fluidos como metaball. */
    get metaballOn() {
        return this.fluidMode !== "puntos";
    }

    /** Abre o cierra el menú (el flanco del botón de debug). */
    toggleOpen() {
        this.open = !this.open;
    }

    /** Valor de una fila de `rows`: un booleano (interruptor) o el id de la opción elegida (selector). */
    valueOf(row) {
        if (this.isCheatRow(row)) return this.cheats.valueOf(row);
        if (row.id === "fluidos") return this.fluidMode;
        return row.id === "stats" ? this.stats : this.layers[row.id];
    }

    /** Verdadero si `row` es una fila de los trucos inyectados. */
    isCheatRow(row) {
        return this.cheats !== null && this.cheats.rows.includes(row);
    }

    /** Cambia el valor de una fila de la vista un lugar hacia `direction` (+1 o -1). */
    stepViewRow(row, direction) {
        if (row.id === "fluidos") this.fluidMode = stepOption(row.options, this.fluidMode, direction, row.wrap);
        else if (row.id === "stats") this.stats = !this.stats;
        else this.layers[row.id] = !this.layers[row.id];
    }

    /**
     * Aplica las intenciones de `Input.menu` con el menú abierto: `y` mueve la fila (cíclico), `x` cambia su valor (los
     * interruptores alternan y los selectores recorren sus opciones en esa dirección), `confirm` lo cambia hacia adelante
     * dando la vuelta en los selectores y `back` cierra.
     */
    update({ x = 0, y = 0, confirm = false, back = false }) {
        if (!this.open) return;
        if (back) this.open = false;
        const rows = this.rows.length;
        if (y) this.cursor = (this.cursor + y + rows) % rows;
        const step = x || (confirm ? 1 : 0);
        if (!step) return;
        const row = this.rows[this.cursor];
        if (this.isCheatRow(row)) this.cheats.step(row, step, !x && confirm);
        else this.stepViewRow(row, step);
    }

    /** Empieza a medir un frame: `laps` queda en cero y `stepLaps` vacío. */
    begin() {
        if (!this.stats) return;
        for (const key in this.laps) this.laps[key] = 0;
        for (const key in this.stepLaps) this.stepLaps[key].length = 0;
        this.last = this.now();
    }

    /** Suma a `laps[name]` (ms) el tiempo desde la marca anterior y lo devuelve. */
    mark(name) {
        if (!this.stats) return 0;
        const t = this.now();
        const elapsed = t - this.last;
        this.laps[name] = (this.laps[name] ?? 0) + elapsed;
        this.last = t;
        return elapsed;
    }

    /** Como `mark`, y además guarda ese tiempo como una muestra más de `stepLaps[name]`: una por cada vez que se marca en el frame. */
    markEach(name) {
        if (!this.stats) return;
        const elapsed = this.mark(name);
        (this.stepLaps[name] ??= []).push(elapsed);
    }

    /** Vuelve a tomar el volumen de referencia de la deriva en la próxima muestra (ronda nueva, mapa nuevo). */
    resetVolume() {
        this.volume0 = null;
    }

    /** Promedio móvil exponencial de `value` en `store[key]`. */
    smooth(store, key, value) {
        store[key] = key in store ? (1 - this.alpha) * store[key] + this.alpha * value : value;
    }

    /**
     * Toma los datos del frame: `{ fps, ms: { [subsistema]: ms }, particles: { [material]: n }, contacts, cflSubsteps,
     * volume: { total }, bots: [{ k, from, goal, target, action }], terrain?: { grids, polygons, vertices, rebuilds,
     * rebuildMs } }`. `volume.total` (m²) se compara con el de la primera muestra (`relativeError`); `goal`, `target` y
     * `from` son puntos `{ x, y }` en m o `null`; `terrain` son los conteos del terreno de densidad y lo que costó
     * rehacerlo en el frame (`rebuildMs`, en ms).
     */
    frame(data) {
        if (!this.active) return;
        this.bots = data.bots;
        if (!this.stats) return;
        const avg = this.avg;
        this.smooth(avg, "fps", data.fps);
        this.smooth(avg, "contacts", data.contacts);
        this.smooth(avg, "cflSubsteps", data.cflSubsteps);
        for (const key in data.ms) this.smooth(avg.ms, key, data.ms[key]);
        for (const key in data.particles) this.smooth(avg.particles, key, data.particles[key]);
        for (const key in data.terrain) this.smooth(avg.terrain, key, data.terrain[key]);
        this.volume0 ??= data.volume.total;
        this.smooth(avg, "drift", relativeError(data.volume.total, this.volume0));
    }

    /** Líneas de texto de las estadísticas con los valores promediados. */
    lines() {
        const avg = this.avg;
        const lines = [`FPS ${fixed(avg.fps, 1)}`];
        for (const key in avg.ms) lines.push(`${key} ${fixed(avg.ms[key], 2)} ms`);
        const counts = [];
        for (const key in avg.particles) counts.push(`${DEBUG.materials[key] ?? key} ${fixed(avg.particles[key], 0)}`);
        lines.push(`partículas: ${counts.join(" · ") || "-"}`);
        lines.push(`contactos partícula-cuerpo ${fixed(avg.contacts, 0)}`);
        lines.push(`subpasos CFL ${fixed(avg.cflSubsteps, 1)}`);
        lines.push(`volumen de agua: deriva ${(avg.drift * 100).toExponential(2)} %`);
        const terrain = avg.terrain;
        if ("grids" in terrain) {
            lines.push(
                `terreno: ${fixed(terrain.grids, 0)} grillas · ${fixed(terrain.polygons, 0)} polígonos · ${fixed(terrain.vertices, 0)} vértices · ` +
                    `${fixed(terrain.rebuilds, 2)} reconstrucciones por frame · ${fixed(terrain.rebuildMs, 3)} ms`,
            );
        }
        for (const bot of this.bots) {
            lines.push(`bot J${bot.k + 1}: meta ${point(bot.goal)} · objetivo ${point(bot.target)} · ${bot.action}${bot.mode ? ` · ${bot.mode}` : ""}`);
        }
        return lines;
    }

    /**
     * Datos planos del panel de debug (`src/ui/debugPanel.js`): `cursor` (índice en `rows`), `values` (el valor de cada
     * fila, en el mismo orden), `statsLines` (las estadísticas si `stats` está en sí, si no `null`) y `open` (si el menú
     * está abierto). `null` solo con el menú cerrado y sin estadísticas.
     * @returns {{ open: boolean, cursor: number, values: Array<boolean|string>, statsLines: string[]|null }|null}
     */
    panelView() {
        if (!this.open && !this.stats) return null;
        return {
            open: this.open,
            cursor: this.cursor,
            values: this.rows.map((row) => this.valueOf(row)),
            statsLines: this.stats ? this.lines() : null,
        };
    }
}
