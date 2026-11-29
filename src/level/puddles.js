import { FLUID, weaponById, particleFlags } from "../combat/weapons.js";
import { PARTICLE } from "../fluids/particles.js";
import { ORIGIN } from "../fluids/particleStore.js";
import { fillParticleGrid, gridColumns } from "../fluids/particleGrid.js";
import { THERMAL } from "../fluids/thermal.js";

/**
 * Datos de los charcos del mapa: `spacingRadii` es la separación, en radios de partícula, de la grilla donde se crean, y
 * `colorAlpha` la opacidad (0 a 255) del color con que nacen.
 */
export const PUDDLES = { spacingRadii: 2, colorAlpha: 255 };

/** La piedra no es un arma: nace como polvo, con el color de la piedra fría de la térmica, y `Thermal` la asienta y la pinta. */
const STONE_PARTICLE = { flags: PARTICLE.POWDER, color: THERMAL.stone };

/** Flags y color de partícula del material `kind` de `FLUID`: los de su arma o, si no tiene, los de la piedra. */
const particleOf = (kind) => weaponById(kind) ?? STONE_PARTICLE;

/**
 * Crea los charcos de un mapa (`SANDBOX.puddles`): rectángulos de líquido a rellenar con partículas de un material, con
 * `ParticleStore.create` y origen `ORIGIN.MAP`. Los coloca en una grilla de `config.spacingRadii` radios, fila por fila
 * desde la base, así que dos rondas crean lo mismo. Se llama desde el loop, nunca desde un callback. Memoria nativa: la
 * definición, el vector y un color por material se crean una vez y se liberan con `dispose`.
 */
export class Puddles {
    /**
     * @param {import("../fluids/particleStore.js").ParticleStore} store
     * @param {typeof PUDDLES} [config]
     */
    constructor(store, config = PUDDLES) {
        this.store = store;
        this.config = config;
        this.spacing = config.spacingRadii * store.system.GetRadius();
        this.def = new Box2D.b2ParticleDef();
        this.position = new Box2D.b2Vec2(0, 0);
        this.colors = new Map();
        this.props = { kind: 0, origin: ORIGIN.MAP };
    }

    /** Color nativo del material `kind`, creado la primera vez que se pide. */
    colorOf(kind) {
        let color = this.colors.get(kind);
        if (!color) {
            color = new Box2D.b2ParticleColor(...particleOf(kind).color, this.config.colorAlpha);
            this.colors.set(kind, color);
        }
        return color;
    }

    /**
     * Rellena un charco con partículas.
     * @param {{material: string, x: number, bottom: number, width: number, height: number}} puddle `material` es una clave de `FLUID`; el resto, en m
     * @returns {number} cuántas partículas se crearon (menos que las del rectángulo si el sistema se llenó)
     */
    fillPuddle({ material, x, bottom, width, height }) {
        const kind = FLUID[material];
        this.props.kind = kind;
        this.def.set_flags(particleFlags(particleOf(kind)));
        this.def.set_color(this.colorOf(kind));
        const rows = Math.max(1, Math.floor(height / this.spacing));
        return fillParticleGrid({
            store: this.store,
            def: this.def,
            position: this.position,
            props: this.props,
            spacing: this.spacing,
            region: { centerX: x, bottomY: bottom, width },
            count: gridColumns(width, this.spacing) * rows,
        });
    }

    /** Rellena todos los charcos de `puddles`; devuelve cuántas partículas se crearon. */
    fill(puddles) {
        let created = 0;
        for (const puddle of puddles) created += this.fillPuddle(puddle);
        return created;
    }

    /** Libera lo nativo. */
    dispose() {
        Box2D.destroy(this.def);
        Box2D.destroy(this.position);
        for (const color of this.colors.values()) Box2D.destroy(color);
        this.colors.clear();
    }
}
