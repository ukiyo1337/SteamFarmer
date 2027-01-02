import ctypes as ct, msilib as m, tempfile, hashlib, subprocess, shutil, sys, json
from pathlib import Path
project=Path(__file__).resolve().parents[1]
version=json.loads((project/'package.json').read_text())['version']
msi=project/f'dist/SteamFarmer-Setup-{version}.msi'
payload=(project/'dist/win9').resolve()
db=m.OpenDatabase(str(msi),m.MSIDBOPEN_READONLY)
def read(sql):
    view=db.OpenView(sql)
    view.Execute(None)
    rows=[]
    while r:=view.Fetch():
        rows.append([r.GetString(i+1) for i in range(r.GetFieldCount())])
    view.Close()
    return rows
props=dict(read('SELECT * FROM `Property`'))
assert props['ProductVersion']==version and props.get('ALLUSERS','')==''
print(props)
print(read('SELECT * FROM `Media`'))
print(read('SELECT * FROM `MsiShortcutProperty`'))
print(read('SELECT * FROM `Shortcut`'))
directories=dict(read('SELECT `Component`,`Directory_` FROM `Component`'))
records=read('SELECT `File`,`Component_`,`FileName`,`FileSize` FROM `File`')
assert all(r[4]=='[#MainExe]' and r[8]=='SteamFarmer.ico' and r[9]=='0' for r in read('SELECT * FROM `Shortcut`'))
assert any(f[0]=='ShellIcon' and f[2].endswith('|SteamFarmer.ico') and directories[f[1]]=='INSTALLDIR' for f in records)
assert any(r[3]=='IconUri' and r[4]=='[#ShellIcon]' for r in read('SELECT * FROM `Registry`'))
print(len(records),'files',len(directories),'components')
assert len(records)>55
assert len(read('SELECT * FROM `MsiShortcutProperty`'))==2
assert len(read('SELECT * FROM `Shortcut`'))==2
assert len(read('SELECT * FROM `FeatureComponents`'))==len(directories)
assert len(read('SELECT * FROM `Registry`'))==len(directories)+3
inst=ct.WinDLL('msi')
def handle(f,*args):
    h=ct.c_uint()
    result=f(*args,ct.byref(h))
    assert not result,result
    return h
database=handle(inst.MsiOpenDatabaseW,str(msi),None)
view=handle(inst.MsiDatabaseOpenViewW,database,"SELECT `Data` FROM `_Streams` WHERE `Name`='SteamFarmer.cab'")
assert not inst.MsiViewExecute(view,0)
row=handle(inst.MsiViewFetch,view)
with tempfile.TemporaryDirectory(dir=project.parent) as d:
    dest=Path(d)
    cab=dest/'payload.cab'
    with cab.open('wb') as f:
        b=ct.create_string_buffer(1024*512)
        while True:
            n=ct.c_uint(len(b))
            assert not inst.MsiRecordReadStream(row,1,b,ct.byref(n))
            if not n.value:break
            f.write(b.raw[:n.value])
    for h in (row,view,database):
        inst.MsiCloseHandle(h)
    print(cab.stat().st_size,'bytes in CAB')
    r=subprocess.run(['expand.exe','-F:*',str(cab),str(dest)],capture_output=True)
    assert r.returncode==0,r.stdout[-500:]
    def sha(f):
        with f.open('rb') as stream:return hashlib.file_digest(stream,'sha256').digest()
    folders={'INSTALLDIR':Path('.')}
    pending_dirs={r[0]:r[1:] for r in read('SELECT * FROM `Directory`') if r[0].startswith('D') and r[0][1:].isdigit()}
    while pending_dirs:
        old=len(pending_dirs)
        for k,(parent,label) in list(pending_dirs.items()):
            if parent in folders:
                folders[k]=folders[parent]/label.split('|')[-1]
                del pending_dirs[k]
        assert len(pending_dirs)<old
    for file,component,name,size in records:
        name=name.split('|')[-1]
        folder=folders[directories[component]]
        target=payload/folder/name
        if name in ('SteamFarmer.ico','SteamFarmer.png'): target=project/'ui'/('icon'+target.suffix)
        assert (dest/file).stat().st_size==int(size),name
        assert sha(dest/file)==sha(target),name
        if '--smoke' in sys.argv:
            stage=dest/'stage'/folder/name
            stage.parent.mkdir(parents=True,exist_ok=True)
            shutil.copyfile(dest/file,stage)
    if '--smoke' in sys.argv:
        stage=dest/'stage'
        result=subprocess.run([stage/'SteamFarmer.exe','--self-test'],cwd=stage,capture_output=True,creationflags=0x08000000,timeout=45)
        print(result.stdout[-500:])
        assert result.returncode==0 and b'PASSED WebView2' in result.stdout
    print('SHA256 OK for every installed file')
print('MSI size',msi.stat().st_size)
