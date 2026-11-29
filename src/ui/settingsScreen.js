import { clamp } from "../core/math/scalar.js";
import { ROW_KIND } from "../core/optionRows.js";
import { SETTINGS_TABS } from "../settings/settings.js";

/**
 * Estado de la pantalla de Ajustes (docs/design/18-interfaz.md §3.13): la pestaña elegida y la fila enfocada de cada
 * pestaña. Consume las intenciones de `Input.menu` (`x`, `y`, `confirm`, `back`, `tab`) y nunca lee dispositivos; los
 * valores los cambia `Settings`.
 */
export class SettingsScreen {
    /**
     * @param {import("../settings/settings.js").Settings} settings estado que se edita
     * @param {object[]} [tabs] tabla de pestañas
     */
    constructor(settings, tabs = SETTINGS_TABS) {
        this.settings = settings;
        this.tabs = tabs;
        this.open();
    }

    /** Abre la pantalla en la primera pestaña, con el foco en la primera fila de cada una. */
    open() {
        this.tab = 0;
        this.cursors = this.tabs.map(() => 0);
    }

    /** Fila enfocada de la pestaña actual. */
    get row() {
        return this.tabs[this.tab].rows[this.cursors[this.tab]];
    }

    /**
     * Aplica las intenciones de un frame y devuelve qué pasó, con el nombre del sonido de interfaz que le corresponde
     * (`UI_SOUNDS`): "back" al volver, "tab" al cambiar de pestaña, "focus" al mover el foco, "value" al cambiar un valor,
     * "denied" si el valor ya estaba en el extremo, o `null` si no pasó nada. Gana la primera intención de esa lista.
     * @param {{ x: number, y: number, confirm: boolean, back: boolean, tab: number }} intent
     * @returns {string|null}
     */
    update({ x = 0, y = 0, confirm = false, back = false, tab = 0 }) {
        if (back) return "back";
        if (tab) return this.moveTab(tab);
        if (y) return this.moveFocus(y);
        if (x) return this.settings.step(this.row, x) ? "value" : "denied";
        if (confirm && this.row.kind !== ROW_KIND.SLIDER) return this.settings.confirm(this.row) ? "value" : "denied";
        return null;
    }

    /** Pasa a la pestaña vecina hacia `direction` (+1 o -1), sin dar la vuelta; devuelve `"tab"` si cambió o `null`. */
    moveTab(direction) {
        const next = clamp(this.tab + direction, 0, this.tabs.length - 1);
        if (next === this.tab) return null;
        this.tab = next;
        return "tab";
    }

    /** Mueve el foco una fila hacia `direction` (+1 o -1) dentro de la pestaña, sin dar la vuelta; devuelve `"focus"` si cambió o `null`. */
    moveFocus(direction) {
        const rows = this.tabs[this.tab].rows;
        const next = clamp(this.cursors[this.tab] + direction, 0, rows.length - 1);
        if (next === this.cursors[this.tab]) return null;
        this.cursors[this.tab] = next;
        return "focus";
    }

    /**
     * Para dibujar: `{ tabs: [{ id, selected }], tab, rows: [{ id, selected, value, canDecrease, canIncrease, warning }], description }`.
     * `rows` son las de la pestaña actual; `value` es el de `Settings.get` (un número en %, un booleano o el id de la opción),
     * `canDecrease` y `canIncrease` dicen si la flecha tiene lugar adonde ir y `warning` si el aviso de la fila está visible.
     */
    get view() {
        const { rows } = this.tabs[this.tab];
        return {
            tabs: this.tabs.map((tab, index) => ({ id: tab.id, selected: index === this.tab })),
            tab: this.tabs[this.tab].id,
            rows: rows.map((row, index) => this.rowView(row, index === this.cursors[this.tab])),
            description: this.row.description,
        };
    }

    /** Datos de dibujo de una fila (ver `view`). */
    rowView(row, selected) {
        const value = this.settings.get(row.id);
        return {
            id: row.id,
            selected,
            value,
            canDecrease: this.settings.canStep(row, -1),
            canIncrease: this.settings.canStep(row, 1),
            warning: row.warning !== undefined && value === row.warning.option,
        };
    }
}
