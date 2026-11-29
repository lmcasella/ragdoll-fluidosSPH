import { LEVEL } from "../level/level.js";
import { MATERIALS, SIGMA_W } from "../fluids/materials.js";
import { NEGLIGIBLE_EXTENT, RELATIVE_TOLERANCE, clamp, clampUnit } from "../core/math/scalar.js";
import { minmod, sampleUniformGrid, solveNewton } from "../core/math/numeric.js";
import { GRAVITY, WATER_DENSITY } from "../core/physics/constants.js";
import { mixtureViscosity } from "../core/physics/formulas.js";

/**
 * Densidad del agua de la ficha 3 (docs/design/15-quimica.md) a 20 °C (kg/m³) y pendiente de la densidad de la
 * solución con la concentración, 6,8 kg/m³ por 1 % m/m de H2SO4 (lineal hasta el 8 %). La densidad de la columna
 * es relativa al agua del modelo: `ρ_w (1 + 6,8 · (100 w) / 998,2)`, que con `w` = 0 vale `ρ_w`.
 */
const RHO_W_FICHA = 998.2;
const RHO_PER_PERCENT = 6.8;

const SQRT_G = Math.sqrt(GRAVITY);

/** Velocidad máxima física (m/s): frente de Ritter con h_max = 15 m, `2√(g h_max)`. */
const U_MAX = 2 * Math.sqrt(GRAVITY * 15);

/** Profundidad máxima de repeticiones de un subpaso con `dt/2` tras una altura negativa. */
const MAX_HALVINGS = 10;

/** Tope de barridos alternados de `consolidate` (#111). */
const MAX_CONSOLIDATE_SWEEPS = 8;

/** Iteraciones máximas y tolerancia relativa a la carga del Newton de `project` (arranca en `h`, donde `f = bs − b > 0`, y converge monótono). */
const PROJ_ITERATIONS = 40;
const PROJ_TOLERANCE = 1e-10;

/**
 * Datos del campo de alturas (docs/design/14-agua.md §14.3): `dx` (m), `cfl`, `maxSubsteps`, `hDry` (m),
 * `hMin` (m, espesor mínimo de una película mojada, invariante I4 de §14.16 G), `manning` (s/m^(1/3)),
 * `ambientT` (°C) y `draw` (datos de dibujo: `color` y
 * `lineColor` RGB del relleno y de la línea de superficie, `lineWidth` el grosor de la línea en píxeles).
 */
export const WATER_FIELD = {
    dx: 0.1,
    cfl: 0.45,
    maxSubsteps: 32,
    hDry: 1e-3,
    hMin: 1.85e-3,
    manning: 0.012,
    ambientT: 20,
    draw: { color: [40, 120, 255], lineColor: [170, 220, 255], lineWidth: 2 },
};

let projH = 0;
let projU = 0;

/** Datos del Newton de `project`: `dynamicHead` es `q² / (2 g)` (m³) y `totalHead` la carga total sobre la cota de la cara (m). Se reutiliza en cada llamada. */
const projectionProblem = { dynamicHead: 0, totalHead: 0 };

/**
 * Paso de Newton de la carga específica de `project` en la altura `depth` (m).
 * @param {number} depth altura de agua, en m
 * @param {{ dynamicHead: number, totalHead: number }} problem datos del problema
 * @returns {number} `f(depth) / f'(depth)`, en m
 */
function projectionStep(depth, problem) {
    const velocityHead = problem.dynamicHead / (depth * depth);
    return (depth + velocityHead - problem.totalHead) / (1 - (2 * velocityHead) / depth);
}

/**
 * Proyecta el estado `(h, u)` sobre el lecho `b` a la cota de cara `bs` conservando la carga total y el caudal
 * `q = h·u` (Newton en la rama del régimen del lado; estrangulado si la carga no alcanza). Deja el resultado en
 * `projH` y `projU`. El llamador lo invoca solo con `bs > b`, `h` sobre el umbral seco y `u ≠ 0`; en los demás
 * casos queda la reconstrucción hidrostática.
 */
