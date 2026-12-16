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

function applySystemBypass() {
  if (os.platform() !== 'win32') {
    return { ok: false, ipv4Preferred: false, quicBlockedCount: 0 };
  }
  const ipv4Preferred = applyIpv4Precedence();
  const fw = applyFirewallQuicBlock();
  return {
    ok: !!(ipv4Preferred || fw.ok),
    ipv4Preferred,
    quicBlockedCount: fw.count || 0,
  };
}

function restoreSystemBypass() {
  if (os.platform() !== 'win32') return;
  removeFirewallQuicBlock();
  restoreIpv4Precedence();
}

module.exports = {
  FW_GROUP,
  collectAntigravityExes,
  applyFirewallQuicBlock,
  removeFirewallQuicBlock,
  applyIpv4Precedence,
  restoreIpv4Precedence,
  applySystemBypass,
  restoreSystemBypass,
};
