#!/usr/bin/env node
/**
 * cli.js — Antigravity Bypass & Regional Unlocker (Modular CLI Entrypoint)
 *
 * Standalone .exe sifatida ishga tushganda avtomatik Administrator huquqini
 * so'raydi va to'liq interaktiv menyuni ochadi.
 */

'use strict';

const readline = require('readline');
const patch    = require('./src/bypass/patch');
const bypass   = require('./src/bypass');
const dnsBypass = require('./src/bypass/dns-bypass');
const { getNetworkStatus, probeGoogleAccess } = require('./src/network');
const {
  C,
  cls,
  center,
  drawBanner,
  ensureAdminElevation,
  exitGracefully,
} = require('./src/ui/colors');
const {
  renderDiscoveryCards,
  renderInstalledList,
  renderMenuOptions,
  ask,
  waitEnter,
} = require('./src/ui/views');
const {
  handlePatchSingle,
  handlePatchAll,
  handleRestore,
  handleStatus,
  handleWatchdog,
} = require('./src/ui/handlers');

const RESTRICTED_COUNTRIES = new Set(['RU', 'BY', 'CN', 'IR', 'KP', 'SY', 'CU', 'SD']);

/**
 * Avtomatik rejim (npm start):
 * Barcha aniqlangan va hali patchlanmagan (qolgan) o'rnatilmalarni avtomatik tanlab patchlaydi,
 * Google API kirishini jonli tekshiradi va region/probe natijasiga qarab SmartDNS yoki VPN rejimini sozlaydi.
 */
