import { getRaycaster } from "../core/raycast.js";
import { MATERIALS } from "../fluids/materials.js";
import { clamp, lerp, shortestAngleDifference, wrapAngle } from "../core/math/scalar.js";
import { distance, cross, rotateLocalToWorld } from "../core/math/vector2.js";
import { forEachBody, boundsOfBodies } from "../core/engine/box2d.js";
import { GRAVITY } from "../core/physics/constants.js";

/** Cambio de velocidad lineal que `ActiveRagdoll.changeVelocity` aplica a todas las piezas: se reutiliza para no crear objetos por frame. */
const velocityChange = { addX: 0, addY: 0, scaleY: 1, scratch: null };

/** Caja de trabajo de `ActiveRagdoll.lowestPoint`: se reutiliza para no crear objetos por frame. */
const bodiesBox = { minX: 0, minY: 0, maxX: 0, maxY: 0 };

/**
 * Pasa la velocidad lineal de un cuerpo por `velocityChange`: `y' = y · scaleY + addY` y `x' = x + addX`.
 * @param {object} body `b2Body`
 * @param {{addX: number, addY: number, scaleY: number, scratch: object}} change cambio y vector nativo de trabajo
 */
function applyVelocityChange(body, change) {
    const velocity = body.GetLinearVelocity();
    change.scratch.set_x(velocity.get_x() + change.addX);
    change.scratch.set_y(velocity.get_y() * change.scaleY + change.addY);
    body.SetLinearVelocity(change.scratch);
}

/** Resultado de `ActiveRagdoll.resting`: se reutiliza para no crear objetos por frame. */
const supportScan = { found: false };

/**
 * Marca en `scan.found` si alguna pieza de `body` toca algo del mapa que no es un cuerpo dinámico ni un sensor.
 * @param {object} body `b2Body`
 * @param {{found: boolean}} scan resultado acumulado; una vez en `true` no se vuelve a mirar
 */
function scanBodySupport(body, scan) {
    if (scan.found) return;
    for (let edge = body.GetContactList(); Box2D.getPointer(edge) !== 0; edge = edge.get_next()) {
        const contact = edge.get_contact();
        if (!contact.IsTouching() || contact.GetFixtureA().IsSensor() || contact.GetFixtureB().IsSensor()) continue;
        if (edge.get_other().GetType() !== Box2D.b2_dynamicBody) {
            scan.found = true;
            return;
        }
    }
}
/** Salud máxima de un robot. */
export const MAX_HP = 100;

/**
 * Nocaut (#275, solo Infinito): con la vida en 0 el robot no muere, queda inconsciente (con `land_hurt`, sin responder
 * al control) y se levanta con `reviveHp` de vida. El primer nocaut de la ronda dura `time` s y cada uno siguiente
 * `step` s más, hasta `maxTime`. Solo el agua lo saca de la partida.
 */
export const KNOCKOUT = { time: 3, step: 3, maxTime: 18, reviveHp: 50 };
const AIM_LIMIT = Math.PI - 0.05;
const AIM_HYSTERESIS = 0.4;
const GROUND_RAY = 0.3;
const FLASH_TIME = 1;
const BURN_TIME = 1.5;
const BURN_DPS = 4;
// Cortocircuito (agua): falla de todo el robot, por eso no usa el multiplicador por parte
const WET_TIME = 3;

/**
 * Cortocircuito del robot mojado (docs/design/15-quimica.md §15.5b): `maxDps` (vida/s) es la saturación del daño y
 * `halfSigma` (S/m) la conductividad del líquido a la que se llega a la mitad; con `halfSigma` = 4 · σ del agua, el
 * agua limpia da 3 vida/s y el ácido al 8 % (32 S/m) casi 15.
 */
export const SHORT_CIRCUIT = { maxDps: 15, halfSigma: 4 * MATERIALS.water.sigmaE };

/** Daño por segundo (vida/s) del cortocircuito con un líquido de conductividad `sigma` (S/m): `maxDps · σ / (σ + σ½)`. */
export function shortCircuitDps(sigma) {
    return (SHORT_CIRCUIT.maxDps * sigma) / (sigma + SHORT_CIRCUIT.halfSigma);
}
const WALK_SPEED = 6;
const JUMP_SPEED = 9;
/**
 * Salto variable y caída rápida (#152): `cut` multiplica la velocidad vertical al soltar el salto mientras el robot
 * sube; `fastFall` es la fracción de la gravedad que se suma por paso con el stick abajo mientras cae.
 */
export const JUMP = { cut: 0.5, fastFall: 0.3 };
const WALK_FRICTION = 0.85;

/**
 * Velocidad del clip de caminar: |vx| del torso / `refSpeed`, acotada a [minSpeed, maxSpeed] y suavizada con
 * `smoothing` (fracción del error que se corrige por paso fijo). `refSpeed` (m/s) es el |vx| que el torso sostiene
 * al caminar a `WALK_SPEED` (medido con el rig v5: 5,1; el paso de física y el roce con el piso restan al 6 pedido).
 */
