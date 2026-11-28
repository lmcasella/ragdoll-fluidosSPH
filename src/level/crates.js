import { FLUID } from "../combat/weapons.js";
import { MELEE } from "../combat/melee.js";
import { PolygonFixtureBuilder } from "../core/engine/box2d.js";
import { lerp } from "../core/math/scalar.js";
import { createSeededRandom } from "../core/math/random.js";
import { normalize, rotateLocalToWorld } from "../core/math/vector2.js";

/** Cantidad de enteros de 32 bits sin signo: lleva un azar en [0, 1) a una semilla. */
const UINT32_RANGE = 2 ** 32;

/** Golpes simples de `MELEE` que rompen una caja. */
const BREAKING_HITS = 2;

/** Daño de los primeros `BREAKING_HITS` golpes del combo de `MELEE`. */
const TWO_HITS_DAMAGE = MELEE.combo.sequence
    .slice(0, BREAKING_HITS)
    .reduce((total, attackName) => total + MELEE.attacks[attackName].damage, 0);

/**
 * Cajas de madera que encierran los ítems del mapa (`docs/design/04-fluidos.md` §4.2). Distancias en m, masas en kg, tiempos
 * en s, velocidades en m/s.
 * - `side` y `mass`: lado de la caja y masa de la rebanada 2D (la densidad sale de `mass / side²`, en kg/m²); `friction`:
 *   fricción de la caja y de sus pedazos, adimensional;
 * - `strength`: resistencia, igual al daño de los dos primeros golpes del combo melee; la gastan el daño de los golpes, los choques por encima de `impactSpeed` (`impactDamage` por
 *   m/s sobre ese umbral) y cada partícula de los líquidos de `damagingFluids` que la toca (`particleDamage`);
 * - `pieceLayout`: un pedazo por entrada `{ x, y }`, la posición de su centro respecto del centro de la caja en lados de
 *   caja (las cuatro tablas horizontales apiladas); `pieceSize` es su ancho y su alto en lados de caja; sale a
 *   `pieceSpeed` en la dirección que va del centro de la caja al suyo, sumada a la velocidad de la caja, y dura `pieceLife`;
 * - `pieceSideSpread`: desvío lateral máximo de la salida de cada pedazo, en fracción de `pieceSpeed` (con signo al azar,
 *   perpendicular a la dirección de salida); `pieceSpin`: velocidad angular máxima de cada pedazo, en rad/s (con signo al azar);
 * - `itemSurfaceLift`: altura sobre la superficie del agua a la que queda el ítem de una caja que se rompió sumergida;
 * - `itemPickupDelay`: segundos de juego desde que la caja se rompe hasta que el ítem se puede recoger;
 * - `lostMargin`: cuánto fuera de los límites del mapa clásico (o bajo el piso de muerte) una caja cuenta como perdida.
 */
export const CRATE = {
    side: 0.7,
    mass: 20,
    friction: 0.6,
    strength: TWO_HITS_DAMAGE,
    impactSpeed: 8,
    impactDamage: 2,
    particleDamage: 0.1,
    damagingFluids: [FLUID.ACID, FLUID.LAVA],
    pieceLayout: [
        { x: 0, y: -0.375 },
        { x: 0, y: -0.125 },
        { x: 0, y: 0.125 },
        { x: 0, y: 0.375 },
    ],
    pieceSize: { width: 1, height: 0.25 },
    pieceLife: 1.5,
    pieceSpeed: 3,
    pieceSideSpread: 0.6,
    pieceSpin: 6,
    itemSurfaceLift: 0.5,
    itemPickupDelay: 1,
    lostMargin: 5,
};

/**
 * Sistema de las cajas físicas. Una caja es un cuerpo dinámico por cada punto de `Pickups` (que queda inactivo mientras la
 * caja existe: `Pickups.boxer`). Patrón "juntar durante el paso, actuar después": los callbacks de Box2D (`enqueueImpact`,
 * `enqueueParticle`) y el melee (`enqueueDamage`) solo encolan daño; `process` corre después de `stepWorld` y es el único
 * lugar que lo aplica, rompe cajas (destruye el cuerpo, crea los pedazos y libera el ítem donde estaba la caja) y borra los
 * pedazos vencidos. Los datos planos de cada frame (`x`, `y`, `angle`, `wear`) los lee `src/render/crateView.js`.
 *
 * Cada golpe o choque que gasta resistencia suma un evento `crateHit` y cada rotura uno `crateBreak` a `events`
 * (`{ kind, key }`, con `key` el índice del punto de la caja en `Pickups`); `process` los agrega y la raíz de composición
 * los consume y vacía después de los pasos. El daño de partículas de líquido no genera evento de golpe.
 *
 * Los vectores y el constructor de fixtures se crean una vez y se liberan en `dispose`. Los cuerpos son del mundo: se
 * destruyen con `world.DestroyBody`, nunca con `Box2D.destroy`.
 */