function project(h, u, b, bs) {
    const q = h * u;
    const E = h + b + (u * u) / (2 * GRAVITY) - bs;
    if (E <= 0) {
        projH = 0;
        projU = 0;
        return;
    }
    if (E * E * E <= (27 / 8) * ((q * q) / GRAVITY)) {
        const hs = Math.min(h, (2 / 3) * E);
        projH = hs;
        projU = Math.sign(u) * Math.sqrt(GRAVITY * hs);
        return;
    }
    projectionProblem.dynamicHead = (q * q) / (2 * GRAVITY);
    projectionProblem.totalHead = E;
    const x = solveNewton(projectionStep, h, projectionProblem, PROJ_TOLERANCE * E, PROJ_ITERATIONS);
    const hs = Math.min(h, x);
    projH = hs;
    projU = q / hs;
}

/**
 * Agua del nivel como campo de alturas: Saint-Venant 1D conservativo con lecho variable, volúmenes finitos
 * HLL, reconstrucción hidrostática (Audusse et al., 2004), MUSCL con minmod y SSP-RK2. Es JS puro: no usa
 * `Box2D`. Unidades: metros, segundos, rebanada 2D con `σ_w` = `SIGMA_W`.
 *
 * `h` (m), `q` (m²/s), `E` (J/m), `M` (m) y `A` (kg/m, masa de H2SO4 de la columna, #98) son los arreglos de
 * estado; `A` no se recorta nunca: el recorte a `[0, w_a]` vale solo al calcular propiedades. `b` es el lecho, `d` el
 * desplazamiento por cuerpos (cero hasta #74) y `boiled` los J pendientes de vaporización.
 * `stats` cuenta los subpasos, las repeticiones con `dt/2` (`halvings`), las activaciones del tope de
 * subpasos (`capHits`), el `h` mínimo aceptado (`minH`) y la cantidad de movimiento que se anuló en celdas
 * secas (`droppedMomentum`, ΣΔq·dx), `sourced` (m², agua sumada por `rise`) y `floorCut` (lo quitado por `raiseFloor`).
 * `[i0, i1)` es el span activo (ver `setSpan`); las sumas de volumen y compañía recorren todo `[0, N)`.
 */
export class ShallowWater {
    constructor(level = LEVEL, config = WATER_FIELD) {
        this.level = level;
        this.config = config;
        const { minX, maxX } = level.bounds;
        this.dx = config.dx;
        this.x0 = minX;
        this.N = Math.round((maxX - minX) / config.dx);
        const N = this.N;
        const make = (n = N) => new Float64Array(n);
        this.b = make();
        this.h = make();
        this.q = make();
        this.E = make();
        this.M = make();
        this.A = make();
        this.d = make();
        this.boiled = make();
        this.saved = { h: make(), q: make(), E: make(), M: make(), A: make() };
        this.stage = { h: make(), q: make(), E: make(), M: make(), A: make() };
        this.rate = { h: make(), q: make(), E: make(), M: make(), A: make() };
        this.ext = { H: make(N + 2), ETA: make(N + 2), U: make(N + 2), SH: make(N + 2), SETA: make(N + 2), SU: make(N + 2) };
        this.face = {
            hL: make(N + 1),
            hR: make(N + 1),
            bL: make(N + 1),
            bR: make(N + 1),
            fm: make(N + 1),
            fqL: make(N + 1),
            fqR: make(N + 1),
            fE: make(N + 1),
            fM: make(N + 1),
            fA: make(N + 1),
        };
        this.cWater = MATERIALS.water.c;
        this.lnMuWater = Math.log(MATERIALS.water.mu);
        this.lnMuHoney = Math.log(MATERIALS.honey.mu);
        this.sgHoney = MATERIALS.honey.SG;
        this.sgAcid = MATERIALS.acid.SG;
        this.wAcid = MATERIALS.acid.species.H2SO4;
        this.sigmaWater = MATERIALS.water.sigmaE;
        this.sigmaAcid = MATERIALS.acid.sigmaE;
        this.bedLevel = this.bedOf(level);
        this.bed0 = this.bedLevel;
        this.start = null;
        this.reset();
    }

    /** Lecho (m) de cada columna para `level`: la cara superior más alta de sus sólidos `floor` que cubren la columna. */
    bedOf(level) {
        const bed = new Float64Array(this.N);
        for (let i = 0; i < this.N; i++) {
            const xc = this.center(i);
            let top = 0;
            for (const s of level.solids) {
                if (s.kind === "floor" && Math.abs(xc - s.x) <= s.w / 2) top = Math.max(top, s.y + s.h / 2);
            }
            bed[i] = top;
        }
        return bed;
    }

