/**
 * Ajustes de audio y gráficos (#138, #365, docs/design/18-interfaz.md §3.13): valores por defecto, presets, Personalizada
 * y persistencia con un almacenamiento que puede fallar.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { Settings, SETTINGS, SETTINGS_TABS, QUALITY_PRESETS, CUSTOM_QUALITY, VOLUME } from "../src/settings/settings.js";

const rowOf = (id) => SETTINGS_TABS.flatMap((tab) => tab.rows).find((row) => row.id === id);

/** Almacenamiento en memoria con la interfaz de `localStorage`. */
function memoryStorage() {
    const data = new Map();
    return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, String(value)) };
}

test("sin almacenamiento arranca en Alta, con volumen 100 % y lo que el juego dibuja hoy", () => {
    const settings = new Settings();
    assert.equal(settings.quality, "high");
    assert.equal(settings.get("music"), VOLUME.max);
    assert.equal(settings.get("sfx"), VOLUME.max);
    for (const [id, value] of Object.entries(QUALITY_PRESETS.high)) assert.equal(settings.get(id), value, id);
});

test("un preset reescribe todos los efectos y tocar uno deja Personalizada", () => {
    const settings = new Settings();
    settings.step(rowOf("quality"), -1);
    assert.equal(settings.quality, "medium");
    for (const [id, value] of Object.entries(QUALITY_PRESETS.medium)) assert.equal(settings.get(id), value, id);
    settings.confirm(rowOf("parallax"));
    assert.equal(settings.quality, CUSTOM_QUALITY);
    settings.step(rowOf("quality"), -1);
    assert.equal(settings.quality, "high", "desde Personalizada, atrás va a Alta");
});

test("el volumen baja de a un paso y no pasa de sus topes", () => {
    const settings = new Settings();
    assert.equal(settings.step(rowOf("music"), 1), false, "100 % es el tope");
    settings.step(rowOf("music"), -1);
    assert.equal(settings.get("music"), VOLUME.max - VOLUME.step);
    assert.equal(settings.volumeFraction("music"), (VOLUME.max - VOLUME.step) / VOLUME.max);
});

test("la elección se recuerda entre sesiones y un almacenamiento roto o que falla deja los valores por defecto", () => {
    const storage = memoryStorage();
    const first = new Settings({ storage });
    first.step(rowOf("quality"), -1);
    first.step(rowOf("quality"), -1);
    first.step(rowOf("sfx"), -1);
    const second = new Settings({ storage });
    assert.equal(second.quality, "low");
    assert.equal(second.get("sfx"), VOLUME.max - VOLUME.step);

    storage.data.set(SETTINGS.storageKey, "{roto");
    assert.equal(new Settings({ storage }).quality, "high");
    const failing = { getItem: () => { throw new Error("sin acceso"); }, setItem: () => { throw new Error("sin acceso"); } };
    const settings = new Settings({ storage: failing });
    assert.equal(settings.quality, "high");
    assert.equal(settings.step(rowOf("music"), -1), true, "sin poder guardar, el cambio igual se aplica");
});