export class Crates {
    /**
     * @param {object} options
     * @param {object} options.world `b2World`
     * @param {object} options.store `ParticleStore`, para reconocer el líquido de cada partícula
     * @param {object} options.pickups `Pickups` cuyos puntos encierra; este sistema pasa a ser su `boxer`
     * @param {(x: number) => number} options.surfaceAt altura (m, mundo) del agua del nivel en la columna `x`, o `-Infinity` si está seco
     * @param {(x: number, y: number) => boolean} options.isLost verdadero si el punto del mundo (m) está fuera del mapa
     * @param {typeof CRATE} [options.config]
     * @param {boolean} [options.enabled] falso si el mapa no usa cajas: no encierra nada y `Pickups` queda con los ítems sueltos
     * @param {number} [options.seed] semilla del azar de la salida de los pedazos; sin ella es nueva en cada partida
     */
    constructor({ world, store, pickups, surfaceAt, isLost, config = CRATE, enabled = true, seed = null }) {
        this.world = world;
        this.store = store;
        this.pickups = pickups;
        this.surfaceAt = surfaceAt;
        this.isLost = isLost;
        this.config = config;
        this.density = config.mass / (config.side * config.side);
        this.random = createSeededRandom(seed ?? (Math.random() * UINT32_RANGE) >>> 0);
        this.builder = new PolygonFixtureBuilder();
        this.bodyDef = new Box2D.b2BodyDef();
        this.bodyDef.set_type(Box2D.b2_dynamicBody);
        this.vector = new Box2D.b2Vec2(0, 0);
        this.rotatedOffset = { x: 0, y: 0 };
        this.pieceDirection = { x: 0, y: 0 };
        /** Cajas vivas `{ point, body, damage, x, y, angle, wear }`; `wear` va de 0 (nueva) a 1 (a punto de romperse). */
        this.crates = [];
        /** Pedazos vivos `{ body, expiresAt, x, y, angle, offsetX, offsetY }`. */
        this.pieces = [];
        this.byBody = new Map();
        /** Punteros de los cuerpos de los pedazos vivos. */
        this.pieceBodies = new Set();
        this.queue = [];
        /** Eventos de sonido `{ kind, key }` del frame, que vacía quien los consume. */
        this.events = [];
        if (!enabled) return;
        pickups.boxer = this;
        for (const point of pickups.points) this.box(point);
    }

    /** Caja del cuerpo de puntero `bodyPointer`, o `undefined` si ese cuerpo no es una caja. */
    crateOf(bodyPointer) {
        return this.byBody.get(bodyPointer);
    }

    /** Verdadero si el cuerpo de puntero `bodyPointer` es una caja entera (lo usa el filtro de contactos). */
    isCrate(bodyPointer) {
        return this.byBody.has(bodyPointer);
    }

    /** Verdadero si el cuerpo de puntero `bodyPointer` es un pedazo de caja vivo (lo usa el filtro de contactos). */
    isPiece(bodyPointer) {
        return this.pieceBodies.has(bodyPointer);
    }

    /**
     * Encola `amount` de daño para `crate`: lo aplica `process`.
     * @param {object} crate
     * @param {number} amount
     * @param {boolean} [audible] si el daño suena como golpe; falso para el de las partículas, que son muchas por frame
     */
    enqueueDamage(crate, amount, audible = true) {
        this.queue.push({ crate, amount, audible });
    }

    /**
     * Encola el daño del choque de un contacto entre los cuerpos `bodyPointerA` y `bodyPointerB` a `speed` m/s, si supera
     * el umbral, para cada uno que sea una caja. Se llama desde un callback de Box2D: no crea ni destruye nada.
     */
    enqueueImpact(bodyPointerA, bodyPointerB, speed) {
        const { impactSpeed, impactDamage } = this.config;
        if (speed < impactSpeed) return;
        for (const bodyPointer of [bodyPointerA, bodyPointerB]) {
            const crate = this.byBody.get(bodyPointer);
            if (crate) this.enqueueDamage(crate, (speed - impactSpeed) * impactDamage);
        }
    }

