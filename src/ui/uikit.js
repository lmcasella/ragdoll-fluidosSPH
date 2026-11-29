import { clampUnit } from "../core/math/scalar.js";
import { KEYBOARD_DEVICE } from "../input/Input.js";
import { WEAPON_GLYPHS, WEAPON_GLYPH_SIDE, WEAPON_ICONS } from "./weaponGlyphs.js";

/**
 * Piezas comunes de la interfaz HTML (docs/design/18-interfaz.md): el sprite de íconos, los glifos de botones y las
 * funciones que escriben en el DOM solo lo que cambió. Módulo hoja: lo usan `src/ui/hud.js` (partida) y `src/ui/screens.js`
 * (menús). Los estilos están en `src/ui/ui.css`.
 */

export { WEAPON_ICONS };

/** Símbolos del sprite de las armas, armados desde `WEAPON_GLYPHS` (agua, ácido, lava y miel). */
const WEAPON_SYMBOLS = WEAPON_ICONS.map(
    (name) => `<symbol id="i-${name}" viewBox="0 0 ${WEAPON_GLYPH_SIDE} ${WEAPON_GLYPH_SIDE}">${WEAPON_GLYPHS[name]}</symbol>`,
).join("\n");

const STROKE = 'fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"';

/** Trazo de las ondas del altavoz: más fino que el resto (2,3) para que las dos ondas no se pegueen. */
const SPEAKER_WAVES = 'fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"';

