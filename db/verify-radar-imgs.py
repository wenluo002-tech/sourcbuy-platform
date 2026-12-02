import re, pymysql, urllib.request
url = None
for line in open('/mnt/agents/output/app/.env'):
    if line.startswith('DATABASE_URL='):
        url = line.strip().split('=',1)[1]
        break
m = re.match(r'mysql://([^:]+):([^@]+)@([^:/]+):(\d+)/(.+)', url)
user, pw, host, port, db = m.groups()
conn = pymysql.connect(host=host, port=int(port), user=user, password=pw, database=db, charset='utf8mb4')
cur = conn.cursor()
cur.execute("SELECT id, title, image_url FROM radar_items WHERE active=1 ORDER BY sort_order")
rows = cur.fetchall()
conn.close()
ok = fail = 0
for rid, title, iu in rows:
    full = 'https://sourcbuyai.com' + iu
    try:
        req = urllib.request.Request(full, headers={'User-Agent':'Mozilla/5.0'})
        r = urllib.request.urlopen(req, timeout=15)
        size = int(r.headers.get('Content-Length') or 0)
        ct = r.headers.get('Content-Type','')
        if r.status == 200 and size > 1000 and 'image' in ct:
            ok += 1
        else:
            fail += 1; print(f'  BAD {rid} {title} status={r.status} size={size} ct={ct}')
    except Exception as e:
        fail += 1; print(f'  FAIL {rid} {title} {e}')
print(f'== 24条生产实测: ok={ok} fail={fail} ==')
