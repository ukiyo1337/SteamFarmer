'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

// Windows ищет команду сначала в текущей папке, и .js входит в PATHEXT:
// файл electron-builder.js запускался бы вместо самого сборщика.
test('в корне нет файлов, перекрывающих команды сборки', () => {
  const commands = ['electron', 'electron-builder', 'node', 'npm', 'npx'];
  const shadowing = fs.readdirSync(root).filter(name => commands.includes(path.parse(name).name.toLowerCase()) &&
    /\.(js|cmd|bat|exe|com|vbs)$/i.test(name));
  assert.deepStrictEqual(shadowing, []);
});
