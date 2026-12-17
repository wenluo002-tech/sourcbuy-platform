#!/usr/bin/env python3
"""全量水印清洗批次驱动：本地盘批处理 + 主台账断点 + 产出增量落 /mnt
设计（12-15 架构调整）：/mnt FUSE 高负载下 IO 等待雪崩（load 34、shell 超时），
改为 /tmp 本地盘跑批（2000 张/批），批间把 ok 清洗图/manual/QA 增量拷回 /mnt，
主台账 master_ledger.sqlite3 记已完成 URL，沙箱回收后重跑本脚本自动续。
"""
import os, sys, sqlite3, shutil, subprocess, time
from pathlib import Path

ROOT = Path("/mnt/agents/output/app")
ALL_URLS = ROOT / "db/wm_assets/alicdn_urls_20261202.txt"
MASTER = ROOT / "db/wm_assets/master_ledger.sqlite3"
FINAL = ROOT / "uploads/img_full"                 # ok 清洗图最终目录（与先行批次同目录）
MANUAL = FINAL / "_wmclean" / "manual"
QA = FINAL / "_wmclean" / "qa"
TMP = Path("/tmp/wmwork")
BATCH_URLS = Path("/tmp/batch_urls.txt")
BATCH_SIZE = int(sys.argv[1]) if len(sys.argv) > 1 else 2000

def sha1(s):
    import hashlib
    return hashlib.sha1(s.encode()).hexdigest()

def ext_of(u):
    e = u.rsplit(".", 1)[-1].lower()
    return e if e in ("jpg", "jpeg", "png", "webp") else "jpg"

def main():
    urls, seen = [], set()
    for line in open(ALL_URLS):
        u = line.strip()
        if u and u not in seen:
            seen.add(u)
            urls.append(u)
    m = sqlite3.connect(MASTER)
    m.execute("""CREATE TABLE IF NOT EXISTS log(
        url TEXT PRIMARY KEY, sha1 TEXT, status TEXT, score REAL, ts TEXT, note TEXT)""")
    done = {r[0] for r in m.execute(
        "SELECT url FROM log WHERE status IN ('ok','nowm','manual','download_fail')")}
    todo = [u for u in urls if u not in done]
    print(f"[driver] 总量 {len(urls)}，已完成 {len(done)}，剩余 {len(todo)}", flush=True)
    if not todo:
        print("[driver] ALL_DONE", flush=True)
        return
    batch = todo[:BATCH_SIZE]
    BATCH_URLS.write_text("\n".join(batch) + "\n")
    shutil.rmtree(TMP, ignore_errors=True)
    t0 = time.time()
    env = dict(os.environ, TORCH_HOME="/mnt/agents/output/app/.torch_cache", OMP_NUM_THREADS="1")
    r = subprocess.run(
        [sys.executable, "db/wm_clean.py", "--urls", str(BATCH_URLS),
         "--execute", "--concur", "1", "--out", str(TMP), "--qa-every", "48"],
        cwd=ROOT, env=env)
    print(f"[driver] wm_clean 退出码 {r.returncode}，耗时 {(time.time()-t0)/60:.1f}min", flush=True)
    # 合并台账（download_fail 不入主台账，下轮自动重试）
    b = sqlite3.connect(TMP / "_wmclean" / "wm_clean.sqlite3")
    rows = b.execute("SELECT url, sha1, status, score, ts, note FROM log").fetchall()
    m.executemany("INSERT OR REPLACE INTO log VALUES (?,?,?,?,?,?)",
                  [r2 for r2 in rows if r2[2] != "download_fail"])
    m.commit()
    ok_sha = {r2[1] for r2 in rows if r2[2] == "ok"}
    # 拷贝产出：ok 清洗图（排除 .orig 与原始下载）、manual、QA 拼图（加批次前缀防重名）
    FINAL.mkdir(parents=True, exist_ok=True)
    MANUAL.mkdir(parents=True, exist_ok=True)
    QA.mkdir(parents=True, exist_ok=True)
    ncp = 0
    for f in TMP.iterdir():
        if f.is_file() and not f.name.endswith((".orig.jpg", ".orig.png", ".orig.jpeg", ".orig.webp")):
            stem = f.name.split(".")[0]
            if stem in ok_sha:
                shutil.copy2(f, FINAL / f.name)
                ncp += 1
    for f in (TMP / "_wmclean" / "manual").glob("*"):
        shutil.copy2(f, MANUAL / f.name)
    bno = int(time.time())
    for f in (TMP / "_wmclean" / "qa").glob("sheet_*.jpg"):
        shutil.copy2(f, QA / f"b{bno}_{f.name}")
    shutil.rmtree(TMP, ignore_errors=True)
    stats = m.execute("SELECT status, COUNT(*) FROM log GROUP BY status").fetchall()
    print(f"[driver] 批完成：拷回 ok 清洗图 {ncp} 张；主台账 {dict(stats)}", flush=True)
    m.close()

if __name__ == "__main__":
    main()
