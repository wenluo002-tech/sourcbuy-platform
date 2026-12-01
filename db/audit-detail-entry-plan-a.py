import re, pymysql

RESERVED = {'www','m','sale','winport','show','factory','detail','offer','page','club','apps','login','member','work'}

url = None
for line in open('/mnt/agents/output/app/.env'):
    if line.startswith('DATABASE_URL='):
        url = line.strip().split('=',1)[1]
        break
m = re.match(r'mysql://([^:]+):([^@]+)@([^:/]+):(\d+)/(.+)', url)
user, pw, host, port, db = m.groups()
conn = pymysql.connect(host=host, port=int(port), user=user, password=pw, database=db, charset='utf8mb4')
cur = conn.cursor()

cur.execute("""
  SELECT f.id, f.name, f.home,
         ( (f.images IS NULL OR f.images='' OR f.images='[]')
         + (f.repurchase_rate IS NULL)
         + (f.oem_mode IS NULL OR f.oem_mode='')
         + (f.employee_count IS NULL)
         + (f.area_sqm IS NULL) ) AS gaps
  FROM factories f WHERE f.dup_of IS NULL AND f.home <> ''
""")
rows = cur.fetchall()

std = []
for r in rows:
    mm = re.match(r'^https?://([a-z0-9][a-z0-9-]{1,30})\.1688\.com/?$', (r[2] or '').strip(), re.I)
    if mm and mm.group(1).lower() not in RESERVED:
        std.append((r[0], r[1], mm.group(1), r[3]))

print('真·标准二级域名(home即为店铺首页、非保留前缀):', len(std))
withgap = [r for r in std if r[3] > 0]
print('其中有详情窟窿:', len(withgap))

ids = [r[0] for r in withgap]
deep_cov = set()
if ids:
    fmt = ','.join(['%s']*len(ids))
    cur.execute(f"SELECT DISTINCT factory_id FROM factory_deep_profiles WHERE factory_id IN ({fmt})", ids)
    deep_cov = {r[0] for r in cur.fetchall()}
uncov = [r for r in withgap if r[0] not in deep_cov]
print('其中未被深采覆盖:', len(uncov))
from collections import Counter
print('未覆盖者窟窿数分布:', dict(Counter(r[3] for r in uncov)))
for t in uncov[:15]:
    print('  ', t)
conn.close()
