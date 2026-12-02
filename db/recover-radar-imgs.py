import re, json, hashlib, pymysql
url = None
for line in open('/mnt/agents/output/app/.env'):
    if line.startswith('DATABASE_URL='):
        url = line.strip().split('=',1)[1]
        break
m = re.match(r'mysql://([^:]+):([^@]+)@([^:/]+):(\d+)/(.+)', url)
user, pw, host, port, db = m.groups()
conn = pymysql.connect(host=host, port=int(port), user=user, password=pw, database=db, charset='utf8mb4')
cur = conn.cursor()

missing = {}
for line in open('/tmp/radar_files.txt'):
    rid, title, fn = line.rstrip('\n').split('\t')
    missing[fn] = (rid, title)
# 只留缺失的17张
import subprocess
onserver = subprocess.run(['ssh','-i','/mnt/agents/.ssh-keys/sourcbuy-seoul','-o','BatchMode=yes','root@8.220.246.133',
  'ls /opt/sourcbuy/uploads/img'], capture_output=True, text=True).stdout.split()
missing = {fn:v for fn,v in missing.items() if fn not in onserver}
print('缺失待找回:', len(missing))

def sha1(s): return hashlib.sha1(s.encode()).hexdigest()
def ext_of(u):
    mm = re.search(r'\.(jpg|jpeg|png|webp|gif|avif)(\?|$)', u, re.I)
    return (mm.group(1).lower().replace('jpeg','jpg') if mm else 'jpg')

cands = set()
def push(u):
    if isinstance(u,str) and re.match(r'^https?://',u,re.I): cands.add(u)

cur.execute("SELECT image FROM offer_pool WHERE image LIKE 'http%'")
for (u,) in cur.fetchall(): push(u)
cur.execute("SELECT images FROM factories WHERE images IS NOT NULL AND CHAR_LENGTH(images)>10")
for (j,) in cur.fetchall():
    try:
        d = json.loads(j)
        for k,v in (d or {}).items():
            if isinstance(v,list):
                for u in v: push(u)
    except: pass
cur.execute("SELECT images, spec_images FROM offers WHERE images IS NOT NULL OR spec_images IS NOT NULL")
for imgs, sp in cur.fetchall():
    try:
        for u in json.loads(imgs or '[]'): push(u)
    except: pass
    try:
        d = sp if isinstance(sp,dict) else json.loads(sp or '{}')
        for u in d.values(): push(u)
    except: pass
# legacy_products 也查一下有没有图字段
cur.execute("SHOW COLUMNS FROM legacy_products")
lpcols = [r[0] for r in cur.fetchall()]
imgcols = [c for c in lpcols if 'img' in c.lower() or 'image' in c.lower() or 'pic' in c.lower()]
print('legacy_products 图字段:', imgcols)
for c in imgcols:
    cur.execute(f"SELECT {c} FROM legacy_products WHERE {c} LIKE 'http%' LIMIT 200000")
    for (u,) in cur.fetchall(): push(u)

print('候选 URL 总数:', len(cands))
found = {}
for u in cands:
    name = f'{sha1(u)}.{ext_of(u)}'
    if name in missing:
        found[name] = u
print('碰撞找回:', len(found))
for fn,(rid,title) in missing.items():
    status = 'FOUND' if fn in found else 'STILL_LOST'
    print(f'  {status} {rid} {title} {fn}')
with open('/tmp/lost_urls.json','w') as f:
    json.dump(found, f, ensure_ascii=False, indent=1)
conn.close()
