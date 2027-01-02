"""Produce a separate, editable numeric reference table. Python 3.10+.
Input: https://github.com/leinstay/steamdb/releases/download/2026-12-28/steamdb.min.json.gz
Upstream Game Gauntlets / Volodymyr Beliaev. Table and this converter: GPL-3.0.
Changes 2026-12-29: only Steam IDs, hours, equivalent difficulty ranks and HLTB IDs.
"""
import gzip, json, re, sys
from pathlib import Path
ranks = ('Simple','Simple-Easy','Easy','Easy-Just Right','Just Right',
         'Just Right-Tough','Tough','Tough-Unforgiving','Unforgiving')
def duration(value):
    return value if type(value) in (float,int) and 0 < value <= 9999 else 0
def row(g):
    app = g.get('steam_appid')
    if type(app) is not int or not 0 < app <= 2147483647:
        return
    difficulty = (g.get('gamefaqs_difficulty') or '').replace('/','-')
    rank = ranks.index(difficulty)+1 if difficulty in ranks else 0
    # Avoid representing online-only playtime as a campaign duration.
    sp = 'Single-player' in (g.get('categories') or [])
    url = re.fullmatch(r'https://howlongtobeat\.com/game/(\d+)/?', g.get('hltb_url') or '')
    story = duration(g.get('hltb_main_hours')) if sp and url else 0
    full = duration(g.get('hltb_complete_hours')) if sp and url else 0
    if full < story: full = 0
    if rank or story or full:
        return app, story, full, rank, int(url[1]) if url else 0
if __name__=='__main__':
    with gzip.open(sys.argv[1], 'rt',encoding='utf-8') as source:
        info = {a[0]:a for g in json.load(source) if (a:=row(g))}
    assert len(info)>10000 and info[620][1]>0 and info[730][1]==0
    out = Path(__file__).with_name('guide.tsv')
    with out.open('w', encoding='ascii',newline='\n') as dest:
        for key in sorted(info):
            print(*info[key],file=dest,sep='\t')
    print(len(info),[sum(e[i]>0 for e in info.values()) for i in [1,2,3]], out.stat().st_size)