/** Sprite SVG con todos los íconos de 24 × 24: los de armas rellenos y el resto con trazo de 2,5 redondeado. */
export const ICONS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
${WEAPON_SYMBOLS}
<symbol id="i-puno" viewBox="0 0 24 24"><path fill="currentColor" d="M6 9.5a2 2 0 0 1 2-2h8.5a2.5 2.5 0 0 1 2.5 2.5v4.5a6 6 0 0 1-6 6h-2A5 5 0 0 1 6 15.5zM8 5.5a1.5 1.5 0 0 1 3 0V7H8zm3.5-.5a1.5 1.5 0 0 1 3 0v2h-3zm3.5.5a1.5 1.5 0 0 1 3 0V7h-3z"/></symbol>
<symbol id="i-wave" viewBox="0 0 24 24"><path fill="currentColor" d="M2 14c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2v3c-2.5 0-2.5-2-5-2s-2.5 2-5 2-2.5-2-5-2-2.5 2-5 2zM12 3l4 5h-2.5v3h-3V8H8z"/></symbol>
<symbol id="i-up" viewBox="0 0 24 24"><path fill="currentColor" d="M12 4l7 8h-4.5v8h-5v-8H5z"/></symbol>
<symbol id="i-map" viewBox="0 0 24 24"><path ${STROKE} d="M3 6.5l6-2.5 6 2.5 6-2.5v13.5l-6 2.5-6-2.5-6 2.5zM9 4v13.5M15 6.5V20"/></symbol>
<symbol id="i-bot" viewBox="0 0 24 24"><path ${STROKE} d="M12 8V4.5M6.5 8h11a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 17.5v-8A1.5 1.5 0 0 1 6.5 8z"/><circle cx="12" cy="3.5" r="1.4" fill="currentColor"/><circle cx="9.3" cy="13" r="1.3" fill="currentColor"/><circle cx="14.7" cy="13" r="1.3" fill="currentColor"/></symbol>
<symbol id="i-dummy" viewBox="0 0 24 24"><circle cx="12" cy="5" r="2.6" ${STROKE}/><path ${STROKE} d="M6 10h12M8 10l1 6h6l1-6M12 16v5M8 21h8"/></symbol>
<symbol id="i-pip" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="currentColor"/></symbol>
<symbol id="i-pad" viewBox="0 0 24 24"><path ${STROKE} d="M7 8h10a4 4 0 0 1 4 4.3l-.8 4.2a2 2 0 0 1-3.4 1L15 16H9l-1.8 1.5a2 2 0 0 1-3.4-1L3 12.3A4 4 0 0 1 7 8zM8 10.5v3M6.5 12h3"/><circle cx="16" cy="11" r="1" fill="currentColor"/><circle cx="18" cy="13" r="1" fill="currentColor"/></symbol>
<symbol id="i-kb" viewBox="0 0 24 24"><path ${STROKE} d="M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/></symbol>
<symbol id="i-play" viewBox="0 0 24 24"><path fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M7 4.5l13 7.5-13 7.5z"/></symbol>
<symbol id="i-pause" viewBox="0 0 24 24"><path fill="currentColor" d="M6 4h4.5v16H6zM13.5 4H18v16h-4.5z"/></symbol>
<symbol id="i-back"viewBox="0 0 24 24"><path ${STROKE} d="M9 6L4 11l5 5M4 11h10a6 6 0 0 1 6 6v1"/></symbol>
<symbol id="i-ok" viewBox="0 0 24 24"><path ${STROKE} d="M4.5 12.5l5 5 10-11"/></symbol>
<symbol id="i-plus" viewBox="0 0 24 24"><path ${STROKE} d="M12 5v14M5 12h14"/></symbol>
<symbol id="i-swap" viewBox="0 0 24 24"><path ${STROKE} d="M8 6l-5 6 5 6M16 6l5 6-5 6"/></symbol>
<symbol id="i-updown" viewBox="0 0 24 24"><path fill="currentColor" d="M12 3l-5.5 6.5h11zM12 21l-5.5-6.5h11z"/></symbol>
<symbol id="i-retry" viewBox="0 0 24 24"><path ${STROKE} d="M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5"/></symbol>
<symbol id="i-home" viewBox="0 0 24 24"><path ${STROKE} d="M3 11l9-8 9 8M5.5 9.5V20h13V9.5M10 20v-6h4v6"/></symbol>
<symbol id="i-crown" viewBox="0 0 24 24"><path fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></symbol>
<symbol id="i-hold" viewBox="0 0 24 24"><path ${STROKE} d="M3.6 10A9 9 0 0 1 20.4 10M12 2.5V4"/></symbol>
<symbol id="i-bolt" viewBox="0 0 24 24"><path fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" d="M13 2L4 14h7l-1 8 9-12h-7z"/></symbol>
<symbol id="i-tank" viewBox="0 0 24 24"><path ${STROKE} d="M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path fill="currentColor" d="M6 12h12v8a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z"/></symbol>
<symbol id="i-plate" viewBox="0 0 24 24"><path ${STROKE} d="M3 7h18v10H3z"/><circle cx="6" cy="10" r="1.2" fill="currentColor"/><circle cx="18" cy="10" r="1.2" fill="currentColor"/><circle cx="6" cy="14" r="1.2" fill="currentColor"/><circle cx="18" cy="14" r="1.2" fill="currentColor"/></symbol>
<symbol id="i-bug" viewBox="0 0 24 24"><path ${STROKE} d="M8 8.5h8v6a4 4 0 0 1-8 0zM9.5 8.5a2.5 2.5 0 0 1 5 0M12 10.5v8M4 11h4M16 11h4M4.5 17l3.5-1.5M19.5 17L16 15.5M5 5.5l3 2.5M19 5.5l-3 2.5"/></symbol>
<symbol id="i-cancel" viewBox="0 0 24 24"><path ${STROKE} d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></symbol>
<symbol id="i-eye" viewBox="0 0 24 24"><g ${STROKE}><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></g></symbol>
<symbol id="i-vec" viewBox="0 0 24 24"><path ${STROKE} d="M4 20L19 5M12 5h7v7"/></symbol>
<symbol id="i-chart" viewBox="0 0 24 24"><path ${STROKE} d="M4 4v16h16M8 15l3.5-4 3 2.5L19 8"/></symbol>
<symbol id="i-gear" viewBox="0 0 24 24"><g ${STROKE}><circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M5.5 18.5l1.8-1.8M16.7 7.3l1.8-1.8"/><circle cx="12" cy="12" r="6.6"/></g></symbol>
<symbol id="i-sound" viewBox="0 0 24 24"><path fill="currentColor" d="M3 9h4l5-4.5v15L7 15H3z"/><path ${SPEAKER_WAVES} d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></symbol>
<symbol id="i-mute" viewBox="0 0 24 24"><path fill="currentColor" d="M3 9h4l5-4.5v15L7 15H3z"/><path ${SPEAKER_WAVES} d="M15.5 9l5 6M20.5 9l-5 6"/></symbol>
<symbol id="i-music" viewBox="0 0 24 24"><path fill="currentColor" d="M9 5.5l11-2.5v12.2a3 3 0 1 1-2-2.8V7.2L11 8.8v8.4a3 3 0 1 1-2-2.8z"/></symbol>
<symbol id="i-burst" viewBox="0 0 24 24"><path fill="currentColor" d="M12 2l2 6 6-3-3 6 6 2-6 2 3 6-6-3-2 6-2-6-6 3 3-6-6-2 6-2-3-6 6 3z"/></symbol>
<symbol id="i-display" viewBox="0 0 24 24"><path ${STROKE} d="M3.5 4.5h17a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-17a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1zM8.5 20.5h7M12 16.5v4"/></symbol>
<symbol id="i-preset" viewBox="0 0 24 24"><path fill="currentColor" d="M3 19h4v-5H3zM10 19h4V9h-4zM17 19h4V4h-4z"/></symbol>
<symbol id="i-light" viewBox="0 0 24 24"><path ${STROKE} d="M9 17h6M10 20.5h4M12 3a6 6 0 0 0-3.5 10.9c.4.3.5.7.5 1.1v2h5v-2c0-.4.1-.8.5-1.1A6 6 0 0 0 12 3z"/></symbol>
<symbol id="i-layers" viewBox="0 0 24 24"><g ${STROKE}><path d="M12 3l9 4.5-9 4.5-9-4.5z"/><path d="M3 12l9 4.5 9-4.5M3 16.5L12 21l9-4.5"/></g></symbol>
<symbol id="i-res" viewBox="0 0 24 24"><path fill="currentColor" d="M3 3h5v5H3zM10 3h4v5h-4zM16 3h5v5h-5zM3 10h5v4H3zM10 10h4v4h-4zM16 10h5v4h-5zM3 16h5v5H3zM10 16h4v5h-4zM16 16h5v5h-5z"/></symbol>
<symbol id="i-warn" viewBox="0 0 24 24"><g ${STROKE}><path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.4v.1"/></g></symbol>
</defs></svg>`;

/**
 * Inyecta el sprite `ICONS` en `parent` una sola vez por documento: lo llaman todas las capas de interfaz y solo la primera
 * lo crea, así no hay ids repetidos. `parent` tiene que ser un elemento que no se oculte (no una capa `.ui.off`).
 */
export function mountIcons(doc, parent) {
    if (doc.$iconsMounted) return;
    doc.$iconsMounted = true;
    make(doc, "div", "", parent).innerHTML = ICONS;
}

/** SVG de un ícono del sprite (`i-<name>`), con `extra` clases opcionales. */
export const icon = (name, extra = "") => `<svg class="ic ic-${name}${extra ? ` ${extra}` : ""}"><use href="#i-${name}"/></svg>`;

const FACE = new Set(["A", "B", "X", "Y"]);
const BUMPER = new Set(["LB", "RB"]);
const TRIGGER = new Set(["LT", "RT"]);

/**
 * Glifo de un botón del gamepad, estilo Xbox (§1): `A B X Y` círculos del color del botón, `LB RB` y `LT RT`
 * rectángulos, `L R` y `L↓` sticks, `dpad` la cruceta y `start` la píldora con ≡.
 */
export function padGlyph(name) {
    if (FACE.has(name)) return `<span class="g g-face g-${name.toLowerCase()}">${name}</span>`;
    if (BUMPER.has(name)) return `<span class="g g-bumper">${name}</span>`;
    if (TRIGGER.has(name)) return `<span class="g g-trigger">${name}</span>`;
    if (name === "dpad") return '<span class="g g-dpad"><i></i><i></i></span>';
    if (name === "start") return '<span class="g g-start">≡</span>';
    return `<span class="g g-stick">${name}</span>`;
}

/** Tecla del teclado; el texto con "clic" o "mouse" es un botón del mouse (píldora). */
export function keyGlyph(label) {
    const mouse = /^(clic|mouse)/.test(label);
    return `<span class="k${mouse ? " mouse" : ""}">${label}</span>`;
}

/** Par glifo + ícono de la barra de ayuda (`.hint`): `glyphs` ya son HTML. */
export const hint = (glyphs, iconName) => `<span class="hint">${glyphs.join("")}${icon(iconName)}</span>`;

/**
 * Barra de ayuda de una pantalla: un `hint` por par. Cada par trae `pad` (nombres de glifos de `padGlyph`) y `kb` (nombres
 * de teclas de `keyGlyph`, o `null` si el par no aplica al teclado) y su ícono; `device` elige cuáles se dibujan.
 */
export const hintsHtml = (pairs, device) =>
    pairs
        .map((pair) => {
            const names = device === KEYBOARD_DEVICE ? pair.kb : pair.pad;
            if (!names) return "";
            return hint(names.map((name) => (device === KEYBOARD_DEVICE ? keyGlyph(name) : padGlyph(name))), pair.icon);
        })
        .join("");

/** Crea un elemento `tag` con `className`, lo agrega a `parent` y le pone `content` como texto si se da. */
export function make(doc, tag, className, parent, content) {
    const el = doc.createElement(tag);
    if (className) el.className = className;
    if (content !== undefined) el.textContent = content;
    if (parent) parent.appendChild(el);
    return el;
}

/** Escribe `textContent` solo si cambió. */
export function text(node, value) {
    if (node.$text !== value) {
        node.$text = value;
        node.textContent = value;
    }
}

/** Escribe `innerHTML` solo si cambió. */
export function html(node, value) {
    if (node.$html !== value) {
        node.$html = value;
        node.innerHTML = value;
    }
}

/** Escribe una propiedad de `style` solo si cambió. */
export function style(node, prop, value) {
    const cache = (node.$style ??= {});
    if (cache[prop] !== value) {
        cache[prop] = value;
        node.style[prop] = value;
    }
}

/** Escribe una variable CSS solo si cambió. */
export function custom(node, prop, value) {
    const cache = (node.$style ??= {});
    if (cache[prop] !== value) {
        cache[prop] = value;
        node.style.setProperty(prop, value);
    }
}

/** Escribe `className` solo si cambió. */
export function klass(node, value) {
    if (node.$class !== value) {
        node.$class = value;
        node.className = value;
    }
}

/** Pone o saca la clase `name` solo si cambió. */
export function flag(node, name, on) {
    const cache = (node.$flags ??= {});
    if (cache[name] !== on) {
        cache[name] = on;
        node.classList.toggle(name, on);
    }
}

/** Reinicia la animación CSS de `name` en `node` (quita la clase, fuerza el recálculo y la vuelve a poner). */
export function restart(node, name) {
    node.classList.remove(name);
    void node.offsetWidth;
    node.classList.add(name);
}

/** Porcentaje CSS de una razón, acotada a 0..1. */
export const pct = (ratio) => `${(clampUnit(ratio) * 100).toFixed(1)}%`;
