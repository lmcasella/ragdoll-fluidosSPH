import { ROW_KIND } from "../core/optionRows.js";
import { KEYBOARD_DEVICE } from "../input/Input.js";
import { SETTINGS_TABS, VOLUME } from "../settings/settings.js";
import { icon, padGlyph, keyGlyph, hintsHtml, make, html, text, style, flag, restart, pct } from "./uikit.js";

/** Pares glifo + ícono de la barra de ayuda de Ajustes; el de las pestañas lleva el ícono de la otra pestaña (`otherTabIcon`). */
const hintPairs = (otherTabIcon) => [
    { pad: ["dpad"], kb: ["↑", "↓"], icon: "updown" },
    { pad: ["L"], kb: ["←", "→"], icon: "swap" },
    { pad: ["LB", "RB"], kb: ["Q", "E"], icon: otherTabIcon },
    { pad: ["B"], kb: ["Esc"], icon: "back" },
];

/** Glifos de las pestañas anterior y siguiente: LB y RB en el gamepad, Q y E en el teclado. */
const TAB_GLYPHS = { pad: ["LB", "RB"], kb: ["Q", "E"] };

/**
 * Pantalla de Ajustes en HTML y CSS (docs/design/18-interfaz.md §3.11, estilos en `src/ui/screens.css`). Módulo de vista (Vista
 * de PIXI, en HTML): arma una sola vez las pestañas y las filas de `SETTINGS_TABS` y en cada frame solo escribe lo que cambió,
 * con los datos planos de `SettingsScreen.view`. No decide nada ni lee dispositivos.
 */
export class SettingsView {
    /**
     * @param {Document} doc documento donde crear los elementos (inyectado para poder probarlo sin navegador)
     * @param {HTMLElement} parent escenario de la capa de pantallas
     * @param {object[]} [tabs] tabla de pestañas
     */
    constructor(doc, parent, tabs = SETTINGS_TABS) {
        this.tabs = tabs;
        this.el = make(doc, "div", "scr settings off", parent);
        make(doc, "div", "veil-side", this.el);
        const tabBar = make(doc, "div", "tabs", this.el);
        this.previousGlyph = make(doc, "span", "tabglyph", tabBar);
        this.tabButtons = tabs.map((tab) => {
            const button = make(doc, "span", "seg", tabBar);
            button.innerHTML = icon(tab.icon) + tab.label;
            return button;
        });
        this.nextGlyph = make(doc, "span", "tabglyph", tabBar);
        const body = make(doc, "div", "sbody", this.el);
        this.panels = tabs.map((tab) => make(doc, "div", "spanel off", body));
        this.rows = tabs.map((tab, index) => tab.rows.map((row) => this.buildRow(doc, this.panels[index], row)));
        this.description = make(doc, "div", "desc", body);
        this.hints = make(doc, "div", "hintbar", this.el);
        this.tab = -1;
    }

    /** Crea la fila de `row` en `panel` y devuelve los elementos que cambian por frame. */
    buildRow(doc, panel, row) {
        const tall = row.kind === ROW_KIND.SLIDER || row.pills === true;
        const element = make(doc, "div", `mrow srow${tall ? " tall" : ""}`, panel);
        const rowIcon = make(doc, "span", "ricon", element);
        make(doc, "span", "lbl", element, row.label);
        const built = { element, rowIcon };
        if (row.kind === ROW_KIND.SLIDER) Object.assign(built, this.buildSlider(doc, element));
        else if (row.kind === ROW_KIND.SWITCH) built.control = make(doc, "span", "switch", element);
        else if (row.pills) built.pills = this.buildPills(doc, element, row.options);
        else Object.assign(built, this.buildSelect(doc, element, row));
        if (row.dividerAfter) make(doc, "div", "sdiv", panel);
        return built;
    }

    /** Crea el deslizador de una fila: flechas, pista con relleno y perilla, y el porcentaje. */
    buildSlider(doc, element) {
        const slider = make(doc, "span", "slider", element);
        const left = make(doc, "span", "arrow l", slider);
        const track = make(doc, "span", "track", slider);
        const fill = make(doc, "span", "fill", track);
        make(doc, "span", "ticks", track);
        const knob = make(doc, "span", "knob", track);
        const right = make(doc, "span", "arrow r", slider);
        const value = make(doc, "span", "pct", slider);
        const number = make(doc, "span", "", value);
        make(doc, "small", "", value, "%");
        return { left, right, fill, knob, value, number };
    }

