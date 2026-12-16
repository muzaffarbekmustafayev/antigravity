/**
 * constants.js — DNS bypass konstantalari va provayderlar ro'yxati
 */

'use strict';

const AG_HOSTNAMES = [
  'daily-cloudcode-pa.googleapis.com',
  'cloudcode-pa.googleapis.com',
  'aicode.googleapis.com',
  'daily-cloudcode-pa.sandbox.googleapis.com',
  'generativelanguage.googleapis.com',
  'aiplatform.googleapis.com',
  's-aiplatform.googleapis.com',
  'aisandbox-pa.googleapis.com',
  'alkalicore-pa.clients6.google.com',
  'alkalimakersuite-pa.clients6.google.com',
  'antigravity-pa.googleapis.com',
  'antigravity-unleash.goog',
  'antigravity.google',
  'antigravity.google.com',
  'cloudaicompanion.googleapis.com',
  'cloudaicompanion.sandbox.googleapis.com',
  'optimizationguide-pa.googleapis.com',
  'developerprofiles-pa.googleapis.com',
  'geller-pa.googleapis.com',
  'proactivebackend-pa.googleapis.com',
  'robinfrontend-pa.googleapis.com',
];

const NRPT_TAG = 'AG_REMOTE_BOT_NRPT';
const NRPT_TAGS = [
  'AG_REMOTE_BOT_NRPT',
  'ANTIGRAVITY-BYPASS-RUSSIA',
  'ANTIGRAVITY_BYPASS',
  'ANTIGRAVITY',
  'AG_',
];
const RELAY_IP   = '127.0.0.53';
const RELAY_PORT = 53;

const HOSTS_BEGIN = '# AG_UNLOCKER_HOSTS_BEGIN';
const HOSTS_END   = '# AG_UNLOCKER_HOSTS_END';

const REFERENCE_V4 = ['8.8.8.8', '1.1.1.1'];
const REFERENCE_STUBS = ['8.6.112.0', '8.47.69.0'];

// DoH (HTTPS) birinchi o'ringa qo'yilgan — VPN bo'lmasa ham ISP DNS bloklaridan xoli
// pereval.top (US), magicdns.ru (DE/FI) va eu.geohide.ru barcha Antigravity domenlarini proksi qiladi
const PROVIDERS = [
  {
    name: 'pereval.top (DoH)',
    transport: 'doh',
    host: 'free.pereval.top',
    path: '/dns-query',
    addrs: ['153.80.200.170'],
  },
  {
    name: 'magicdns.ru (DoH)',
    transport: 'doh',
    host: 'dns.magicdns.ru',
    path: '/dns-query',
    addrs: ['217.144.190.216', '109.120.187.249'],
  },
  {
    name: 'geohide.ru (DoH)',
    transport: 'doh',
    host: 'eu.geohide.ru',
    path: '/dns-query',
    addrs: ['5.175.161.40', '5.175.161.3', '37.221.93.141', '143.20.64.192'],
  },
  {
    name: 'malw.link (DoH)',
    transport: 'doh',
    host: 'dns.malw.link',
    path: '/dns-query',
    addrs: ['179.254.166.171', '164.5.224.81'],
  },
  {
    name: 'comss.one (DoH)',
    transport: 'doh',
    host: 'dns.comss.one',
    path: '/dns-query',
    addrs: ['91.107.124.176', '45.8.146.108', '45.8.146.110'],
  },
  {
    name: 'xbox-dns.ru (DoH)',
    transport: 'doh',
    host: 'xbox-dns.ru',
    path: '/dns-query',
    addrs: ['111.88.96.57', '111.88.96.56'],
  },
  {
    name: 'comss.one (UDP)',
    transport: 'udp',
    v4: ['83.220.169.155', '212.109.195.93', '195.133.25.16'],
  },
];

// Faqat jonli SNI+HTTPS tekshiruvdan o'tgan taqdirda ishlatiladigan zaxira SmartDNS proksi IP lar (US / DE / FI)
const DEFAULT_FALLBACK_IPS = [
  '162.35.51.217',
  '217.144.190.216',
  '109.120.187.249',
  '48.102.233.174',
  '109.120.131.200',
];

// Google tomonidan bloklangan Rossiya relay IP lari (hech qachon tanlanmaydi)
const KNOWN_RU_RELAY_IPS = new Set([
  '31.31.207.68',
  '152.228.98.30',
  '193.233.112.67',
  '193.233.112.68',
  '193.233.112.88',
  '159.194.200.33',
  '188.68.214.140',
]);

function isSinkholeIp(ip) {
  if (!ip) return true;
  const s = String(ip).trim();
  return (
    s === '0.0.0.0' ||
    s === '255.255.255.255' ||
    s.startsWith('127.') ||
    s === '::' ||
    s === '::1' ||
    REFERENCE_STUBS.includes(s) ||
    KNOWN_RU_RELAY_IPS.has(s)
  );
}

function isGoogleDirectIp(ip) {
  if (!ip) return false;
  const s = String(ip).trim();
  return (
    s.startsWith('172.217.') ||
    s.startsWith('142.250.') ||
    s.startsWith('142.251.') ||
    s.startsWith('74.125.') ||
    s.startsWith('64.233.') ||
    s.startsWith('108.177.') ||
    s.startsWith('216.58.') ||
    s.startsWith('209.85.') ||
    s.startsWith('173.194.') ||
    s.startsWith('192.178.') ||
    s.startsWith('34.') ||
    s.startsWith('35.')
  );
}

module.exports = {
  AG_HOSTNAMES,
  NRPT_TAG,
  NRPT_TAGS,
  RELAY_IP,
  RELAY_PORT,
  HOSTS_BEGIN,
  HOSTS_END,
  REFERENCE_V4,
  REFERENCE_STUBS,
  PROVIDERS,
  DEFAULT_FALLBACK_IPS,
  KNOWN_RU_RELAY_IPS,
  isSinkholeIp,
  isGoogleDirectIp,
};
