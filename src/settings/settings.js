import { ROW_KIND, stepOption } from "../core/optionRows.js";
import { clamp } from "../core/math/scalar.js";

/**
 * Ajustes del jugador (docs/design/18-interfaz.md §3.13) como datos y un estado. `storageKey` es la clave de
 * `localStorage` donde se recuerda la elección; se le sube la versión cuando cambia un valor por defecto que tiene que
 * llegarle a todos.
 */
export const SETTINGS = { storageKey: "ragdoll-fluidos.settings.v1" };

/** Volumen de un bus de audio, en %: rango, paso de cada pulsación y valor por defecto (el 100 % es la mezcla de `AUDIO`). */
export const VOLUME = { min: 0, max: 100, step: 5, default: 100 };

/** Id de la fila de Calidad: su valor no se guarda, sale de la combinación de efectos (`Settings.quality`). */
const QUALITY_ROW_ID = "quality";

/** Id de la calidad que aparece cuando la combinación de efectos no es ninguno de los presets. */
export const CUSTOM_QUALITY = "custom";

/** Opciones de la fila de Calidad, en el orden del selector; las `derived` (Personalizada) solo se muestran: nunca se eligen con las flechas. */
const QUALITY_OPTIONS = [
    { id: "low", label: "Baja" },
    { id: "medium", label: "Media" },
    { id: "high", label: "Alta" },
    { id: CUSTOM_QUALITY, label: "Personalizada", derived: true },
];

const PRESET_OPTIONS = QUALITY_OPTIONS.filter((option) => !option.derived);

/** Opciones de la resolución de efectos; los valores numéricos están en `FILTER_RESOLUTIONS` (`src/render/renderQuality.js`). */
const RESOLUTION_OPTIONS = [
    { id: "full", label: "Completa" },
    { id: "reduced", label: "Reducida" },
];

/**
 * Presets de calidad: el valor de cada efecto (`materials`, `light`, `metal`, `refraction`, `lavaGlow`, `parallax`) y la
 * resolución de efectos (`resolution`, id de `RESOLUTION_OPTIONS`). Alta es lo que el juego dibuja sin tocar nada.
 */
export const QUALITY_PRESETS = {
    low: { materials: false, light: false, metal: false, refraction: false, lavaGlow: false, parallax: false, resolution: "reduced" },
    medium: { materials: true, light: false, metal: true, refraction: false, lavaGlow: true, parallax: true, resolution: "full" },
    high: { materials: true, light: true, metal: true, refraction: true, lavaGlow: true, parallax: true, resolution: "full" },
};

/**
 * Pestañas y filas de la pantalla de Ajustes, en el orden en que se dibujan. Cada fila tiene `id`, `icon`, `label`,
 * `description` (el texto que se ve con la fila enfocada) y `kind` (`ROW_KIND`). Un deslizador puede tener `mutedIcon`
 * (el ícono con el valor en 0) y `previewSound` (el efecto de `SOUNDS` que suena en cada paso); un selector, sus
 * `options` (y `pills: true` para dibujarlas como píldoras, con la fila alta); `warning` es el aviso que se ve cuando el selector está en la opción `option`; `dividerAfter` dibuja una
 * raya debajo de la fila.
 */
