const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const vm = require('node:vm');

// Exercise the real background controls with deterministic tile events. No location or network needed.
function harness(initial) {
  const layers = new Set(), timers = new Map(), states = [], effects = [];
  let index, pending, saved = initial;
  const map = {};
  const react = {
    useState(value) {
      const i = index++;
      if (!(i in states)) states[i] = typeof value === 'function' ? value() : value;
      return [states[i], next => { states[i] = typeof next === 'function' ? next(states[i]) : next; }];
    },
    useEffect(callback, deps) {
      const i = index++;
      if (effects[i] && deps.every((v, k) => effects[i].deps[k] === v)) return;
      pending.push(() => {
        effects[i]?.cleanup?.();
        effects[i] = { deps, cleanup: callback() };
      });
    },
  };
  const leaflet = {
    tileLayer(url) {
      const events = {};
      return {
        url, events,
        on(k, fn) { events[k] = fn; return this; },
        addTo(target) { assert.equal(target, map); layers.add(this); events.loading?.(); return this; },
        remove() { layers.delete(this); },
        off() { for (const key in events) delete events[key]; },
      };
    },
  };
  const output = {};
  const js = ts.transpileModule(fs.readFileSync('components/tracking/basemap.tsx', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(js, {
    exports: output,
    require: name => name === 'react' ? react : name === 'leaflet' ? leaflet :
      name === 'lucide-react' ? { Map: 'svg', Satellite: 'svg' } : require(name),
    localStorage: { getItem: () => saved, setItem: (_, v) => { saved = v; } },
    window: { setTimeout(fn) { timers.set(fn, fn); return fn; }, clearTimeout(fn) { timers.delete(fn); } },
  });
  async function render() {
    index = 0;
    pending = [];
    const { controls } = output.useBasemap(map);
    pending.forEach(fn => fn());
    await new Promise(resolve => setImmediate(resolve));
    const [group, status] = controls.props.children;
    const [street, satellite, labels] = group.props.children;
    return { street: street.props, satellite: satellite.props,
      toggle: labels && labels.props.children[0].props, status: status?.props?.children };
  }
  return { layers, timers, render, saved: () => saved, close: () => effects.forEach(e => e.cleanup?.()) };
}

test('map is the default, switching labels preserves the satellite layer and preferences', async () => {
  const app = harness('invalid');
  const first = await app.render();
  assert.equal(first.street['aria-pressed'], true);
  assert.match([...app.layers][0].url, /openstreetmap/);
  first.satellite.onClick();
  const second = await app.render();
  const image = [...app.layers][0];
  assert.match(image.url, /World_Imagery.*\{z\}\/\{y\}\/\{x\}/);
  image.events.tileload();
  image.events.load();
  second.toggle.onChange({target: { checked: true }});
  await app.render();
  assert.equal(app.layers.size, 3);
  assert.ok(app.layers.has(image));
  const restored = harness(app.saved());
  assert.equal((await restored.render()).toggle.checked, true);
  restored.close();
  (await app.render()).street.onClick();
  await app.render();
  assert.equal(app.layers.size, 1);
  assert.equal(app.timers.size, 1);
  app.close();
  assert.equal(app.timers.size, 0);
});

for (const failure of ['error', 'timeout']) {
  test('imagery ' + failure + ' returns to streets and retains saved preference', async () => {
    const app = harness('{"satellite":true,"labels":true}');
    await app.render();
    const image = [...app.layers][0];
    if (failure === 'timeout') [...app.timers.values()][0]();
    else { image.events.tileerror(); image.events.load(); }
    const state = await app.render();
    assert.match(state.status, /Satellite unavailable/);
    assert.equal(state.street['aria-pressed'], true);
    assert.equal(app.layers.size, 1);
    assert.match([...app.layers][0].url, /openstreetmap/);
    assert.equal(JSON.parse(app.saved()).satellite, true);
    app.close();
  });
}

test('one missing tile or unavailable labels do not discard healthy imagery', async () => {
  const app = harness('{"satellite":true,"labels":true}');
  await app.render();
  const [image, roads] = app.layers;
  image.events.tileload();
  image.events.tileerror();
  image.events.tileload();
  image.events.load();
  roads.events.tileerror();
  const state = await app.render();
  assert.match(state.status, /labels are unavailable/);
  assert.equal(state.satellite['aria-pressed'], true);
  state.toggle.onChange({target: { checked: false }});
  await app.render();
  assert.deepEqual([...app.layers], [image]);
  app.close();
});
