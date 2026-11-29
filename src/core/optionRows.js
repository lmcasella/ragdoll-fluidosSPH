import { clamp } from "./math/scalar.js";

/** Tipos de fila de un menú de filas como datos: un interruptor (sí/no), un selector de opciones `{ id, label }` o un deslizador numérico. */
export const ROW_KIND = { SWITCH: "switch", SELECT: "select", SLIDER: "slider" };

/**
 * Id de la opción que sigue a `currentId` en `options`, `direction` lugares hacia adelante (+1) o atrás (-1). Con `wrap`
 * da la vuelta en los extremos; sin `wrap` se queda en el extremo.
 */
export function stepOption(options, currentId, direction, wrap) {
    const count = options.length;
    const index = options.findIndex((option) => option.id === currentId) + direction;
    return options[wrap ? (index + count) % count : clamp(index, 0, count - 1)].id;
}
