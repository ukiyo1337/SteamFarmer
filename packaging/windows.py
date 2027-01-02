"""Build a per-user Windows Installer package. Requires 64-bit CPython 3.12 on Windows only at build time."""
import json
import sys
import uuid
from pathlib import Path
import msilib as m
from msilib import schema, sequence

root = Path(__file__).resolve().parents[1]
payload = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else root / 'dist/win9'
version = json.loads((root / 'package.json').read_text())['version']
out = root / 'dist' / f'SteamFarmer-Setup-{version}.msi'
out.parent.mkdir(parents=True, exist_ok=True)
assert m.AMD64 and (payload / 'SteamFarmer.exe').is_file() and (payload / 'src/desktop.js').is_file()
upgrade = uuid.UUID('37cce12d-9fb2-4aa6-88b7-fa5b17c31e3c')
def guid(s):
    return '{' + str(uuid.uuid5(upgrade, s)).upper() + '}'

db = m.init_database(str(out), schema, 'SteamFarmer 9', guid('product-'+version), version, 'somelater')
info = db.GetSummaryInformation(10)
info.SetProperty(m.PID_PAGECOUNT, 500)
info.SetProperty(m.PID_WORDCOUNT, 10)
info.SetProperty(m.PID_APPNAME, 'SteamFarmer Setup')
info.Persist()
del info

def add(table, *rows):
    m.add_data(db, table, rows)

def query(sql):
    view = db.OpenView(sql)
    view.Execute(None)
    view.Close()

upgrade_id = '{' + str(upgrade).upper() + '}'
add('Property', ('UpgradeCode', upgrade_id), ('ARPPRODUCTICON','SteamFarmer.ico'),
    ('ARPURLINFOABOUT','https://github.com/somelater/SteamFarmer'), ('DefaultUIFont','Body'),
    ('INSTALLLEVEL','1'), ('DESKTOPICON','1'), ('SecureCustomProperties','OLDER;NEWER;DESKTOPICON;ROLLBACK9'))
add('Upgrade', (upgrade_id,None,version,None,1,None,'OLDER'),(upgrade_id,version,None,None,1,None,'NEWER'))
add('LaunchCondition', ('Installed OR NOT NEWER OR ROLLBACK9=1','A newer version of SteamFarmer is already installed.'),
    ('Installed OR VersionNT64 >= 603','SteamFarmer requires 64-bit Windows 10 or later.'))
add('Directory', ('TARGETDIR',None,'SourceDir'),('LocalAppDataFolder','TARGETDIR','.'),
    ('ProgramsDir','LocalAppDataFolder','Programs'),('INSTALLDIR','ProgramsDir','STMFAR9|SteamFarmer9'),
    ('ProgramMenuFolder','TARGETDIR','.'),('DesktopFolder','TARGETDIR','.'))
add('Feature',('Core',None,'SteamFarmer',None,1,1,'INSTALLDIR',0))
def component(cid, directory, condition=None):
    add('Component',(cid,guid('component-'+cid),directory,260,condition,'Key'+cid))
    add('FeatureComponents',('Core',cid))
    add('Registry',('Key'+cid,1,r'Software\somelater\SteamFarmer9\Components',cid,'[ProductVersion]',cid))

cab = m.CAB('SteamFarmer.cab')
dirs = {'.':'INSTALLDIR'}
files = {p.relative_to(payload).as_posix(): p for p in payload.rglob('*') if p.is_file()
         and '.bin' not in p.parts and p.name not in ('.package-lock.json','app-update.yml')
         and p.suffix.lower() not in ('.bat','.cmd','.ps1','.map','.ts','.mdx')
         and p.relative_to(payload).as_posix() not in ('src/main.js','src/preload.js','src/window-icon.js','src/updater.js')}
assert files['SteamFarmer.ico'].read_bytes() == (root / 'ui/icon.ico').read_bytes()
parents = {d for f in files for d in Path(f).parents if d != Path('.')}
for i,d in enumerate(sorted(parents,key=lambda d:(len(d.parts),str(d)))):
    key='D'+str(i)
    dirs[d.as_posix()]=key
    add('Directory',(key,dirs[d.parent.as_posix()],f'D{i:07}|'+d.name))
for rel, f in sorted(files.items()):
    directory = dirs[Path(rel).parent.as_posix()]
    fid = 'F'+uuid.uuid5(upgrade,rel).hex
    if rel == 'SteamFarmer.exe': fid = 'MainExe'
    if rel == 'SteamFarmer.ico': fid = 'ShellIcon'
    seq, _ = cab.append(str(f), f.name, fid)
    component('C'+fid, directory)
    name = Path(rel).name
    short = f'SF{seq:06}'
    add('File',(fid,'C'+fid,short+'|'+name,f.stat().st_size,version+'.0' if fid == 'MainExe' else None,None,512,seq))
for directory in dirs.values():
    add('RemoveFile',('Cleanup'+directory,'CMainExe',None,directory,2))