    /** Pasa a los datos de `level` (mismos límites que los del constructor): su lecho y su pileta, si tiene. Reinicia el campo. */
    setLevel(level) {
        this.level = level;
        this.bedLevel = this.bedOf(level);
        this.setStart(null);
    }

    /** Coordenada x del centro de la celda `i` (m). */
    center(i) {
        return this.x0 + (i + 0.5) * this.dx;
    }

    /**
     * Cambia con qué arranca la ronda: `null` (el lecho del nivel y la pileta) o { surface } (lecho plano en y = 0 y agua hasta
     * surface m en todo el ancho, el mapa del ascenso). Reinicia el campo.
     */
    setStart(start) {
        this.start = start;
        this.bed0 = start ? new Float64Array(this.N) : this.bedLevel;
        this.reset();
    }

    /**
     * Vuelve al estado asentado: lecho original, span completo, lago en `pool.surface` entre `x1` y `x2`, `q` = 0, `T`
     * ambiente, sin miel ni ácido.
     */
    reset() {
        const { N, level, config } = this;
        const pool = level.pool;
        this.b.set(this.bed0);
        this.i0 = 0;
        this.i1 = N;
        for (let i = 0; i < N; i++) {
            const xc = this.center(i);
            const wet = this.start || (pool && xc > pool.x1 && xc < pool.x2);
            this.h[i] = wet ? Math.max(0, (this.start?.surface ?? pool.surface) - this.b[i]) : 0;
            this.q[i] = 0;
            this.E[i] = SIGMA_W * this.cWater * this.h[i] * config.ambientT;
            this.M[i] = 0;
            this.A[i] = 0;
            this.d[i] = 0;
            this.boiled[i] = 0;
        }
        this.stats = {
            steps: 0,
            substeps: 0,
            halvings: 0,
            capHits: 0,
            minH: Infinity,
            droppedMomentum: 0,
            sourced: 0,
            floorCut: { volume: 0, momentum: 0, energy: 0, honey: 0, acid: 0 },
        };
    }

    /**
     * Angosta el span activo a las columnas cuyo centro está entre `x1` y `x2` (m); nunca lo ensancha. Las columnas de
     * afuera quedan congeladas: conservan su contenido y las sumas de `volume()` y compañía las siguen contando, pero no se
     * integran, no se muestrean y no reciben depósitos. Las caras del span son paredes reflectivas.
     */
    setSpan(x1, x2) {
        const first = Math.ceil((x1 - this.x0) / this.dx - RELATIVE_TOLERANCE);
        const last = Math.floor((x2 - this.x0) / this.dx + RELATIVE_TOLERANCE);
        this.i0 = Math.max(this.i0, first);
        this.i1 = Math.min(this.i1, last);
    }

    /**
     * Sube el lecho del span a `y` donde esté más bajo. Lo que queda bajo el nuevo lecho se quita de la columna
     * proporcionalmente (`h`, `q`, `E`, `M` y `A`) y se suma a `stats.floorCut`; mantiene `η` donde `h ≥ Δ`.
     */
    raiseFloor(y) {
        const { b, h, q, E, M, A, dx } = this;
        const cut = this.stats.floorCut;
        for (let i = this.i0; i < this.i1; i++) {
            if (b[i] >= y) continue;
            const delta = y - b[i];
            b[i] = y;
            const hh = h[i];
            if (hh <= 0) continue;
            const take = Math.min(hh, delta);
            const lost = take / hh;
            const keep = 1 - lost;
            cut.volume += take * dx;
            cut.momentum += q[i] * lost * dx;
            cut.energy += E[i] * lost * dx;
            cut.honey += M[i] * lost * dx;
            cut.acid += A[i] * lost * dx;
            h[i] = hh - take;
            q[i] *= keep;
            E[i] *= keep;
            M[i] *= keep;
            A[i] *= keep;
        }
    }

    /**
     * Fuente de agua de la inundación del ascenso: suma `dh` (m) a toda columna del span con lecho bajo `eta`, a la
     * temperatura ambiente. Cada columna de lecho `b` recibe en total `η* − b`. Suma `dh · dx` a `stats.sourced` (m²).
     */
    rise(dh, eta) {
        const { b, h, E, dx } = this;
        const heat = SIGMA_W * this.cWater * dh * this.config.ambientT;
        for (let i = this.i0; i < this.i1; i++) {
            if (b[i] >= eta) continue;
            h[i] += dh;
            E[i] += heat;
            this.stats.sourced += dh * dx;
        }
    }

