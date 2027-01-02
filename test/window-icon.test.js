'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p));
test('Windows icon has valid frames at shell and taskbar sizes',()=>{
  const icon=read('ui/icon.ico');
  assert.equal(icon.readUInt16LE(2),1);
  const sizes=[];
  for(let i=0;i<icon.readUInt16LE(4);i++){
    const offset=6+i*16;
    sizes.push(icon[offset]||256);
    assert.equal(icon[offset],icon[offset+1]);
    assert.ok(icon.readUInt32LE(offset+8)+icon.readUInt32LE(offset+12)<=icon.length);
  }
  for(const size of [16,24,32,48,256])assert.ok(sizes.includes(size));
});
test('Host and installer share Windows identity and icon',()=>{
  const host=read('desktop/Host.cs').toString(),installer=read('packaging/windows.py').toString();
  for(const s of [host,installer]){
    assert.ok(s.includes('somelater.SteamFarmer9'));
    assert.ok(s.includes('SteamFarmer.ico'));
  }
  assert.match(read('packaging/build9.ps1').toString(),/win32icon:ui\\icon.ico/);
  assert.match(host,/tray.Icon=Icon/);
});
test('Release entry points use WebView2 instead of Electron',()=>{
  const pkg=require('../package.json');
  assert.ok(!pkg.dependencies.electron);
  assert.ok(read('desktop/Host.cs').includes('WebView2'));
  assert.equal(pkg.main,'src/desktop.js');
});