export const WALK_ANIM = { refSpeed: 5.1, minSpeed: 0.1, maxSpeed: 1.25, smoothing: 0.1 };

/**
 * Estados de aire. `deadband` (m/s): por debajo de esa velocidad horizontal relativa a la mira el clip es el neutro.
 * `fallSpeed` (m/s): velocidad de caída del torso desde la que se trabaja `fallHigh` hasta aterrizar.
 */
export const AIR = { deadband: 1.0, fallSpeed: 10 };

/**
 * Roll. `duration` (s) es el tiempo del estado, con el clip a `clipSpeed`; `speed` (m/s) fija la vx de la raíz;
 * `cooldown` (s) cuenta desde que termina.
 */
export const ROLL = { duration: 0.8, clipSpeed: 1.5, speed: 4, cooldown: 0.5 };

/**
 * Input vacío con el que `move` reemplaza al del jugador durante la secuencia de caída con daño (`landHurt`, luego
 * `getupFront` o `getupBack`, cada uno con el largo de su clip en `rig.clipLengths`, s): el input se lee pero no actúa.
 */
const NO_INPUT = Object.freeze({});

/**
 * Caída con daño: `rest` (s) es el tiempo seguido que alguna pieza del robot debe estar apoyada en el mapa (o en el
 * agua) para que `landHurt` pase a la levantada; cada despegue reinicia la cuenta.
 */
export const RECOVER = { rest: 0.5 };

/** Largo (s) de los clips `jump_start` y de las reacciones al golpe. */
const JUMP_START_TIME = 0.6;
const REACT_TIME = 0.4;

/** Estados que sueltan los overrides de mira: los brazos los maneja el clip. */
const BUSY_STATES = new Set([
    "dead",
    "ragdoll",
    "reactSimple",
    "reactStumble",
    "roll",
    "rollBack",
    "combo1",
    "combo2",
    "combo3",
    "airPunch",
    "airKick",
    "block",
    "fallHigh",
    "landHurt",
    "getupFront",
    "getupBack",
]);

/**
 * rig: { rootBody: id del cuerpo raíz, aimJoints: nombres de articulaciones que apuntan,
 *        aimHold: articulaciones de los codos, aimOffset: ángulo de reposo del arma relativo al padre,
 *        clips: estado → clave de clip, melee: tabla `MELEE` (src/combat/melee.js),
 *        feet: ids de los pies (rayos de piso), gun: { body, muzzle: [x, y] local },
 *        damage: { [bodyId]: multiplicador }, defaultDamage: multiplicador del resto }
 */
export class ActiveRagdoll {
    /**
     * @param {RagDef} def definición del robot
     * @param {*} physicsWorld `Box2D.b2World`
     * @param {number} startX posición inicial, en m
     * @param {number} startY posición inicial, en m
     * @param {object} rig tabla de ids y ajustes del robot (ver arriba)
     * @param {boolean} [flipX] robot espejado
     * @param {PIXI.Container|null} [viewParent] contenedor donde cuelga `rag.view`, en px con la Y hacia abajo; `null` no la cuelga
     */
    constructor(def, physicsWorld, startX, startY, rig, flipX = false, viewParent = null) {
        this.world = physicsWorld;
        this.rig = rig;
        this.flipX = flipX;
        this.rag = def.spawn(physicsWorld, { x: startX, y: startY, flipX, parent: viewParent });
        this.torso = this.rag.bodies.get(rig.rootBody);
        this.scratch = new Box2D.b2Vec2(0, 0);
        this.raycaster = getRaycaster(physicsWorld);
        this.ownBodies = new Set(
            [...this.rag.bodies.values()].map((b) => Box2D.getPointer(b)),
        );

        this.hp = MAX_HP;
        /** Verdadero con el modo dios (`src/cheats/cheats.js`): `takeDamage` no resta vida y `drown` no mata. Lo fija la raíz de composición en cada frame. */
        this.invulnerable = false;
        /** Verdadero en los mapas con `knocksOut` (Infinito y Sandbox): la vida en 0 deja al robot en nocaut (`KNOCKOUT`) y solo el agua mata. */
        this.knocksOut = false;
        /** Verdadero durante el nocaut; `knockoutEnd` es el instante (s) en que se levanta. */
        this.knockedOut = false;
        this.knockoutEnd = 0;
        /** Nocauts de este robot en la ronda: alarga el siguiente (`KNOCKOUT.step`). */
        this.knockouts = 0;
        this.framesGrounded = 0;
        this.jumping = false;
        this.clipState = null;
        this.animSpeed = 1;
        this.facing = flipX ? -1 : 1;
        this.weapon = 1; // id del arma equipada
        this.tanks = new Map(); // id de arma → partículas que quedan; lo carga la raíz de composición
        this.flashes = new Map(); // bodyId → instante del último golpe (s)
        this.burns = new Map(); // bodyId → segundos de quemadura restantes
        this.drowned = false;
        this.wetTimer = 0; // s restantes de cortocircuito
        this.wetSigma = MATERIALS.water.sigmaE;
        this.wetFresh = false;
        this.now = 0;
        this.blockHeld = false;
        this.attack = null;
        this.attackStart = -Infinity;
        this.attackHit = false;
        this.nextAttack = null;
        this.meleeReadyAt = 0;
        this.reactKind = null;
        this.reactStart = -Infinity;
        this.rollStart = -Infinity;
        this.rollReadyAt = 0;
        this.rollBack = false;
        this.rollDir = 1;
        this.fallLatched = false;
        /** Estado de la secuencia de caída con daño (`landHurt`, `getupFront`, `getupBack`) o `null`. */
        this.recoverState = null;
        this.recoverStart = -Infinity;
        /** Instante (s) en que empezó el apoyo continuo de `landHurt`, o `null` si no está apoyado. */
        this.restSince = null;
        /** Verdadero si alguna pieza está bajo el agua; lo actualiza `damage.js` después de cada paso. */
        this.inWater = false;
        /** Verdadero si el impacto de la caída alta en curso hizo daño (`markImpact` con `fallLatched`). */
        this.impactInFall = false;
        /** Verdadero desde que aterriza una caída alta (la que activa `fallHigh`) hasta que quien lo consume lo baja. */
        this.landed = false;
        this.jumpAt = -Infinity;
        this.jumpCuttable = false;
        this.lastBlocked = -Infinity;
    }

