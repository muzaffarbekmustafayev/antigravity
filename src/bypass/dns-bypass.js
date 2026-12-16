/**
 * dns-bypass.js — Antigravity DNS & NRPT Unlocker Facade
 * Modullashtirilgan arxitektura:
 *   - dns/constants.js — Domenlar va provayderlar
 *   - dns/packet.js    — Wire-format DNS kodlash/dekodlash
 *   - dns/forwarder.js — DoH va UDP provayderlar poygasi
 *   - dns/egress.js    — Tarmoq interfeysini aniqlash
 *   - dns/relay.js     — Loopback 127.0.0.53:53 xizmati
 *   - dns/nrpt.js      — Windows NRPT qoidalarini sozlash
 *   - dns/hosts.js     — hosts fayli zaxira marshruti
 */

'use strict';

const os = require('os');

const {
  AG_HOSTNAMES,
  PROVIDERS,
  RELAY_IP,
} = require('./dns/constants');

const {
  detectEgress,
} = require('./dns/egress');

const {
  isRelayActive,
  startRelay,
  stopRelay,
  getRelayEgress,
  setVerifiedHostMap,
  clearVerifiedHostMap,
} = require('./dns/relay');

const {
  installNrptRules,
  removeNrptRules,
  isNrptApplied,
  flushDnsCache,
} = require('./dns/nrpt');

const {
  writeHostsEntries,
  removeHostsEntries,
  pinHostsFallback,
  isHostsApplied,
} = require('./dns/hosts');

const {
  findSubstitutingProviders,
  resolveViaProvider,
} = require('./dns/forwarder');

const system = require('./dns/system');

let _installedByUs = false;

/**
 * SmartDNS, NRPT, Hosts va Tizim himoyasi orqali VPN-siz to'liq unlock qilish
 */
async function setup(options = {}) {
  const config = require('../config');
  if (config.SAFE_MODE && !config.ENABLE_SYSTEM_BYPASS && !options.force) {
    return { ok: false, error: 'Xavfsiz rejim (SAFE_MODE): Tizim sozlamalarini o\'zgartirish bloklangan.' };
  }

  if (os.platform() !== 'win32') {
    return { ok: false, error: 'DNS bypass faqat Windows tizimida mavjud.' };
  }

  const egress = detectEgress();
  const ifName = egress?.ifName ?? null;

  // Avval eski hosts yozuvlarini (o'lik/Google direct IP larni) va keshni tozalash
  clearVerifiedHostMap();
  removeHostsEntries();

  try {
    await startRelay(egress);
  } catch (e) {
    if (!isRelayActive()) {
      console.warn('[bypass] Relay start warning:', e.message);
    }
  }

  const relayRunning = isRelayActive();

  // NRPT qoidalarini har doim yangilab qo'yish (yangi Antigravity domenlari qo'shilgan bo'lishi mumkin)
  removeNrptRules();
  const nameservers = relayRunning ? [RELAY_IP] : [];
  if (!relayRunning && egress) {
    for (const p of PROVIDERS) {
      if (p.transport === 'udp') {
        for (const ip of (p.v4 || [])) nameservers.push(ip);
      }
    }
  }
  const nrptRes = nameservers.length ? installNrptRules(nameservers) : { ok: false };
  const nrptOk = !!(nrptRes && nrptRes.ok);

  // Tizim darajasidagi himoya: QUIC (UDP 443) blok + IPv4 ustuvorligi
  const sysRes = system.applySystemBypass();

  // Go va Electron NRPT ni chetlab o'tmasligi uchun har bir domen uchun tirik proksi IP ni hosts + relay ga bog'lash
  const hostsRes = await pinHostsFallback(ifName);
  if (hostsRes && hostsRes.ok && hostsRes.verifiedMap) {
    setVerifiedHostMap(hostsRes.verifiedMap);
  }

  _installedByUs = true;
  flushDnsCache();

  const methodParts = [];
  if (nrptOk) methodParts.push('nrpt');
  if (relayRunning) methodParts.push('relay');
  if (hostsRes?.ok) methodParts.push('hosts');
  if (sysRes?.ok) methodParts.push('system');

  return {
    ok: !!(hostsRes?.ok || nrptOk || relayRunning),
    method: methodParts.length ? methodParts.join(' + ') : 'none',
    ifName,
    hostsOk: !!hostsRes?.ok,
    hostsPinnedCount: hostsRes?.pinnedCount || 0,
    hostsUsedIps: hostsRes?.usedIps || [],
    hostsError: hostsRes?.error || null,
    nrptOk,
    relayRunning,
    systemOk: !!sysRes?.ok,
    ipv4Preferred: !!sysRes?.ipv4Preferred,
    quicBlockedCount: sysRes?.quicBlockedCount || 0,
    endpointConfigured: !!sysRes?.endpointConfigured,
    note: hostsRes?.ok
      ? `Tasdiqlangan SmartDNS (${hostsRes.pinnedCount} domen -> ${(hostsRes.usedIps || []).join(', ')}) yoqildi`
      : 'SmartDNS Relay / NRPT yoqildi (hosts uchun tirik zaxira IP topilmadi)',
  };
}

/**
 * Sozlangan qoidalarni tozalash
 */
function teardown(force = false) {
  if (!_installedByUs && !force) {
    clearVerifiedHostMap();
    stopRelay();
    return;
  }
  _installedByUs = false;
  clearVerifiedHostMap();
  stopRelay();
  removeNrptRules();
  removeHostsEntries();
  system.restoreSystemBypass();
  flushDnsCache();
}

/**
 * Tarmoq va DNS holatini qaytarish
 */
function status(deep = false) {
  const relayEgress = getRelayEgress();
  const hostsActive = isHostsApplied();
  const nrptActive  = deep ? isNrptApplied() : (_installedByUs || isRelayActive());
  return {
    mode: hostsActive ? 'hosts' : (nrptActive ? 'nrpt' : 'none'),
    hostsApplied: hostsActive,
    relayRunning: isRelayActive(),
    nrptApplied:  nrptActive,
    ifName:       relayEgress?.ifName ?? null,
  };
}

module.exports = {
  AG_HOSTNAMES,
  PROVIDERS,
  setup,
  teardown,
  status,
  startRelay,
  stopRelay,
  installNrptRules,
  removeNrptRules,
  isNrptApplied,
  isHostsApplied,
  flushDnsCache,
  detectEgress,
  findSubstitutingProviders,
  writeHostsEntries,
  removeHostsEntries,
  pinHostsFallback,
  resolveViaProvider,
  system,
};
