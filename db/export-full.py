#!/usr/bin/env python3
"""SourcBuy 全库导出（TiDB -> mysqldump 风格 SQL, gzip）。止血+迁移通用。"""
import re, gzip, sys, time
import pymysql
from urllib.parse import urlparse

env = open('/mnt/agents/output/app/.env').read()
url = re.search(r'^DATABASE_URL=(.+)$', env, re.M).group(1).strip().strip('"').strip("'")
u = urlparse(url)
OUT = '/tmp/dbexport_20261202.sql.gz'
BATCH = 2000          # 每次 SELECT 行数
INS_CHUNK = 500       # 每条 INSERT 行数

conn = pymysql.connect(host=u.hostname, port=u.port, user=u.username, password=u.password,
                       database=u.path.lstrip('/'), ssl={'ssl':{}}, connect_timeout=20,
                       read_timeout=120, charset='utf8mb4')
db = u.path.lstrip('/')
t0 = time.time()

with gzip.open(OUT, 'wt', encoding='utf-8') as f, conn.cursor() as cur:
    f.write(f"-- SourcBuy DB full backup 2026-12-02 (pre-migration escrow)\n-- database: {db}\n")
    f.write("SET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS=0;\n\n")
    cur.execute("SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type='BASE TABLE' ORDER BY table_name")
    tables = [r[0] for r in cur.fetchall()]
    print(f"[plan] {len(tables)} tables", flush=True)
    total_rows = 0
    for ti, tbl in enumerate(tables, 1):
        f.write(f"\n\n-- ---- table {tbl} ----\nDROP TABLE IF EXISTS `{tbl}`;\n")
        cur.execute(f"SHOW CREATE TABLE `{tbl}`")
        ddl = cur.fetchone()[1]
        f.write(ddl + ";\n\n")
        cur.execute(f"SELECT COUNT(*) FROM `{tbl}`")
        n = cur.fetchone()[0]
        written = 0
        if n:
            cur2 = conn.cursor()
            cur2.execute(f"SELECT * FROM `{tbl}`")
            while True:
                rows = cur2.fetchmany(BATCH)
                if not rows:
                    break
                for i in range(0, len(rows), INS_CHUNK):
                    chunk = rows[i:i+INS_CHUNK]
                    vals = ",\n".join("(" + ",".join("NULL" if v is None else conn.escape(v) for v in r) + ")" for r in chunk)
                    f.write(f"INSERT INTO `{tbl}` VALUES\n{vals};\n")
                written += len(rows)
            cur2.close()
        total_rows += n
        print(f"[{ti}/{len(tables)}] {tbl}: {n} rows (written {written})  {time.time()-t0:.0f}s", flush=True)
    f.write("\nSET FOREIGN_KEY_CHECKS=1;\n")
print(f"[done] {total_rows} rows, {time.time()-t0:.0f}s -> {OUT}", flush=True)
conn.close()
