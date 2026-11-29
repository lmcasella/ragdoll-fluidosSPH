import { DIFFICULTY } from "../ai/bot.js";
import { MENU } from "../ui/menu.js";
import { ROW_KIND, stepOption } from "../core/optionRows.js";

/** Id de la opción "sin bot" de la fila de bot: el jugador sigue con su dispositivo. */
export const NO_BOT = "none";

/** Título de la sección de trucos del menú de debug. */
const CHEATS_SECTION = "Trucos";

const DIFFICULTY_LABELS = Object.fromEntries(MENU.rows.find((row) => row.id === "difficulty").values.map((value) => [value.id, value.label]));

/**
 * Opciones de la fila de bot, en el orden del selector: "sin bot" y una por dificultad de `DIFFICULTY` (`src/ai/bot.js`),
 * con el nombre que les da el menú principal. `icon` (el maniquí en el muñeco, que no se mueve) o `muted` dicen cómo se
 * dibuja la opción en el panel; los puntos de dificultad los calcula el panel.
 */
const BOT_OPTIONS = [
    { id: NO_BOT, label: "—", muted: true },
    ...Object.entries(DIFFICULTY).map(([id, preset]) => ({ id, label: DIFFICULTY_LABELS[id], icon: preset.idle ? "dummy" : undefined })),
];

/**
 * Trucos del menú de debug (`docs/design/18-interfaz.md` §3.12), en el orden en que se dibujan. `effect` dice qué sistema
 * lo lee (`godMode`, `infiniteLiquid`, `bot`), `player` el índice del jugador si es por jugador, `kind` si es interruptor
 * o selector (con sus `options`) y `default` el valor inicial. Están siempre disponibles, en cualquier modo y mapa.
 */
export const CHEAT_ROWS = [
    { section: CHEATS_SECTION, effect: "godMode", player: 0, icon: "bolt", label: "Modo dios", kind: ROW_KIND.SWITCH, default: false },
    { section: CHEATS_SECTION, effect: "godMode", player: 1, icon: "bolt", label: "Modo dios", kind: ROW_KIND.SWITCH, default: false },
    { section: CHEATS_SECTION, effect: "infiniteLiquid", icon: "tank", label: "Líquido infinito", kind: ROW_KIND.SWITCH, default: false },
    { section: CHEATS_SECTION, effect: "bot", player: 0, icon: "bot", label: "Bot", kind: ROW_KIND.SELECT, options: BOT_OPTIONS, default: NO_BOT },
    { section: CHEATS_SECTION, effect: "bot", player: 1, icon: "bot", label: "Bot", kind: ROW_KIND.SELECT, options: BOT_OPTIONS, default: NO_BOT },
];

/** Clave del valor de un truco: su efecto y su jugador, o `"all"` si es global. */
const cheatKey = (effect, player) => `${effect}:${player ?? "all"}`;

/**
 * Estado de los trucos. Módulo hoja: solo guarda los valores de `CHEAT_ROWS` y los responde; los sistemas afectados (daño,
 * tanques, control del bot) lo consultan desde `index.js` y el menú de debug lo cambia con `step`.
 */
export class Cheats {
    /** Todos los trucos arrancan en su valor `default` de `CHEAT_ROWS`. */
    constructor() {
        this.values = new Map(CHEAT_ROWS.map((row) => [cheatKey(row.effect, row.player), row.default]));
    }

    /** Filas de los trucos (`CHEAT_ROWS`), para el menú de debug. */
    get rows() {
        return CHEAT_ROWS;
    }

    /** Valor actual de una fila de `CHEAT_ROWS`: un booleano o el id de la opción elegida. */
    valueOf(row) {
        return this.values.get(cheatKey(row.effect, row.player));
    }

    /** Cambia el valor de una fila de `CHEAT_ROWS` un lugar hacia `direction` (+1 o -1): el interruptor alterna y el selector se queda en sus extremos. */
    step(row, direction) {
        const key = cheatKey(row.effect, row.player);
        const current = this.values.get(key);
        this.values.set(key, row.kind === ROW_KIND.SWITCH ? !current : stepOption(row.options, current, direction, false));
    }

    /** Verdadero si el jugador `player` (índice) no recibe daño ni muere por ninguna causa. */
    godMode(player) {
        return this.values.get(cheatKey("godMode", player));
    }

    /** Verdadero si los tanques de los dos jugadores no se vacían. */
    get infiniteLiquid() {
        return this.values.get(cheatKey("infiniteLiquid"));
    }

    /** Dificultad del bot que maneja a `player` (id de `DIFFICULTY`), o `null` si ese jugador sigue con su dispositivo. */
    botDifficulty(player) {
        const value = this.values.get(cheatKey("bot", player));
        return value === NO_BOT ? null : value;
    }
}