    /** Crea una píldora por opción (los presets de Calidad); la derivada (Personalizada) va marcada aparte. */
    buildPills(doc, element, options) {
        const presets = make(doc, "span", "presets", element);
        return options.map((option) => ({ option, element: make(doc, "span", `pill${option.derived ? " custom" : ""}`, presets, option.label) }));
    }

    /** Crea el selector de una fila (flechas y valor) y, si la fila tiene `warning`, su aviso oculto. */
    buildSelect(doc, element, row) {
        const warning = row.warning ? make(doc, "span", "warn off", element) : null;
        if (warning) warning.innerHTML = icon("warn") + row.warning.text;
        const selector = make(doc, "span", "valsel", element);
        const left = make(doc, "span", "arrow l", selector);
        const value = make(doc, "span", "v", selector);
        const right = make(doc, "span", "arrow r", selector);
        return { warning, left, value, right };
    }

    /**
     * Actualiza la pantalla con el estado de este frame.
     * @param {object} view `SettingsScreen.view`
     * @param {string} device "pad" o "keyboard": decide los glifos de las pestañas y de la barra de ayuda
     */
    update(view, device) {
        const keyboard = device === KEYBOARD_DEVICE;
        const glyphs = keyboard ? TAB_GLYPHS.kb.map(keyGlyph) : TAB_GLYPHS.pad.map(padGlyph);
        html(this.previousGlyph, glyphs[0]);
        html(this.nextGlyph, glyphs[1]);
        view.tabs.forEach((tab, index) => flag(this.tabButtons[index], "on", tab.selected));
        this.showTab(view.tabs.findIndex((tab) => tab.selected));
        const tabRows = this.tabs[this.tab].rows;
        view.rows.forEach((rowView, index) => this.updateRow(tabRows[index], this.rows[this.tab][index], rowView));
        text(this.description, view.description);
        const other = this.tabs.find((tab) => tab.id !== view.tab);
        html(this.hints, hintsHtml(hintPairs(other.icon), device));
    }

    /** Muestra el panel de la pestaña `index`; al cambiar de pestaña (no al abrir), el contenido entra con una animación corta. */
    showTab(index) {
        if (index === this.tab) return;
        const firstShow = this.tab === -1;
        this.tab = index;
        this.panels.forEach((panel, panelIndex) => flag(panel, "off", panelIndex !== index));
        if (!firstShow) restart(this.panels[index], "enter");
    }

    /** Escribe el foco y el valor de una fila según su tipo. */
    updateRow(row, built, rowView) {
        flag(built.element, "focus", rowView.selected);
        if (row.kind === ROW_KIND.SLIDER) this.updateSlider(row, built, rowView);
        else {
            html(built.rowIcon, icon(row.icon));
            if (row.kind === ROW_KIND.SWITCH) flag(built.control, "on", rowView.value);
            else if (row.pills) built.pills.forEach((pill) => flag(pill.element, "cur", pill.option.id === rowView.value));
            else this.updateSelect(row, built, rowView);
        }
    }

    /** Escribe el deslizador: ícono (mudo en 0), relleno, número y flechas en sus topes. */
    updateSlider(row, built, rowView) {
        const { value } = rowView;
        html(built.rowIcon, icon(value === VOLUME.min ? row.mutedIcon : row.icon));
        const fraction = pct(value / VOLUME.max);
        style(built.fill, "width", fraction);
        style(built.knob, "left", fraction);
        text(built.number, String(value));
        flag(built.value, "zero", value === VOLUME.min);
        flag(built.left, "dim", !rowView.canDecrease);
        flag(built.right, "dim", !rowView.canIncrease);
    }

    /** Escribe el selector: valor, aviso (si la fila lo tiene) y flechas en sus topes. */
    updateSelect(row, built, rowView) {
        text(built.value, row.options.find((option) => option.id === rowView.value).label);
        if (built.warning) flag(built.warning, "off", !rowView.warning);
        flag(built.left, "dim", !rowView.canDecrease);
        flag(built.right, "dim", !rowView.canIncrease);
    }
}
