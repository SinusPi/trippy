'use strict';

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const sectionsDir = path.join(root, 'css', 'sections');
const distDir = path.join(root, 'dist');
const outputPath = path.join(distDir, 'style.css');
const sections = [
  'base.css',
  'sidebar.css',
  'components.css',
  'drive.css',
  'map-modals.css',
  'metro.css',
  'responsive.css',
];

const codemap = `/* CSS build codemap
 * base.css       Reset, theme variables, global page/fullscreen rules
 * sidebar.css    Sidebar, header, trip selector, tabs, panels
 * components.css Forms, buttons, lists, hints
 * drive.css      Drive cards, GPS, progress, upcoming waypoints
 * map-modals.css Map, dialogs, sharing, markers
 * metro.css      Metro overview and vertical route display
 * responsive.css Mobile and orientation rules
 * Build with: npm run build:css
 */

`;

const css = codemap + sections.map(name => {
  const file = path.join(sectionsDir, name);
  if (!fs.existsSync(file)) throw new Error(`Missing CSS section: ${file}`);
  return fs.readFileSync(file, 'utf8').trim();
}).join('\n\n') + '\n';

fs.mkdirSync(distDir, { recursive: true });
fs.writeFileSync(outputPath, css, 'utf8');
console.log(`Built ${path.relative(root, outputPath)} from ${sections.length} CSS sections.`);
