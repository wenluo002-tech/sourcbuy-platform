import re, random, pymysql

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

# 批A：m站可达 6032（deep_inspected NULL + b2b-* member_id，去兄弟档）
cur.execute("""SELECT id, name, member_id FROM factories
  WHERE dup_of IS NULL AND deep_inspected IS NULL AND member_id LIKE 'b2b-%'
  ORDER BY id""")
a_rows = cur.fetchall()

# 批B：PC标准域名可达 22
cur.execute("""SELECT id, name, home FROM factories
  WHERE dup_of IS NULL AND deep_inspected IS NULL AND (member_id IS NULL OR member_id NOT LIKE 'b2b-%') AND home<>''""")
pc = []
for rid, name, home in cur.fetchall():
    mm = re.match(r'^https?://([a-z0-9][a-z0-9-]{1,30})\.1688\.com/?$', (home or '').strip(), re.I)
    if mm and mm.group(1).lower() not in RESERVED:
        pc.append((rid, name, mm.group(1)))
conn.close()

print('批A(m站):', len(a_rows), ' 批B(PC):', len(pc))

random.seed(20261202)
idx = random.sample(range(len(a_rows)), 500)
trial_a = [a_rows[i] for i in sorted(idx)]
formal_a = [a_rows[i] for i in range(len(a_rows)) if i not in set(idx)]
print('试跑批A:', len(trial_a), ' 正式批A:', len(formal_a))

hdr_m = '说明：深度验厂徽章补采（m站）。入口=https://winport.m.1688.com/page/index.html?memberId=<member_id列>（已实测200/200可开）。采：CTI验厂标识（原样记录文字）+工厂面积+1688年限，顺带抓服务分/粉丝/成立年/专利数/规上/榜单标签留档。列=id/厂名/member_id\n'
hdr_pc = '说明：深度验厂徽章补采（PC winport页）。入口=https://<winport列>.1688.com。采：深度验厂徽章有无（原样记录文字）。列=id/厂名/winport\n'

with open('/mnt/agents/output/采集名单-深度验厂补采-试跑批522家.tsv','w',encoding='utf-8') as f:
    f.write(hdr_pc.replace('说明：','【PC部分·22家】'))
    for rid,name,wp in pc:
        f.write(f'{rid}\t{name}\t{wp}\n')
    f.write(hdr_m.replace('说明：','【m站部分·500家】'))
    for rid,name,mid in trial_a:
        f.write(f'{rid}\t{name}\t{mid}\n')

with open('/mnt/agents/output/采集名单-深度验厂补采-正式批待试跑验证.tsv','w',encoding='utf-8') as f:
    f.write(hdr_m)
    for rid,name,mid in formal_a:
        f.write(f'{rid}\t{name}\t{mid}\n')

import subprocess
print(subprocess.run(['wc','-l','/mnt/agents/output/采集名单-深度验厂补采-试跑批522家.tsv','/mnt/agents/output/采集名单-深度验厂补采-正式批待试跑验证.tsv'],capture_output=True,text=True).stdout)