    get dead() {
        return this.knocksOut ? this.drowned : this.hp <= 0;
    }

    /** Verdadero si no hay nada que reparar: salud llena. */
    get intact() {
        return this.hp >= MAX_HP;
    }

    /** Segundos que faltan para que el robot en nocaut se levante; 0 fuera del nocaut. */
    knockoutLeft(now = this.now) {
        return this.knockedOut ? Math.max(0, this.knockoutEnd - now) : 0;
    }

    /**
     * Repara `amount` de salud, sin pasar de la salud máxima. Con `knocksOut` (Infinito y Sandbox) deja la salud en el máximo y, si el robot está
     * en nocaut, lo levanta en el acto.
     */
    repair(amount) {
        if (this.knocksOut) {
            this.hp = MAX_HP;
            if (this.knockedOut) this.wake(MAX_HP);
        } else {
            this.hp = Math.min(MAX_HP, this.hp + amount);
        }
    }

    /** Termina el nocaut con `hp` de vida y empieza la levantada que corresponde a cómo quedó el torso. */
    wake(hp, now = this.now) {
        this.knockedOut = false;
        this.hp = hp;
        this.beginRecover(this.chestDown() ? "getupFront" : "getupBack", now);
    }

    /** Cayó a la pileta: cortocircuito total (nada con `invulnerable`). */
    drown(now = this.now) {
        if (this.dead || this.invulnerable) return;
        this.drowned = true;
        this.knockedOut = false;
        this.hp = 0;
        for (const id of this.rag.bodies.keys()) this.flashes.set(id, now);
    }

    get side() {
        return this.flipX ? -1 : 1;
    }

    /** Apoyado: `framesGrounded` > 2, el mismo criterio con el que se aterriza. */
    get grounded() {
        return this.framesGrounded > 2;
    }

    /**
     * Verdadero cuando los brazos los maneja un clip y no la mira: `aim()` no escribe overrides, el emisor ve el
     * gatillo suelto y el gancho no tira. Incluye el bloqueo pedido aunque el estado entre en el próximo paso.
     */
    get armsBusy() {
        return (
            this.dead ||
            this.recoverState !== null ||
            this.reacting() ||
            this.rolling() ||
            this.attack !== null ||
            this.clipState === "block" ||
            this.clipState === "fallHigh" ||
            (this.blockHeld && this.grounded && !this.isStunned())
        );
    }

    get blocking() {
        return this.clipState === "block";
    }

    reacting(now = this.now) {
        return now - this.reactStart < REACT_TIME;
    }

    rolling(now = this.now) {
        return now - this.rollStart < ROLL.duration;
    }

    /**
     * Registra si `block` está apretado; la raíz de composición lo llama una vez por frame antes de la mira.
     * @param {boolean} held Intención `block` del jugador.
     */
    guard(held) {
        this.blockHeld = held;
    }

    /**
     * Acepta un golpe (`punch`) o patada (`kick`) pedidos en este frame. Apoyado, ambos son `punch`: empieza `combo1`
     * o deja en espera el siguiente golpe si cae en la ventana de encadenado. En el aire, `airPunch` o `airKick`.
     * @param {"punch"|"kick"} kind Intención.
     * @param {number} [now] Reloj de simulación, s.
     * @returns {boolean} Si el ataque se aceptó.
     */
    strike(kind, now = this.now) {
        const melee = this.rig.melee;
        if (!melee || this.dead || this.recoverState !== null || this.reacting(now) || this.rolling(now) || this.isStunned(now)) return false;
        if (!this.grounded) {
            if (this.attack !== null || now < this.meleeReadyAt) return false;
            this.beginAttack(kind === "kick" ? "airKick" : "airPunch", now);
            return true;
        }
        if (this.blockHeld) return false;
        if (this.attack !== null) return this.chainAttack(now);
        if (now < this.meleeReadyAt) return false;
        this.beginAttack(melee.combo.sequence[0], now);
        return true;
    }

