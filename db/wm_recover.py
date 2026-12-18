#!/usr/bin/env python3
"""wm_recover.py — FUSE 丢件恢复·文件写回版（2026-12-18 第三版，回归简化）
确诊记录：portal 挂载对新建文件部分存活（净增缓慢但在增长），
对 >100MB 文件读写 I/O error（blob 归档方案已否决），open 实测 missing=真缺失。
策略：分块重清洗 → fsync 写回 → 外层幂等重跑直到清零。哨兵负责拉活。
"""
import hashlib, os, requests, shutil, subprocess, sys, time
from pathlib import Path

ROOT = Path("/mnt/agents/output/app")
FINAL = ROOT / "uploads/img_full"
MANUAL = FINAL / "_wmclean/manual"
RECOVERED = FINAL / "_wmclean/recovered"  # 小目录写回区：大目录 dentry 更新不可靠（探针实证）
MANREC = FINAL / "_wmclean/manual_recovered"  # manual 下载恢复区（同样按 200 张分桶小目录）
LEDGER = ROOT / "db/wm_assets/master_ledger.sqlite3"
BACKUP = Path("/tmp/master_ledger_backup.sqlite3")  # portal 库 I/O error 后的只读备份
LOCK = FINAL / "_wmclean/recover.lock"
LOG = FINAL / "_wmclean/recover.log"
TMP = Path("/tmp/wmrecover")
CHUNK = 200
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36"}


def log(msg: str):
    line = f"[{time.strftime('%F %T')}] {msg}"
    print(line, flush=True)
    try:
        with open(LOG, "a") as f:
            f.write(line + "\n")
    except OSError:
        pass


def guard():
    LOCK.parent.mkdir(parents=True, exist_ok=True)  # FUSE 抖动时 _wmclean 可能整壳不可见
    if LOCK.exists():
        try:
            pid = int(LOCK.read_text().strip())
            os.kill(pid, 0)
            print(f"[recover] 已在运行 pid={pid}")
            sys.exit(0)
        except (ValueError, ProcessLookupError, PermissionError):
            pass
    LOCK.write_text(str(os.getpid()))


def ledger_rows(status):
    src = LEDGER
    if not os.path.exists(src) and BACKUP.exists():
        src = BACKUP
    try:
        con = sqlite3_ro(src)
        return con.execute("select sha1,url from log where status=?", (status,)).fetchall()
    except Exception:
        if BACKUP.exists():
            con = sqlite3_ro(BACKUP)
            return con.execute("select sha1,url from log where status=?", (status,)).fetchall()
        raise


def sqlite3_ro(path):
    import sqlite3
    try:
        return sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=15)
    except sqlite3.OperationalError:
        return sqlite3.connect(f"file:{path}?immutable=1", uri=True, timeout=15)


_STAT_CODE = (
    "import os,sys\n"
    "d=sys.argv[1]\n"
    "for line in sys.stdin:\n"
    "    s=line.strip()\n"
    "    if s and not os.path.isfile(os.path.join(d,s+'.jpg')):\n"
    "        print(s)\n"
)


def missing_by_stat(rows, dirpath: Path):
    sha_list = [s for s, _ in rows]
    missing = []
    for off in range(0, len(sha_list), 500):
        chunk = sha_list[off:off + 500]
        for i in range(3):
            try:
                r = subprocess.run([sys.executable, "-c", _STAT_CODE, str(dirpath)],
                                   input="\n".join(chunk), capture_output=True,
                                   text=True, timeout=300)
                if r.returncode == 0:
                    missing.extend(n for n in r.stdout.splitlines() if n)
                    break
            except subprocess.TimeoutExpired:
                log(f"  stat探测超时重试{i+1} 第{off//500+1}块")
            time.sleep(5)
        else:
            raise RuntimeError(f"stat探测连续失败: {dirpath} 块{off//500+1}")
    url_of = dict(rows)
    return [(s, url_of[s]) for s in missing]


def write_fsync(dest: Path, data: bytes):
    with open(dest, "wb") as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())


def verified_copy(src: Path, dest: Path, tries: int = 5) -> bool:
    for i in range(tries):
        try:
            write_fsync(dest, src.read_bytes())
            if dest.exists() and dest.stat().st_size == src.stat().st_size:
                return True
        except Exception as e:
            log(f"  copy重试{i+1} {dest.name}: {e!r}")
        time.sleep(1 + i)
    return False


def dir_index(d):
    """目录递归索引（分桶小目录后的在场证明）。walk 子进程+超时×3；
    失败=空集（保守=判缺重清洗，幂等无损）。12-18 实证：recovered 长到 4,000 级后
    新写回的 400 张跨回收全灭——分桶小目录才可靠，故清点必须递归。"""
    code = ("import os,sys\n"
            "root=sys.argv[1]\n"
            "for dp,_,fns in os.walk(root):\n"
            "    for fn in fns:\n"
            "        if fn.endswith('.jpg'):\n"
            "            print(fn[:-4])\n")
    for i in range(3):
        try:
            r = subprocess.run([sys.executable, "-c", code, str(d)],
                               capture_output=True, text=True, timeout=300)
            if r.returncode == 0:
                return set(x for x in r.stdout.split() if x)
        except subprocess.TimeoutExpired:
            log(f"  目录索引超时重试{i+1} {d}")
        time.sleep(5)
    return set()


