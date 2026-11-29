# Ajustes, rueda de armas y debug del Sandbox · especificación

Maqueta: `mockup.html` (misma carpeta). Si la maqueta y este archivo no coinciden, manda este archivo. Medidas en px de referencia sobre 1920 × 1080, escaladas con `--u` como el resto de `docs/design/18-interfaz.md`.

Cubre #138 (volumen), #365 (gráficos), #361 (cheats y Sandbox) y #404 (rueda de armas).

## 0. Qué falla hoy

| Dónde | Problema |
|---|---|
| Rueda de armas (`src/render/weaponWheelView.js`) | Sectores rellenos con el color del arma al 60 %: sobre agua, ácido o lava el sector se funde con el fluido de abajo. La única marca es la inicial del nombre ("A", "Á", "L", "M"): **"A" de Agua y "Á" de Ácido se confunden**. No dice de qué jugador es. Escala con el zoom de la cámara (de ~108 a ~205 px de diámetro, 224 con el sector apuntado): con la cámara lejos queda chica y con la cámara cerca tapa la pelea. Con el stick al centro (cancelar) no hay ninguna señal. Es PIXI, no HTML como dice #404. |
| Panel de debug (`src/ui/debugPanel.js`) | Texto monoespaciado de 12 px con "▶" como cursor: no tiene foco visible al estilo del resto de los menús, no escala con `--u` (a 1080p es ilegible desde el sillón) y no tiene lugar para cheats por jugador. |
| Menús (`screens.css`) | Radio 12 y superficies lisas: se ven de la estética anterior al lado de la chapa y del metal nuevos. |
| Menú principal y pausa | No hay acceso a ajustes. |

## 1. Tokens

Se mantienen todos los de `18-interfaz.md` §1. Se suman:

| Token | Valor | Uso |
|---|---|---|
| `--on` | `#6bd66b` (igual que `--g-a`) | Interruptor encendido |
| `--steel-hi` | `rgba(255,255,255,.07)` | Brillo superior de chapa en filas y paneles: `linear-gradient(var(--steel-hi), transparent 40%)` sobre `--panel` |
| `--panel-ink` | `#0b0c13` | Ícono o texto sobre un color lleno que no es de jugador ni foco (sector elegido de la rueda, perilla del interruptor encendido, valor elegido de Calidad sin foco) |

**Estética de chapa (afecta a todos los menús):** filas, pestañas y fichas pasan de radio 12 a **radio 4**, con el brillo `--steel-hi` arriba. Los paneles contenedores (debug) llevan la esquina inferior derecha cortada 18, como los paneles del HUD (26). No se usan franjas `--hazard`: siguen reservadas para el aviso de inundación.

**Tipografía:** sin cambios de familias (Chakra Petch 700 para números e insignias, Barlow Semi Condensed 600/700 para palabras). Roles nuevos: etiqueta de fila de Ajustes 28 (600), descripción 24 (500, `--text-2`), porcentaje 36 Chakra con "%" 20, píldora de Calidad 24 (700), fila de debug 22, título de sección de debug 16 en mayúsculas con espaciado 0,14 em, estadísticas 15 monoespaciada.

**Íconos nuevos** (24 × 24, mismo estilo del sprite; dibujos en la maqueta): `i-gear` (Ajustes), `i-sound` (pestaña Audio), `i-music` (Música), `i-burst` (Efectos), `i-mute` (reemplaza al ícono de la fila cuando el valor es 0), `i-display` (pestaña Gráficos), `i-preset` (Calidad: tres barras crecientes), `i-plate` (materiales), `i-light` (luz), `i-layers` (parallax), `i-res` (resolución), `i-warn` (aviso), `i-cancel` (centro de la rueda), `i-bug` (título de debug), `i-eye`, `i-vec`, `i-chart` (filas de vista de debug). Se reutilizan `i-bot`, `i-agua`, `i-lava`, `i-bolt`, `i-tank`.

## 2. Componentes nuevos y estados