    punch(now = this.now) {
        return this.strike("punch", now);
    }

    kick(now = this.now) {
        return this.strike("kick", now);
    }

    chainAttack(now) {
        const { attacks, combo } = this.rig.melee;
        const index = combo.sequence.indexOf(this.attack);
        if (index < 0 || index === combo.sequence.length - 1) return false;
        const row = attacks[this.attack];
        const t = now - this.attackStart;
        if (t < row.active[0] || t > row.duration + combo.grace) return false;
        if (t >= row.duration) {
            this.beginAttack(combo.sequence[index + 1], now);
        } else {
            this.nextAttack = combo.sequence[index + 1];
        }
        return true;
    }

    beginAttack(name, now) {
        this.attack = name;
        this.attackStart = now;
        this.attackHit = false;
        this.nextAttack = null;
        this.enterState(name, 1, true);
    }

    endAttack(now) {
        this.attack = null;
        this.nextAttack = null;
        this.meleeReadyAt = now + this.rig.melee.combo.cooldown;
    }

    /** Avanza el ataque en curso: encadena el golpe en espera, o lo corta al vencer su tiempo o al aterrizar. */
    updateAttack(now) {
        if (this.attack === null) return;
        const { attacks, combo } = this.rig.melee;
        const row = attacks[this.attack];
        const index = combo.sequence.indexOf(this.attack);
        const t = now - this.attackStart;
        const air = index < 0;
        if (air && this.grounded) {
            this.endAttack(now);
        } else if (this.nextAttack !== null && t >= row.duration) {
            this.beginAttack(this.nextAttack, now);
        } else if (t >= row.duration + (index >= 0 && index < combo.sequence.length - 1 ? combo.grace : 0)) {
            this.endAttack(now);
        }
    }

    /**
     * Fila de `MELEE` del ataque en su ventana activa que todavía no conectó, o `null`.
     * @param {number} [now] Reloj de simulación, s.
     */
    activeAttack(now = this.now) {
        if (this.dead || this.attack === null || this.attackHit) return null;
        const row = this.rig.melee.attacks[this.attack];
        const t = now - this.attackStart;
        return t >= row.active[0] && t <= row.active[1] ? row : null;
    }

    /**
     * Velocidad horizontal del paso adelante de un golpe del combo (columna `lunge`, m/s hacia el lado de la mira),
     * desde el inicio del golpe hasta el fin de su ventana activa; 0 fuera de eso. Mantiene al rival empujado dentro
     * del alcance para el golpe siguiente.
     */
    lungeSpeed(now = this.now) {
        if (this.attack === null) return 0;
        const row = this.rig.melee.attacks[this.attack];
        if (!row.lunge || now - this.attackStart > row.active[1]) return 0;
        return row.lunge * this.side;
    }

    /** Marca el ataque en curso como conectado (pegó o fue bloqueado): no vuelve a pegar en esa ventana. */
    markConnected() {
        this.attackHit = true;
    }

    /**
     * Recibe un golpe melee que conectó: fija la reacción (que corta ataque y roll) con el reloj de simulación.
     * @param {"simple"|"stumble"} reaction Columna `reaction` del ataque.
     * @param {number} [now] Reloj de simulación, s.
     */
    hit(reaction, now = this.now) {
        this.reactKind = reaction === "stumble" ? "reactStumble" : "reactSimple";
        this.reactStart = now;
        this.attack = null;
        this.nextAttack = null;
        if (this.rolling(now)) {
            this.rollStart = -Infinity;
            this.rollReadyAt = now + ROLL.cooldown;
        }
        if (!this.dead && this.recoverState === null) this.enterState(this.reactKind, 1, true);
    }

    /** Recibe un golpe melee bloqueado: no cambia de estado, solo deja el instante. */
    blocked(now = this.now) {
        this.lastBlocked = now;
    }

    tryRoll(input, now) {
        if (this.dead || this.framesGrounded <= 5 || this.isStunned(now) || this.attack !== null) return;
        if (now < this.rollReadyAt || this.rolling(now) || this.reacting(now)) return;
        const dir = input.right && !input.left ? 1 : input.left && !input.right ? -1 : this.side;
        this.rollDir = dir;
        this.rollBack = dir !== this.side;
        this.rollStart = now;
        this.rollReadyAt = now + ROLL.duration + ROLL.cooldown;
    }

    /**
     * Empuje del robot entero: suma la misma velocidad a todas sus piezas (como el salto). Un impulso sobre una sola
     * pieza de 1 kg apenas mueve a un robot de 13 piezas.
     * @param {number} vx Velocidad a sumar en X, m/s.
     * @param {number} vy Velocidad a sumar en Y, m/s.
     */
    knockback(vx, vy) {
        this.changeVelocity(vx, vy, 1);
    }

