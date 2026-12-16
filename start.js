#!/usr/bin/env node
/**
 * start.js — Antigravity Manager ishga tushiruvchi
 */
const { main } = require('./cli.js');

main().catch((e) => {
  console.error('Error:', e);
  process.exit(1);
});
