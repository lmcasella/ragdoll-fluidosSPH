import { tintOf } from "../core/color.js";
import { interfaceUnit } from "../core/interfaceScale.js";
import { QUARTER_TURN, TAU, clamp, clampUnit } from "../core/math/scalar.js";
import { WEAPON_GLYPHS, WEAPON_GLYPH_SIDE } from "../ui/weaponGlyphs.js";

/**
 * Medidas de la rueda en px de referencia de la interfaz (1920 × 1080, `docs/design/18-interfaz.md` §3.11): lado de la
 * caja y margen con el borde de la pantalla, radios del fondo, del anillo de sectores, del sector apuntado y de los íconos
 * (el ícono del sector apuntado se corre `selectedIconShift` hacia afuera), separación angular por lado en grados, grosor de
 * las franjas y de los bordes, radio del anillo punteado de cancelar y su medio lado de la ✕.
 */
const WHEEL = {
    box: 300,
    screenMargin: 16,
    backRadius: 124,
    innerRadius: 46,
    outerRadius: 118,
    selectedRadius: 132,
    iconRadius: 82,
    selectedIconShift: 6,
    sectorGapDegrees: 2.2,
    stripeWidth: 6,
    sectorBorderWidth: 1.5,
    cancelRadius: 30,
    cancelDashCount: 24,
    cancelLineWidth: 2,
    cancelCrossHalf: 5,
    cancelCrossWidth: 2.6,
};

/** Íconos y barras de tanque, en px de referencia: lado del ícono normal y del apuntado, subida del ícono y barra de tanque. */
const ICON = { size: 40, selectedSize: 46, lift: 6 };

/** Barra de tanque bajo el ícono, en px de referencia: ancho, alto, distancia bajo el pie del ícono y grosor del borde. */
const TANK_BAR = { width: 40, height: 6, overlap: 2, borderWidth: 1 };

/** Insignia del jugador (J1, J2), en px de referencia: lado, esquina de la caja, radio de la esquina, tamaño de letra, resolución del texto y ancla del texto (0,5: centrado). */
const BADGE = { side: 28, cornerOffset: 28, radius: 4, fontSize: 15, textResolution: 2, anchor: 0.5 };

/** Tinte `0xRRGGBB` de cada color de la interfaz que usa la rueda (tokens de `src/ui/ui.css`); `panel` es también la tinta oscura sobre el sector apuntado. */
const COLORS = {
    panel: tintOf(11, 12, 19),
    lineTwo: 0xffffff,
    textTwo: tintOf(180, 184, 200),
    textThree: tintOf(115, 120, 137),
    emptySector: tintOf(91, 95, 108),
    black: 0x000000,
    white: 0xffffff,
};

/** Alfas de los rellenos y trazos de la rueda. */
const ALPHA = {
    back: 0.35,
    panel: 0.86,
    lineTwo: 0.24,
    tankBack: 0.55,
    tankBackSelected: 0.45,
    tankBorderSelected: 0.6,
    emptyIcon: 0.35,
};

/** Fuente de la insignia: la familia de los números de la interfaz. */
const BADGE_FONT = "Chakra Petch, Segoe UI, sans-serif";

/** Grados de una vuelta, para escribir los ángulos de la rueda en grados. */
const FULL_TURN_DEGREES = 360;

/** Grados a radianes. */
function degreesToRadians(degrees) {
    return (degrees / FULL_TURN_DEGREES) * TAU;
}

/**
 * Radio del hueco central de la rueda en px de pantalla: dentro de él el stick o el mouse cancelan.
 * @param {number} screenWidth ancho de la pantalla, en px
 * @param {number} screenHeight alto de la pantalla, en px
 * @returns {number}
 */
export function wheelInnerRadius(screenWidth, screenHeight) {
    return WHEEL.innerRadius * interfaceUnit(screenWidth, screenHeight);
}

/**
 * Centro de la rueda en px de pantalla: el torso, corrido lo justo para que la rueda entre entera en la pantalla. Lo usan el
 * dibujo y la lectura del mouse, para que el sector apuntado sea el que está bajo el cursor.
 * @param {{x: number, y: number, width: number, height: number}} screen torso en px de pantalla (Y hacia abajo) y tamaño de la pantalla, en px
 * @param {{x: number, y: number}} [out] objeto donde escribir el resultado, para no crear uno por frame
 * @returns {{x: number, y: number}} `out`
 */
