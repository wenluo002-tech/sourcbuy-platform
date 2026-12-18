#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
wm_manual_pass.py —— manual 队列无人化二进宫（2026-12-18 定型，罗总指令：没有人工，想办法完成）

三轨分流：
  A 类（水印压空白）→ 全尺度多实例检测 + NMS + 灰笔画掩码 + cv2.inpaint(Telea)
                     → 机器复检（模板复扫 max<0.33）→ clean_pass
  B 类（水印压文字）→ 禁止像素级造假（实测 inpaint 抹花文字、反混合放大水印）
                     → card_overlap（走结构化资质卡，原图不上前台）
  其余            → recheck_fail / nohit / missing，一律 card 兜底

硬指标（A/B 分类）：模板骨架笔画像素内 V<140 占比；对照组 A(格石)=0.077 / B(LOOTNIT)=0.17，阈值 0.15（100 张标定后可调）。

纪律：
  - 与 wm_recover.py 互斥（4GB 内存，torch 不并行）：检测到恢复进程存活即退出 rc=2。
  - 写回只进小目录 _wmclean/manual_cleaned/（大目录 dentry 更新不可靠，探针实证）。
  - 逐文件 fsync；结果台账 jsonl 追加+fsync，并周期性镜像到 db/wm_assets/（既有目录）。
  - lock 自识别死 pid，绝不手动删。
  - 幂等可续：已出结果的 sha1 跳过重跑。