    /**
     * Cambia la velocidad lineal de todas las piezas por igual, para no deformar el ragdoll: `x' = x + addX` y
     * `y' = y · scaleY + addY`.
     * @param {number} addX Velocidad a sumar en X, m/s.
     * @param {number} addY Velocidad a sumar en Y, m/s.
     * @param {number} scaleY Factor de la velocidad vertical previa.
     */
    changeVelocity(addX, addY, scaleY) {
        velocityChange.addX = addX;
        velocityChange.addY = addY;
        velocityChange.scaleY = scaleY;
        velocityChange.scratch = this.scratch;
        forEachBody(this.rag.bodies, applyVelocityChange, velocityChange);
    }

    // Tras recibir un golpe, el control no pisa la velocidad durante `duration`: deja actuar al empuje
    stun(duration, now = this.now) {
        this.stunnedUntil = Math.max(this.stunnedUntil ?? 0, now + duration);
    }

    isStunned(now = this.now) {
        return now < (this.stunnedUntil ?? 0);
    }

    /**
     * Copia el estado de juego desde la instancia anterior (al girar se vuelve a generar el ragdoll), incluida la
     * máquina de clips, para que el giro no corte un combo ni una reacción.
     */
    copyStateFrom(old) {
        this.hp = old.hp;
        this.invulnerable = old.invulnerable;
        this.knocksOut = old.knocksOut;
        this.knockedOut = old.knockedOut;
        this.knockoutEnd = old.knockoutEnd;
        this.knockouts = old.knockouts;
        this.weapon = old.weapon;
        this.tanks = old.tanks;
        this.framesGrounded = old.framesGrounded;
        this.jumping = old.jumping;
        this.flashes = old.flashes;
        this.burns = old.burns;
        this.wetTimer = old.wetTimer;
        this.wetSigma = old.wetSigma;
        this.aimDir = old.aimDir;
        this.now = old.now;
        this.clipState = old.clipState;
        this.blockHeld = old.blockHeld;
        this.attack = old.attack;
        this.attackStart = old.attackStart;
        this.attackHit = old.attackHit;
        this.nextAttack = old.nextAttack;
        this.meleeReadyAt = old.meleeReadyAt;
        this.reactKind = old.reactKind;
        this.reactStart = old.reactStart;
        this.rollStart = old.rollStart;
        this.rollReadyAt = old.rollReadyAt;
        this.rollBack = old.rollBack;
        this.rollDir = old.rollDir;
        this.fallLatched = old.fallLatched;
        this.recoverState = old.recoverState;
        this.recoverStart = old.recoverStart;
        this.restSince = old.restSince;
        this.inWater = old.inWater;
        this.impactInFall = old.impactInFall;
        this.jumpAt = old.jumpAt;
        this.jumpCuttable = old.jumpCuttable;
        this.stunnedUntil = old.stunnedUntil;
        this.lastBlocked = old.lastBlocked;
    }

    /** Anota que un impacto con daño ocurrió; solo cuenta si el robot está en una caída alta. Lo llama `damage.js`. */
    markImpact() {
        this.impactInFall = this.fallLatched;
    }

    /** Verdadero durante `landHurt` y la levantada: el input se lee pero no actúa. */
    recovering() {
        return this.recoverState !== null;
    }

    /**
     * Si el pecho mira al piso. El pecho es el lado al que mira el robot (`side`) sobre el eje x local del torso, así
     * que su dirección en el mundo es `side · (cos θ, sin θ)` con θ el ángulo del torso; mira al piso si su
     * componente y es negativa (boca abajo). Con la espalda abajo (boca arriba) es positiva.
     */
    chestDown() {
        return this.side * Math.sin(this.torso.GetAngle()) < 0;
    }

    beginRecover(state, now) {
        this.recoverState = state;
        this.recoverStart = now;
        this.restSince = null;
    }

    /**
     * Apoyo del robot tirado: alguna pieza toca algo del mapa (cuerpo estático o cinemático, sin sensores; las
     * plataformas atravesables que no son sólidas para él no generan contacto) o está en el agua. `grounded` no sirve
     * acá porque solo mira los rayos de los pies.
     */
    resting() {
        if (this.inWater) return true;
        supportScan.found = false;
        forEachBody(this.rag.bodies, scanBodySupport, supportScan);
        return supportScan.found;
    }

    /**
     * Avanza la secuencia de caída con daño: de `landHurt` a la levantada según `chestDown()`, y de ahí al control
     * normal. `landHurt` dura al menos su clip y hasta `RECOVER.rest` s seguidos de apoyo (`resting()`).
     */
    updateRecover(now) {
        if (this.recoverState === null || this.knockedOut) return;
        const length = this.rig.clipLengths?.[this.rig.clips[this.recoverState]] ?? 0;
        if (this.recoverState === "landHurt") {
            if (this.resting()) this.restSince ??= now;
            else this.restSince = null;
            if (now - this.recoverStart < length) return;
            if (this.restSince === null || now - this.restSince < RECOVER.rest) return;
        } else if (now - this.recoverStart < length) {
            return;
        }
        if (this.recoverState === "landHurt") {
            this.beginRecover(this.chestDown() ? "getupFront" : "getupBack", now);
        } else {
            this.recoverState = null;
        }
    }