icon = m.Binary(str(root / 'ui/icon.ico'))
add('Icon',('SteamFarmer.ico',icon))
add('Binary',('Logo',icon))
query('CREATE TABLE ' + chr(96)+'MsiShortcutProperty'+chr(96) + ' (' +
      ', '.join(chr(96)+field+chr(96)+' CHAR('+str(size)+') NOT NULL' for field,size in
        [('MsiShortcutProperty',72),('Shortcut_',72),('PropertyKey',255),('PropVariantValue',255)]) +
      ' PRIMARY KEY '+chr(96)+'MsiShortcutProperty'+chr(96)+')')
for name, folder in [('StartMenu','ProgramMenuFolder'),('Desktop','DesktopFolder')]:
    component(name, folder, 'DESKTOPICON' if name=='Desktop' else None)
    # Explicit shortcut icons also work before the first launch.
    add('Shortcut',(name,folder,'STMFAR9|SteamFarmer 9',name,'[#MainExe]',None,'SteamFarmer',None,'SteamFarmer.ico',0,1,'INSTALLDIR'))
    add('MsiShortcutProperty',('Identity'+name,name,'System.AppUserModel.ID','somelater.SteamFarmer9'))
for key,value in [('DisplayName','SteamFarmer'),('IconUri','[#ShellIcon]'),('IconBackgroundColor','0')]:
    add('Registry',('Toast'+key,1,r'Software\Classes\AppUserModelId\somelater.SteamFarmer9',key,value,'StartMenu'))
add('TextStyle', ('Body','Segoe UI',9,None,0),('Heading','Segoe UI',15,None,1),('Label','Segoe UI',10,None,1))
def screen(name, title, text, first='Next', cancel='Cancel', attrs=3):
    d=m.Dialog(db,name,50,50,365,205,attrs,'SteamFarmer Setup',first,first,cancel)
    d.control('Logo','Icon',16,14,34,34,0x300001,None,'Logo',None,None)
    d.text('Title',57,14,298,24,3,'{\\Heading}'+title)
    d.text('Version',58,39,294,14,3,'Windows x64   /   Version [ProductVersion]')
    d.line('Top',15,61,335,1)
    d.text('Description',18,75,330,52,3,text)
    d.line('Bottom',15,164,335,1)
    return d
def button(d, ident, label, x, nxt, action='Return'):
    b=d.pushbutton(ident,x,175,73,20,3,label,nxt)
    if action: b.event('EndDialog',action,'1',5)
    return b
add('CheckBox',('DESKTOPICON','1'))
d=screen('Welcome','Install SteamFarmer','Close SteamFarmer before continuing. Setup installs the app for your Windows account and adds a Start menu shortcut. Your existing settings are preserved.')
d.checkbox('Shortcut',18,130,300,18,3,'DESKTOPICON','Create a desktop shortcut','Next')
button(d,'Next','&Install',194,'Cancel')
button(d,'Cancel','Cancel',277,'Shortcut','Exit')
d=screen('Maintenance','Manage SteamFarmer','Repair missing files or remove SteamFarmer from this computer. Your account data will be kept.')
b=button(d,'Next','Repair',111,'Remove')
b.event('[REINSTALL]','ALL','1',1)
b.event('[REINSTALLMODE]','vomus','1',2)
button(d,'Remove','Remove',194,'Cancel').event('[REMOVE]','ALL','1',1)
button(d,'Cancel','Cancel',277,'Next','Exit')
d=screen('Progress','SteamFarmer Setup','Windows is updating the application files.','Cancel','Cancel',1)
d.control('Bar','ProgressBar',18,115,329,14,65537,None,None,None,None).mapping('SetProgress','Progress')
button(d,'Cancel','Cancel',277,'Cancel','Exit')
for code,name,title,note in [(-1,'Complete','Setup complete','SteamFarmer is ready. Open it from the Start menu.'),
                             (-2,'Cancelled','Setup cancelled','You can run this installer again later.'),
                             (-3,'Failure','Setup failed','Close SteamFarmer and try again. Check the Windows Installer log if the problem persists.')]:
    d=screen(name,title,note,'Next','Next')
    button(d,'Next','Finish',277,'Next')
    add('InstallUISequence',(name,None,code))
# A sequence number may only have one termination dialog.
add('ControlCondition',('Complete','Description','Hide','REMOVE="ALL"'))
d=m.add_data(db,'Control',[('Complete','RemovedText','Text',18,75,330,46,2,None,'SteamFarmer was removed. Your account data was kept.',None,None)])
add('ControlCondition',('Complete','RemovedText','Show','REMOVE="ALL"'))
for table,base in [('InstallUISequence',sequence.InstallUISequence),('InstallExecuteSequence',sequence.InstallExecuteSequence)]:
    for action,condition,n in base:
        if n < 0: continue
        if action=='LaunchConditions': n=250
        if action=='RemoveExistingProducts': n=1501
        add(table,(action,condition,n))
add('InstallUISequence',('Welcome','NOT Installed',750),('Maintenance','Installed AND NOT REMOVE AND NOT REINSTALL',760),('Progress',None,1250))
db.Commit()
cab.commit(db)
del db
print(out)