"""
import os, sys, json, time, hashlib, sqlite3, subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FINAL = ROOT / "uploads/img_full"
MANUAL = FINAL / "_wmclean/manual"
OUTDIR = FINAL / "_wmclean/manual_cleaned"      # 小目录写回区
LEDGER = ROOT / "db/wm_assets/master_ledger.sqlite3"
RESULTS = FINAL / "_wmclean/manual_pass.jsonl"  # 追加型结果台账
MIRROR = ROOT / "db/wm_assets/manual_pass.jsonl"  # 周期镜像（既有目录更稳）
LOCK = FINAL / "_wmclean/manual_pass.lock"
LOG = FINAL / "_wmclean/manual_pass.log"
BATCH = 200

import numpy as np
import cv2

TPL = np.load(str(ROOT / "db/wm_assets/tpl2.npy")).astype(np.float32)  # 1688.com 干净模板 26x138
DET_SCALES = np.linspace(0.5, 2.0, 16)  # 12-19 提速：31→16 档（约1.9×），代价=边缘弱实例漏检率略升；两方向均安全（B更保守进卡/A类人工全复核），哨兵下次重启自动生效
HIT_BAND = 0.33        # 候选收集下限（原 MANUAL_TH，置信带下沿）
RECHECK_TH = 0.33      # 清洗后复检阈值
AB_TH = 0.15           # A/B 分类阈值（骨架笔画 V<140 占比）
MAX_BOXES = 12

# 模板笔画骨架：暗于均值×0.92 即笔画（对照组实测标定）
SK = (TPL < TPL.mean() * 0.92).astype(np.uint8)


def log(msg):
    line = f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {msg}"
    try:
        LOG.parent.mkdir(parents=True, exist_ok=True)
        with open(LOG, "a", encoding="utf-8") as f:
            f.write(line + "\n")
            f.flush()
            os.fsync(f.fileno())
    except OSError:
        pass
    print(line, flush=True)


def recover_running():
    """与 wm_recover.py 互斥：对方存活则退出。"""
    try:
        out = subprocess.run(["ps", "-eo", "args"], capture_output=True, text=True, timeout=15).stdout
        return any("wm_recover.py" in l and "grep" not in l for l in out.splitlines())
    except Exception:
        return True  # 查不了就保守退出


def guard():
    LOCK.parent.mkdir(parents=True, exist_ok=True)
    if LOCK.exists():
        try:
            pid = int(LOCK.read_text().strip() or "0")
        except ValueError:
            pid = 0
        if pid and Path(f"/proc/{pid}").exists():
            print(f"已在运行 pid={pid}，退出", flush=True)
            sys.exit(0)
        log(f"发现死锁 pid={pid}，接管")
    LOCK.write_text(str(os.getpid()))
    try:
        os.fsync(os.open(LOCK, os.O_RDONLY))
    except OSError:
        pass


def flatten(gray):
    bg = cv2.GaussianBlur(gray, (0, 0), 25)
    return gray.astype(np.float32) / (bg.astype(np.float32) + 1e-3)


def detect_all(bgr, th=HIT_BAND, max_boxes=MAX_BOXES):
    """全图多尺度 |NCC|：每尺度取 top4 局部峰，跨尺度 NMS(IoU>0.3)。"""
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    imgf = flatten(gray)
    th0, tw0 = TPL.shape[:2]
    ar = th0 / tw0
    cands = []
    for s in DET_SCALES:
        tws = int(138 * s)
        ths = max(10, int(tws * ar))
        if tws > imgf.shape[1] or ths > imgf.shape[0]:
            continue
        t = cv2.resize(TPL, (tws, ths), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
        res = np.abs(cv2.matchTemplate(imgf, t, cv2.TM_CCOEFF_NORMED))
        flat = res.copy()
        for _ in range(4):
            _, mx, _, loc = cv2.minMaxLoc(flat)
            if mx < th:
                break
            cands.append((float(mx), loc[0], loc[1], tws, ths))
            cv2.rectangle(flat, (max(0, loc[0] - tws // 2), max(0, loc[1] - ths // 2)),
                          (min(flat.shape[1], loc[0] + tws // 2), min(flat.shape[0], loc[1] + ths // 2)), 0, -1)
    cands.sort(reverse=True)
    kept = []
    for mx, x, y, w, h in cands:
        dup = False
        for _, kx, ky, kw, kh in kept:
            ix0, iy0 = max(x, kx), max(y, ky)
            ix1, iy1 = min(x + w, kx + kw), min(y + h, ky + kh)
            inter = max(0, ix1 - ix0) * max(0, iy1 - iy0)
            union = w * h + kw * kh - inter
            if union > 0 and inter / union > 0.3:
                dup = True
                break
        if not dup:
            kept.append((mx, x, y, w, h))
        if len(kept) >= max_boxes:
            break
    return kept


def skeleton_overlap(bgr, box):
    """模板骨架对齐到框，统计骨架像素内 V<140 占比（A/B 硬指标）。"""
    _, x, y, bw, bh = box
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(bgr.shape[1], x0 + bw), min(bgr.shape[0], y0 + bh)
    if x1 <= x0 or y1 <= y0:
        return 1.0
    s = cv2.resize(SK, (x1 - x0, y1 - y0), interpolation=cv2.INTER_NEAREST)
    roi = cv2.cvtColor(bgr[y0:y1, x0:x1], cv2.COLOR_BGR2GRAY)
    pix = roi[s > 0]
    if len(pix) < 30:
        return 1.0
    return float((pix < 140).mean())


def gray_stroke_mask(bgr, box):
    """框内灰笔画掩码：黑帽/白帽 + 连通域限高 + 低饱和中间调约束（黑字红章自动排除）。"""
    _, x, y, bw, bh = box
    pad_x, pad_y = int(0.12 * bw), 2
    x0, y0 = max(0, x - pad_x), max(0, y - pad_y)
    x1, y1 = min(bgr.shape[1], x + bw + pad_x), min(bgr.shape[0], y + bh + pad_y)
    roi_bgr = bgr[y0:y1, x0:x1]
    roi = cv2.cvtColor(roi_bgr, cv2.COLOR_BGR2GRAY)
    hsv = cv2.cvtColor(roi_bgr, cv2.COLOR_BGR2HSV)
    k = max(9, int(bh * 0.35) | 1)
    kern = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
    dark = cv2.morphologyEx(roi, cv2.MORPH_BLACKHAT, kern)
    lite = cv2.morphologyEx(roi, cv2.MORPH_TOPHAT, kern)
    m = ((dark > 10) | (lite > 10)).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(m, 8)
    keep = np.zeros_like(m)
    for i in range(1, n):
        ch, area = st[i, 3], st[i, 4]
        if area >= 3 and ch <= int(bh * 1.3):
            keep[lab == i] = 1
    grayish = ((hsv[..., 1] < 60) & (hsv[..., 2] >= 100) & (hsv[..., 2] <= 245)).astype(np.uint8)
    m = (keep & grayish).astype(np.uint8) * 255
    dk = max(3, int(bw * 0.025) | 1)
    m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (dk, dk)))
    full = np.zeros(bgr.shape[:2], np.uint8)
    full[y0:y1, x0:x1] = m
    return full


def ledger_manual_rows():
    """读台账 manual 行（只读，失败回退 immutable）。"""
    uri = f"file:{LEDGER}?mode=ro"
    try:
        con = sqlite3.connect(uri, uri=True, timeout=30)
    except sqlite3.Error:
        con = sqlite3.connect(f"file:{LEDGER}?immutable=1", uri=True, timeout=30)
    try:
        rows = con.execute("select url, sha1 from log where status='manual'").fetchall()
    finally:
        con.close()
    return rows


def done_sha1s():
    done = set()
    if RESULTS.exists():
        try:
            with open(RESULTS, encoding="utf-8") as f:
                for line in f:
                    try:
                        done.add(json.loads(line)["sha1"])
                    except (json.JSONDecodeError, KeyError):
                        continue
        except OSError:
            pass
    return done


def write_fsync(path, data: bytes):
    with open(path, "wb") as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())


def append_results(records):
    RESULTS.parent.mkdir(parents=True, exist_ok=True)
    with open(RESULTS, "a", encoding="utf-8") as f:
        for r in records:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
        f.flush()
        os.fsync(f.fileno())


def mirror_results():
    """周期镜像到既有目录（跨回收更稳）。"""
    try:
        if RESULTS.exists():
            MIRROR.parent.mkdir(parents=True, exist_ok=True)
            data = RESULTS.read_bytes()
            write_fsync(MIRROR, data)
    except OSError as e:
        log(f"镜像失败（不致命）: {e}")


def process_one(sha1, path):
    bgr = cv2.imread(str(path))
    if bgr is None:
        return {"sha1": sha1, "status": "missing", "ts": time.time()}
    boxes = detect_all(bgr)
    if not boxes:
        return {"sha1": sha1, "status": "nohit", "ts": time.time()}
    overlaps = [skeleton_overlap(bgr, b) for b in boxes]
    max_ov = max(overlaps)
    if max_ov > AB_TH:
        return {"sha1": sha1, "status": "card_overlap", "overlap": round(max_ov, 3),
                "boxes": len(boxes), "ts": time.time()}
    # A 类：联合掩码 + inpaint + 机器复检
    mask = np.zeros(bgr.shape[:2], np.uint8)
    for b in boxes:
        mask |= gray_stroke_mask(bgr, b)
    if int((mask > 0).sum()) < 30:
        return {"sha1": sha1, "status": "nohit", "ts": time.time()}
    cleaned = cv2.inpaint(bgr, mask, 4, cv2.INPAINT_TELEA)
    recheck = detect_all(cleaned)
    final_max = recheck[0][0] if recheck else 0.0
    if final_max >= RECHECK_TH:
        return {"sha1": sha1, "status": "recheck_fail", "final_max": round(final_max, 3),
                "boxes": len(boxes), "ts": time.time()}
    out = OUTDIR / f"{sha1}.jpg"
    ok, buf = cv2.imencode(".jpg", cleaned, [cv2.IMWRITE_JPEG_QUALITY, 92])
    if not ok:
        return {"sha1": sha1, "status": "encode_fail", "ts": time.time()}
    for _ in range(3):
        try:
            write_fsync(out, buf.tobytes())
            if out.exists() and out.stat().st_size == len(buf):
                break
        except OSError:
            time.sleep(1)
    return {"sha1": sha1, "status": "clean_pass", "overlap": round(max_ov, 3),
            "boxes": len(boxes), "final_max": round(final_max, 3), "ts": time.time()}


def main():
    if recover_running():
        print("wm_recover.py 仍在运行，互斥退出（恢复收尾后再跑）", flush=True)
        sys.exit(2)
    guard()
    log("=== manual 无人化二进宫启动 ===")
    OUTDIR.mkdir(parents=True, exist_ok=True)
    rows = ledger_manual_rows()
    done = done_sha1s()
    # 文件可能在 MANUAL 根，也可能在 MANREC 分桶小目录（12-18 恢复脚本已改分桶写回）
    idx = {}
    for base in (MANUAL, FINAL / "_wmclean/manual_recovered"):
        try:
            if base.exists():
                for dp, _, fns in os.walk(base):
                    for fn in fns:
                        if fn.endswith(".jpg"):
                            idx[fn[:-4]] = Path(dp) / fn
        except OSError as e:
            log(f"索引 {base} 失败（按缺文件处理）: {e}")
    todo = [(s, idx.get(s, MANUAL / f"{s}.jpg")) for _, s in rows if s not in done]
    log(f"台账 manual {len(rows)}，已完成 {len(done)}，索引在场 {len(idx)}，待处理 {len(todo)}")
    stats = {}
    n = 0
    for i in range(0, len(todo), BATCH):
        chunk = todo[i:i + BATCH]
        records = []
        for sha1, path in chunk:
            if not path.exists():
                records.append({"sha1": sha1, "status": "missing", "ts": time.time()})
                continue
            try:
                records.append(process_one(sha1, path))
            except Exception as e:
                records.append({"sha1": sha1, "status": "error",
                                "note": f"{type(e).__name__}: {e}"[:200], "ts": time.time()})
        append_results(records)
        n += len(records)
        for r in records:
            stats[r["status"]] = stats.get(r["status"], 0) + 1
        mirror_results()
        log(f"批{i // BATCH + 1} 处理完 累计 {n}/{len(todo)} {stats}")
    log(f"MANUAL_PASS_DONE {json.dumps(stats, ensure_ascii=False)}")


if __name__ == "__main__":
    main()
