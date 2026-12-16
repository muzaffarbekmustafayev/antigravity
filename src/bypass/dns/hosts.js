/**
 * hosts.js — Windows va Unix tizimlari uchun hosts faylini xavfsiz boshqarish
 * Har bir Antigravity domeni uchun tirik SmartDNS SNI proksi IP sini TLS+HTTPS orqali tekshiradi,
 * o'lik (217.60.179.6) yoki to'g'ridan-to'g'ri Google (172.217.*) yozuvlarni tozalaydi.
 */

'use strict';

const fs    = require('fs');
const path  = require('path');
const os    = require('os');
const https = require('https');
const { execFileSync } = require('child_process');
const {
  HOSTS_BEGIN,
  HOSTS_END,
  AG_HOSTNAMES,
  PROVIDERS,
  DEFAULT_FALLBACK_IPS,
  isSinkholeIp,
  isGoogleDirectIp,
} = require('./constants');
const Logger = require('../../logger');

const LEGACY_HOSTS_BEGIN = '# BEGIN ANTIGRAVITY-BYPASS-RUSSIA';
const LEGACY_HOSTS_END   = '# END ANTIGRAVITY-BYPASS-RUSSIA';

const EOL = os.platform() === 'win32' ? '\r\n' : '\n';
const AG_HOST_SET = new Set(AG_HOSTNAMES.map(h => h.toLowerCase()));

function hostsPath() {
  if (os.platform() === 'win32') {
    const root = process.env.SystemRoot || 'C:\\Windows';
    return path.join(root, 'System32', 'drivers', 'etc', 'hosts');
  }
  return '/etc/hosts';
}

function renderHostsBlock(entries) {
  let out = `${HOSTS_BEGIN}${EOL}`;
  for (const { hostname, ip } of entries) {
    out += `${ip} ${hostname}${EOL}`;
  }
  out += `${HOSTS_END}${EOL}`;
  return out;
}

function replaceHostsBlock(existing, block) {
  const lines = existing.replace(/\r\n/g, '\n').split('\n');
  let inside = false;
  let insideLegacy = false;
  const kept = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith(HOSTS_BEGIN)) { inside = true; continue; }
    if (inside) { if (trimmed.startsWith(HOSTS_END)) inside = false; continue; }

    if (trimmed.startsWith(LEGACY_HOSTS_BEGIN)) { insideLegacy = true; continue; }
    if (insideLegacy) { if (trimmed.startsWith(LEGACY_HOSTS_END)) insideLegacy = false; continue; }

    // Boshqa vositalar qoldirgan eski Antigravity yozuvlarini ham tozalash
    if (trimmed && !trimmed.startsWith('#')) {
      const noComment = trimmed.split('#')[0].trim();
      const parts = noComment.split(/\s+/);
      if (parts.length >= 2 && parts.slice(1).some(h => AG_HOST_SET.has(h.toLowerCase()))) {
        continue;
      }
    }

    kept.push(line);
  }

  let out = kept.join(EOL);
  if (block) {
    if (out.length && !out.endsWith(EOL)) out += EOL;
    out += block;
  }
  return out;
}

function ensureHostsWritable(filePath) {
  if (os.platform() === 'win32') {
    try {
      execFileSync('attrib.exe', ['-R', filePath], { stdio: 'ignore', windowsHide: true });
    } catch (_) {}
  }
  try {
    fs.chmodSync(filePath, 0o666);
  } catch (_) {}
}

function isHostsApplied() {
  try {
    const p = hostsPath();
    if (!fs.existsSync(p)) return false;
    const cur = fs.readFileSync(p, 'utf8');
    return cur.includes(HOSTS_BEGIN) || cur.includes(LEGACY_HOSTS_BEGIN);
  } catch (_) {
    return false;
  }
}

