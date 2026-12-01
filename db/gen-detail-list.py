import re, pymysql, json
from urllib.parse import urlparse

env = open('/mnt/agents/output/app/.env').read()
url = re.search(r'^DATABASE_URL=(.+)$', env, re.M).group(1).strip()
u = urlparse(url)
conn = pymysql.connect(host=u.hostname, port=u.port, user=u.username, password=u.password,
                       database=u.path.lstrip('/'), connect_timeout=15)
cur = conn.cursor()

cur.execute("""SELECT id, name, member_id, images, main_image, repurchase_rate, employee_count, area_sqm, oem_mode
               FROM factories WHERE tier='培育' AND score IS NULL AND dup_of IS NULL""")
pool = cur.fetchall()

def nullish(v): return v is None or v == ''
targets = []
for fid, name, mid, imgs, mi, rr, ec, area, oem in pool:
    lacks = []
    if nullish(imgs): lacks.append('images')
    if rr is None: lacks.append('复购率')
    if ec is None: lacks.append('员工')
    if area is None: lacks.append('面积')
    if nullish(oem): lacks.append('代工模式')
    if not lacks:
        continue
    mid = (mid or '').strip()
    if not mid.startswith('b2b-'):
        continue  # 无 member_id=无详情页入口，跳过
    targets.append((fid, name, mid, len(lacks), ','.join(lacks)))

targets.sort(key=lambda x: (-x[3], x[0]))  # 窟窿多优先
print('有 member_id 且有窟窿的详情层采集对象:', len(targets))
with_m = len(targets)
no_m = sum(1 for fid, name, mid, imgs, mi, rr, ec, area, oem in pool
           if (nullish(imgs) or rr is None or ec is None or area is None or nullish(oem))
           and not (mid or '').strip().startswith('b2b-'))
print('有窟窿但无 member_id（无入口，放弃）:', no_m)

TRIAL = 200
trial, formal = targets[:TRIAL], targets[TRIAL:]
def fmt(rows):
    return '\n'.join(f'{t[0]}\t{t[1]}\t{t[2]}\t{t[3]}\t{t[4]}' for t in rows) + '\n'
hdr = ('说明：详情层打穿采集。入口=https://winport.m.1688.com/page/index.html?memberId=<member_id列>'
       '（1688官方 m 站详情页形态，采集器 11 月产出格式说明里的 winportUrl 同款）。'
       '列=id/厂名/member_id/缺字段数/缺字段清单。'
       '先喂试跑批 200 家验 ok 率，过半再喂正式批；采不到记 error 跳过\n')
open('/mnt/agents/output/采集名单-详情打穿-试跑批200家.tsv','w',encoding='utf-8').write(hdr + fmt(trial))
open('/mnt/agents/output/采集名单-详情打穿-正式批待命中率验证.tsv','w',encoding='utf-8').write(
    hdr.replace('先喂试跑批 200 家验 ok 率，过半再喂正式批', '试跑批 ok 率过半后再喂本批') + fmt(formal))
print(f'试跑批 {len(trial)}｜正式批 {len(formal)}')
conn.close()
