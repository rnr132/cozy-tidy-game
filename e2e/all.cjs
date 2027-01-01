// Runs the browser checks side by side; fails if any of them fails.
const { spawn } = require('node:child_process');

const scripts = process.argv.length > 2 ? process.argv.slice(2) : ['board', 'play', 'panels'];
Promise.all(
  scripts.map((s) => new Promise((done) => spawn(process.execPath, [`${__dirname}/${s}.cjs`], { stdio: 'inherit' }).on('exit', done))),
).then((codes) => process.exit(codes.some(Boolean) ? 1 : 0));