def missing_both(rows):
    """缺失=根目录没有 且 恢复区没有（根目录逐文件 stat + 恢复区递归索引）。"""
    sha_list = [s for s, _ in rows]
    url_of = dict(rows)
    rec_idx = dir_index(RECOVERED)
    log(f"  恢复区索引 {len(rec_idx)} 件")
    missing = []
    for off in range(0, len(sha_list), 500):
        chunk = sha_list[off:off + 500]
        code = (
            "import os,sys\n"
            "d1=sys.argv[1]\n"
            "for line in sys.stdin:\n"
            "    s=line.strip()\n"
            "    if not s: continue\n"
            "    if not os.path.isfile(os.path.join(d1,s+'.jpg')):\n"
            "        print(s)\n"
        )
        for i in range(3):
            try:
                r = subprocess.run([sys.executable, "-c", code, str(FINAL)],
                                   input="\n".join(chunk), capture_output=True,
                                   text=True, timeout=300)
                if r.returncode == 0:
                    missing.extend((s, url_of[s]) for s in r.stdout.splitlines()
                                   if s and s not in rec_idx)
                    break
            except subprocess.TimeoutExpired:
                log(f"  探测超时重试{i+1} 第{off//500+1}块")
            time.sleep(5)
        else:
            raise RuntimeError(f"探测连续失败 块{off//500+1}")
    return missing


def recover_ok(missing):
    RECOVERED.mkdir(parents=True, exist_ok=True)
    total, done = len(missing), 0
    for off in range(0, total, CHUNK):
        chunk = missing[off:off + CHUNK]
        bno = off // CHUNK + 1
        shutil.rmtree(TMP, ignore_errors=True)
        TMP.mkdir(parents=True, exist_ok=True)
        (TMP / "urls.txt").write_text("\n".join(u for _, u in chunk))
        env = dict(os.environ)
        env["PYTHONPATH"] = str(ROOT / ".pylibs_min")
        env["TORCH_HOME"] = str(ROOT / ".torch_cache")
        r = subprocess.run(
            [sys.executable, str(ROOT / "db/wm_clean.py"), "--urls", str(TMP / "urls.txt"),
             "--execute", "--concur", "1", "--out", str(TMP / "out"), "--qa-every", "48"],
            capture_output=True, text=True, timeout=3600, env=env)
        tail = [l for l in r.stdout.splitlines() if l.startswith("[done]")]
        log(f"批{bno} 清洗完 {tail[-1] if tail else r.stdout[-200:]} rc={r.returncode}")
        bdir = RECOVERED / f"b{bno:04d}"  # 分桶小目录：大目录 dentry 更新跨回收不可靠（12-18 实证 400 张全灭）
        bdir.mkdir(parents=True, exist_ok=True)
        for s, u in chunk:
            f = TMP / "out" / f"{s}.jpg"
            if f.exists() and f.stat().st_size > 0:
                if verified_copy(f, bdir / f"{s}.jpg"):
                    done += 1
        shutil.rmtree(TMP, ignore_errors=True)
        log(f"批{bno} 写回累计 {done}/{total}")
    return done


def recover_manual(missing):
    total, done = len(missing), 0
    bdir = MANUAL  # 占位，循环内立即按分桶覆盖
    for i, (s, u) in enumerate(missing, 1):
        if (i - 1) % 200 == 0:
            bdir = MANREC / f"b{(i - 1) // 200 + 1:04d}"  # 分桶小目录，与 ok 同纪律
            bdir.mkdir(parents=True, exist_ok=True)
        dest = bdir / f"{s}.jpg"
        for t in range(4):
            try:
                r = requests.get(u, headers=UA, timeout=30)
                if r.status_code == 200 and len(r.content) > 1000:
                    write_fsync(dest, r.content)
                    if dest.exists() and dest.stat().st_size == len(r.content):
                        done += 1
                        break
            except Exception:
                pass
            time.sleep(1 + t)
        if i % 200 == 0:
            log(f"manual 下载 {i}/{total} 成 {done}")
    return done


def main():
    guard()
    try:
        ok_rows = ledger_rows("ok")
        miss_ok = missing_both(ok_rows)
        log(f"ok 台账 {len(ok_rows)} 缺 {len(miss_ok)}")
        if miss_ok:
            recover_ok(miss_ok)
        man_rows = ledger_rows("manual")
        man_idx = dir_index(MANREC)
        log(f"  manual 恢复区索引 {len(man_idx)} 件")
        miss_man = [r for r in missing_by_stat(man_rows, MANUAL) if r[0] not in man_idx]
        log(f"manual 台账 {len(man_rows)} 缺 {len(miss_man)}")
        if miss_man:
            recover_manual(miss_man)
        left_ok = missing_both(ledger_rows("ok"))
        man_idx2 = dir_index(MANREC)
        left_man = [r for r in missing_by_stat(ledger_rows("manual"), MANUAL) if r[0] not in man_idx2]
        log(f"复核：ok 仍缺 {len(left_ok)}，manual 仍缺 {len(left_man)}")
        if not left_ok and not left_man:
            log("RECOVER_DONE")
        else:
            log("RECOVER_INCOMPLETE（外层可重跑本脚本续补）")
            sys.exit(3)
    finally:
        LOCK.unlink(missing_ok=True)


import sqlite3  # noqa: E402  (sqlite3_ro 前置引用)

if __name__ == "__main__":
    main()
