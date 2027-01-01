// dist/ のビルド結果を、外部ファイルなしで開ける1枚の HTML（dist/lunawars.html）にまとめる。
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = join(import.meta.dirname, '..', 'dist');
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const tag = /<script type="module"[^>]*src="\.\/([^"]+)"[^>]*><\/script>/;
const file = html.match(tag)?.[1];
if (!file) throw new Error('index.html にスクリプトが見つからない');
const js = readFileSync(join(dist, file), 'utf8').replaceAll('</script', '<\\/script');
const out = html.replace(tag, '').replace('</body>', () => `<script type="module">${js}</script>\n</body>`);
writeFileSync(join(dist, 'lunawars.html'), out);
console.log('dist/lunawars.html', out.length);