async function runAutoStart() {
  cls();
  const netInfo = await getNetworkStatus(true);
  drawBanner(netInfo);

  const allInstalls = patch.detectInstallations(true);
  renderDiscoveryCards(allInstalls);

  const installedOnly = allInstalls.filter(i => i.status === 'found');
  renderInstalledList(installedOnly);

  const remaining = installedOnly.filter(i => i.patch !== 'already patched');

  if (installedOnly.length === 0) {
    console.log(`  ${C.yellow}⚠ Antigravity o'rnatilmalari topilmadi.${C.reset}`);
  } else if (remaining.length === 0) {
    console.log(`  ${C.green}✓ Barcha aniqlangan o'rnatilmalar allaqachon patchlangan.${C.reset}`);
  } else {
    console.log(`  ${C.cyan}⚡ Qolgan ${remaining.length} ta o'rnatilma avtomatik tanlandi:${C.reset}`);
    for (const inst of remaining) {
      console.log(`     • ${C.bold}${inst.name}${C.reset}`);
    }
    console.log('');

    patch.killAffectedProcesses();
    for (const inst of remaining) {
      const r = patch.patchInstallation(inst, { force: true });
      if (r.success || r.alreadyDone) {
        console.log(`  ${C.green}✓${C.reset}  ${C.bold}${inst.name}${C.reset} muvaffaqiyatli patchlandi!`);
        for (const d of r.details) {
          console.log(`     ${C.dim}• ${d}${C.reset}`);
        }
      } else {
        console.log(`  ${C.red}✗${C.reset}  ${inst.name} xatolik: ${r.errors.join(', ')}`);
      }
    }
  }

  console.log('');
  console.log(`  ${C.cyan}ℹ${C.reset}  Google AI API ulanishi jonli tekshirilmoqda...`);
  const directProbe = await probeGoogleAccess(null, 2500);
  const country = String(netInfo?.country || '').toUpperCase();
  const forceSmartDns = process.argv.includes('--smartdns') || process.env.FORCE_SMARTDNS === 'true';
  const needsSmartDns =
    forceSmartDns ||
    !country ||
    country === 'UNKNOWN' ||
    RESTRICTED_COUNTRIES.has(country) ||
    directProbe.blocked ||
    directProbe.aborted ||
    !directProbe.ok;

  let dRes = null;
  if (needsSmartDns) {
    if (directProbe.blocked && !RESTRICTED_COUNTRIES.has(country)) {
      console.log(`  ${C.yellow}⚠${C.reset}  Joriy IP (${netInfo?.ip || '-'}, ${country}) Google tomonidan bloklangan ("User location is not supported").`);
    }
    console.log(`  ${C.cyan}ℹ${C.reset}  SmartDNS (DoH Relay + NRPT + Hosts) yoqilmoqda...`);
    const res = await bypass.enable({ force: true });
    dRes = res && res.dns;

    if (dRes && dRes.ok) {
      console.log(`  ${C.green}✓${C.reset}  SmartDNS faol (${dRes.method || 'active'}).`);
      if (dRes.hostsError) {
        console.log(`  ${C.dim}   • Hosts eslatmasi: ${dRes.hostsError}${C.reset}`);
      }
    } else if (dRes && dRes.error) {
      console.log(`  ${C.yellow}⚠${C.reset}  SmartDNS: ${dRes.error}`);
    }

    const postProbe = await probeGoogleAccess(null, 2500);
    if (postProbe.ok) {
      console.log(`  ${C.green}✓${C.reset}  Google AI API tarmoq darajasida javob bermoqda (agar IDE da 400 region xatosi chiqsa — VPN IP yoki Google akkaunt regionini almashtiring).`);
    } else if (postProbe.blocked) {
      console.log(`  ${C.yellow}⚠${C.reset}  Google bu IP/hududni rad etmoqda ("User location is not supported").`);
      console.log(`     ${C.dim}• Agar VPN yoqilgan bo'lsa — VPN ni o'chirib SmartDNS bilan sinang yoki boshqa davlat (NL/DE/US) VPN tanlang.${C.reset}`);
      console.log(`     ${C.dim}• Windows tarmoq adapterida IPv6 ni o'chirib qo'ying.${C.reset}`);
    }
  } else {
    console.log(`  ${C.green}✓${C.reset}  Google AI API to'g'ridan-to'g'ri ochiq (${country}, ${netInfo?.ip || ''}).`);
    patch.patchAllInstalls({ force: true });
    dnsBypass.teardown(true);
    console.log(`  ${C.green}✓${C.reset}  Eski hosts/NRPT qoidalari tozalandi — trafik to'g'ridan-to'g'ri ${country} tarmog'i/VPN orqali o'tadi.`);
  }

  try {
    const { isIdeRunning } = require('./src/bypass/patcher/process');
    if (isIdeRunning()) {
      console.log(`  ${C.yellow}ℹ${C.reset}  Antigravity IDE ochiq: o'zgarishlar kuchga kirishi uchun IDE ni yopib qaytadan oching (Restart).`);
    }
  } catch (_) {}

  console.log('');
  console.log(`  ${C.bold}${C.green}✅ Tayyor! Antigravity avtomatik sozlandi.${C.reset}`);

  if (installedOnly.length > 0 || (dRes && dRes.ok)) {
    const { Watchdog } = require('./src/bypass/watchdog');
    const wd = new Watchdog({ keepAlive: true });
    wd.on('repatched', ({ bin }) => console.log(`  ${C.green}✓${C.reset}  Yangilanish aniqlandi va qayta patchlandi: ${bin}`));
    wd.on('failed', ({ bin }) => console.log(`  ${C.red}✗${C.reset}  Qayta patchlashda xato: ${bin}`));
    wd.start();

    console.log(`  ${C.dim}Watchdog va himoya fonda ishlamoqda — bu oynani yopmang, Antigravity IDE ni ishlatavering. (To'xtatish: Ctrl+C)${C.reset}\n`);

    const shutdown = () => {
      console.log(`\n  ${C.cyan}ℹ${C.reset}  To'xtatilmoqda...`);
      wd.stop();
      if (needsSmartDns) {
        bypass.disable(true);
      }
      process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
    return;
  }

  exitGracefully(0);
}

/**
 * Ixtiyoriy interaktiv menyu (node cli.js menu)
 */
async function runInteractiveLoop() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  while (true) {
    cls();
    const netInfo = await getNetworkStatus();
    drawBanner(netInfo);

    const allInstalls = patch.detectInstallations();
    renderDiscoveryCards(allInstalls);

    const installedOnly = allInstalls.filter(i => i.status === 'found');
    renderInstalledList(installedOnly);

    renderMenuOptions(installedOnly.length);

    const answer = (await ask(rl, `  ${C.bold}Enter your choice [1-${installedOnly.length || 1}, A, R, S, W, Q]: ${C.reset}`)).toUpperCase();

    if (answer === 'Q' || answer === '0') {
      cls();
      console.log('');
      console.log(center(`${C.bold}${C.cyan}Goodbye! Antigravity will continue running smoothly. 👋${C.reset}`));
      console.log('');
      rl.close();
      exitGracefully(0);
      return;
    }

    if (answer === 'A') {
      await handlePatchAll(rl);
      continue;
    }

    if (answer === 'R') {
      await handleRestore(installedOnly, rl);
      continue;
    }

    if (answer === 'S') {
      const freshInstalls = patch.detectInstallations(true);
      await handleStatus(freshInstalls, rl);
      continue;
    }

    if (answer === 'W') {
      rl.close();
      handleWatchdog();
      return;
    }

    const selectedNum = parseInt(answer, 10);
    if (!isNaN(selectedNum) && selectedNum >= 1 && selectedNum <= installedOnly.length) {
      const selectedInst = installedOnly[selectedNum - 1];
      await handlePatchSingle(selectedInst, rl);
      continue;
    }

    console.log(`\n  ${C.yellow}⚠ Invalid choice: "${answer}". Please try again.${C.reset}`);
    await waitEnter(rl);
  }
}

