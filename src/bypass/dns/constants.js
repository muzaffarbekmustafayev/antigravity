/**
 * constants.js — DNS bypass konstantalari va provayderlar ro'yxati
 */

'use strict';

const AG_HOSTNAMES = [
  'cloudcode-pa.googleapis.com',
  'daily-cloudcode-pa.googleapis.com',
  'daily-cloudcode-pa.sandbox.googleapis.com',
  'generativelanguage.googleapis.com',
  'aiplatform.googleapis.com',
  's-aiplatform.googleapis.com',
  'aisandbox-pa.googleapis.com',
  'alkalicore-pa.clients6.google.com',
  'alkalimakersuite-pa.clients6.google.com',
  'antigravity-pa.googleapis.com',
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

// DoH (HTTPS) birinchi o'ringa qo'yilgan — VPN yoniq bo'lsa ham UDP 53 portiga bog'lanmaydi
const PROVIDERS = [
  {
    name: 'comss.one (DoH)',
    transport: 'doh',
    host: 'dns.comss.one',
    path: '/dns-query',
    addrs: ['91.107.124.176', '45.8.146.108'],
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
  {
    name: 'geohide.ru (UDP)',
    transport: 'udp',
    v4: ['45.155.204.190', '37.230.192.51'],
  },
];

const DEFAULT_FALLBACK_IPS = ['157.22.178.37', '80.74.30.162'];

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
};
