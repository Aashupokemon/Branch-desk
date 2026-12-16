const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
for (const asset of ['app.js', 'styles.css']) {
  fs.copyFileSync(path.join(root, 'public', asset), path.join(root, 'docs', 'prototype', asset));
}
