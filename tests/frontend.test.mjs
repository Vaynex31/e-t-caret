import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, stat } from 'node:fs/promises';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readProjectFile = (relativePath) => readFile(path.join(ROOT_DIR, relativePath), 'utf8');
const htmlIds = (html) => new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]));

test('static HTML ids are unique and fragment links resolve', async () => {
  for (const file of ['public/index.html', 'public/odeme-basarili.html', 'public/odeme-iptal.html']) {
    const html = await readProjectFile(file);
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(new Set(ids).size, ids.length, `${file} contains duplicate ids`);
    const idSet = new Set(ids);
    for (const match of html.matchAll(/href="#([^"]+)"/g)) {
      assert.ok(idSet.has(match[1]), `${file} has an unresolved #${match[1]} reference`);
    }
  }
});

test('client DOM references exist in their HTML pages', async () => {
  const storefrontHtml = await readProjectFile('public/index.html');
  const storefrontIds = htmlIds(storefrontHtml);
  const app = await readProjectFile('public/app.js');
  const dynamicIds = new Set(['detail-quantity']);
  const missingStorefrontIds = [...app.matchAll(/byId\('([^']+)'\)/g)]
    .map((match) => match[1])
    .filter((id) => !storefrontIds.has(id) && !dynamicIds.has(id));
  assert.deepEqual([...new Set(missingStorefrontIds)], []);

  const successHtml = await readProjectFile('public/odeme-basarili.html');
  const successIds = htmlIds(successHtml);
  const successJs = await readProjectFile('public/odeme-basarili.js');
  const missingSuccessIds = [...successJs.matchAll(/byId\('([^']+)'\)/g)]
    .map((match) => match[1])
    .filter((id) => !successIds.has(id));
  assert.deepEqual([...new Set(missingSuccessIds)], []);
});

test('browser module imports resolve to project files', async () => {
  for (const file of ['public/app.js', 'public/odeme-basarili.js']) {
    const source = await readProjectFile(file);
    for (const match of source.matchAll(/from '(\.\/[^']+)'/g)) {
      const importPath = match[1];
      const relativePath = importPath.startsWith('./shared/') ? importPath.slice(2) : path.join('public', importPath);
      const fileStat = await stat(path.join(ROOT_DIR, relativePath));
      assert.ok(fileStat.isFile(), `${file} imports missing ${importPath}`);
    }
  }
});
