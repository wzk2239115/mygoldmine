import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, realpath, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
if (process.platform !== 'darwin' || process.arch !== 'arm64' || !process.argv[2]) {
  throw Error('请在 Apple Silicon Mac 上运行，并指定安装镜像输出路径。');
}
const destination = path.resolve(process.argv[2]);
const license = process.env.NODE_DISTRIBUTION_LICENSE || path.resolve(process.execPath, '../../LICENSE');
const root = await mkdtemp(path.join(await realpath(tmpdir()), 'goldmine-package-'));
function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(`${command} 退出码：${result.status ?? result.signal}`);
}
try {
  const staging = path.join(root, 'image');
  const bundle = path.join(staging, 'GoldMine.app');
  const resources = path.join(bundle, 'Contents/Resources');
  const binaries = path.join(bundle, 'Contents/MacOS');
  await mkdir(resources, { recursive: true });
  await mkdir(binaries);
  await cp(path.join(here, 'Info.plist'), path.join(bundle, 'Contents/Info.plist'));
  await cp(process.execPath, path.join(binaries, 'node'));
  await cp(license, path.join(resources, 'Node-LICENSE'));
  await cp(path.join(here, 'readonly-server.mjs'), path.join(resources, 'readonly-server.mjs'));
  run(process.execPath, [path.join(here, 'snapshot.mjs'), resources]);
  run('xcrun', ['swiftc', '-O', '-target', 'arm64-apple-macos13.0', path.join(here, 'main.swift'),
    '-o', path.join(binaries, 'GoldMine')]);
  run('codesign', ['--force', '--sign', '-', path.join(binaries, 'node')]);
  run('codesign', ['--force', '--sign', '-', bundle]);
  run('codesign', ['--verify', '--deep', '--strict', bundle]);
  await symlink('/Applications', path.join(staging, 'Applications'));
  run('hdiutil', ['create', '-volname', 'GoldMine Read Only', '-srcfolder', staging, '-format', 'UDZO', destination]);
} finally {
  await rm(root, { recursive: true, force: true });
}
