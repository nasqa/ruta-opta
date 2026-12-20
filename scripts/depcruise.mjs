import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const bin = join(root, 'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs');

// One run per app and package: the `@/` alias is that workspace's tsconfig, and only one tsconfig fits a run
const workspaces = ['apps', 'packages'].flatMap((folder) =>
  existsSync(join(root, folder)) ? readdirSync(join(root, folder)).map((name) => `${folder}/${name}`) : [],
);

const failed = workspaces
  .filter((workspace) => existsSync(join(root, workspace, 'tsconfig.json')))
  .filter((workspace) => {
    const { status } = spawnSync(
      process.execPath,
      [bin, '--config', '.dependency-cruiser.cjs', '--ts-config', `${workspace}/tsconfig.json`, '--output-type', 'err', ...process.argv.slice(2), workspace],
      { cwd: root, stdio: 'inherit' },
    );
    return status !== 0;
  });

if (failed.length) {
  console.error(`dependency-cruiser failed in: ${failed.join(', ')}`);
  process.exit(1);
}
