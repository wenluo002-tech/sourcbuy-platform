import csv, re, pymysql, json
from urllib.parse import urlparse

env = open('/mnt/agents/output/app/.env').read()
url = re.search(r'^DATABASE_URL=(.+)$', env, re.M).group(1).strip()
u = urlparse(url)
conn = pymysql.connect(host=u.hostname, port=u.port, user=u.username, password=u.password,
                       database=u.path.lstrip('/'), connect_timeout=15)
cur = conn.cursor()

# ① 11-25 新入库 1,818 家的特征：tier=培育 + score IS NULL + deep_inspected=0
cur.execute("SELECT COUNT(*) FROM factories WHERE tier='培育' AND score IS NULL")
print('库内 tier=培育 且 score IS NULL:', cur.fetchone()[0])

# ② 详情表 winport -> 库内对应厂档（home 或 member_id 匹配）
with open('/mnt/agents/upload/结果_详情_扁平表.csv', encoding='utf-8-sig') as f:
    rows = list(csv.DictReader(f))
print('详情表行数:', len(rows))

# 库内 winport 提取（正则同 gen-deep4：标准二级域名）
cur.execute("SELECT id, name, home, main_image, images, repurchase_rate, employee_count, area_sqm, oem_mode FROM factories")
fid_by_win = {}
import re as _re
for fid, name, home, mi, imgs, rr, ec, area, oem in cur.fetchall():
    h = (home or '').lower()
    m = _re.match(r'^https?://([a-z0-9][a-z0-9-]{1,30})\.1688\.com', h)
    if m:
        fid_by_win[m.group(1)] = (fid, name, mi, imgs, rr, ec, area, oem)
print('库内可提取标准 winport 的厂档:', len(fid_by_win))

# ③ 详情表 ok 行中：库内对应厂档的详情字段完整度
hit, no_factory = [], 0
stat = {'main_image_null':0,'images_null':0,'repurchase_null':0,'employee_null':0,'area_null':0,'oem_null':0}
for r in rows:
    if r['status'] != 'ok':
        continue
    w = r['winport'].strip().lower()
    if w in fid_by_win:
        fid, name, mi, imgs, rr, ec, area, oem = fid_by_win[w]
        hit.append(fid)
        stat['main_image_null'] += 1 if not mi else 0
        stat['images_null'] += 1 if not imgs else 0
        stat['repurchase_null'] += 1 if rr is None else 0
        stat['employee_null'] += 1 if ec is None else 0
        stat['area_null'] += 1 if area is None else 0
        stat['oem_null'] += 1 if not oem else 0
    else:
        no_factory += 1
print('详情表 ok 且库内命中厂档:', len(hit), '｜库内无对应:', no_factory)
print('命中厂档字段为 NULL/空 的分布:', stat)
json.dump(hit, open('/tmp/detail_hit.json','w'))
conn.close()
