/**
 * Calidad de dibujo de PIXI. `filterAntialias`: los filtros de PIXI v8 vienen con `antialias: "off"` y lo dibujado adentro pierde el
 * suavizado de bordes del canvas (los bordes titilan al moverse la cámara); "inherit" usa el del renderer. `filterResolution` es la resolución de los filtros de materiales, robots, líquidos y agua del
 * nivel, como fracción de la del canvas: con menos de 1 cada filtro rellena menos píxeles y la GPU integrada tarda menos
 * (el costo de los filtros es de relleno), pero PIXI estira el resultado y se ve pixelado: por eso arranca en 1 y bajarla es una opción de calidad (#365). Es el valor con que se crean los filtros nuevos y el que `setFilterResolution` cambia, para que pueda configurarse desde un solo punto.
 */
export const RENDER_QUALITY = { filterResolution: 1, filterAntialias: "inherit" };

/**
 * Resolución de los filtros de cada opción de "Resolución de efectos" (`src/settings/settings.js`), como fracción de la del
 * canvas: `full` es la de siempre y `reduced` baja el relleno a costa de nitidez.
 */
export const FILTER_RESOLUTIONS = { full: 1, reduced: 0.75 };

/** Filtros que siguen a `RENDER_QUALITY.filterResolution`: viven toda la sesión, así que el conjunto no se vacía. */
const resolutionFilters = new Set();

/**
 * Registra un filtro para que `setFilterResolution` le cambie la resolución, y lo devuelve.
 * @param {PIXI.Filter} filter creado con `RENDER_QUALITY.filterResolution`
 * @returns {PIXI.Filter}
 */
export function trackResolutionFilter(filter) {
    resolutionFilters.add(filter);
    return filter;
}

/**
 * Cambia la resolución de todos los filtros registrados y de los que se creen después, sin recargar.
 * @param {number} resolution fracción de la resolución del canvas (de `FILTER_RESOLUTIONS`)
 */
export function setFilterResolution(resolution) {
    RENDER_QUALITY.filterResolution = resolution;
    for (const filter of resolutionFilters) filter.resolution = resolution;
}