    /** Velocidad de la columna `i` (m/s), desingularizada como en Kurganov y Petrova (2007). */
    uOf(i) {
        const h = this.h[i];
        const hd = this.config.hDry;
        return (2 * h * this.q[i]) / (h * h + Math.max(h * h, hd * hd));
    }

    /** Fracción volumétrica de miel `X_v = M/h` de la columna `i` (0 en columnas secas). */
    honeyFraction(i) {
        const h = this.h[i];
        if (h < this.config.hDry) return 0;
        return clampUnit(this.M[i] / h);
    }

    /**
     * Fracción másica de H2SO4 de la columna `i` sin recortar, `w = A / m_col` con
     * `m_col = σ_w (h + (SG_a − 1) V_a + (SG_h − 1) M)` y `V_a = A / (SG_a σ_w w_a)` (mezcla ideal, #98). Vale 0
     * si la columna está seca; es lo que vigila el principio del máximo.
     */
    acidRatio(i) {
        return this.acidRatioAtDepth(i, this.h[i]);
    }

    /**
     * Lo mismo que `acidRatio(i)` pero con el espesor `depth` (m) en lugar de `h[i]`, con el mismo `A` y `M`: la
     * fracción que tendría la columna si perdiera agua pura (docs/design/14-agua.md §14.8).
     */
    acidRatioAtDepth(i, depth) {
        if (depth <= this.config.hDry) return 0;
        const va = this.A[i] / (this.sgAcid * SIGMA_W * this.wAcid);
        return this.A[i] / (SIGMA_W * (depth + (this.sgAcid - 1) * va + (this.sgHoney - 1) * this.M[i]));
    }

    /** Fracción másica de H2SO4 de la columna `i` recortada a `[0, w_a]`, la que usan las propiedades. */
    acidFraction(i) {
        return clamp(this.acidRatio(i), 0, this.wAcid);
    }

    /** Viscosidad dinámica de la mezcla (Pa·s), regla logarítmica `ln μ = X ln μ_miel + (1 − X) ln μ_agua`. */
    muOf(i) {
        const X = this.honeyFraction(i);
        if (X === 0) return MATERIALS.water.mu;
        return mixtureViscosity(X, this.lnMuHoney, this.lnMuWater);
    }

    /** Temperatura de la columna `i` (°C). */
    temperatureOf(i) {
        const h = this.h[i];
        if (h < this.config.hDry) return this.config.ambientT;
        return this.E[i] / (SIGMA_W * this.cWater * h);
    }

    /** Interpolación lineal entre centros de celda de `fn(i)` en `x`, sin extrapolar. */
    sample(x, fn) {
        return sampleUniformGrid(x, this.x0, this.dx, this.i0, this.i1 - 1, fn);
    }

    /** Altura de la superficie `η = b + h` en `x` (m); en columnas secas es el lecho. */
    surfaceAt(x) {
        return this.sample(x, (i) => this.b[i] + this.h[i]);
    }

    /** Espesor de agua `h` en `x` (m). */
    depthAt(x) {
        return this.sample(x, (i) => this.h[i]);
    }

    /** Velocidad horizontal del agua en `x` (m/s). */
    velocityAt(x) {
        return this.sample(x, (i) => this.uOf(i));
    }

    /**
     * Densidad de la columna `ρ_col = ρ_w (1 + 6,8 · (100 w) / 998,2 + (SG_miel − 1) X_v)` en `x` (kg/m³), con `w`
     * la fracción másica de H2SO4 (ficha 3, lineal hasta el 8 %).
     */
    densityAt(x) {
        return this.sample(
            x,
            (i) => WATER_DENSITY * (1 + (RHO_PER_PERCENT * 100 * this.acidFraction(i)) / RHO_W_FICHA + (this.sgHoney - 1) * this.honeyFraction(i)),
        );
    }

    /** Fracción másica de H2SO4 recortada en `x`. */
    acidFractionAt(x) {
        return this.sample(x, (i) => this.acidFraction(i));
    }

    /** Conductividad eléctrica (S/m) en `x`, lineal en `w` entre la del agua y la del ácido al 8 % (ficha 3). */
    conductivityAt(x) {
        const k = (this.sigmaAcid - this.sigmaWater) / this.wAcid;
        return this.sigmaWater + k * this.acidFractionAt(x);
    }

