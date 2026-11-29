import { ROW_KIND } from "../core/optionRows.js";
import { KEYBOARD_DEVICE } from "../input/Input.js";
import { BOT_PIPS } from "./screens.js";
import { mountIcons, icon, padGlyph, keyGlyph, hint, make, html, text, flag } from "./uikit.js";

/** Cantidad de puntos de dificultad que dibuja una opción con `pips` (los llenos y los vacíos). */
const PIPS_TOTAL = 3;

/** Pares glifo + ícono de la barra de ayuda del panel: `pad` y `keyboard` son los glifos por dispositivo (`"+"` es un signo más entre glifos). */
const HINTS = [
    { pad: ["dpad"], keyboard: ["↑", "↓"], icon: "updown" },
    { pad: ["L"], keyboard: ["←", "→"], icon: "swap" },
    { pad: ["L", "+", "R"], keyboard: ["F3"], icon: "cancel" },
];

/** Dispositivo de los glifos de gamepad de la barra de ayuda (el otro es `KEYBOARD_DEVICE`). */
const PAD_DEVICE = "pad";

/** HTML del glifo de gamepad `name`; `"+"` es el signo entre dos glifos. */
const padGlyphHtml = (name) => (name === "+" ? '<span class="plus">+</span>' : padGlyph(name));

/** HTML de la barra de ayuda del panel para el dispositivo `device`. */
const hintsHtml = (device) =>
    HINTS.map((pair) =>
        device === KEYBOARD_DEVICE ? hint(pair.keyboard.map(keyGlyph), pair.icon) : hint(pair.pad.map(padGlyphHtml), pair.icon),
    ).join("");

/** HTML del valor de una opción de selector: sus puntos de dificultad (`BOT_PIPS`, como el menú), su ícono o su texto. */
function optionHtml(option) {
    const filledPips = BOT_PIPS[option.id];
    if (filledPips) {
        const pips = Array.from({ length: PIPS_TOTAL }, (_, index) => icon("pip", index < filledPips ? "on" : "empty"));
        return `<span class="pips3">${pips.join("")}</span>`;
    }
    if (option.icon) return icon(option.icon);
    return option.label ?? option.id;
}

/**
 * Panel de debug en HTML y CSS (`docs/design/18-interfaz.md` §3.12, estilos en `src/ui/debugPanel.css`): una fila por
 * entrada de la tabla que recibe (trucos y vista, agrupadas por sección) y, debajo, las estadísticas. Módulo de vista (Vista
 * de PIXI, en HTML): crea todo una sola vez y en cada frame solo escribe lo que cambió, con los datos planos de `Debug.panelView`.
 * Va dentro de una capa `.ui`, con las variables de color y fuente del HUD.
 */
export class DebugPanel {
    /**
     * @param {Document} doc documento donde crear los elementos (inyectado para poder probarlo sin navegador)
     * @param {HTMLElement} container elemento sobre el que se monta la capa
     * @param {object[]} rows filas del menú (`Debug.rows` de `src/core/debug.js`), en el orden en que se dibujan
     */
    constructor(doc, container, rows) {
        this.rows = rows;
        mountIcons(doc, container);
        this.root = make(doc, "div", "ui debug-menu off", container);
        const stage = make(doc, "div", "stage", this.root);
        const panel = make(doc, "div", "dbg", stage);
        const head = make(doc, "div", "head", panel);
        make(doc, "span", "", head).innerHTML = icon("bug");
        make(doc, "span", "", head, "Debug");
        this.rowViews = this.buildRows(doc, panel);
        this.stats = make(doc, "pre", "stats off", panel);
        const hintGroups = make(doc, "div", "dhints", panel);
        this.pad = make(doc, "div", "dhint-group", hintGroups);
        this.keyboard = make(doc, "div", "dhint-group", hintGroups);
        html(this.pad, hintsHtml(PAD_DEVICE));
        html(this.keyboard, hintsHtml(KEYBOARD_DEVICE));
    }

    /** Crea el título de cada sección y la fila de cada entrada de la tabla; devuelve los elementos que cambian por frame. */
    buildRows(doc, panel) {
        let section = null;
        let container = null;
        return this.rows.map((row) => {
            if (row.section !== section) {
                section = row.section;
                make(doc, "div", "sec", panel, section);
                container = make(doc, "div", "rows", panel);
            }
            const element = make(doc, "div", "drow", container);
            make(doc, "span", "", element).innerHTML = icon(row.icon);
            make(doc, "span", "lbl", element, row.label);
            if (row.player !== undefined) make(doc, "span", `badge s28 p${row.player + 1}`, element, `J${row.player + 1}`);
            if (row.kind === ROW_KIND.SWITCH) return { element, control: make(doc, "span", "switch", element) };
            const selector = make(doc, "span", "dsel", element);
            const left = make(doc, "span", "arrow l", selector);
            const value = make(doc, "span", "v", selector);
            const right = make(doc, "span", "arrow r", selector);
            return { element, left, value, right };
        });
    }

    /**
     * Muestra el panel con los datos de `Debug.panelView`, o lo oculta con `null`.
     * @param {object|null} view `{ cursor, values, statsLines }`, o `null` con el menú cerrado
     * @param {string} device `"keyboard"` o `"pad"`: decide qué glifos lleva la barra de ayuda
     */
    update(view, device) {
        flag(this.root, "off", view === null);
        if (view === null) return;
        flag(this.pad, "off", device === KEYBOARD_DEVICE);
        flag(this.keyboard, "off", device !== KEYBOARD_DEVICE);
        this.rows.forEach((row, index) => {
            const rowView = this.rowViews[index];
            flag(rowView.element, "focus", index === view.cursor);
            if (row.kind === ROW_KIND.SWITCH) flag(rowView.control, "on", view.values[index]);
            else this.updateSelector(row, rowView, view.values[index]);
        });
        flag(this.stats, "off", view.statsLines === null);
        if (view.statsLines !== null) text(this.stats, view.statsLines.join("\n"));
    }

    /** Escribe el valor de un selector y atenúa la flecha de un extremo donde no puede seguir (en las filas que no dan la vuelta). */
    updateSelector(row, rowView, valueId) {
        const index = row.options.findIndex((option) => option.id === valueId);
        const option = row.options[index];
        html(rowView.value, optionHtml(option));
        flag(rowView.value, "muted", option.muted === true);
        flag(rowView.left, "dim", !row.wrap && index === 0);
        flag(rowView.right, "dim", !row.wrap && index === row.options.length - 1);
    }
}