    /** Resta vida (nada con `invulnerable`); con `knocksOut`, al llegar a 0 empieza el nocaut (más daño estando en nocaut no lo reinicia). */
    takeDamage(amount, now = this.now) {
        if (this.invulnerable) return;
        this.hp -= amount;
        if (this.hp < 0) this.hp = 0;
        if (this.knocksOut && this.hp <= 0 && !this.knockedOut && !this.drowned) {
            this.knockedOut = true;
            this.knockoutEnd = now + Math.min(KNOCKOUT.maxTime, KNOCKOUT.time + KNOCKOUT.step * this.knockouts);
            this.knockouts++;
        }
    }

    // Daño a una parte del cuerpo: aplica su multiplicador y la pone roja
    hurt(bodyId, amount, now = this.now) {
        if (this.dead) return 0;
        const multiplier = this.rig.damage?.[bodyId] ?? this.rig.defaultDamage ?? 1;
        const dealt = amount * multiplier;
        this.takeDamage(dealt, now);
        this.flashes.set(bodyId, now);
        return dealt;
    }

    // 0 = color original, 1 = rojo pleno; vuelve al color original en FLASH_TIME
    flashAmount(bodyId, now = this.now) {
        const t = this.flashes.get(bodyId);
        if (t === undefined) return 0;
        const k = 1 - (now - t) / FLASH_TIME;
        if (k <= 0) {
            this.flashes.delete(bodyId);
            return 0;
        }
        return k;
    }

    burn(bodyId) {
        this.burns.set(bodyId, BURN_TIME);
    }

    /**
     * Moja al robot con un líquido de conductividad `sigma` (S/m; agua de red por defecto) y renueva el tiempo; el
     * daño se aplica en `updateStatus`. Queda el σ del último líquido que lo mojó; si lo mojan varios dentro del
     * mismo paso (entre dos `updateStatus`), el mayor.
     */
    soak(sigma = MATERIALS.water.sigmaE) {
        this.wetSigma = this.wetFresh ? Math.max(this.wetSigma, sigma) : sigma;
        this.wetFresh = true;
        this.wetTimer = WET_TIME;
    }

    /** Daño por segundo del cortocircuito actual (vida/s), 0 si el robot está seco. */
    get shortCircuitDps() {
        return this.wetTimer > 0 ? shortCircuitDps(this.wetSigma) : 0;
    }

    // Lo seca (fin de la ronda: el cortocircuito no debe matar al ganador bajo el cartel)
    dry() {
        this.wetTimer = 0;
    }

    /**
     * Borde inferior de la pieza más baja: el mínimo del AABB de sus fixtures, sin crear objetos nativos.
     * @returns {number} Altura, m.
     */
    lowestPoint() {
        return boundsOfBodies(this.rag.bodies, bodiesBox).minY;
    }

    get wet() {
        return this.wetTimer > 0;
    }

    // Estados con duración (quemaduras); una vez por paso fijo
    updateStatus(dt) {
        for (const [bodyId, left] of this.burns) {
            this.hurt(bodyId, BURN_DPS * dt);
            if (left - dt <= 0) this.burns.delete(bodyId);
            else this.burns.set(bodyId, left - dt);
        }
        this.wetFresh = false;
        if (this.wetTimer > 0 && !this.dead) {
            this.takeDamage(shortCircuitDps(this.wetSigma) * dt);
            this.wetTimer = Math.max(0, this.wetTimer - dt);
        }
    }

    // Piso por raycast: un rayo corto hacia abajo desde cada pie, ignorando al propio robot
    isGrounded() {
        const feet = this.rig.feet ?? [];
        if (feet.length === 0) {
            return Math.abs(this.torso.GetLinearVelocity().get_y()) < 1.0;
        }
        for (const id of feet) {
            const pos = this.rag.bodies.get(id).GetPosition();
            const x = pos.get_x();
            const y = pos.get_y();
            if (this.raycaster.cast(x, y, x, y - GROUND_RAY, this.ownBodies)) return true;
        }
        return false;
    }

    /**
     * Boca del arma y dirección del cañón en el mundo (sigue al cuerpo del arma, con flipX).
     * @returns {{x: number, y: number, dx: number, dy: number}|null} Punto, m, y dirección unitaria; 
ull si el rig no tiene arma.
     */
    muzzle() {
        const gun = this.rig.gun;
        if (!gun) return null;
        const body = this.rag.bodies.get(gun.body);
        const pos = body.GetPosition();
        const px = pos.get_x();
        const py = pos.get_y();
        const angle = body.GetAngle();
        const mirror = this.flipX ? -1 : 1;
        const lx = gun.muzzle[0] * mirror;
        const ly = gun.muzzle[1];
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const world = { x: 0, y: 0, dx: cos * mirror, dy: sin * mirror };
        return rotateLocalToWorld(lx, ly, cos, sin, px, py, world);
    }