    /** Viscosidad dinámica de la mezcla en `x` (Pa·s). */
    viscosityAt(x) {
        return this.sample(x, (i) => this.muOf(i));
    }

    /** Temperatura del agua en `x` (°C). */
    temperatureAt(x) {
        return this.sample(x, (i) => this.temperatureOf(i));
    }

    /** Volumen por ancho `Σ h dx` (m²). */
    volume() {
        let sum = 0;
        for (let i = 0; i < this.N; i++) sum += this.h[i];
        return sum * this.dx;
    }

    /** Cantidad de movimiento por ancho `Σ q dx` (m³/s). */
    momentum() {
        let sum = 0;
        for (let i = 0; i < this.N; i++) sum += this.q[i];
        return sum * this.dx;
    }

    /** Energía térmica `Σ E dx` (J). */
    energy() {
        let sum = 0;
        for (let i = 0; i < this.N; i++) sum += this.E[i];
        return sum * this.dx;
    }

    /** Volumen de miel `Σ M dx` (m²). */
    honey() {
        let sum = 0;
        for (let i = 0; i < this.N; i++) sum += this.M[i];
        return sum * this.dx;
    }

    /** Masa de H2SO4 `Σ A dx` (kg). */
    acid() {
        let sum = 0;
        for (let i = 0; i < this.N; i++) sum += this.A[i];
        return sum * this.dx;
    }

    /**
     * Suma una fuente en `x` repartida entre las dos celdas vecinas con pesos lineales (cloud-in-cell):
     * `area` (m²), `momentum` (`Σ SG A v_x`, m³/s), `energy` (J), `honey` (m²) y `acid` (kg de H2SO4). Se aplica
     * en el acto: equivale a acumularla y sumarla al principio de `step`, porque nada corre entre ambos.
     */
    deposit(x, area, momentum, energy, honey, acid = 0) {
        const { i0, i1, dx } = this;
        const s = (x - this.x0) / dx - 0.5;
        const i = Math.floor(s);
        const w1 = s - i;
        const targets = [[clamp(i, i0, i1 - 1), 1 - w1], [clamp(i + 1, i0, i1 - 1), w1]];
        for (const [c, w] of targets) {
            this.h[c] += (w * area) / dx;
            this.q[c] += (w * momentum) / dx;
            this.E[c] += (w * energy) / dx;
            this.M[c] += (w * honey) / dx;
            this.A[c] += (w * acid) / dx;
        }
    }

    /** Suma `dq` (m²/s) al caudal de la columna `i`. */
    addMomentum(i, dq) {
        this.q[i] += dq;
    }

