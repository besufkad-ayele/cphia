const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');

test('login only remembers an opted-in email after success and works when storage is blocked', async () => {
  const source = fs.readFileSync('app/admin/login/page.tsx', 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const writes = [],
    redirects = [],
    state = [];
  let index,
    mounted = false,
    ok = false,
    blocked = false,
    form,
    checkbox;
  const react = {
    useState(initial) {
      const i = index++;
      if (!(i in state)) state[i] = initial;
      return [state[i], (value) => (state[i] = value)];
    },
    useEffect(fn) {
      if (!mounted) fn();
    },
  };
  function jsx(type, props) {
    if (type === 'form') form = props;
    if (props.type === 'checkbox') checkbox = props;
  }
  const exports = {};
  vm.runInNewContext(js, {
    exports,
    require: (name) =>
      name === 'react' ? react : { jsx, jsxs: jsx, cn: () => '', buttonVariants: () => '' },
    window: {
      localStorage: {
        getItem() {
          if (blocked) throw Error();
          return null;
        },
        setItem(key, value) {
          if (blocked) throw Error();
          writes.push([key, value]);
        },
        removeItem(key) {
          writes.push([key, null]);
        },
      },
      location: { assign: (path) => redirects.push(path) },
    },
    FormData: class {
      get(key) {
        return key === 'email' ? 'tester@example.invalid' : 'fictional-password';
      }
    },
    fetch: async () => ({ ok, status: ok ? 200 : 401, json: async () => ({ ok }) }),
  });
  function render() {
    index = 0;
    exports.default();
    mounted = true;
  }
  const submit = () => form.onSubmit({ preventDefault() {} });
  render();
  assert.equal(checkbox.checked, false);
  checkbox.onChange({ target: { checked: true } });
  render();
  await submit();
  assert.deepEqual(writes, []);
  ok = true;
  await submit();
  assert.deepEqual(writes, [['cphia.admin.remembered-email', 'tester@example.invalid']]);
  checkbox.onChange({ target: { checked: false } });
  assert.deepEqual(writes.at(-1), ['cphia.admin.remembered-email', null]);
  blocked = true;
  mounted = false;
  render();
  checkbox.onChange({ target: { checked: true } });
  render();
  await submit();
  assert.deepEqual(redirects, ['/admin', '/admin']);
});
