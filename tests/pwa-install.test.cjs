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
  // The desk worker sits at "/" so it covers /admin, /leadership and the sign-in page.
  assert.deepEqual(safari.registrations, [{ script: '/sw-admin.js', scope: '/' }]);
});

test('each app registers the worker that covers its pages', async () => {
  const seen = [];
  const navigator = { serviceWorker: { register: async (script, { scope }) => seen.push(script + ' ' + scope) } };
  const workers = load('components/pwa/workers.ts', { navigator });
  for (const app of ['portal', 'leads', 'admin']) await workers.registerWorkspaceWorker(app);
  // Leads and Admin share the worker at "/", which covers /leadership, /admin and the sign-in page.
  assert.deepEqual(seen, ['/sw-portal.js /portal', '/sw-admin.js /', '/sw-admin.js /']);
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

const pngSize = (file) => {
  const b = fs.readFileSync(file);
  assert.equal(b.toString('ascii', 1, 4), 'PNG', file + ' is a PNG');
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};

test('three apps, one per level of the chain, each with its own name, colour, icons and shortcuts', () => {
  const read = (name) => JSON.parse(fs.readFileSync('public/manifests/' + name + '.webmanifest', 'utf8'));
  const [portal, leads, admin] = ['portal', 'leads', 'admin'].map(read);
  assert.deepEqual([portal.name, leads.name, admin.name], ['COP 32 Volunteer', 'COP 32 Leads', 'COP 32 Admin']);
  assert.deepEqual([portal.theme_color, leads.theme_color, admin.theme_color], ['#ffffff', '#c8a24a', '#1a5e3a']);
  assert.equal(new Set([portal.id, leads.id, admin.id]).size, 3, 'three separate installs');
  assert.equal(portal.scope, '/portal');
  assert.equal(admin.scope, '/admin');
  // Leads sign in at /admin/login and work at /leadership: "/" keeps both inside the Leads app.
  assert.equal(leads.scope, '/');
  assert.equal(leads.start_url, '/leadership');
  assert.ok(leads.shortcuts.every((s) => s.url.startsWith('/leadership')));
  for (const m of [portal, leads, admin]) {
    assert.equal(m.display, 'standalone');
    assert.ok(m.start_url.startsWith(m.scope));
    assert.ok(m.icons.some((i) => i.purpose === 'maskable'), 'Android can crop it to its own shape');
    for (const icon of [...m.icons, ...m.shortcuts.flatMap((s) => s.icons)]) {
      const [w, h] = pngSize('public' + icon.src);
      assert.equal(w + 'x' + h, icon.sizes, icon.src);
    }
    for (const s of m.shortcuts) assert.ok(new URL(s.url, 'https://x.invalid').pathname.startsWith(m.scope), s.url);
  }
  // Every icon a layout names exists, including the iPhone home-screen icon.
  for (const app of ['volunteer', 'leads', 'admin'])
    for (const size of [32, 96, 180, 192, 512]) assert.deepEqual(pngSize(`public/app-icons/${app}-${size}.png`), [size, size]);
});

for (const [app, pages, inside, outside] of [
  ['admin', { '/admin': '/offline/admin.html', '/admin/floor': '/offline/admin.html', '/leadership': '/offline/leads.html' }, ['/admin', '/admin/floor', '/leadership'], ['/portal', '/register']],
  ['portal', { '/portal': '/offline/volunteer.html', '/portal/alerts': '/offline/volunteer.html' }, ['/portal', '/portal/alerts'], ['/admin', '/leadership']],
]) {
  test(app + ' shows its own offline screen for its pages only, and never caches pages', async () => {
    const listeners = {}, stored = {};
    let online = true;
    const origin = 'https://practice.invalid';
    vm.runInNewContext(fs.readFileSync('public/sw-' + app + '.js', 'utf8'), {
      self: { location: { origin }, addEventListener: (name, fn) => listeners[name] = fn, skipWaiting() {} },
      URL, Response,
      fetch: async () => { if (!online) throw new TypeError('offline'); return new Response('live page'); },
      caches: {
        open: async () => ({
          add: async (url) => { stored[url] = true; },
          addAll: async (urls) => { for (const url of urls) stored[url] = true; },
          put() {}, match: async () => undefined,
        }),
        match: async (url) => stored[url] && new Response('offline screen ' + url),
      },
    });
    let installing;
    listeners.install({ waitUntil: (task) => { installing = task; } });
    await installing;
    assert.deepEqual(Object.keys(stored).sort(), [...new Set(Object.values(pages))].sort(), 'the offline screens are saved on install');
    const open = (path) => {
      let task;
      listeners.fetch({ request: { url: origin + path, method: 'GET', mode: 'navigate', destination: 'document' }, respondWith: (p) => task = p });
      return task;
    };
    for (const path of inside) assert.equal(await (await open(path)).text(), 'live page', 'online: the real page');
    online = false;
    // Each app shows its own offline screen: the Leads app gets the gold one.
    for (const path of inside) assert.equal(await (await open(path)).text(), 'offline screen ' + pages[path], 'offline: ' + path);
    for (const path of outside) assert.equal(open(path), undefined, 'not this app: ' + path);
  });
}

test('the offline screens are self-contained and reconnect by themselves', () => {
  for (const app of ['volunteer', 'leads', 'admin']) {
    const html = fs.readFileSync('public/offline/' + app + '.html', 'utf8');
    assert.match(html, /You're offline/);
    assert.match(html, /addEventListener\('online'/);
    assert.doesNotMatch(html, /src="http|href="http/, 'nothing loaded from the network');
  }
});

for (const [app, fallback, paths] of [
  ['admin', '/admin/floor', ['/leadership?view=alerts','/leadership?view=messages','/leadership?tab=checks','/leadership?tab=map','/admin/alerts','/admin/courses','/admin/floor?tab=map']],
  ['portal', '/portal', ['/portal/alerts','/portal/courses']],
]) {
  test(app + ' sends taps to the intended screen and rejects external links', async () => {
    const listeners = {};
    let opened, data, pending;
    const waitUntil = task => { pending = task; };
    vm.runInNewContext(fs.readFileSync('public/sw-' + app + '.js','utf8'), { self: {
      addEventListener: (key, fn) => { listeners[key] = fn; },
      registration: { showNotification: async (_, opts) => { data = opts.data; } },
      clients: { openWindow: async url => { opened = url; } },
    } });
    for (const path of [...paths, 'https://example.invalid']) {
      listeners.push({ data: { json: () => ({path}) }, waitUntil });
      await pending;
      listeners.notificationclick({ notification: { data, close() {} }, waitUntil });
      await pending;
      assert.equal(opened, paths.includes(path) ? path : fallback);
    }
  });
}
