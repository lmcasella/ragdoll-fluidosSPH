/**
 * Formas de los ítems (`docs/design/04-fluidos.md` §4.2): la llave del ítem de reparación de `pickupView.js`.
 * - `wrench`: contorno de la llave inglesa como polígono cerrado de pares `[x, y]`, con el largo total en 1 y centrada
 *   en el origen: un mango con la cabeza de boca abierta arriba.
 */
export const ITEM_SHAPES = {
    wrench: {
        outline: [
            [-0.07, -0.5],
            [0.07, -0.5],
            [0.07, 0.2],
            [0.2, 0.3],
            [0.2, 0.5],
            [0.09, 0.5],
            [0.09, 0.36],
            [-0.09, 0.36],
            [-0.09, 0.5],
            [-0.2, 0.5],
            [-0.2, 0.3],
            [-0.07, 0.2],
        ],
    },
};

/**
 * Dibuja una llave inglesa (un solo polígono) centrada en el origen del gráfico.
 * @param {PIXI.Graphics} graphics gráfico ya vaciado
 * @param {object} wrench
 * @param {number} wrench.length largo total, en m
 * @param {number} wrench.color color `0xRRGGBB`
 * @param {number} wrench.alpha opacidad, de 0 a 1
 * @param {number} wrench.pixelsPerMeter px por metro de la geometría
 * @param {number} [wrench.tilt] giro del dibujo, en rad
 * @param {{color: number, width: number}} [wrench.outline] contorno del mismo polígono: color `0xRRGGBB` y grosor en m; sin él no se traza
 */
export function drawWrench(graphics, { length, color, alpha, pixelsPerMeter, tilt = 0, outline = null }) {
    const cosine = Math.cos(tilt);
    const sine = Math.sin(tilt);
    const points = [];
    for (const [x, y] of ITEM_SHAPES.wrench.outline) {
        points.push((x * cosine - y * sine) * length * pixelsPerMeter, (x * sine + y * cosine) * length * pixelsPerMeter);
    }
    graphics.poly(points).fill({ color, alpha });
    if (outline) graphics.poly(points).stroke({ width: outline.width * pixelsPerMeter, color: outline.color });
}