export const SETTINGS_TABS = [
    {
        id: "audio",
        label: "Audio",
        icon: "sound",
        rows: [
            {
                id: "music",
                icon: "music",
                mutedIcon: "mute",
                label: "Música",
                description: "La música del menú (o de la partida, desde la pausa) sigue sonando mientras se ajusta.",
                kind: ROW_KIND.SLIDER,
            },
            {
                id: "sfx",
                icon: "burst",
                mutedIcon: "mute",
                label: "Efectos",
                description: "Cada paso suena un golpe de prueba con el volumen nuevo.",
                kind: ROW_KIND.SLIDER,
                previewSound: "hit",
            },
        ],
    },
    {
        id: "graphics",
        label: "Gráficos",
        icon: "display",
        rows: [
            {
                id: QUALITY_ROW_ID,
                icon: "preset",
                label: "Calidad",
                description: "Baja, Media y Alta cambian todos los efectos de abajo. Si tocás uno, queda Personalizada.",
                kind: ROW_KIND.SELECT,
                options: QUALITY_OPTIONS,
                pills: true,
                dividerAfter: true,
            },
            {
                id: "materials",
                icon: "plate",
                label: "Materiales de plataformas",
                description: "Chapa con óxido, hormigón y vidrio con relieve. Sin esto, las plataformas son de un solo tono.",
                kind: ROW_KIND.SWITCH,
            },
            {
                id: "light",
                icon: "light",
                label: "Luz dinámica",
                description: "Luces que se mueven y brillan sobre el metal.",
                kind: ROW_KIND.SWITCH,
            },
            {
                id: "metal",
                icon: "bot",
                label: "Robots de metal",
                description: "Reflejos del metal en los robots. Sin esto, los robots se ven en un tono plano.",
                kind: ROW_KIND.SWITCH,
            },
            {
                id: "refraction",
                icon: "agua",
                label: "Refracción del agua",
                description: "El escenario se ve deformado detrás del agua. Solo cambia el aspecto: no aliviana el juego.",
                kind: ROW_KIND.SWITCH,
            },
            {
                id: "lavaGlow",
                icon: "lava",
                label: "Brillo de la lava",
                description: "Halo de luz alrededor de la lava. Solo cambia el aspecto: no aliviana el juego.",
                kind: ROW_KIND.SWITCH,
            },
            {
                id: "parallax",
                icon: "layers",
                label: "Fondo con parallax",
                description: "Capas del fondo industrial que se mueven con la cámara.",
                kind: ROW_KIND.SWITCH,
            },
            {
                id: "resolution",
                icon: "res",
                label: "Resolución de efectos",
                description: "Los efectos se calculan con menos resolución: más rápido, pero se ven más borrosos.",
                kind: ROW_KIND.SELECT,
                options: RESOLUTION_OPTIONS,
                warning: { option: "reduced", text: "Menos nitidez" },
            },
        ],
    },
];

const PERSISTED_ROWS = SETTINGS_TABS.flatMap((tab) => tab.rows).filter((row) => row.id !== QUALITY_ROW_ID);

const DEFAULT_VALUES = { music: VOLUME.default, sfx: VOLUME.default, ...QUALITY_PRESETS.high };

/** Valor guardado de una fila si es válido para su tipo, ajustado al paso del volumen; `undefined` si no. */
function validSavedValue(row, saved) {
    if (row.kind === ROW_KIND.SLIDER) {
        return Number.isFinite(saved) ? clamp(Math.round(saved / VOLUME.step) * VOLUME.step, VOLUME.min, VOLUME.max) : undefined;
    }
    if (row.kind === ROW_KIND.SWITCH) return typeof saved === "boolean" ? saved : undefined;
    return row.options.some((option) => option.id === saved) ? saved : undefined;
}

/**
 * Preset al que lleva moverse un lugar desde la calidad `current`. Desde Personalizada, hacia atrás va al último preset
 * (Alta) y hacia adelante va al primero solo si `wrap` (el botón A), si no se queda.
 */
function qualityTarget(current, direction, wrap) {
    if (current !== CUSTOM_QUALITY) return stepOption(PRESET_OPTIONS, current, direction, wrap);
    if (direction < 0) return PRESET_OPTIONS[PRESET_OPTIONS.length - 1].id;
    return wrap ? PRESET_OPTIONS[0].id : current;
}

/**
 * Estado de los ajustes: el valor de cada fila de `SETTINGS_TABS`. Módulo hoja: no conoce el audio ni el dibujo, que lo
 * leen (`index.js` aplica los cambios cuando sube `version`). La elección se guarda en `storage` (algo con `getItem` y
 * `setItem`, o `null`) con try/catch: si falla, valen los valores por defecto (Alta y 100 %).
 */
