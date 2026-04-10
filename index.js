const fs = require('fs');
const path = require('path');
const https = require('https');
const core = require('@actions/core');

function fetchJSON(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'dependency-age-check-action' } }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

async function checkNpmPackage(name) {
  try {
    const data = await fetchJSON(`https://registry.npmjs.org/${encodeURIComponent(name)}`);
    const latest = data['dist-tags']?.latest;
    if (!latest || !data.time?.[latest]) return null;
    const publishDate = new Date(data.time[latest]);
    const ageDays = Math.floor((Date.now() - publishDate.getTime()) / (1000 * 60 * 60 * 24));
    return { name, latest, published: publishDate.toISOString().split('T')[0], ageDays };
  } catch (_) { return null; }
}

async function checkPypiPackage(name) {
  try {
    const data = await fetchJSON(`https://pypi.org/pypi/${encodeURIComponent(name)}/json`);
    const latest = data.info?.version;
    const releases = data.releases?.[latest];
    if (!latest || !releases?.length) return null;
    const publishDate = new Date(releases[0].upload_time_iso_8601);
    const ageDays = Math.floor((Date.now() - publishDate.getTime()) / (1000 * 60 * 60 * 24));
    return { name, latest, published: publishDate.toISOString().split('T')[0], ageDays };
  } catch (_) { return null; }
}

function findFiles(dir, names) {
  const results = [];
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const e of entries) {
      if (e.name === 'node_modules' || e.name === '.git' || e.name.startsWith('.')) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) results.push(...findFiles(full, names));
      else if (names.includes(e.name)) results.push(full);
    }
  } catch (_) {}
  return results;
}

async function run() {
  const scanPath = core.getInput('scan-path');
  const maxAgeDays = parseInt(core.getInput('max-age-days'), 10);
  const failOnOutdated = core.getInput('fail-on-outdated') === 'true';

  const depFiles = findFiles(scanPath, ['package.json', 'requirements.txt']);
  core.info(`Found ${depFiles.length} dependency files`);

  const outdated = [];

  for (const file of depFiles) {
    const relFile = path.relative(scanPath, file);
    const basename = path.basename(file);

    if (basename === 'package.json') {
      try {
        const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
        const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
        const names = Object.keys(allDeps).slice(0, 50); // limit to avoid rate limiting
        for (const name of names) {
          const info = await checkNpmPackage(name);
          if (info && info.ageDays > maxAgeDays) {
            outdated.push({ ...info, source: relFile, ecosystem: 'npm' });
          }
        }
      } catch (_) {}
    } else if (basename === 'requirements.txt') {
      try {
        const content = fs.readFileSync(file, 'utf8');
        const lines = content.split('\n').filter(l => l.trim() && !l.startsWith('#'));
        for (const line of lines.slice(0, 50)) {
          const name = line.split(/[=<>!~\[]/)[0].trim();
          if (!name) continue;
          const info = await checkPypiPackage(name);
          if (info && info.ageDays > maxAgeDays) {
            outdated.push({ ...info, source: relFile, ecosystem: 'pypi' });
          }
        }
      } catch (_) {}
    }
  }

  core.info(`Found ${outdated.length} dependencies older than ${maxAgeDays} days`);

  for (const d of outdated) {
    core.warning(`${d.name} (${d.ecosystem}) v${d.latest} published ${d.published} (${d.ageDays} days ago) — ${d.source}`);
  }

  core.setOutput('outdated-count', String(outdated.length));
  core.setOutput('findings-json', JSON.stringify(outdated));

  if (outdated.length > 0 && failOnOutdated) {
    core.setFailed(`${outdated.length} dependencies are older than ${maxAgeDays} days`);
  }
}

run().catch(err => core.setFailed(err.message));
