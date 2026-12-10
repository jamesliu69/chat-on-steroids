import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error 發行目標規劃腳本直接由 Node 執行，沒有 TypeScript 宣告。
import { releaseTargets, verifyShards } from '../scripts/release-targets.mjs';

// 使用腳本的絕對路徑，讓 CLI 測試可從儲存庫以外的目錄執行。
const script = fileURLToPath(new URL('../scripts/release-targets.mjs', import.meta.url));

describe('release targets', () => {
  it('lists only the common targets with their release paths and shared artifacts', () => {
    const { include, files } = releaseTargets('common');
    expect(include).toMatchObject([
      { name: 'Windows x64', files: 'release/Chat-On-Steroids-Setup-x64.exe\nrelease/Chat-On-Steroids-Portable-x64.exe' },
      { name: 'macOS arm64' },
      { name: 'Linux x64' }
    ]);
    expect(files).toEqual([
      'Chat-On-Steroids-Setup-x64.exe',
      'Chat-On-Steroids-Portable-x64.exe',
      'Chat-On-Steroids-macOS-arm64.dmg',
      'Chat-On-Steroids-macOS-arm64.zip',
      'Chat-On-Steroids-Linux-x64.AppImage',
      'Chat-On-Steroids-Linux-x64.deb',
      'Chat-On-Steroids-Extension.zip',
      'Chat-On-Steroids-Native-Sources.tar.gz'
    ]);
  });

  it('lists all six targets by default and when requested explicitly', () => {
    const all = releaseTargets('all');
    expect(all.include).toMatchObject([
      { name: 'Windows x64', script: 'dist:x64' },
      { name: 'Windows arm64', script: 'dist:arm64' },
      { name: 'macOS x64', script: 'dist:mac:x64' },
      { name: 'macOS arm64', script: 'dist:mac:arm64' },
      { name: 'Linux x64', script: 'dist:linux:x64' },
      { name: 'Linux arm64', script: 'dist:linux:arm64' }
    ]);
    expect(all.files).toContain('Chat-On-Steroids-Portable-arm64.exe');
    expect(releaseTargets()).toEqual(all);
  });

  it('reports an unsupported selection instead of returning a release plan', () => {
    expect(() => releaseTargets('invalid')).toThrow('platforms must be all or common, got invalid');
  });

  it.for([
    { selection: 'all', args: [] },
    { selection: 'common', args: ['common'] }
  ])('prints the $selection plan and appends it to GITHUB_OUTPUT', ({ selection, args }, { onTestFinished }) => {
    const cwd = mkdtempSync(join(tmpdir(), 'cos-release-targets-'));
    onTestFinished(() => rmSync(cwd, { recursive: true, force: true }));
    const outputPath = join(cwd, 'output.txt');
    writeFileSync(outputPath, 'existing=value\n');

    const result = spawnSync(process.execPath, [script, ...args], {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, GITHUB_OUTPUT: outputPath }
    });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stderr).toBe('');
    const { include, files } = releaseTargets(selection);
    expect(result.stdout).toBe(`include=${JSON.stringify(include)}\nverify=${JSON.stringify(verifyShards(selection))}\nfiles=${files.join(' ')}\n`);
    expect(readFileSync(outputPath, 'utf8')).toBe(`existing=value\n${result.stdout}`);
  });

  it('exits with an error and no plan for an unsupported CLI argument', () => {
    const result = spawnSync(process.execPath, [script, 'invalid'], {
      cwd: tmpdir(),
      encoding: 'utf8',
      env: { ...process.env, GITHUB_OUTPUT: '' }
    });
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('platforms must be all or common, got invalid');
  });
});