    /**
     * Encola el daño de la partícula de índice `index` que tocó el cuerpo `bodyPointer`, si es una caja y la partícula es
     * de un líquido de `damagingFluids`. Se llama desde un callback de Box2D: no crea ni destruye nada.
     */
    enqueueParticle(bodyPointer, index) {
        const crate = this.byBody.get(bodyPointer);
        if (!crate) return;
        const slot = this.store.slotAt(index);
        if (slot < 0 || this.store.alive[slot] === 0) return;
        if (this.config.damagingFluids.includes(this.store.kind[slot])) this.enqueueDamage(crate, this.config.particleDamage, false);
    }

    /**
     * Crea un cuerpo dinámico con una caja de `width` por `height` en `(x, y)` y lo devuelve. Con `velocity` y `angularVelocity` arranca con ellas.
     * @param {number} x
     * @param {number} y
     * @param {number} angle en rad
     * @param {{width: number, height: number}} size ancho y alto de la caja, en m
     * @param {{x: number, y: number}} [velocity] en m/s
     * @param {number} [angularVelocity] en rad/s
     */
    createBody(x, y, angle, size, velocity = null, angularVelocity = 0) {
        this.vector.set_x(x);
        this.vector.set_y(y);
        this.bodyDef.set_position(this.vector);
        this.bodyDef.set_angle(angle);
        const body = this.world.CreateBody(this.bodyDef);
        this.builder.createBox(body, { x: 0, y: 0, width: size.width, height: size.height }, { density: this.density, friction: this.config.friction });
        if (velocity) {
            this.vector.set_x(velocity.x);
            this.vector.set_y(velocity.y);
            body.SetLinearVelocity(this.vector);
        }
        body.SetAngularVelocity(angularVelocity);
        return body;
    }

    /** Encierra el ítem del punto en una caja nueva que cae desde su lugar original. No llamar dentro de un callback de Box2D. */
    box(point) {
        this.pickups.hold(point);
        const { side } = this.config;
        const x = point.homeX;
        const y = point.homeY + this.pickups.offsetY;
        const body = this.createBody(x, y, 0, { width: side, height: side });
        body.SetSleepingAllowed(false);
        const crate = { point, body, damage: 0, x, y, angle: 0, wear: 0 };
        point.crate = crate;
        this.crates.push(crate);
        this.byBody.set(Box2D.getPointer(body), crate);
    }

    /** Destruye la caja del punto, si tiene, sin romperla ni liberar el ítem (el punto se está quitando). */
    unbox(point) {
        if (point.crate) this.removeCrate(point.crate);
    }

    /** Saca la caja de las listas y destruye su cuerpo. */
    removeCrate(crate) {
        this.crates.splice(this.crates.indexOf(crate), 1);
        this.byBody.delete(Box2D.getPointer(crate.body));
        this.world.DestroyBody(crate.body);
        crate.point.crate = null;
    }

    /** Nueva ronda: destruye cajas y pedazos y encierra todos los ítems en cajas nuevas. */
    reset() {
        this.queue.length = 0;
        this.events.length = 0;
        while (this.crates.length > 0) this.removeCrate(this.crates[this.crates.length - 1]);
        for (const piece of this.pieces) this.destroyPiece(piece);
        this.pieces.length = 0;
        for (const point of this.pickups.points) this.box(point);
    }

    /**
     * Aplica lo encolado durante el paso, rompe las cajas sin resistencia, sumergidas o perdidas, borra los pedazos vencidos
     * y deja en `x`, `y`, `angle` y `wear` los datos del frame. Llamar después de `stepWorld`, nunca dentro de un callback de Box2D.
     * @param {number} now reloj de simulación, en s
     */
    process(now) {
        for (const { crate, amount, audible } of this.queue) {
            crate.damage += amount;
            if (audible && amount > 0) this.events.push({ kind: "crateHit", key: this.pickups.points.indexOf(crate.point) });
        }
        this.queue.length = 0;
        for (let index = this.crates.length - 1; index >= 0; index--) {
            const crate = this.crates[index];
            const position = crate.body.GetPosition();
            const x = position.get_x();
            const y = position.get_y();
            if (crate.damage >= this.config.strength || y < this.surfaceAt(x) || this.isLost(x, y)) this.breakCrate(crate, now);
        }
        for (let index = this.pieces.length - 1; index >= 0; index--) {
            if (now < this.pieces[index].expiresAt) continue;
            this.destroyPiece(this.pieces[index]);
            this.pieces.splice(index, 1);
        }
        this.refresh();
    }