export function wheelCenter(screen, out = { x: 0, y: 0 }) {
    const unit = interfaceUnit(screen.width, screen.height);
    const reach = (WHEEL.box / 2 + WHEEL.screenMargin) * unit;
    out.x = clamp(screen.x, reach, screen.width - reach);
    out.y = clamp(screen.y, reach, screen.height - reach);
    return out;
}

/**
 * Rueda de armas de cada jugador (`docs/design/18-interfaz.md` §3.11, `docs/design/10-controles.md`): un nodo por
 * jugador con un `PIXI.Graphics` que se limpia y se redibuja mientras está abierta, un glifo de arma por material
 * (creado la primera vez que aparece y teñido con `tint`) y la insignia J1/J2 (Object Pool). Se dibuja en px de
 * referencia con el centro en el origen y el nodo se escala a la unidad `--u` de la interfaz: tiene tamaño fijo en pantalla,
 * sin importar el zoom de la cámara. Va en la capa superpuesta, dentro del mundo, y compensa el zoom y la posición de la cámara. Los
 * sectores van en orden, el primero arriba y los demás en sentido horario.
 */
export class WeaponWheelView {
    /**
     * @param {object} options
     * @param {PIXI.Container} options.parent contenedor superpuesto, dentro de `world`
     * @param {PIXI.Container} options.world contenedor de la cámara: su escala (zoom) y su posición se compensan para dibujar en pantalla
     * @param {number[]} options.playerTints tinte `0xRRGGBB` de cada jugador, en orden
     */
    constructor({ parent, world, playerTints }) {
        this.world = world;
        this.playerTints = playerTints;
        this.center = { x: 0, y: 0 };
        this.wheels = Array.from({ length: playerTints.length }, (_unused, playerIndex) => {
            const node = new PIXI.Container();
            node.visible = false;
            parent.addChild(node);
            const graphics = new PIXI.Graphics();
            node.addChild(graphics);
            const badge = new PIXI.Text({
                text: `J${playerIndex + 1}`,
                style: { fontFamily: BADGE_FONT, fontWeight: "700", fontSize: BADGE.fontSize, fill: COLORS.panel },
                resolution: BADGE.textResolution,
            });
            badge.anchor.set(BADGE.anchor);
            const badgeCenter = BADGE.cornerOffset + BADGE.side / 2 - WHEEL.box / 2;
            badge.position.set(badgeCenter, badgeCenter);
            node.addChild(badge);
            return { node, graphics, badge, glyphs: new Map() };
        });
    }

