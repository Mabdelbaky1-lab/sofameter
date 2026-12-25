// The browser checks look at a page that is still on its way. For that their server keeps files back.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serve } from '../browser/driver.mjs';

test('files can be kept back in two groups at the same time, and each group comes when it is let go', async t => {
  const server = await serve(import.meta.dirname), come = [];
  t.after(server.close);
  const ask = async name => { await (await fetch(server.url + name)).text(); come.push(name); };
  const letCss = server.hold(/^css/), letName = server.hold(/^name/), css = ask('css.test.mjs'), name = ask('name.test.mjs');
  await ask('serve.test.mjs');
  assert.deepEqual(come, ['serve.test.mjs']);
  letCss(); await css;
  assert.deepEqual(come, ['serve.test.mjs', 'css.test.mjs']);
  letName(); await name;
  assert.deepEqual(come, ['serve.test.mjs', 'css.test.mjs', 'name.test.mjs']);
});

test('after a check nothing is held back any more, even when the check was stopped in the middle', async t => {
  const server = await serve(import.meta.dirname);
  t.after(server.close);
  server.hold(/^css/); server.hold(/^name/);
  const answers = Promise.all(['css.test.mjs', 'name.test.mjs'].map(name => fetch(server.url + name)));
  server.letAll();
  assert.deepEqual((await answers).map(({ status }) => status), [200, 200]);
  assert.equal((await fetch(`${server.url}css.test.mjs`)).status, 200);
});