/**
 * Direct CLI invocation or argument-driven execution
 */
async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0] ? args[0].toLowerCase() : '';

  // Request UAC elevation when modifying system, skip for read-only 'status'
  if (cmd !== 'status') {
    ensureAdminElevation();
  }

  if (cmd === 'patch' || cmd === 'unlock') {
    const num = parseInt(args[1], 10);
    const all = patch.detectInstallations();
    const installed = all.filter(i => i.status === 'found');

    if (!isNaN(num) && num >= 1 && num <= installed.length) {
      console.log(`⚡ Applying patch to: ${installed[num - 1].name}...`);
      const r = patch.patchInstallation(installed[num - 1], { force: true });
      console.log(r.success || r.alreadyDone ? '✅ Success!' : '❌ Error: ' + r.errors.join(', '));
    } else {
      console.log(`⚡ Patching all Antigravity installations...`);
      await bypass.enable({ force: true });
      console.log('✅ All installations patched successfully!');
    }
    exitGracefully(0);
    return;
  }

  if (cmd === 'status') {
    const all = patch.detectInstallations();
    const rlFake = { question: (_, cb) => cb('') };
    await handleStatus(all, rlFake);
    exitGracefully(0);
    return;
  }

  if (cmd === 'restore' || cmd === 'unpatch') {
    const all = patch.detectInstallations();
    const installed = all.filter(i => i.status === 'found');
    for (const inst of installed) patch.unpatchInstallation(inst);
    dnsBypass.teardown(true);
    console.log('✅ All installations restored to original state.');
    exitGracefully(0);
    return;
  }

  if (cmd === 'watchdog') {
    handleWatchdog();
    return;
  }

  if (cmd === 'menu') {
    await runInteractiveLoop();
    return;
  }

  // Default (npm start): avtomatik qolganlarni tanlab ishga tushirish (Web UI siz)
  await runAutoStart();
}

if (require.main === module) {
  main().catch(e => {
    console.error('Error:', e);
    exitGracefully(1);
  });
}

module.exports = { main, runAutoStart };