    /**
     * Calcula en `rate` la derivada temporal del estado `(h, q, E, M, A)` y devuelve la mayor velocidad de onda
     * `max(|S_L|, |S_R|)` sobre las caras (m/s). Los escalares `E`, `M` y `A` usan upwind sobre el flujo de masa.
     */
    evaluate(h, q, E, M, A) {
        const { i0, i1, dx, b, d, rate } = this;
        const hd = this.config.hDry;
        const { H, ETA, U, SH, SETA, SU } = this.ext;
        const { hL, hR, bL, bR, fm, fqL, fqR, fE, fM, fA } = this.face;
        for (let i = i0; i < i1; i++) {
            const k = i + 1;
            const hh = h[i];
            H[k] = hh;
            ETA[k] = b[i] + d[i] + hh;
            U[k] = (2 * hh * q[i]) / (hh * hh + Math.max(hh * hh, hd * hd));
        }
        H[i0] = H[i0 + 1];
        ETA[i0] = ETA[i0 + 1];
        U[i0] = -U[i0 + 1];
        H[i1 + 1] = H[i1];
        ETA[i1 + 1] = ETA[i1];
        U[i1 + 1] = -U[i1];
        for (let k = i0 + 1; k <= i1; k++) {
            if (H[k] < hd || H[k - 1] < hd || H[k + 1] < hd) {
                SH[k] = 0;
                SETA[k] = 0;
                SU[k] = 0;
            } else {
                const lim = 2 * H[k];
                SETA[k] = clamp(minmod(ETA[k] - ETA[k - 1], ETA[k + 1] - ETA[k]), -lim, lim);
                SH[k] = SETA[k];
                SU[k] = minmod(U[k] - U[k - 1], U[k + 1] - U[k]);
            }
        }
        let smax = 0;
        for (let f = i0; f <= i1; f++) {
            const hRf = H[f + 1] - SH[f + 1] / 2;
            const bRf = ETA[f + 1] - SETA[f + 1] / 2 - hRf;
            const uRf = U[f + 1] - SU[f + 1] / 2;
            let hLf, bLf, uLf, hRv = hRf, bRv = bRf, uRv = uRf;
            if (f === i0) {
                hLf = hRf;
                bLf = bRf;
                uLf = -uRf;
            } else {
                hLf = H[f] + SH[f] / 2;
                bLf = ETA[f] + SETA[f] / 2 - hLf;
                uLf = U[f] + SU[f] / 2;
            }
            if (f === i1) {
                hRv = hLf;
                bRv = bLf;
                uRv = -uLf;
            }
            hL[f] = hLf;
            hR[f] = hRv;
            bL[f] = bLf;
            bR[f] = bRv;
            const bs = Math.max(bLf, bRv);
            const hLh = Math.max(0, hLf + bLf - bs);
            const hRh = Math.max(0, hRv + bRv - bs);
            let hLs = hLh;
            let uLs = uLf;
            let hRs = hRh;
            let uRs = uRv;
            if (bs > bLf && hLf > hd && uLf !== 0) {
                project(hLf, uLf, bLf, bs);
                hLs = projH;
                uLs = projU;
            }
            if (bs > bRv && hRv > hd && uRv !== 0) {
                project(hRv, uRv, bRv, bs);
                hRs = projH;
                uRs = projU;
            }
            const qLs = hLs * uLs;
            const qRs = hRs * uRs;
            const rl = Math.sqrt(hLs);
            const rr = Math.sqrt(hRs);
            const cL = SQRT_G * rl;
            const cR = SQRT_G * rr;
            let sL, sR;
            if (hLs <= NEGLIGIBLE_EXTENT && hRs <= NEGLIGIBLE_EXTENT) {
                sL = 0;
                sR = 0;
            } else if (hRs <= NEGLIGIBLE_EXTENT) {
                sL = uLs - cL;
                sR = uLs + 2 * cL;
            } else if (hLs <= NEGLIGIBLE_EXTENT) {
                sL = uRs - 2 * cR;
                sR = uRs + cR;
            } else {
                const uRoe = (rl * uLs + rr * uRs) / (rl + rr);
                const cRoe = Math.sqrt((GRAVITY * (hLs + hRs)) / 2);
                sL = Math.min(uLs - cL, uRoe - cRoe);
                sR = Math.max(uRs + cR, uRoe + cRoe);
            }
            smax = Math.max(smax, Math.abs(sL), Math.abs(sR));
            const flM = qLs;
            const frM = qRs;
            const flQ = hLs > NEGLIGIBLE_EXTENT ? qLs * uLs + 0.5 * GRAVITY * hLs * hLs : 0;
            const frQ = hRs > NEGLIGIBLE_EXTENT ? qRs * uRs + 0.5 * GRAVITY * hRs * hRs : 0;
            let gM, gQ;
            if (sL >= 0) {
                gM = flM;
                gQ = flQ;
            } else if (sR <= 0) {
                gM = frM;
                gQ = frQ;
            } else {
                const inv = 1 / (sR - sL);
                gM = (sR * flM - sL * frM + sL * sR * (hRs - hLs)) * inv;
                gQ = (sR * flQ - sL * frQ + sL * sR * (qRs - qLs)) * inv;
            }
            fm[f] = gM;
            fqL[f] = gQ + 0.5 * GRAVITY * (hLf * hLf - hLs * hLs);
            fqR[f] = gQ + 0.5 * GRAVITY * (hRv * hRv - hRs * hRs);
            if (f === i0 || f === i1) {
                fE[f] = 0;
                fM[f] = 0;
                fA[f] = 0;
            } else if (gM >= 0) {
                const c = f - 1;
                const s = h[c] > 0 ? gM / h[c] : 0;
                fE[f] = s * E[c];
                fM[f] = s * M[c];
                fA[f] = s * A[c];
            } else {
                const s = h[f] > 0 ? gM / h[f] : 0;
                fE[f] = s * E[f];
                fM[f] = s * M[f];
                fA[f] = s * A[f];
            }
        }
        for (let i = i0; i < i1; i++) {
            const sc = -GRAVITY * ((hR[i] + hL[i + 1]) / 2) * (bL[i + 1] - bR[i]);
            rate.h[i] = -(fm[i + 1] - fm[i]) / dx;
            rate.q[i] = -(fqL[i + 1] - fqR[i] - sc) / dx;
            rate.E[i] = -(fE[i + 1] - fE[i]) / dx;
            rate.M[i] = -(fM[i + 1] - fM[i]) / dx;
            rate.A[i] = -(fA[i + 1] - fA[i]) / dx;
        }
        return smax;
    }

