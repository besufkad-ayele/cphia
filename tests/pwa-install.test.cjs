const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const ts = require('typescript');

function load(path, globals) {
  const exports = {};
  const js = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
  }).outputText;
  vm.runInNewContext(js, { exports, ...globals });
  return exports;
}

// Simulate the browser lifecycle independently of the OS install sheet.
function workspace(userAgent, standalone = false) {
  const registrations = [];
  const navigator = { userAgent, standalone, serviceWorker: {
    register: async (script, { scope }) => registrations.push({ script, scope })
  }};
  const window = Object.assign(new EventTarget(), {
    isSecureContext: true, matchMedia: () => ({ matches: false })
  });
  const workers = load('components/pwa/workers.ts', { navigator });
  let index, mounted = false;
  const state = [];
  const react = {
    createContext: () => ({}),
    createElement: (_, { value }) => value,
    useState(initial) {
      const i = index++;
      if (!(i in state)) state[i] = initial;
      return [state[i], value => { state[i] = value; }];
    },
    useEffect(fn) { if (!mounted) fn(); }
  };
  const { InstallProvider } = load('components/pwa/use-pwa-install.ts', {
    navigator, window, require: id => id === 'react' ? react : workers
  });
  function render() {
    index = 0;
    return InstallProvider({ app: 'admin' });
  }
  render();
  mounted = true;
  return { render, window, registrations };
}

test('iPhone Safari uses manual installation and hides the button in standalone mode', () => {
  const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile Safari';
  const safari = workspace(ua);
  assert.equal(safari.render().ios, true);
  assert.equal(safari.render().installed, false);
  assert.equal(safari.render().canPrompt, false);
  assert.equal(workspace(ua, true).render().installed, true);
  assert.deepEqual(safari.registrations, [{ script: '/sw-admin.js', scope: '/admin' }]);
});

for (const outcome of ['accepted', 'dismissed', 'unavailable']) {
  test('deferred install before opening mobile menu – ' + outcome, async () => {
    const { window, render } = workspace('Chrome');
    const event = new Event('beforeinstallprompt', { cancelable: true });
    event.prompt = async () => { if (outcome === 'unavailable') throw Error(); };
    event.userChoice = Promise.resolve({ outcome });
    window.dispatchEvent(event);
    assert.equal(event.defaultPrevented, true);
    assert.equal(render().canPrompt, true);
    const result = await render().install();
    assert.equal(result.reason || 'accepted', outcome);
    assert.equal(render().installed, outcome === 'accepted');
    assert.equal(render().canPrompt, false);
  });
}

for (const app of ['admin', 'portal']) {
  test(app + ' update only expires its own older caches', async () => {
    const deleted = [];
    const listeners = {};
    vm.runInNewContext(fs.readFileSync('public/sw-' + app + '.js', 'utf8'), {
      self: { addEventListener: (name, fn) => listeners[name] = fn, clients: { claim() {} } },
      caches: {
        keys: async () => ['cphia-admin-v1','cphia-portal-v1','other'],
        delete: key => deleted.push(key)
      }
    });
    let pending;
    listeners.activate({ waitUntil: task => { pending = task; } });
    await pending;
    assert.deepEqual(deleted, ['cphia-' + app + '-v1']);
  });
}

for (const app of ['admin', 'portal']) {
  test(app + ' caches only public build assets, never pages or session responses', async () => {
    const listeners = {}, saved = [];
    let headers = {};
    const origin = 'https://practice.invalid';
    vm.runInNewContext(fs.readFileSync('public/sw-' + app + '.js', 'utf8'), {
      self: { location: { origin }, addEventListener: (name, fn) => listeners[name] = fn },
      URL, Response,
      fetch: async () => new Response('sample', { headers }),
      caches: { open: async () => ({ put: req => saved.push(req.url) }) }
    });
    const load = (url, destination) => {
      let task;
      listeners.fetch({request: {url: origin + url, method: 'GET', destination}, respondWith: p => task=p});
      return task;
    };
    assert.equal(load('/'+app+'/alerts','document'),undefined);
    assert.equal(load('/'+app+'?_rsc=demo',''),undefined);
    assert.equal(load('/api/'+app+'/alerts?photo=demo','image'),undefined);
    for(const policy of ['private','no-store']) {
      headers={'cache-control':policy};
      await load('/_next/static/demo.js','script');
    }
    assert.deepEqual(saved,[]);
    headers={'cache-control':'public'};
    await load('/_next/static/demo.js','script');
    assert.deepEqual(saved,[origin+'/_next/static/demo.js']);
  });
}
