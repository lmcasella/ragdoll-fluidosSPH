/**
 * Glifos de las armas en un lienzo de 24 × 24: el marcado SVG de cada uno, con `currentColor` como color. Lo comparten el
 * sprite HTML de `src/ui/uikit.js` y la rueda de armas de PIXI (`src/render/weaponWheelView.js`) para que no se repitan
 * las formas. Las claves siguen el orden de la cruceta: arriba, derecha, abajo, izquierda.
 */
export const WEAPON_GLYPHS = {
    agua: '<path fill="currentColor" d="M12 2.5C9 7 5.5 10.6 5.5 14.6a6.5 6.5 0 0 0 13 0C18.5 10.6 15 7 12 2.5z"/>',
    acido:
        '<path fill="currentColor" d="M10 3.5C7.6 7.2 4.8 10.1 4.8 13.4a5.2 5.2 0 0 0 10.4 0C15.2 10.1 12.4 7.2 10 3.5z"/>' +
        '<circle cx="18.5" cy="6.5" r="2.4" fill="none" stroke="currentColor" stroke-width="1.8"/>' +
        '<circle cx="19" cy="13" r="1.5" fill="currentColor"/>' +
        '<circle cx="16" cy="19.5" r="1.8" fill="none" stroke="currentColor" stroke-width="1.6"/>',
    lava: '<path fill="currentColor" d="M12 2c1.2 3.6 5.8 6 5.8 11.2A5.8 5.8 0 0 1 6.2 13.2c0-2.3 1-3.8 2.4-5.2.2 2 1 3.2 2.3 3.6C10.4 8 11 4.8 12 2z"/>',
    miel: '<path fill="currentColor" d="M12 2.5l7.5 4.3v8.6L15 18v3.5a1.5 1.5 0 0 1-3 0V19.7l-7.5-4.3V6.8z"/>',
};

/** Lado del lienzo de los glifos, en unidades del `viewBox`. */
export const WEAPON_GLYPH_SIDE = 24;

/** Nombres de los glifos en el orden de la cruceta. */
export const WEAPON_ICONS = Object.keys(WEAPON_GLYPHS);