function writeHostsEntries(entries) {
  try {
    const p = hostsPath();
    if (!fs.existsSync(p)) {
      return { ok: false, error: 'Hosts fayli topilmadi' };
    }

    ensureHostsWritable(p);
    const cur = fs.readFileSync(p, 'utf8');
    const upd = replaceHostsBlock(cur, entries.length ? renderHostsBlock(entries) : null);

    if (upd !== cur) {
      try {
        fs.writeFileSync(p, upd, 'utf8');
      } catch (writeErr) {
        if (os.platform() === 'win32' && (writeErr.code === 'EPERM' || writeErr.code === 'EACCES')) {
          const tmpFile = path.join(os.tmpdir(), `ag_hosts_${Date.now()}.tmp`);
          fs.writeFileSync(tmpFile, upd, 'utf8');
          const psScript = `Copy-Item -Path '${tmpFile}' -Destination '${p}' -Force; Remove-Item -Path '${tmpFile}' -Force`;
          const encoded = Buffer.from(`[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; ${psScript}`, 'utf16le').toString('base64');
          execFileSync('powershell.exe', [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            `Start-Process powershell.exe -Verb RunAs -Wait -ArgumentList '-NoProfile -NonInteractive -EncodedCommand ${encoded}'`
          ], { windowsHide: true });
        } else {
          throw writeErr;
        }
      }
      Logger.debug('Hosts fayli muvaffaqiyatli yangilandi.');
    }
    return { ok: true };
  } catch (e) {
    Logger.error('Hosts fayliga yozishda xato:', e.message);
    return { ok: false, error: e.message };
  }
}

