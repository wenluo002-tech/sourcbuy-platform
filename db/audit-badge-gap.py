import re, pymysql

url = None
for line in open('/mnt/agents/output/app/.env'):
    if line.startswith('DATABASE_URL='):
        url = line.strip().split('=',1)[1]
        break
m = re.match(r'mysql://([^:]+):([^@]+)@([^:/]+):(\d+)/(.+)', url)
user, pw, host, port, db = m.groups()
conn = pymysql.connect(host=host, port=int(port), user=user, password=pw, database=db, charset='utf8mb4')
cur = conn.cursor()

def q(label, sql):
    cur.execute(sql)
    print(label, '=', cur.fetchone()[0])

print('—— 当前深度验厂徽章现状（NOT_DUP 口径）——')
q('NOT_DUP 总数', "SELECT COUNT(*) FROM factories WHERE dup_of IS NULL")
q('deep_inspected=1（有徽章）', "SELECT COUNT(*) FROM factories WHERE dup_of IS NULL AND deep_inspected=1")
q('deep_inspected=0（采过无徽章）', "SELECT COUNT(*) FROM factories WHERE dup_of IS NULL AND deep_inspected=0")
q('deep_inspected NULL（未采到）', "SELECT COUNT(*) FROM factories WHERE dup_of IS NULL AND deep_inspected IS NULL")

print('—— m 站可达池（b2b-* member_id）缺口——')
q('b2b-* 总数（NOT_DUP）', "SELECT COUNT(*) FROM factories WHERE dup_of IS NULL AND member_id LIKE 'b2b-%'")
q('b2b-* 且 deep_inspected NULL', "SELECT COUNT(*) FROM factories WHERE dup_of IS NULL AND member_id LIKE 'b2b-%' AND deep_inspected IS NULL")
q('b2b-* 且 area_sqm NULL', "SELECT COUNT(*) FROM factories WHERE dup_of IS NULL AND member_id LIKE 'b2b-%' AND area_sqm IS NULL")
q('b2b-* 且 years 空', "SELECT COUNT(*) FROM factories WHERE dup_of IS NULL AND member_id LIKE 'b2b-%' AND (years IS NULL OR years='' OR years=0)")
q('b2b-* 三字段至少缺一个', """SELECT COUNT(*) FROM factories WHERE dup_of IS NULL AND member_id LIKE 'b2b-%'
    AND (deep_inspected IS NULL OR area_sqm IS NULL OR years IS NULL OR years='' OR years=0)""")

print('—— 徽章池扩容潜力（全部入口形态）——')
q('deep_inspected NULL 且有 b2b-* member_id（m站可达）', "SELECT COUNT(*) FROM factories WHERE dup_of IS NULL AND deep_inspected IS NULL AND member_id LIKE 'b2b-%'")
q('deep_inspected NULL 且无 b2b member_id（不可达）', "SELECT COUNT(*) FROM factories WHERE dup_of IS NULL AND deep_inspected IS NULL AND (member_id IS NULL OR member_id NOT LIKE 'b2b-%')")

print('—— 兄弟档待补齐（上轮提案）——')
q('651兄弟档：有深采winport但id未建档（估算口径同上轮）', "SELECT COUNT(*) FROM factories f WHERE f.dup_of IS NULL AND f.member_id LIKE 'b2b-%' AND NOT EXISTS(SELECT 1 FROM factory_deep_profiles d WHERE d.factory_id=f.id)")
conn.close()