    /**
     * Apunta los brazos al punto dado. Cada joint de `rig.aimJoints` toma el objetivo por el camino más corto desde su
     * ángulo nativo actual (sin espejar), para que el brazo no salte al cruzar ±π. RagImporter normaliza el objetivo a
     * (-π, π]: cerca de ±π se frena del lado actual (histéresis) y más allá se da la vuelta por delante. El primer joint
     * lleva el arma y apunta por la línea del cañón (no la del hombro) hacia el objetivo; los demás apuntan con su propia
     * geometría, para que ninguno quede trabado donde lo dejó un clip. Los joints de `rig.aimHold` (codos) quedan en
     * reposo para que ningún clip mueva la cadena del arma.
     * @param {number} targetX Punto a apuntar, m.
     * @param {number} targetY Punto a apuntar, m.
     * @param {number} [now] Reloj de simulación, s; el mismo que reciben `punch`, `stun` y `hurt`.
     */
    aim(targetX, targetY, now = this.now) {
        this.now = now;
        if (this.dead || this.armsBusy) return;
        const mirror = this.flipX ? -1 : 1;
        const forward = this.flipX ? Math.PI : 0;
        const muzzle = this.muzzle();
        for (const name of this.rig.aimHold ?? []) {
            this.rag.setJointAngle(name, 0, { strength: 1 });
        }
        this.rig.aimJoints.forEach((name, index) => {
            const joint = this.rag.joint(name);
            const anchor = joint.GetAnchorA();
            const ax = anchor.get_x();
            const ay = anchor.get_y();
            const current = joint.GetJointAngle();
            let desired;
            if (muzzle && index === 0) {
                const gunAngle = Math.atan2(muzzle.dy, muzzle.dx);
                const offset = cross(muzzle.dx, muzzle.dy, muzzle.x - ax, muzzle.y - ay);
                const dist = distance(targetX, targetY, ax, ay);
                const toTarget = Math.atan2(targetY - ay, targetX - ax);
                const wanted = dist > Math.abs(offset) ? toTarget - Math.asin(offset / dist) : toTarget;
                desired = current + (wanted - gunAngle);
            } else {
                const parentAngle = joint.GetBodyA().GetAngle();
                desired =
                    Math.atan2(targetY - ay, targetX - ax) -
                    parentAngle -
                    forward -
                    this.rig.aimOffset * mirror;
            }
            let target = current + shortestAngleDifference(current, desired);
            const overshoot = Math.abs(target) - AIM_LIMIT;
            if (overshoot > AIM_HYSTERESIS) {
                target = wrapAngle(desired);
            } else if (overshoot > 0) {
                target = Math.sign(target) * AIM_LIMIT;
            }
            this.rag.setJointAngle(name, target * mirror, { strength: 1 });
        });
    }

    setVelocity(x, y) {
        this.scratch.set_x(x);
        this.scratch.set_y(y);
        this.torso.SetLinearVelocity(this.scratch);
    }

    /**
     * Único lugar donde cambia el estado de clips. La versión actual de RagImporter cambia de clip sin fundido.
     * Al entrar en un estado con los brazos ocupados desde uno de mira, se sueltan los overrides de mira.
     * @param {string} state Estado (clave de `rig.clips`).
     * @param {number} [speed] Velocidad del clip.
     * @param {boolean} [restart] Reinicia el clip aunque ya sea el activo.
     */
    enterState(state, speed = 1, restart = false) {
        if (state === this.clipState) {
            this.rag.play(this.rig.clips[state], { speed, restart });
            return;
        }
        if (this.clipState !== null) {
            this.rag.stop(this.rig.clips[this.clipState]);
        }
        if (BUSY_STATES.has(state) && !BUSY_STATES.has(this.clipState)) {
            for (const name of [...this.rig.aimJoints, ...(this.rig.aimHold ?? [])]) {
                this.rag.clearJointOverride(name);
            }
        }
        this.clipState = state;
        this.rag.play(this.rig.clips[state], { speed, restart });
    }

    /**
     * Estado de clips de este paso, por prioridad (docs/design/03-robots.md §3.7.3). `dead` se resuelve antes.
     * @param {object} input Estado de `Input`.
     * @param {number} velX Velocidad horizontal del torso, m/s.
     * @param {boolean} moving Si el control horizontal está caminando.
     * @param {boolean} blocking Si el bloqueo está activo.
     * @param {number} now Reloj de simulación, s.
     */
    resolveState(input, velX, moving, blocking, now) {
        if (this.recoverState !== null) return this.recoverState;
        if (this.reacting(now)) return this.reactKind;
        if (this.rolling(now)) return this.rollBack ? "rollBack" : "roll";
        if (this.attack !== null) return this.attack;
        if (blocking) return "block";
        if (!this.grounded) {
            if (this.fallLatched) return "fallHigh";
            if (this.jumping && now - this.jumpAt < JUMP_START_TIME) return "jumpStart";
            const rel = velX * this.side;
            if (rel > AIR.deadband) return "airForward";
            if (rel < -AIR.deadband) return "airBackward";
            return "air";
        }
        if (moving) return this.facing !== this.side ? "walkBack" : "walk";
        if (input.fire || input.aim || input.pointer) return "aim";
        return "idle";
    }

