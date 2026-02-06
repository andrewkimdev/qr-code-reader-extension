const fs = require('fs');
const path = require('path');

const manifestPath = path.join(__dirname, '..', 'manifest.json');
let manifest;

try {
  const raw = fs.readFileSync(manifestPath, 'utf-8');
  manifest = JSON.parse(raw);
} catch (err) {
  console.error('Failed to parse manifest.json:', err.message);
  process.exit(1);
}

const errors = [];

// Required fields
if (manifest.manifest_version !== 3) {
  errors.push('manifest_version must be 3');
}
if (!manifest.name) errors.push('Missing "name"');
if (!manifest.version) errors.push('Missing "version"');

// Validate icon files exist
if (manifest.icons) {
  for (const [size, filePath] of Object.entries(manifest.icons)) {
    const full = path.join(__dirname, '..', filePath);
    if (!fs.existsSync(full)) {
      errors.push(`Icon file missing: ${filePath}`);
    }
  }
}

// Validate content script files exist
if (manifest.content_scripts) {
  for (const cs of manifest.content_scripts) {
    for (const jsFile of cs.js || []) {
      const full = path.join(__dirname, '..', jsFile);
      if (!fs.existsSync(full)) {
        errors.push(`Content script missing: ${jsFile}`);
      }
    }
  }
}

// Validate service worker exists
if (manifest.background?.service_worker) {
  const full = path.join(__dirname, '..', manifest.background.service_worker);
  if (!fs.existsSync(full)) {
    errors.push(`Service worker missing: ${manifest.background.service_worker}`);
  }
}

// Validate popup exists
if (manifest.action?.default_popup) {
  const full = path.join(__dirname, '..', manifest.action.default_popup);
  if (!fs.existsSync(full)) {
    errors.push(`Popup HTML missing: ${manifest.action.default_popup}`);
  }
}

if (errors.length > 0) {
  console.error('Manifest validation failed:');
  errors.forEach(e => console.error(`  - ${e}`));
  process.exit(1);
} else {
  console.log('Manifest validation passed.');
}