    /**
     * Dibuja la rueda del jugador `playerIndex` centrada en el torso, a tamaño fijo de pantalla y entera dentro de ella.
     * @param {number} playerIndex jugador (0 = J1)
     * @param {{x: number, y: number, width: number, height: number}} screen torso en px de pantalla (Y hacia abajo) y
     *   tamaño de la pantalla, en px
     * @param {{icon: string, color: number[], fill: number, equipped: boolean}[]} entries sectores en orden: glifo
     *   de `WEAPON_GLYPHS`, color `[r, g, b]` del arma, tanque de 0 a 1 y si es el arma equipada
     * @param {number} selected índice del sector apuntado (-1 ninguno: se muestra la ✕ de cancelar)
     */
    show(playerIndex, screen, entries, selected) {
        const wheel = this.wheels[playerIndex];
        const unit = interfaceUnit(screen.width, screen.height);
        const { x: centerX, y: centerY } = wheelCenter(screen, this.center);
        const zoom = this.world.scale.x;
        wheel.node.visible = true;
        wheel.node.scale.set(unit / zoom, -unit / zoom);
        wheel.node.position.set((centerX - this.world.position.x) / zoom, -(centerY - this.world.position.y) / zoom);
        const { graphics } = wheel;
        graphics.clear();
        graphics.circle(0, 0, WHEEL.backRadius).fill({ color: COLORS.black, alpha: ALPHA.back });
        const playerTint = this.playerTints[playerIndex];
        const step = FULL_TURN_DEGREES / entries.length;
        const gap = entries.length === 1 ? 0 : WHEEL.sectorGapDegrees;
        for (const glyph of wheel.glyphs.values()) glyph.visible = false;
        entries.forEach((entry, index) => {
            const isSelected = index === selected;
            const isEmpty = entry.fill <= 0;
            const centerDegrees = index * step;
            const startDegrees = centerDegrees - step / 2 + gap;
            const endDegrees = centerDegrees + step / 2 - gap;
            const outerRadius = isSelected ? WHEEL.selectedRadius : WHEEL.outerRadius;
            const weaponTint = tintOf(...entry.color);
            const ring = { full: entries.length === 1, startDegrees, endDegrees };
            if (isSelected) {
                this.drawRing(graphics, WHEEL.innerRadius, outerRadius, ring, { fill: { color: isEmpty ? COLORS.emptySector : weaponTint } });
                this.drawRing(graphics, outerRadius - WHEEL.stripeWidth, outerRadius, ring, { fill: { color: playerTint } });
            } else {
                this.drawRing(graphics, WHEEL.innerRadius, outerRadius, ring, {
                    fill: { color: COLORS.panel, alpha: ALPHA.panel },
                    stroke: { width: WHEEL.sectorBorderWidth, color: COLORS.lineTwo, alpha: ALPHA.lineTwo },
                });
            }
            if (entry.equipped) {
                this.drawRing(graphics, WHEEL.innerRadius, WHEEL.innerRadius + WHEEL.stripeWidth, ring, { fill: { color: COLORS.white } });
            }
            const iconRadius = WHEEL.iconRadius + (isSelected ? WHEEL.selectedIconShift : 0);
            const iconSize = isSelected ? ICON.selectedSize : ICON.size;
            const anchorX = iconRadius * Math.sin(degreesToRadians(centerDegrees));
            const anchorY = -iconRadius * Math.cos(degreesToRadians(centerDegrees));
            this.placeGlyph(wheel, entry.icon, anchorX, anchorY - ICON.lift, iconSize, {
                tint: isSelected ? COLORS.panel : isEmpty ? COLORS.textThree : weaponTint,
                alpha: isEmpty && !isSelected ? ALPHA.emptyIcon : 1,
            });
            this.drawTankBar(graphics, anchorX, anchorY + iconSize / 2 - TANK_BAR.overlap, entry.fill, isSelected);
        });
        if (selected < 0) this.drawCancel(graphics);
        graphics.roundRect(
            BADGE.cornerOffset - WHEEL.box / 2,
            BADGE.cornerOffset - WHEEL.box / 2,
            BADGE.side,
            BADGE.side,
            BADGE.radius,
        ).fill({ color: playerTint });
    }