function removeHostsEntries() {
  try {
    const p = hostsPath();
    if (!fs.existsSync(p)) return { ok: true };
    const cur = fs.readFileSync(p, 'utf8');
    const cleaned = replaceHostsBlock(cur, null);
    if (cleaned === cur) return { ok: true };
    return writeHostsEntries([]);
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/**
 * Berilgan SmartDNS proksi IP muayyan domen uchun TLS SNI + HTTPS orqali haqiqatda ishlashini tekshirish
 */
function probeHostnameViaIp(ip, hostname, timeoutMs = 2000) {
  return new Promise((resolve) => {
    let finished = false;
    const done = (ok) => {
      if (!finished) {
        finished = true;
        resolve(ok);
      }
    };

    const reqPath = hostname.includes('cloudcode')
      ? '/v1internal:loadCodeAssist'
      : (hostname.includes('generativelanguage') ? '/v1beta/models' : '/');
    const method = hostname.includes('cloudcode') ? 'POST' : 'GET';

    const req = https.request({
      host: ip,
      port: 443,
      path: reqPath,
      method,
      servername: hostname,
      headers: {
        Host: hostname,
        'Content-Type': 'application/json',
      },
      timeout: timeoutMs,
    }, (res) => {
      let body = '';
      res.on('data', (c) => {
        if (body.length < 1024) body += c;
      });
      res.on('end', () => {
        const locBlocked =
          (res.statusCode === 400 || res.statusCode === 403) &&
          /location is not supported|user location|FAILED_PRECONDITION/i.test(body);
        done(!locBlocked && res.statusCode < 500);
      });
    });

    req.on('error', () => done(false));
    req.on('timeout', () => {
      req.destroy();
      done(false);
    });
    if (method === 'POST') req.write('{}');
    req.end();
  });
}

async function pinHostsFallback(ifName) {
  try {
    const { resolveViaProvider, resolveReference } = require('./forwarder');

    const withTimeout = (p, ms, fallback) =>
      Promise.race([p, new Promise((r) => setTimeout(() => r(fallback), ms))]);

    const probeDomains = [
      'daily-cloudcode-pa.googleapis.com',
      'cloudcode-pa.googleapis.com',
      'aicode.googleapis.com',
      'generativelanguage.googleapis.com',
      'aisandbox-pa.googleapis.com',
    ];

    const perDomainCandidates = new Map();
    const globalProxyPool = [];
    const addProxyIp = (domain, ip) => {
      if (!ip || isSinkholeIp(ip) || isGoogleDirectIp(ip)) return;
      if (!globalProxyPool.includes(ip)) globalProxyPool.push(ip);
      if (domain) {
        if (!perDomainCandidates.has(domain)) perDomainCandidates.set(domain, []);
        const list = perDomainCandidates.get(domain);
        if (!list.includes(ip)) list.push(ip);
      }
    };

    // Barcha provayderlardan jonli SmartDNS proksi IP larni yig'ish (Google to'g'ridan-to'g'ri IP larini chiqarib tashlash)
    const discoveryTasks = [];
    for (const domain of probeDomains) {
      discoveryTasks.push(
        withTimeout(resolveReference(domain, ifName), 2000, []).then((refIps) => ({ type: 'ref', domain, ips: refIps || [] }))
      );
      for (const p of PROVIDERS) {
        discoveryTasks.push(
          withTimeout(resolveViaProvider(domain, p, ifName), 2200, []).then((ips) => ({ type: 'prov', domain, ips: ips || [] }))
        );
      }
    }

    const discoveryResults = await Promise.all(discoveryTasks);
    const refSets = new Map();
    for (const r of discoveryResults) {
      if (r.type === 'ref') {
        if (!refSets.has(r.domain)) refSets.set(r.domain, new Set());
        for (const ip of r.ips) refSets.get(r.domain).add(ip);
      }
    }
    for (const r of discoveryResults) {
      if (r.type === 'prov') {
        const ref = refSets.get(r.domain) || new Set();
        for (const ip of r.ips) {
          if (!ref.has(ip)) addProxyIp(r.domain, ip);
        }
      }
    }

    for (const fallbackIp of (DEFAULT_FALLBACK_IPS || [])) {
      addProxyIp(null, fallbackIp);
    }

    if (globalProxyPool.length === 0) {
      return { ok: false, pinnedCount: 0, verifiedMap: {}, error: 'SmartDNS proksi IP topilmadi' };
    }

    // Har bir Antigravity domeni uchun eng tezkor va TLS+HTTPS tasdiqlangan proksi IP ni tanlash
    const candidateIpsToTest = globalProxyPool.slice(0, 8);
    const verifiedEntries = [];
    const verifiedMap = {};

    await Promise.all(AG_HOSTNAMES.map(async (hostname) => {
      const domainPreferred = perDomainCandidates.get(hostname) || [];
      const orderedIps = [...domainPreferred, ...candidateIpsToTest.filter(ip => !domainPreferred.includes(ip))];

      for (const ip of orderedIps.slice(0, 6)) {
        const ok = await probeHostnameViaIp(ip, hostname, 2200);
        if (ok) {
          verifiedEntries.push({ hostname, ip });
          verifiedMap[hostname] = ip;
          return;
        }
      }
    }));

    if (verifiedEntries.length === 0) {
      return {
        ok: false,
        pinnedCount: 0,
        verifiedMap: {},
        error: 'Ishlaydigan SmartDNS proksi IP topilmadi (hosts ga o\'lik IP yozilmadi)',
      };
    }

    // Asl tartibni saqlash
    const orderedEntries = AG_HOSTNAMES
      .filter(h => verifiedMap[h])
      .map(h => ({ hostname: h, ip: verifiedMap[h] }));

    const writeRes = writeHostsEntries(orderedEntries);
    if (!writeRes.ok) {
      return { ok: false, pinnedCount: 0, verifiedMap: {}, error: writeRes.error };
    }

    const usedIps = Array.from(new Set(orderedEntries.map(e => e.ip)));
    Logger.debug(`Hosts fayli yangilandi: ${orderedEntries.length} domen -> ${usedIps.join(', ')}`);

    return {
      ok: true,
      pinnedCount: orderedEntries.length,
      usedIps,
      verifiedMap,
      entries: orderedEntries,
    };
  } catch (e) {
    return { ok: false, pinnedCount: 0, verifiedMap: {}, error: e.message };
  }
}

module.exports = {
  hostsPath,
  renderHostsBlock,
  replaceHostsBlock,
  isHostsApplied,
  writeHostsEntries,
  removeHostsEntries,
  pinHostsFallback,
  probeHostnameViaIp,
};
