/**
 * system.js — Windows tizim darajasidagi tarmoq himoyasi (VPN-siz rejim uchun)
 *
 * 1. Antigravity jarayonlari uchun HTTP/3 QUIC (UDP 443) ni Windows Firewall orqali bloklash
 *    — "bir marta ishladi keyin ishlamay qoldi" (Alt-Svc: h3=":443") muammosini yo'qotadi.
 * 2. IPv4 ustuvorligini (prefixpolicy ::ffff:0:0/96 50 0) yoqish
 *    — IPv6 orqali Google ga to'g'ridan-to'g'ri sizib chiqishni (leak) to'xtatadi.
 */

'use strict';

const os   = require('os');
const fs   = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const Logger = require('../../logger');

const FW_GROUP = 'AG_BYPASS';

function runPs(script, timeoutMs = 15000) {
  if (os.platform() !== 'win32') return null;
  try {
    const preamble = `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8; $ProgressPreference = 'SilentlyContinue';\n`;
    const encoded = Buffer.from(preamble + script, 'utf16le').toString('base64');
    return execFileSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { timeout: timeoutMs, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
    );
  } catch (e) {
    Logger.debug('[system] PowerShell xato:', e.message);
    return null;
  }
}

function collectAntigravityExes() {
  if (os.platform() !== 'win32') return [];
  const exes = new Set();

  try {
    const detector = require('../patcher/detector');
    const bins = detector.getAllBinaryTargets ? detector.getAllBinaryTargets() : [];
    for (const b of bins) {
      if (b && b.toLowerCase().endsWith('.exe') && fs.existsSync(b)) {
        exes.add(path.resolve(b));
      }
    }

    const roots = detector.discoverInstalls ? detector.discoverInstalls() : [];
    for (const r of roots) {
      for (const exeName of ['Antigravity IDE.exe', 'Antigravity.exe']) {
        const candidate = path.join(r, exeName);
        try {
          if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
            exes.add(path.resolve(candidate));
          }
        } catch (_) {}
      }
    }
  } catch (_) {}

  return Array.from(exes);
}

function applyFirewallQuicBlock() {
  if (os.platform() !== 'win32') return { ok: false, count: 0 };
  const exes = collectAntigravityExes();
  if (exes.length === 0) return { ok: true, count: 0 };

  const escapedList = exes.map(p => `'${p.replace(/'/g, "''")}'`).join(',');
  const script = `
if (-not (Get-Command New-NetFirewallRule -ErrorAction SilentlyContinue)) { exit 1 }
Get-NetFirewallRule -Group '${FW_GROUP}' -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
$exes = @(${escapedList})
$idx = 0
foreach ($exe in $exes) {
  if (Test-Path $exe) {
    New-NetFirewallRule -DisplayName "AG Bypass Block QUIC $idx" -Group '${FW_GROUP}' -Direction Outbound -Action Block -Protocol UDP -RemotePort 443 -Program $exe -Profile Any -Enabled True -ErrorAction SilentlyContinue | Out-Null
    $idx++
  }
}
"OK:$idx"`.trim();

  const out = runPs(script, 15000);
  const m = out && out.match(/OK:(\d+)/);
  const count = m ? parseInt(m[1], 10) : 0;
  return { ok: !!m, count };
}

function removeFirewallQuicBlock() {
  if (os.platform() !== 'win32') return;
  const script = `
if (Get-Command Get-NetFirewallRule -ErrorAction SilentlyContinue) {
  Get-NetFirewallRule -Group '${FW_GROUP}' -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
}`.trim();
  runPs(script, 10000);
}

function applyIpv4Precedence() {
  if (os.platform() !== 'win32') return false;
  try {
    execFileSync('netsh.exe', ['interface', 'ipv6', 'set', 'prefixpolicy', '::ffff:0:0/96', '50', '0'], {
      timeout: 5000,
      windowsHide: true,
      stdio: 'ignore',
    });
    return true;
  } catch (_) {
    return false;
  }
}

function restoreIpv4Precedence() {
  if (os.platform() !== 'win32') return;
  try {
    execFileSync('netsh.exe', ['interface', 'ipv6', 'set', 'prefixpolicy', '::ffff:0:0/96', '35', '4'], {
      timeout: 5000,
      windowsHide: true,
      stdio: 'ignore',
    });
  } catch (_) {}
}

const DAILY_ENDPOINT = 'https://daily-cloudcode-pa.googleapis.com';
const PRIMARY_ENDPOINT = 'https://cloudcode-pa.googleapis.com';

function getIdeSettingsPaths() {
  if (os.platform() !== 'win32') return [];
  const appdata = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  const candidates = [];
  for (const folder of ['Antigravity', 'Antigravity IDE', 'Google Antigravity']) {
    const userDir = path.join(appdata, folder, 'User');
    if (fs.existsSync(userDir)) {
      candidates.push(path.join(userDir, 'settings.json'));
    }
  }
  return candidates;
}