    /** Destruye el cuerpo del pedazo y lo saca del registro de pedazos. */
    destroyPiece(piece) {
        this.pieceBodies.delete(Box2D.getPointer(piece.body));
        this.world.DestroyBody(piece.body);
    }

    /**
     * Rompe la caja: crea los pedazos con la velocidad de la caja más la de salida, destruye su cuerpo y libera el ítem en su
     * lugar (en la superficie si la caja estaba bajo el agua).
     */
    breakCrate(crate, now) {
        const position = crate.body.GetPosition();
        const velocity = crate.body.GetLinearVelocity();
        const x = position.get_x();
        const y = position.get_y();
        const angle = crate.body.GetAngle();
        this.spawnPieces(x, y, angle, velocity.get_x(), velocity.get_y(), now);
        const surface = this.surfaceAt(x);
        const itemY = y < surface ? surface + this.config.itemSurfaceLift : y;
        const { point } = crate;
        this.events.push({ kind: "crateBreak", key: this.pickups.points.indexOf(point) });
        this.removeCrate(crate);
        this.pickups.release(point, x, itemY - this.pickups.offsetY, now + this.config.itemPickupDelay);
    }

    /**
     * Crea un pedazo por entrada de `pieceLayout` alrededor de `(x, y)`, girados `angle`, saliendo hacia afuera con un desvío
     * lateral y un giro al azar (`pieceSideSpread`, `pieceSpin`; azar de `createSeededRandom`). Cada pedazo
     * guarda `offsetX` y `offsetY`, su posición en el marco de la caja (m), para que la vista dibuje su tramo de la caja.
     */
    spawnPieces(x, y, angle, velocityX, velocityY, now) {
        const { side, pieceLayout, pieceSize, pieceSpeed, pieceSideSpread, pieceSpin, pieceLife } = this.config;
        const size = { width: side * pieceSize.width, height: side * pieceSize.height };
        const cosine = Math.cos(angle);
        const sine = Math.sin(angle);
        for (const layout of pieceLayout) {
            const offsetX = layout.x * side;
            const offsetY = layout.y * side;
            const rotated = rotateLocalToWorld(offsetX, offsetY, cosine, sine, 0, 0, this.rotatedOffset);
            const direction = normalize(rotated.x, rotated.y, this.pieceDirection);
            const pieceX = x + rotated.x;
            const pieceY = y + rotated.y;
            const sideSpeed = lerp(-pieceSideSpread, pieceSideSpread, this.random()) * pieceSpeed;
            const spin = lerp(-pieceSpin, pieceSpin, this.random());
            const body = this.createBody(
                pieceX,
                pieceY,
                angle,
                size,
                {
                    x: velocityX + direction.x * pieceSpeed - direction.y * sideSpeed,
                    y: velocityY + direction.y * pieceSpeed + direction.x * sideSpeed,
                },
                spin,
            );
            this.pieceBodies.add(Box2D.getPointer(body));
            this.pieces.push({ body, expiresAt: now + pieceLife, x: pieceX, y: pieceY, angle, offsetX, offsetY });
        }
    }

    /** Copia posición, giro y desgaste de cada caja y pedazo a sus datos planos. */
    refresh() {
        for (const crate of this.crates) {
            const position = crate.body.GetPosition();
            crate.x = position.get_x();
            crate.y = position.get_y();
            crate.angle = crate.body.GetAngle();
            crate.wear = Math.min(1, crate.damage / this.config.strength);
        }
        for (const piece of this.pieces) {
            const position = piece.body.GetPosition();
            piece.x = position.get_x();
            piece.y = position.get_y();
            piece.angle = piece.body.GetAngle();
        }
    }

    /** Destruye todos los cuerpos y libera lo nativo; el punto de `Pickups` vuelve a no tener caja. */
    dispose() {
        for (const crate of this.crates) {
            this.world.DestroyBody(crate.body);
            crate.point.crate = null;
        }
        for (const piece of this.pieces) this.destroyPiece(piece);
        this.crates.length = 0;
        this.pieces.length = 0;
        this.byBody.clear();
        this.queue.length = 0;
        if (this.pickups.boxer === this) this.pickups.boxer = null;
        this.builder.dispose();
        Box2D.destroy(this.bodyDef);
        Box2D.destroy(this.vector);
    }
}
