/** Resolución de referencia de las medidas de la interfaz, en px (`docs/design/18-interfaz.md`). */
export const INTERFACE_REFERENCE = { width: 1920, height: 1080 };

/**
 * Unidad `--u` de la interfaz: cuántos px de pantalla vale un px de referencia. Es la misma cuenta que `--u` en
 * `src/ui/ui.css`: el menor entre el ancho y el alto de la pantalla sobre los de la referencia.
 * @param {number} screenWidth ancho de la pantalla, en px
 * @param {number} screenHeight alto de la pantalla, en px
 * @returns {number} px de pantalla por px de referencia
 */
export function interfaceUnit(screenWidth, screenHeight) {
    return Math.min(screenWidth / INTERFACE_REFERENCE.width, screenHeight / INTERFACE_REFERENCE.height);
}
