import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** タイトル画面の隅に出す版。コミットのハッシュ値と日付 (日本時間) */
function appVersion(): Plugin {
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: import.meta.dirname, encoding: 'utf8', env: { ...process.env, TZ: 'Asia/Tokyo' } }).trim();
  let version = 'dev';
  return {
    name: 'app-version',
    config(_config, { command }) {
      if (command !== 'build') return;
      try {
        // コミット前の変更が混ざっているときは、末尾に + を付ける
        version = `ver. ${git('describe', '--always', '--exclude=*', '--abbrev=7', '--dirty=+')} (${git('log', '-1', '--date=format-local:%Y.%m.%d', '--format=%cd')})`;
      } catch {
        version = ''; // Git の管理外でビルドした場合
      }
    },
    transformIndexHtml: (html) => html.replace('%APP_VERSION%', version),
  };
}

/** 出来上がったファイルの一覧を埋め込んで、オフライン用の dist/sw.js を作る */
function offline(): Plugin {
  let outDir = 'dist';
  return {
    name: 'offline',
    apply: 'build',
    configResolved(config) {
      outDir = join(config.root, config.build.outDir);
    },
    closeBundle() {
      const files = readdirSync(outDir, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && !['sw.js', 'ogp.png'].includes(f.name)) // OGP画像はゲームでは使わない
        .map((f) => join(f.parentPath, f.name).slice(outDir.length + 1).replaceAll('\\', '/'))
        .sort();
      const template = readFileSync(join(import.meta.dirname, 'pwa/sw.js'), 'utf8');
      const hash = createHash('sha256').update(template);
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      writeFileSync(join(outDir, 'sw.js'), template
        .replace('= __FILES__', `= ${JSON.stringify(files.map((f) => `./${f}`))}`)
        .replace("'__VERSION__'", `'${hash.digest('hex').slice(0, 12)}'`));
    },
  };
}

export default defineConfig({
  // GitHub Pages のサブパス (/toss-castella/) でも動くように相対パスにする
  base: './',
  build: { chunkSizeWarningLimit: 900 },
  plugins: [appVersion(), offline()],
});