function applyDailyEndpointConfig() {
  if (os.platform() !== 'win32') return { ok: false, settingsUpdated: 0, envSet: false };
  let envSet = false;
  let settingsUpdated = 0;

  try {
    const out = runPs(`
$cur = [Environment]::GetEnvironmentVariable('CLOUD_CODE_URL', 'User')
if ([string]::IsNullOrWhiteSpace($cur) -or $cur -eq '${PRIMARY_ENDPOINT}' -or $cur -eq '${DAILY_ENDPOINT}') {
  [Environment]::SetEnvironmentVariable('CLOUD_CODE_URL', '${DAILY_ENDPOINT}', 'User')
  "ENV_OK"
}`, 8000);
    if (out && out.includes('ENV_OK')) {
      envSet = true;
      process.env.CLOUD_CODE_URL = DAILY_ENDPOINT;
    }
  } catch (_) {}

  for (const settingsPath of getIdeSettingsPaths()) {
    try {
      let data = {};
      if (fs.existsSync(settingsPath)) {
        const raw = fs.readFileSync(settingsPath, 'utf8').replace(/^\uFEFF/, '').trim();
        if (raw) {
          try {
            data = JSON.parse(raw);
          } catch (_) {
            // Skip files with non-standard JSONC comments so we never corrupt user settings
            if (!/"jetski\.cloudCodeUrl"/.test(raw)) continue;
            const replaced = raw.replace(
              /"jetski\.cloudCodeUrl"\s*:\s*"[^"]*"/,
              `"jetski.cloudCodeUrl": "${DAILY_ENDPOINT}"`
            );
            if (replaced !== raw) {
              fs.writeFileSync(settingsPath, replaced, 'utf8');
              settingsUpdated++;
            }
            continue;
          }
        }
      }
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        const curUrl = data['jetski.cloudCodeUrl'];
        if (!curUrl || curUrl === PRIMARY_ENDPOINT) {
          data['jetski.cloudCodeUrl'] = DAILY_ENDPOINT;
          fs.writeFileSync(settingsPath, JSON.stringify(data, null, 2) + '\r\n', 'utf8');
          settingsUpdated++;
        } else if (curUrl === DAILY_ENDPOINT) {
          settingsUpdated++;
        }
      }
    } catch (_) {}
  }

  return { ok: envSet || settingsUpdated > 0, envSet, settingsUpdated };
}

function restoreDailyEndpointConfig() {
  if (os.platform() !== 'win32') return;
  try {
    runPs(`
$cur = [Environment]::GetEnvironmentVariable('CLOUD_CODE_URL', 'User')
if ($cur -eq '${DAILY_ENDPOINT}') {
  [Environment]::SetEnvironmentVariable('CLOUD_CODE_URL', $null, 'User')
}`, 8000);
    if (process.env.CLOUD_CODE_URL === DAILY_ENDPOINT) {
      delete process.env.CLOUD_CODE_URL;
    }
  } catch (_) {}

  for (const settingsPath of getIdeSettingsPaths()) {
    try {
      if (!fs.existsSync(settingsPath)) continue;
      const raw = fs.readFileSync(settingsPath, 'utf8').replace(/^\uFEFF/, '').trim();
      if (!raw) continue;
      const data = JSON.parse(raw);
      if (data && typeof data === 'object' && data['jetski.cloudCodeUrl'] === DAILY_ENDPOINT) {
        delete data['jetski.cloudCodeUrl'];
        fs.writeFileSync(settingsPath, JSON.stringify(data, null, 2) + '\r\n', 'utf8');
      }
    } catch (_) {}
  }
}

function applySystemBypass() {
  if (os.platform() !== 'win32') {
    return { ok: false, ipv4Preferred: false, quicBlockedCount: 0, endpointConfigured: false };
  }
  const ipv4Preferred = applyIpv4Precedence();
  const fw = applyFirewallQuicBlock();
  const ep = applyDailyEndpointConfig();
  return {
    ok: !!(ipv4Preferred || fw.ok || ep.ok),
    ipv4Preferred,
    quicBlockedCount: fw.count || 0,
    endpointConfigured: !!(ep && ep.ok),
  };
}

function restoreSystemBypass() {
  if (os.platform() !== 'win32') return;
  removeFirewallQuicBlock();
  restoreIpv4Precedence();
  restoreDailyEndpointConfig();
}

module.exports = {
  FW_GROUP,
  DAILY_ENDPOINT,
  collectAntigravityExes,
  applyFirewallQuicBlock,
  removeFirewallQuicBlock,
  applyIpv4Precedence,
  restoreIpv4Precedence,
  applyDailyEndpointConfig,
  restoreDailyEndpointConfig,
  applySystemBypass,
  restoreSystemBypass,
};