    /**
     * Se llama una vez por paso fijo (STEP_SETTINGS.dt), antes de stepWorld.
     * @param {object} input Estado de `Input` del jugador.
     * @param {number} [dt] Paso fijo, s.
     * @param {number} [now] Reloj de simulación, s; el golpe y el aturdimiento se miden con él.
     */
    move(input, dt = 1 / 60, now = this.now) {
        this.now = now;
        if (this.dead) {
            if (this.clipState !== "dead") this.rag.clearAllOverrides();
            this.enterState("dead");
            return;
        }
        if (this.knockedOut) {
            if (now >= this.knockoutEnd) {
                this.wake(KNOCKOUT.reviveHp, now);
            } else if (this.recoverState !== "landHurt") {
                this.attack = null;
                this.nextAttack = null;
                this.rollStart = -Infinity;
                this.beginRecover("landHurt", now);
            }
        }
        this.blockHeld = input.block ?? this.blockHeld;

        const vel = this.torso.GetLinearVelocity();
        const velX = vel.get_x();
        const velY = vel.get_y();

        if (this.isGrounded()) {
            this.framesGrounded++;
        } else {
            this.framesGrounded = 0;
        }

        if (this.grounded) {
            if (this.fallLatched) {
                this.landed = true;
                if (this.impactInFall && this.rig.clips.landHurt) {
                    this.attack = null;
                    this.nextAttack = null;
                    this.rollStart = -Infinity;
                    this.beginRecover("landHurt", now);
                }
            }
            this.fallLatched = false;
            this.impactInFall = false;
        } else if (velY < -AIR.fallSpeed) {
            this.fallLatched = true;
        }
        this.updateRecover(now);
        if (this.recoverState !== null) input = NO_INPUT;

        if (input.roll) this.tryRoll(input, now);
        this.updateAttack(now);
        const rolling = this.rolling(now);
        const blocking =
            this.blockHeld &&
            this.grounded &&
            !this.isStunned(now) &&
            !rolling &&
            this.recoverState === null &&
            !this.reacting(now) &&
            this.attack === null;

        let isMoving = false;
        const lunge = this.lungeSpeed(now);
        if (rolling) {
            this.setVelocity(ROLL.speed * this.rollDir, velY);
        } else if (lunge !== 0 && this.grounded) {
            this.setVelocity(lunge, velY);
        } else if (this.attack !== null) {
            isMoving = false;
        } else if (!this.isStunned(now)) {
            if (!blocking && input.left && !input.right) {
                this.setVelocity(-WALK_SPEED, velY);
                this.facing = -1;
                isMoving = true;
            } else if (!blocking && input.right && !input.left) {
                this.setVelocity(WALK_SPEED, velY);
                this.facing = 1;
                isMoving = true;
            } else {
                this.setVelocity(velX * WALK_FRICTION, velY);
            }
        }

        if (input.jump && this.framesGrounded > 5 && !this.isStunned()) {
            this.changeVelocity(0, JUMP_SPEED, 0);
            this.framesGrounded = 0;
            this.jumping = true;
            this.jumpAt = now;
            this.jumpCuttable = true;
        } else {
            if (this.jumpCuttable && velY <= 0) this.jumpCuttable = false;
            if (this.jumpCuttable && !input.jumpHeld) {
                this.scaleVertical(JUMP.cut);
                this.jumpCuttable = false;
            }
            if (this.framesGrounded > 2) this.jumping = false;
        }
        if (input.strongDown && velY < 0 && !this.grounded) this.pull(JUMP.fastFall * GRAVITY * dt);

        const state = this.resolveState(input, velX, isMoving, blocking, now);
        if (state === "walk" || state === "walkBack") {
            const target = clamp(Math.abs(velX) / WALK_ANIM.refSpeed, WALK_ANIM.minSpeed, WALK_ANIM.maxSpeed);
            this.animSpeed = this.clipState === "walk" || this.clipState === "walkBack"
                ? lerp(this.animSpeed, target, WALK_ANIM.smoothing)
                : target;
            this.enterState(state, this.animSpeed);
        } else {
            const speed = state === "roll" || state === "rollBack" ? ROLL.clipSpeed : state === "block" ? (this.rig.melee?.blockClipSpeed ?? 1) : 1;
            this.enterState(state, speed);
        }
    }

    /**
     * Resta velocidad vertical a todas las piezas (gravedad extra).
     * @param {number} dv Velocidad a restar, m/s.
     */
    pull(dv) {
        this.changeVelocity(0, -dv, 1);
    }

    /**
     * Multiplica la velocidad vertical de todas las piezas por el mismo factor, para no deformar el ragdoll.
     * @param {number} factor Factor de la velocidad vertical.
     */
    scaleVertical(factor) {
        this.changeVelocity(0, 0, factor);
    }

    destroy() {
        this.rag.destroy();
        Box2D.destroy(this.scratch);
    }
}