    /**
     * Mayor velocidad de onda `|u| + c` sobre las celdas mojadas (m/s), sin calcular flujos.
     */
    maxSpeed(h, q) {
        const { i0, i1 } = this;
        const hd = this.config.hDry;
        let smax = 0;
        for (let i = i0; i < i1; i++) {
            const hh = h[i];
            if (hh <= NEGLIGIBLE_EXTENT) continue;
            const u = (2 * hh * q[i]) / (hh * hh + Math.max(hh * hh, hd * hd));
            smax = Math.max(smax, Math.abs(u) + Math.sqrt(GRAVITY * hh));
        }
        return smax;
    }

    /**
     * Anula `q` en las columnas secas del estado `s`, suma lo anulado a `stats.droppedMomentum`, y devuelve
     * `false` si alguna altura es negativa (las negativas por redondeo, hasta 10⁻¹², se llevan a 0).
     */
    settle(s) {
        const { i0, i1, dx } = this;
        const hd = this.config.hDry;
        let ok = true;
        for (let i = i0; i < i1; i++) {
            if (s.h[i] < 0) {
                if (s.h[i] > -NEGLIGIBLE_EXTENT) s.h[i] = 0;
                else ok = false;
            }
            if (s.h[i] < hd && s.q[i] !== 0) {
                this.stats.droppedMomentum += s.q[i] * dx;
                s.q[i] = 0;
            }
        }
        return ok;
    }

    /**
     * Impone el espesor mínimo de película (#111): toda columna con `0 < h < hMin` y una vecina mojada le pasa todo
     * su contenido (`h`, `q`, `E`, `M`, `A`) a la vecina de mayor `h` (empate: la de menor `η = b + d + h`).
     * Barre en sentidos alternados hasta que nada cambia, con tope `MAX_CONSOLIDATE_SWEEPS`. Después anula `q` en
     * las columnas con `h < hDry`. Conserva exactamente las cinco sumas salvo la cantidad de movimiento anulada,
     * que va a `stats.droppedMomentum`.
     */
    consolidate() {
        const { i0, i1, h, q, E, M, A, b, d, dx } = this;
        const { hMin, hDry } = this.config;
        for (let sweep = 0; sweep < MAX_CONSOLIDATE_SWEEPS; sweep++) {
            const forward = sweep % 2 === 0;
            let changed = false;
            for (let n = i0; n < i1; n++) {
                const i = forward ? n : i0 + i1 - 1 - n;
                const hh = h[i];
                if (!(hh > 0 && hh < hMin)) continue;
                const hl = i > i0 ? h[i - 1] : 0;
                const hr = i < i1 - 1 ? h[i + 1] : 0;
                if (hl <= 0 && hr <= 0) continue;
                let j;
                if (hl > hr) j = i - 1;
                else if (hr > hl) j = i + 1;
                else j = b[i - 1] + d[i - 1] + hl <= b[i + 1] + d[i + 1] + hr ? i - 1 : i + 1;
                h[j] += hh;
                q[j] += q[i];
                E[j] += E[i];
                M[j] += M[i];
                A[j] += A[i];
                h[i] = 0;
                q[i] = 0;
                E[i] = 0;
                M[i] = 0;
                A[i] = 0;
                changed = true;
            }
            if (!changed) break;
        }
        for (let i = i0; i < i1; i++) {
            if (h[i] < hDry && q[i] !== 0) {
                this.stats.droppedMomentum += q[i] * dx;
                q[i] = 0;
            }
        }
    }

