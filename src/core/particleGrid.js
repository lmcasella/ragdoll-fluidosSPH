/**
 * Cantidad de columnas de una grilla de partículas de `width` m con separación `spacing` m (al menos 1).
 * @param {number} width en m
 * @param {number} spacing en m
 */
export function gridColumns(width, spacing) {
    return Math.max(1, Math.floor(width / spacing));
}

/**
 * Crea hasta `count` partículas en una grilla centrada en `region.centerX`, fila por fila desde `region.bottomY`, con
 * `ParticleStore.create`: dos llamadas iguales crean lo mismo. Se llama desde el loop, nunca desde un callback.
 * @param {object} options
 * @param {import("../fluids/particleStore.js").ParticleStore} options.store
 * @param {object} options.def `b2ParticleDef` ya con flags y color; se le escribe la posición
 * @param {object} options.position `b2Vec2` de trabajo
 * @param {object} options.props propiedades para `store.create` (`kind`, `origin`…)
 * @param {number} options.spacing separación entre partículas, en m
 * @param {{centerX: number, bottomY: number, width: number}} options.region zona de creación, en m
 * @param {number} options.count partículas a crear
 * @returns {number} cuántas se crearon (menos que `count` si el sistema se llenó)
 */
export function fillParticleGrid({ store, def, position, props, spacing, region, count }) {
    const columns = gridColumns(region.width, spacing);
    const left = region.centerX - ((columns - 1) * spacing) / 2;
    let created = 0;
    for (let n = 0; n < count; n++) {
        position.set_x(left + (n % columns) * spacing);
        position.set_y(region.bottomY + Math.floor(n / columns) * spacing);
        def.set_position(position);
        if (store.create(def, props) < 0) break;
        created++;
    }
    return created;
}

/**
 * Colores nativos (`b2ParticleColor`) de partículas por material, creados la primera vez que se piden y reutilizados después.
 * Memoria nativa: se liberan con `dispose`.
 */
export class ParticleColorCache {
    /**
     * @param {(kind: number) => number[]} rgbOf color RGB (0 a 255) del material `kind`
     * @param {number} alpha opacidad (0 a 255) con que nacen las partículas
     */
    constructor(rgbOf, alpha) {
        this.rgbOf = rgbOf;
        this.alpha = alpha;
        this.colors = new Map();
    }

    /** Color nativo del material `kind`. */
    colorOf(kind) {
        let color = this.colors.get(kind);
        if (!color) {
            color = new Box2D.b2ParticleColor(...this.rgbOf(kind), this.alpha);
            this.colors.set(kind, color);
        }
        return color;
    }

    /** Libera los colores nativos. */
    dispose() {
        for (const color of this.colors.values()) Box2D.destroy(color);
        this.colors.clear();
    }
}