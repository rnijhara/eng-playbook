const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');

function parserPath() {
  const cache = path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'eng-playbook');
  const lock = fs.readFileSync(path.join(__dirname, 'package-lock.json'));
  const key = createHash('sha256').update(lock).digest('hex');
  const dir = path.join(cache, key);
  const parser = path.join(dir, 'node_modules', 'typescript');
  if (fs.existsSync(parser)) return parser;

  fs.mkdirSync(cache, { recursive: true });
  const temp = fs.mkdtempSync(path.join(cache, 'parser-'));
  try {
    fs.copyFileSync(path.join(__dirname, 'package.json'), path.join(temp, 'package.json'));
    fs.writeFileSync(path.join(temp, 'package-lock.json'), lock);
    execFileSync('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: temp, stdio: ['ignore', 'ignore', 'inherit'] });
    try {
      fs.renameSync(temp, dir);
    } catch (error) {
      if (!fs.existsSync(parser)) throw error;
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
  return parser;
}

const ts = require(parserPath());
if (ts.version !== require('./package.json').dependencies.typescript) {
  throw new Error('Unexpected TypeScript version ' + ts.version);
}
module.exports = ts;