    /** Un subpaso SSP-RK2 de `dt`; devuelve `false` (sin cambiar el estado) si algún `h` quedó negativo. */
    attempt(dt) {
        const { i0, i1, h, q, E, M, A, stage, rate } = this;
        this.evaluate(h, q, E, M, A);
        for (let i = i0; i < i1; i++) {
            stage.h[i] = h[i] + dt * rate.h[i];
            stage.q[i] = q[i] + dt * rate.q[i];
            stage.E[i] = E[i] + dt * rate.E[i];
            stage.M[i] = M[i] + dt * rate.M[i];
            stage.A[i] = A[i] + dt * rate.A[i];
        }
        if (!this.settle(stage)) return false;
        this.evaluate(stage.h, stage.q, stage.E, stage.M, stage.A);
        for (let i = i0; i < i1; i++) {
            stage.h[i] = 0.5 * (h[i] + stage.h[i] + dt * rate.h[i]);
            stage.q[i] = 0.5 * (q[i] + stage.q[i] + dt * rate.q[i]);
            stage.E[i] = 0.5 * (E[i] + stage.E[i] + dt * rate.E[i]);
            stage.M[i] = 0.5 * (M[i] + stage.M[i] + dt * rate.M[i]);
            stage.A[i] = 0.5 * (A[i] + stage.A[i] + dt * rate.A[i]);
        }
        if (!this.settle(stage)) return false;
        this.friction(stage, dt);
        this.settle(stage);
        for (let i = i0; i < i1; i++) {
            h[i] = stage.h[i];
            q[i] = stage.q[i];
            E[i] = stage.E[i];
            M[i] = stage.M[i];
            A[i] = stage.A[i];
            this.stats.minH = Math.min(this.stats.minH, h[i]);
        }
        return true;
    }

    /** Fricción de fondo semi-implícita (Manning y película laminar) sobre `q` del estado `s`. */
    friction(s, dt) {
        const { i0, i1, config } = this;
        const n2 = config.manning * config.manning;
        const nuWater = MATERIALS.water.mu / WATER_DENSITY;
        for (let i = i0; i < i1; i++) {
            const hh = s.h[i];
            if (hh < config.hDry) continue;
            const inv = 1 / hh;
            const u = s.q[i] * inv;
            const X = clampUnit(s.M[i] * inv);
            const nu = X === 0 ? nuWater : mixtureViscosity(X, this.lnMuHoney, this.lnMuWater) / (WATER_DENSITY * (1 + (this.sgHoney - 1) * X));
            const kappa = (GRAVITY * n2 * Math.abs(u) * inv) / Math.cbrt(hh) + 3 * nu * inv * inv;
            s.q[i] /= 1 + dt * kappa;
        }
    }

    /** Avanza un subpaso de `dt`; si da `h < 0` lo repite en dos mitades, hasta `MAX_HALVINGS` niveles. */
    advance(dt, depth = 0) {
        const { saved, h, q, E, M, A } = this;
        saved.h.set(h);
        saved.q.set(q);
        saved.E.set(E);
        saved.M.set(M);
        saved.A.set(A);
        if (this.attempt(dt)) return;
        h.set(saved.h);
        q.set(saved.q);
        E.set(saved.E);
        M.set(saved.M);
        A.set(saved.A);
        if (depth >= MAX_HALVINGS) throw new Error("ShallowWater: h negativa con dt mínimo");
        this.stats.halvings++;
        this.advance(dt / 2, depth + 1);
        this.advance(dt / 2, depth + 1);
    }

    /**
     * Avanza un paso fijo `dt` con `n = ceil(dt · S_max / (CFL · dx))` subpasos, con tope `maxSubsteps`: al
     * llegar al tope se recorta `|u|` a `U_MAX` y se cuenta en `stats.capHits`.
     */
    step(dt) {
        const { i0, i1, h, q, config } = this;
        this.settle(this);
        const smax = this.maxSpeed(h, q);
        let n = Math.max(1, Math.ceil((dt * smax) / (config.cfl * this.dx)));
        if (n > config.maxSubsteps) {
            n = config.maxSubsteps;
            this.stats.capHits++;
            for (let i = i0; i < i1; i++) {
                const hh = h[i];
                const lim = hh * U_MAX;
                if (Math.abs(q[i]) > lim) q[i] = Math.sign(q[i]) * lim;
            }
        }
        const sub = dt / n;
        for (let s = 0; s < n; s++) this.advance(sub);
        this.consolidate();
        this.stats.steps++;
        this.stats.substeps += n;
    }
}