    /**
     * Dibuja un anillo (o un sector de anillo) con su relleno y, si se pide, su borde. Con una sola arma el anillo es entero:
     * un círculo con el hueco recortado. `cut` de PIXI v8 recorta solo la última instrucción, así que el hueco se corta del
     * relleno antes de trazar los dos bordes.
     * @param {PIXI.Graphics} graphics
     * @param {number} innerRadius radio interno, en px de referencia
     * @param {number} outerRadius radio externo, en px de referencia
     * @param {{full: boolean, startDegrees: number, endDegrees: number}} ring `full` es el anillo entero; si no, el sector va
     *   de `startDegrees` a `endDegrees`, en grados desde arriba en sentido horario
     * @param {{fill: object, stroke?: object}} style estilos de `Graphics.fill` y, opcional, de `Graphics.stroke`
     */
    drawRing(graphics, innerRadius, outerRadius, { full, startDegrees, endDegrees }, { fill, stroke }) {
        if (full) {
            graphics.circle(0, 0, outerRadius).fill(fill);
            graphics.circle(0, 0, innerRadius).cut();
            if (stroke) {
                graphics.circle(0, 0, outerRadius).stroke(stroke);
                graphics.circle(0, 0, innerRadius).stroke(stroke);
            }
            return;
        }
        const start = degreesToRadians(startDegrees) - QUARTER_TURN;
        const end = degreesToRadians(endDegrees) - QUARTER_TURN;
        graphics
            .moveTo(Math.cos(start) * outerRadius, Math.sin(start) * outerRadius)
            .arc(0, 0, outerRadius, start, end)
            .arc(0, 0, innerRadius, end, start, true)
            .closePath()
            .fill(fill);
        if (stroke) graphics.stroke(stroke);
    }
    /**
     * Pone el glifo de un arma en su lugar; lo crea la primera vez que se pide.
     * @param {object} wheel rueda del jugador
     * @param {string} iconName clave de `WEAPON_GLYPHS`
     * @param {number} centerX centro del ícono, en px de referencia
     * @param {number} centerY centro del ícono, en px de referencia
     * @param {number} size lado del ícono, en px de referencia
     * @param {{tint: number, alpha: number}} look tinte `0xRRGGBB` y opacidad
     */
    placeGlyph(wheel, iconName, centerX, centerY, size, { tint, alpha }) {
        let glyph = wheel.glyphs.get(iconName);
        if (!glyph) {
            const markup = WEAPON_GLYPHS[iconName].replaceAll("currentColor", "#ffffff");
            glyph = new PIXI.Graphics().svg(
                `<svg xmlns="http://www.w3.org/2000/svg" width="${WEAPON_GLYPH_SIDE}" height="${WEAPON_GLYPH_SIDE}" viewBox="0 0 ${WEAPON_GLYPH_SIDE} ${WEAPON_GLYPH_SIDE}">${markup}</svg>`,
            );
            wheel.node.addChild(glyph);
            wheel.glyphs.set(iconName, glyph);
        }
        glyph.visible = true;
        glyph.tint = tint;
        glyph.alpha = alpha;
        glyph.scale.set(size / WEAPON_GLYPH_SIDE);
        glyph.position.set(centerX - size / 2, centerY - size / 2);
    }

    /**
     * Barra de tanque bajo el ícono de un sector: fondo y relleno proporcional.
     * @param {PIXI.Graphics} graphics gráfico de la rueda
     * @param {number} centerX centro de la barra, en px de referencia
     * @param {number} top borde superior de la barra, en px de referencia
     * @param {number} fill tanque, de 0 a 1
     * @param {boolean} isSelected sobre el sector apuntado la barra es más oscura y el relleno es del color de la tinta
     */
    drawTankBar(graphics, centerX, top, fill, isSelected) {
        const left = centerX - TANK_BAR.width / 2;
        graphics.rect(left, top, TANK_BAR.width, TANK_BAR.height).fill({
            color: COLORS.black,
            alpha: isSelected ? ALPHA.tankBackSelected : ALPHA.tankBack,
        });
        graphics.stroke(
            isSelected
                ? { width: TANK_BAR.borderWidth, color: COLORS.black, alpha: ALPHA.tankBorderSelected }
                : { width: TANK_BAR.borderWidth, color: COLORS.lineTwo, alpha: ALPHA.lineTwo },
        );
        graphics
            .rect(left, top, TANK_BAR.width * clampUnit(fill), TANK_BAR.height)
            .fill({ color: isSelected ? COLORS.panel : COLORS.white });
    }

    /**
     * Marca de cancelar en el centro: anillo punteado y una ✕.
     * @param {PIXI.Graphics} graphics gráfico de la rueda
     */
    drawCancel(graphics) {
        const dashStep = TAU / WHEEL.cancelDashCount;
        for (let dash = 0; dash < WHEEL.cancelDashCount; dash++) {
            const start = dash * dashStep;
            graphics
                .moveTo(Math.cos(start) * WHEEL.cancelRadius, Math.sin(start) * WHEEL.cancelRadius)
                .arc(0, 0, WHEEL.cancelRadius, start, start + dashStep / 2);
        }
        graphics.stroke({ width: WHEEL.cancelLineWidth, color: COLORS.lineTwo, alpha: ALPHA.lineTwo });
        const reach = WHEEL.cancelCrossHalf;
        graphics.moveTo(-reach, -reach).lineTo(reach, reach).moveTo(reach, -reach).lineTo(-reach, reach);
        graphics.stroke({ width: WHEEL.cancelCrossWidth, color: COLORS.textTwo, cap: "round" });
    }

    /**
     * Oculta la rueda del jugador `playerIndex`.
     * @param {number} playerIndex jugador (0 = J1)
     */
    hide(playerIndex) {
        this.wheels[playerIndex].node.visible = false;
    }
}