| Componente | Reposo | Foco | Activo / valor | Deshabilitado |
|---|---|---|---|---|
| Fila de ajuste (`.srow`) | Como el selector de §2: `--panel` + chapa, borde 3 `--line`, ícono 32 `--text-3`, etiqueta 28 `--text` | Borde `--focus`, halo 4 al 18 %, barra izquierda 6, ícono `--focus` | — | — |
| Deslizador | Pista 400 × 14, fondo blanco 7 %, borde 2 `--line-2`, marcas negras cada 10 %; relleno `--text-2`; perilla 10 × 30 `--text`; flechas ◀ ▶; número 36 a la derecha (ancho fijo 96) | Relleno y perilla `--focus`, perilla con halo 3 | — | En 0: flecha ◀ al 12 %, número `--text-3`, ícono de fila pasa a `i-mute`. En 100: flecha ▶ al 12 % |
| Interruptor | 72 × 36, píldora `--panel-3`, borde 2 `--line-2`, perilla 24 `--text-3` a la izquierda | Lo marca la fila | Encendido: fondo y borde `--on`, perilla `--panel-ink` a la derecha | — |
| Calidad (píldoras) | Cuatro píldoras de 48 de alto (mín. 104 de ancho), borde 2 `--line-2`, texto 24 `--text-2` | La elegida pasa a `--focus` con texto `--focus-ink` | Elegida sin foco: fondo `--text`, texto `--panel-ink` | "Personalizada": borde punteado al 35 % mientras no está elegida; nunca se elige con las flechas |
| Aviso en fila | Ficha blanca 8 %, `i-warn` 22 + texto 20 `--text` | — | — | — |
| Fila de debug (`.drow`) | 44 de alto, fondo blanco 3 %, ícono 24 `--text-3`, etiqueta 22 | Borde 2 `--focus`, fondo amarillo 6 %, barra izquierda 5 | Interruptor 56 × 28 | Flecha contra la pared al 12 % |

Interruptor y deslizador no usan amarillo en reposo: el amarillo sigue siendo solo foco (principio 4).

## 3. Menú principal y pausa (cambios)

- **Menú principal (§3.1):** fila nueva **Ajustes** entre Controles y ▶: fila-enlace de 76 de alto con `i-gear` 40, sin palabra (igual que Controles). A la abre. La columna termina en y 860; la barra de ayuda no cambia.
- **Mapa:** tercer valor **Sandbox**, a la derecha de Infinito, con miniatura 160 × 90 propia (en la maqueta): piezas sueltas a distintas alturas, una rampa, una atravesable con borde punteado, un vidrio celeste translúcido, una caja y charcos de lava, miel, ácido, agua y piedra. Sin texto.
- **Pausa (§10.4):** fila nueva **Ajustes** (`i-gear` + "Ajustes") entre Controles y Menú. Al volver de Ajustes, el foco queda en Ajustes.

## 4. Ajustes

**Jerarquía:** pestaña → fila con foco → valor → descripción. El escenario es parte de la pantalla: los cambios de Gráficos se ven en vivo a la derecha.

**Layout:**
- Velo lateral: degradado horizontal de negro al 92 % (x 0–900) a 55 % (x 1100) y 15 % (x 1500 en adelante). Desde la pausa se ve la partida congelada; desde el menú, el escenario del menú.
- Pestañas en x 120, y 64: glifo LB · **Audio** (`i-sound` 36 + palabra 28) · **Gráficos** (`i-display` + palabra) · glifo RB. Alto 64, separación 16. Activa: `--focus` lleno (`.seg.on` de §2). Llevan palabra, a diferencia de Controles, porque el altavoz y el monitor solos se confunden con los íconos de fila.
- Panel de filas en x 120, y 160, ancho 840, separación 8.
- Descripción de la fila con foco, 16 debajo del panel: texto 24 `--text-2`, borde izquierdo 3 `--line-2`, ancho 840. Una o dos líneas.
- Barra de ayuda alineada a la izquierda en x 120 (no centrada, para no caer sobre la vista previa).

**Excepción al principio 1:** Ajustes usa palabras en las filas. Los efectos gráficos no tienen un ícono que se entienda solo, y esta pantalla se lee con calma, fuera de la pelea.

### 4.1 Pestaña Audio (#138)

| Fila | Alto | Ícono | Control |
|---|---|---|---|
| Música | 88 | `i-music` | Deslizador 0–100 % |
| Efectos | 88 | `i-burst` | Deslizador 0–100 % |

- Paso de 5 %, con repetición al mantener (la misma que la navegación del menú).
- **Feedback:** la música sigue sonando mientras se ajusta. Cada paso de Efectos reproduce un golpe de prueba (`hit`) con el volumen nuevo. Los sonidos de interfaz siguen al bus de Efectos.
- Valor por defecto 100 % = la mezcla actual (`AUDIO.music` y `AUDIO.sfx`). Ver pregunta 1.

