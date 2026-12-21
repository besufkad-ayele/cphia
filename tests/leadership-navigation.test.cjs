const assert = require('node:assert/strict');
const test = require('node:test');
const { readFileSync } = require('node:fs');
const ts = require('typescript');
const react = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

// Render the actual workspace with a synthetic API result and stub the heavy panels.
function render(query, role, enabled, practiceRole = null) {
  const source = readFileSync('app/leadership/page.tsx', 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX,
  }}).outputText;
  const desk = { role, practiceRole, name: 'Practice', teams: [], live: enabled, courses: enabled, alerts: enabled,
    liveReason: 'Map disabled', alertReason: 'Inbox disabled' };
  const ui = {
    ...react, ...require('react/jsx-runtime'),
    useState: value => [value === undefined ? desk : value, () => {}],
    useSearchParams: () => new URLSearchParams(query),
    default: 'a', href: path => path, AlertProvider: ({children}) => children,
    LeadPractice: ({role, checks}) => role + (checks ? ' practice checks' : ' practice map'),
    LocationPrompt: () => 'GPS prompt',
    TrackingDesk: () => 'Map panel', AlertCenter: () => 'Inbox panel', Courses: () => 'Course panel',
    AlertIndicator: () => 'Siren', Button: 'button',
  };
  const exports = {};
  require('node:vm').runInNewContext(js, {exports, require: () => new Proxy(ui, {
    get: (target, key) => target[key] ?? (() => null),
  })});
  return renderToStaticMarkup(react.createElement(exports.default));
}

for (const role of ['supervisor','zone_captain']) {
  test(role + ' retains navigation when services are off and opens only enabled panels', () => {
    for (const [query, panel, reason] of [
      ['tab=map','Map panel','Map disabled'],
      ['view=alerts','Inbox panel','Inbox disabled'],
      ['view=courses','Course panel','course access'],
    ]) {
      const locked = render(query, role, false);
      for (const label of ['My team','Live tracking','Alerts','Courses']) assert.ok(locked.includes(label));
      assert.ok(locked.includes(reason));
      assert.ok(!locked.includes(panel) && !locked.includes('Siren'));
      const active = render(query, role, true);
      assert.ok(active.includes(panel) && active.includes('Siren'));
      const menus = active.match(/<nav\b[^>]*>[\s\S]*?<\/nav>/g) ?? [];
      assert.equal(menus.length, 2, 'sidebar and phone dock');
      for (const menu of menus) {
        assert.equal(menu.match(/aria-current="page"/g)?.length, 1);
        const current = menu.match(/<a\b[^>]*aria-current="page"[^>]*>/)?.[0];
        assert.ok(current?.includes('href="/leadership?' + query + '"'), current);
      }
    }
  });
}

test('practice opens the selected panel without mounting live tracking or GPS prompts', () => {
  for (const [role, practice] of [['zone_captain','captain'], ['supervisor','supervisor']]) {
    for (const tab of ['map','checks']) {
      const page = render('tab=' + tab, role, false, practice);
      assert.ok(page.includes(practice + ' practice ' + tab));
      assert.doesNotMatch(page, /Map disabled|Map panel|GPS prompt/);
    }
  }
});