export class Settings {
    /** @param {{ storage?: object|null }} [options] Almacenamiento con `getItem`/`setItem` (por ejemplo `localStorage`). */
    constructor({ storage = null } = {}) {
        this.storage = storage;
        this.values = { ...DEFAULT_VALUES };
        this.version = 0;
        this.load();
    }

    /** Lee la elección guardada; cada valor inválido o ausente queda en su valor por defecto. */
    load() {
        try {
            const saved = JSON.parse(this.storage?.getItem(SETTINGS.storageKey) ?? "null");
            for (const row of PERSISTED_ROWS) {
                const value = validSavedValue(row, saved?.[row.id]);
                if (value !== undefined) this.values[row.id] = value;
            }
        } catch {
            return;
        }
    }

    /** Guarda la elección actual; si el almacenamiento falla, sigue sin guardar. */
    save() {
        try {
            this.storage?.setItem(SETTINGS.storageKey, JSON.stringify(this.values));
        } catch {
            return;
        }
    }

    /** Id del preset cuya combinación de efectos es la actual, o `CUSTOM_QUALITY` si no coincide con ninguno. */
    get quality() {
        const preset = PRESET_OPTIONS.find((option) => Object.entries(QUALITY_PRESETS[option.id]).every(([id, value]) => this.values[id] === value));
        return preset?.id ?? CUSTOM_QUALITY;
    }

    /** Valor actual de la fila `id`: un número (%), un booleano o el id de la opción elegida. */
    get(id) {
        return id === QUALITY_ROW_ID ? this.quality : this.values[id];
    }

    /** Volumen del bus `id` ("music" o "sfx") como fracción de la mezcla completa, de 0 a 1. */
    volumeFraction(id) {
        return this.values[id] / VOLUME.max;
    }

    /**
     * Valor al que lleva la fila moverse un lugar hacia `direction` (+1 o -1): el deslizador sube o baja un paso, el
     * interruptor alterna y el selector se queda en su extremo, salvo con `wrap`, que da la vuelta. Desde Personalizada,
     * -1 va a Alta y +1 no hace nada. Es igual al valor actual si la fila no puede moverse.
     */
    nextValue(row, direction, wrap) {
        const current = this.get(row.id);
        if (row.kind === ROW_KIND.SLIDER) return clamp(current + VOLUME.step * direction, VOLUME.min, VOLUME.max);
        if (row.kind === ROW_KIND.SWITCH) return !current;
        if (row.id === QUALITY_ROW_ID) return qualityTarget(current, direction, wrap);
        return stepOption(row.options, current, direction, wrap);
    }

    /** Verdadero si mover la fila hacia `direction` cambia su valor (la flecha de ese lado tiene adonde ir). */
    canStep(row, direction) {
        return this.nextValue(row, direction, false) !== this.get(row.id);
    }

    /**
     * Mueve la fila un lugar hacia `direction` (flechas del menú).
     * @returns {boolean} si el valor cambió
     */
    step(row, direction) {
        return this.apply(row, this.nextValue(row, direction, false));
    }

    /**
     * Confirma la fila (botón A): el interruptor alterna y el selector avanza dando la vuelta; el deslizador no hace nada.
     * @returns {boolean} si el valor cambió
     */
    confirm(row) {
        if (row.kind === ROW_KIND.SLIDER) return false;
        return this.apply(row, this.nextValue(row, 1, true));
    }

    /** Escribe `value` en la fila (un preset reescribe todos sus efectos), sube `version` y guarda. Devuelve si cambió algo. */
    apply(row, value) {
        if (value === this.get(row.id)) return false;
        if (row.id === QUALITY_ROW_ID) Object.assign(this.values, QUALITY_PRESETS[value]);
        else this.values[row.id] = value;
        this.version++;
        this.save();
        return true;
    }
}