### 4.2 Pestaña Gráficos (#365)

| Fila | Alto | Ícono | Control |
|---|---|---|---|
| Calidad | 88 | `i-preset` | Baja · Media · Alta · Personalizada |
| (separador 2 `--line`, margen 8) | | | |
| Materiales de plataformas | 64 | `i-plate` | Interruptor |
| Luz dinámica | 64 | `i-light` | Interruptor |
| Robots de metal | 64 | `i-bot` | Interruptor |
| Refracción del agua | 64 | `i-agua` | Interruptor |
| Brillo de la lava | 64 | `i-lava` | Interruptor |
| Fondo con parallax | 64 | `i-layers` | Interruptor |
| Resolución de efectos | 64 | `i-res` | Selector Completa / Reducida; con Reducida, aviso `i-warn` "Menos nitidez" |

- Por defecto: **Alta** (todo encendido, resolución completa).
- Elegir Baja, Media o Alta reescribe las siete filas de abajo. Tocar cualquiera de ellas pasa Calidad a **Personalizada**; si la combinación coincide con un preset, Calidad vuelve a ese preset.
- Con foco en Calidad: ◀ ▶ recorren Baja · Media · Alta (desde Personalizada, ◀ va a Alta y ▶ no hace nada). A avanza en ciclo.
- **Resolución reducida solo la trae Baja** (decisión del game designer). Se puede elegir a mano, pero siempre muestra el aviso "Menos nitidez" y la descripción lo explica. Ver pregunta 3.
- Presets propuestos (los confirma la medición de #364):

  | | Materiales | Luz | Robots de metal | Refracción | Brillo de lava | Parallax | Resolución |
  |---|---|---|---|---|---|---|---|
  | Alta | sí | sí | sí | sí | sí | sí | Completa |
  | Media | sí | no | sí | no | sí | sí | Completa |
  | Baja | no | no | no | no | no | no | Reducida |

- Cada cambio se aplica en el mismo frame, sin recargar, y se guarda al instante.

### 4.3 Navegación

| Acción | Gamepad | Teclado (respaldo) | Mouse (respaldo) |
|---|---|---|---|
| Fila | Cruceta o stick izq. ↑ ↓ (con repetición) | ↑ ↓ | Pasar el puntero enfoca la fila |
| Cambiar valor | ◀ ▶ (deslizador ±5 %, interruptor alterna, selectores) | ← → | Clic en el interruptor o en la pista |
| Confirmar | A: alterna interruptor, avanza Calidad o Resolución; en deslizadores no hace nada | Enter | — |
| Pestaña | LB / RB | Q / E | Clic en la pestaña |
| Volver | B (a donde se entró, con el foco en la fila Ajustes) | Esc | — |

- Al entrar: pestaña Audio, foco en la primera fila. Cada pestaña recuerda su fila mientras la pantalla está abierta.
- Barra de ayuda: `[cruceta] i-updown · [L] i-swap · [LB][RB] ícono de la otra pestaña · [B] i-back`. Con teclado: `[↑][↓] · [←][→] · [Q][E] · [Esc]`.
- Start no hace nada en Ajustes (no cierra la pausa desde adentro).
- Sonidos: mover foco `ui_select`, cambiar valor `ui_submit1` (en Efectos lo reemplaza el golpe de prueba), pestaña `ui_submit2`, volver `ui_back`.

## 5. Rueda de armas (#404)

**Pasa de PIXI a HTML + CSS** (`src/ui/`), con un SVG por jugador. Se posiciona como el número flotante: el torso en metros pasa por la cámara a px de pantalla (`Hud.place`). Ver pregunta 5.

**Geometría** (px ref, **tamaño fijo de pantalla**, no escala con el zoom; centrada en el torso):

| Parte | Medida |
|---|---|
| Caja | 300 × 300, centrada en el torso, **acotada para quedar entera en pantalla** (margen 16) |
| Fondo | círculo r 124, negro 35 % |
| Sector | anillo r 46–118, separación angular 2,2° por lado; relleno `--panel`, borde 1,5 `--line-2` |
| Sector apuntado | se extiende a r 132; relleno del color del arma (opaco); sin borde; ícono 46 `--panel-ink`; **franja exterior 6 del color del jugador** |
| Arma en la mano | franja interior blanca 6 (r 46–52) en su sector |
| Ícono | 40 en el color del arma, en r 82 (88 si está apuntado), 6 arriba del centro del sector |
| Tanque | barra 40 × 6 bajo el ícono: fondo negro 55 % con borde `--line-2`, relleno blanco (sobre el sector apuntado: fondo negro 45 %, relleno `--panel-ink`) |
| Insignia | "J1"/"J2" 28 en (28, 28) de la caja: arriba a la izquierda, en la diagonal, fuera de los sectores |
| Centro | hueco transparente de r 46: el robot se ve. Con el stick al centro: anillo punteado r 30 `--line-2` + `i-cancel` 22 `--text-2` |

- Sectores: las armas que tiene el jugador, en orden de la tabla, la primera arriba y en sentido horario (igual que `wheelSector`). Con 4: agua arriba, ácido derecha, lava abajo, miel izquierda, **igual que la cruceta**. Con 1: anillo entero.
- **Tanque vacío:** ícono `--text-3` al 35 % y barra vacía (igual que el HUD, §3.4). Si se lo apunta, el sector se llena de gris `#5b5f6c` en vez del color del arma. Se puede elegir igual (no cambia la regla).
- Sin nombres ni letras: el ícono distingue el arma.
- **Excepción a la regla de 72 px** (§0, principio 2): la rueda mide 264 de diámetro con el sector apuntado. Aparece solo mientras el jugador mantiene LB, el hueco central deja ver su robot, y no escalar con el zoom es lo que la hace legible con la cámara lejos.
- Las dos ruedas pueden estar abiertas a la vez; si se tocan, ninguna se corre (cada una sobre su robot).

**Estados y animaciones:**

| Evento | Qué pasa | Duración |
|---|---|---|
| Abrir (LB ≥ 0,25 s) | escala 0,9 → 1 y opacidad 0 → 1 | 120 ms `ease-out` |
| Cambiar de sector | el sector nuevo crece a r 132 en el mismo frame | — |
| Soltar LB sobre un sector | destello del sector (brillo 2,2 → 1) y se cierra | 160 ms `ease-out` |
| Soltar LB al centro | se cierra sin destello | inmediato |

Con `prefers-reduced-motion`: sin escala ni destello.

**Rendimiento:** con la rueda cerrada, `display: none`. Abierta: el SVG de cada cantidad de sectores (1–4) se arma una sola vez; por frame solo cambian la posición, la clase del sector apuntado, la del arma en la mano y el ancho de las barras, y solo si cambiaron (`flag`, `custom` de `uikit.js`).

**Controles:** sin cambios (`10-controles.md` §10.2): LB mantenido + stick derecho, se elige al soltar, stick al centro cancela. Teclado: Q mantenido + W/A/S/D.

## 6. Debug y Sandbox (#361)

**Panel de debug restilado** (reemplaza al `<pre>`):
- Panel en x 16, y 140 (debajo del panel de J1), ancho 480, `--panel` + chapa, borde superior 4 `--text-3`, esquina inferior derecha cortada 18.
- Cabecera de 40: `i-bug` 26 + "Debug" (24, Chakra, `--text-2`).
- Secciones con título 16 en mayúsculas `--text-3` y una raya hasta el borde:
  - **Trucos** (solo con `?debug=1`; sin la llave la sección no existe):

    | Fila | Control |
    |---|---|
    | `i-bolt` Modo dios + insignia J1 28 | Interruptor |
    | `i-bolt` Modo dios + insignia J2 | Interruptor |
    | `i-tank` Líquido infinito | Interruptor (los dos jugadores) |
    | `i-bot` Bot + insignia J1 | Selector: — (sin bot) · Fácil · Normal · Difícil · Muñeco, con `i-pip` 16 e `i-dummy` 22 como en el menú |
    | `i-bot` Bot + insignia J2 | Ídem |

  - **Vista:** las filas actuales (Estadísticas, Fluidos, Velocidades, Fuerzas, Columnas, Bots, Terreno), con interruptor o selector.
- Estadísticas, si están encendidas: bloque monoespaciado 15/19 `--text-2` sobre negro 35 %, debajo de las filas.
- Barra de ayuda interna (glifos 28): `[cruceta] i-updown · [L] i-swap · [L]+[R] i-cancel`. Con teclado: `[↑][↓] · [←][→] · [F3]`.
- Navegación: la de hoy (§10.5): ↑ ↓ fila, ◀ ▶ o A cambian el valor, B o el mismo botón cierran. El juego queda en pausa con el menú abierto.
- Para implementar: `DEBUG_ROWS` suma `section` e `icon` (y `player` en las filas por jugador); `DebugPanel` arma filas en vez de líneas de texto.

**Sandbox en partida:** el marcador muestra "—" en `--text-3` en lugar del reloj (no hay fin por tiempo) y no hay aviso de inundación. Ver pregunta 8.

## 7. Animaciones nuevas (se suman a §5 de `18-interfaz.md`)

| Qué | Duración | Curva |
|---|---|---|
| Interruptor (perilla y color) | 120 ms | `ease-out` |
| Deslizador | sin transición (el número y la pista cambian juntos) | — |
| Cambio de pestaña en Ajustes | el contenido entra 6 hacia arriba con opacidad 0 → 1 | 120 ms `ease-out` |
| Apertura de la rueda | escala 0,9 → 1 | 120 ms `ease-out` |
| Elección en la rueda | destello | 160 ms `ease-out` |

## 8. Qué cambia en `docs/design/18-interfaz.md`

- **§0 Principios:** principio 1, sumar Ajustes y el panel de debug como pantallas con palabras; principio 2, sumar la rueda de armas a las excepciones de 72 px.
- **§1 Tokens:** sumar `--on`, `--steel-hi`, `--panel-ink`, los íconos nuevos y los roles tipográficos nuevos.
- **§2 Componentes:** radio 4 + `--steel-hi` en selector, fila-enlace, botón primario y pestaña; filas nuevas para fila de ajuste, deslizador, interruptor, píldoras de Calidad, aviso en fila y fila de debug.
- **§3.1 Menú principal:** fila Ajustes; tercer valor de Mapa (Sandbox) con su miniatura.
- **§3.4 Marcador:** en Sandbox, "—" en lugar del reloj.
- **Nuevo §3.11 Ajustes** (§4 de este archivo) y **nuevo §3.12 Rueda de armas** (§5).
- **Capas:** el panel de debug pasa a filas HTML con el kit (`.drow`); la rueda pasa a la capa de interfaz HTML.
- **§4 Sonidos:** golpe de prueba al cambiar Efectos; Ajustes usa `ui_select`, `ui_submit1`, `ui_submit2` y `ui_back`.
- **§5 Animaciones:** las de §7.
- También cambian `10-controles.md` §10.4 (fila Ajustes en la pausa) y §10.5 (sección Trucos); son del game designer.

## 9. Preguntas abiertas para el game designer

1. **Escala del volumen:** ¿100 % es la mezcla de hoy (música 0,35, efectos 0,8) y el control solo baja? Propuesta: sí, con curva cuadrática (ganancia = base × (v/100)²) para que se noten los pasos bajos.
2. **Presets:** la tabla de §4.2 es una propuesta. ¿La confirma la medición de #364 o la cierra el game designer antes del 30/11?
3. **Resolución reducida a mano:** ¿se permite elegirla fuera de Baja (con el aviso) o la fila queda bloqueada salvo en Baja? La maqueta la permite.
4. **Ajustes y Controles:** ¿Controles pasa a ser una tercera pestaña de Ajustes (una sola puerta) o siguen separados? Se dejaron separados, como se decidió.
5. **Rueda a HTML:** #404 dice "sigue en HTML + CSS", pero hoy es PIXI. Pasarla a HTML es lo que habilita este diseño; si no da el tiempo antes del 30/11, se puede hacer el mismo diseño en PIXI, con más código de dibujo.
6. **Cheats fuera del Sandbox:** ¿la sección Trucos aparece con `?debug=1` en cualquier mapa o solo en el Sandbox? La maqueta la muestra con la llave en cualquier mapa.
7. **Sandbox sin `?debug=1`:** ¿el Sandbox se ve en el selector de la build normal o solo con la llave?
8. **Bot por cheat y rondas:** si el lugar tiene un jugador con dispositivo y se le pone un bot, ¿el bot toma el control y el dispositivo queda mudo? Con "—" y sin dispositivo, ¿el robot queda quieto? ¿En el Sandbox hay rondas (rombos) cuando alguien queda nocaut?
9. **Líquido infinito:** ¿es global (como en la maqueta) o por jugador, como Modo dios?
