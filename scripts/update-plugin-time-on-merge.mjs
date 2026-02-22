#!/usr/bin/env node
/**
 * 更新本次变更插件的 updateTime
 * 通过 git diff 比较 BASE_REF 和 CURRENT_REF 之间的插件变更
 */

import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const PLUGINS_FILE = resolve(ROOT, 'plugins.v4.json');

function log(msg) {
  console.log(`[${new Date().toISOString()}] ${msg}`);
}

function logError(msg) {
  console.error(`[${new Date().toISOString()}] ❌ ${msg}`);
}

function logOk(msg) {
  console.log(`[${new Date().toISOString()}] ✅ ${msg}`);
}

function getUTCTime() {
  const now = new Date();
  return now.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function checkFileExists(filePath) {
  if (!existsSync(filePath)) {
    throw new Error(`文件不存在: ${filePath}`);
  }
}

function gitShow(ref, filePath) {
  try {
    return execSync(`git show ${ref}:${filePath}`, {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe']
    });
  } catch (err) {
    return null;
  }
}

function findChangedPlugins(oldData, newData) {
  const changed = new Set();
  const oldPlugins = oldData?.plugins || [];
  const newPlugins = newData?.plugins || [];

  const oldMap = new Map(oldPlugins.map(p => [p.id, p]));
  const newMap = new Map(newPlugins.map(p => [p.id, p]));

  for (const plugin of newPlugins) {
    const oldPlugin = oldMap.get(plugin.id);
    if (!oldPlugin) {
      changed.add(plugin.id);
      log(`[新增] ${plugin.id}`);
    } else {
      const oldStr = JSON.stringify(oldPlugin);
      const newStr = JSON.stringify(plugin);
      if (oldStr !== newStr) {
        changed.add(plugin.id);
        log(`[变更] ${plugin.id}`);
      }
    }
  }

  for (const id of oldMap.keys()) {
    if (!newMap.has(id)) {
      log(`[删除] ${id}`);
    }
  }

  return changed;
}

async function main() {
  const baseRef = process.env.BASE_REF || 'HEAD~1';
  const currentRef = process.env.CURRENT_REF || 'HEAD';

  log(`比较 ${baseRef} 和 ${currentRef} 之间的插件变更...`);
  checkFileExists(PLUGINS_FILE);

  const oldContent = gitShow(baseRef, 'plugins.v4.json');
  const currentContent = readFileSync(PLUGINS_FILE, 'utf-8');

  if (!oldContent) {
    log('无法获取旧版本内容，跳过更新');
    return;
  }

  let oldData, currentData;
  try {
    oldData = JSON.parse(oldContent);
    currentData = JSON.parse(currentContent);
  } catch (err) {
    throw new Error(`解析 JSON 失败: ${err.message}`);
  }

  const changedPluginIds = findChangedPlugins(oldData, currentData);

  if (changedPluginIds.size === 0) {
    log('没有检测到插件变更，跳过更新');
    return;
  }

  const utcNow = getUTCTime();
  let updatedCount = 0;

  for (const plugin of currentData.plugins || []) {
    if (changedPluginIds.has(plugin.id)) {
      plugin.updateTime = utcNow;
      updatedCount++;
      logOk(`[${plugin.id}] updateTime 已设置为: ${utcNow}`);
    }
  }

  if (updatedCount > 0) {
    writeFileSync(PLUGINS_FILE, JSON.stringify(currentData, null, 2), 'utf-8');
    logOk(`✅ 共更新 ${updatedCount} 个插件的 updateTime`);
  } else {
    log('ℹ️ 无需更新');
  }
}

(async () => {
  try {
    await main();
  } catch (err) {
    logError(`脚本执行失败: ${err.message}`);
    process.exit(1);
  }
})();