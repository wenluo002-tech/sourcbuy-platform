#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
SourcBuy 验厂图 1688 水印批量清洗管线（一期：av-auth-doc "1688.com" 半透明水印）
2026-12-14 罗总拍板执行。POC 已验证：模板定位 + LaMa 修复，单张约 6s（CPU）。

设计纪律（与既有 localize-images.ts 对齐）：
- 文件先落盘并核验，才改 DB 指向，绝不产生死链
- 原图保留为 {sha1}.orig.{ext}（不对外服务），清洗图继承 {sha1}.{ext} 文件名与 /api/img/local/ 路由规则
- 幂等断点续跑：sqlite 台账按 url 记录状态，重跑跳过已完成
- 双重验收：清洗后再跑一次检测，仍命中→转人工队列，DB 不改
- QA：每批自动生成前后对比拼图（qa/sheet_*.jpg）+ 人工队列副本（manual/）

用法：
  干跑统计：  python3 db/wm_clean.py --db
  正式执行：  python3 db/wm_clean.py --db --execute --concur 4
  单机测试：  python3 db/wm_clean.py --urls db/wm_assets/alicdn_urls_20261202.txt --execute --limit 200 --out /tmp/wmtest
依赖：torch(CPU)、opencv-python-headless、numpy、pillow、simple-lama-inpainting、pymysql（--db 模式）

检测器（12-14 五轮迭代终点，120张真值目检标定）：
- 模板 tpl2.npy 26x138（从097号样本真水印墨带提取；旧 tpl_flat 带抠图伪影已弃用）
- 扁平化 gray/GaussianBlur(25) + 中心窗(x .25-.85, y .15-.85) + 绝对尺度0.5-2.0×31档 + |NCC|双极性
- 真值标定：≥0.50 精度 47/47；0.40-0.50 精度 31/32（唯一误检=证照印刷URL）；<0.33 基本无水印
- 已排除方案：tesseract OCR闸（斜体半透明认不出）、合成字体模板（字形细节不匹配更差）、SQDIFF掩码匹配（打偏）
"""
import os, sys, io, json, time, sqlite3, hashlib, argparse, traceback
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent          # app/
ASSETS = Path(__file__).resolve().parent / "wm_assets"
os.environ.setdefault("TORCH_HOME", str(ROOT / ".torch_cache"))  # 模型缓存落项目目录，抗沙箱回收

import numpy as np
import cv2

TPL = np.load(ASSETS / "tpl2.npy").astype(np.float32)   # 1688.com 干净模板 26x138（从097号样本墨带提取）

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36"}
HIT_TH = 0.50        # 自动修复阈值（12-14 全量120张真值目检：≥0.50 精度 47/47=100%）
MANUAL_TH = 0.33     # 人工队列下限（0.33-0.50 基本仍是真水印但框可能偏；<0.33 基本无水印）
RECHECK_TH = 0.40    # 清洗后复检阈值，仍≥此值转人工
MIN_MASK_PX = 30     # 掩码最少像素，低于此视为无水印
MASK_PAD = 0.12      # 掩码框四边外扩比例（防偏框残留笔画）
WINDOW_EXPAND = 2.2  # LaMa 处理窗口 = 水印框倍数
LAMA_SIDE = 1024     # LaMa 处理窗口最长边
DET_SCALES = np.linspace(0.5, 2.0, 31)   # 绝对尺度（水印为固定像素尺寸 68-257px 宽，不随图缩放）
DET_WIN = (0.25, 0.85, 0.15, 0.85)       # 中心搜索窗 x0,x1,y0,y1（12-14 真值归纳：水印全落中心带）

def sha1(s: str) -> str:
    return hashlib.sha1(s.encode()).hexdigest()

def ext_of(u: str) -> str:
    for e in ("jpg", "jpeg", "png", "webp"):
        if f".{e}" in u.lower():
            return "jpg" if e == "jpeg" else e
    return "jpg"

def flatten(gray):
    bg = cv2.GaussianBlur(gray, (0, 0), 25)
    return gray.astype(np.float32) / (bg.astype(np.float32) + 1e-3)

def detect(bgr):
    """中心窗 + 绝对尺度 + 双极性 |NCC| → (x, y, w, h, score)
    12-14 真值结论：水印为固定灰色半透明叠加，深底显亮、浅底显暗（极性不定），
    故取 |NCC|；模板 tpl2 提取自真实水印墨带，勿用合成字体（字形细节不匹配，实测更差）。"""
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    imgf = flatten(gray)
    H, W = imgf.shape
    x0, x1 = int(W * DET_WIN[0]), int(W * DET_WIN[1])
    y0, y1 = int(H * DET_WIN[2]), int(H * DET_WIN[3])
    roi = imgf[y0:y1, x0:x1]
    th0, tw0 = TPL.shape[:2]
    ar = th0 / tw0
    best = None
    for s in DET_SCALES:
        tws = int(138 * s)
        ths = max(10, int(tws * ar))
        if tws > roi.shape[1] or ths > roi.shape[0]:
            continue
        t = cv2.resize(TPL, (tws, ths), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
        res = np.abs(cv2.matchTemplate(roi, t, cv2.TM_CCOEFF_NORMED))
        _, mx, _, loc = cv2.minMaxLoc(res)
        if best is None or mx > best[0]:
            best = (mx, loc, (tws, ths))
    mx, (x, y), (tws, ths) = best
    return (x0 + x, y0 + y, tws, ths, float(mx))

def text_mask(bgr, box):
    x, y, bw, bh, _ = box
    # 偏框实测全是水平偏移 → 只横向外扩；纵向锁住，防止吃掉水印上方/下方的大号印刷字
    pad_x, pad_y = int(MASK_PAD * bw), 2
    x0, y0 = max(0, x - pad_x), max(0, y - pad_y)
    x1, y1 = min(bgr.shape[1], x + bw + pad_x), min(bgr.shape[0], y + bh + pad_y)
    roi = cv2.cvtColor(bgr[y0:y1, x0:x1], cv2.COLOR_BGR2GRAY)
    k = max(9, int(bh * 0.35) | 1)
    kern = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
    dark = cv2.morphologyEx(roi, cv2.MORPH_BLACKHAT, kern)
    lite = cv2.morphologyEx(roi, cv2.MORPH_TOPHAT, kern)
    m = ((dark > 12) | (lite > 12)).astype(np.uint8)
    # 连通域过滤：水印字形会桥接成一个宽≈框宽的大组件（宽不能作条件！），
    # 判别特征是高度——水印字形≈0.5-1.0倍框高，招牌/证照大字40-60px远超框高
    n, lab, st, _ = cv2.connectedComponentsWithStats(m, 8)
    keep = np.zeros_like(m)
    for i in range(1, n):
        ch, area = st[i, 3], st[i, 4]
        if area >= 3 and ch <= int(bh * 1.3):
            keep[lab == i] = 1
    m = keep * 255
    dk = max(3, int(bw * 0.02) | 1)
    m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (dk, dk)))
    full = np.zeros(bgr.shape[:2], np.uint8)
    full[y0:y1, x0:x1] = m
    return full

_lama = None
def get_lama():
    global _lama
    if _lama is None:
        from simple_lama_inpainting import SimpleLama
        _lama = SimpleLama()
    return _lama

def inpaint_window(bgr, mask, box):
    """水印框扩窗 → 缩至 LAMA_SIDE → LaMa → 放回原分辨率羽化贴回"""
    from PIL import Image
    x, y, bw, bh, _ = box
    cx, cy = x + bw // 2, y + bh // 2
    ww, wh = int(bw * WINDOW_EXPAND), int(bh * WINDOW_EXPAND * 2.2)
    x0, y0 = max(0, cx - ww // 2), max(0, cy - wh // 2)
    x1, y1 = min(bgr.shape[1], x0 + ww), min(bgr.shape[0], y0 + wh)
    win, mwin = bgr[y0:y1, x0:x1], mask[y0:y1, x0:x1]
    sc = LAMA_SIDE / max(win.shape[:2])
    if sc < 1:
        win_s = cv2.resize(win, (int(win.shape[1] * sc), int(win.shape[0] * sc)))
        m_s = cv2.resize(mwin, (win_s.shape[1], win_s.shape[0]), interpolation=cv2.INTER_NEAREST)
    else:
        win_s, m_s = win, mwin
    lama = get_lama()
    out = lama(Image.fromarray(cv2.cvtColor(win_s, cv2.COLOR_BGR2RGB)),
               Image.fromarray(m_s).convert("L"))
    out_bgr = cv2.cvtColor(np.asarray(out), cv2.COLOR_RGB2BGR)
    # LaMa 返回尺寸会对齐到 8 的倍数（如 125x303→128x304），必须一律压回原窗口尺寸
    if out_bgr.shape[:2] != win.shape[:2]:
        out_bgr = cv2.resize(out_bgr, (win.shape[1], win.shape[0]))
    # 羽化掩码贴回：掩码外保持原图，杜绝 LaMa 全窗重绘漂移
    alpha = cv2.GaussianBlur((mwin > 0).astype(np.float32), (0, 0), 2)[..., None]
    comp = (win.astype(np.float32) * (1 - alpha) + out_bgr.astype(np.float32) * alpha).astype(np.uint8)
    bgr[y0:y1, x0:x1] = comp
    return bgr

# ── 台账（sqlite，幂等断点）──
def log_open(d: Path):
    d.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(d / "wm_clean.sqlite3", timeout=30)
    db.execute("""CREATE TABLE IF NOT EXISTS log(
        url TEXT PRIMARY KEY, sha1 TEXT, status TEXT, score REAL, ts TEXT, note TEXT)""")
    return db

def log_get(db, url):
    r = db.execute("SELECT status FROM log WHERE url=?", (url,)).fetchone()
    return r[0] if r else None

def log_put(db, url, sha, status, score, note=""):
    db.execute("INSERT OR REPLACE INTO log VALUES(?,?,?,?,datetime('now'),?)",
               (url, sha, status, score, note))
    db.commit()

# ── 单张处理 ──
def process_one(url, work: Path, qa_before: Path = None):
    """下载（或读本地）→检测→掩码→LaMa→复检。返回 (status, score, 清洗后bytes|None, 原图bytes|None, note)"""
    import requests
    name = f"{sha1(url)}.{ext_of(url)}"
    local = work / name
    raw = None
    if local.exists() and local.stat().st_size > 100:
        raw = local.read_bytes()
    else:
        for _ in range(2):
            try:
                r = requests.get(url, headers=UA, timeout=20)
                if r.status_code == 200 and len(r.content) > 3000:
                    raw = r.content
                    break
            except Exception:
                pass
        if raw is None:
            return "download_fail", 0.0, None, None, "两次下载失败"
        local.write_bytes(raw)  # 原图落盘（断点）
    arr = np.frombuffer(raw, np.uint8)
    bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if bgr is None or min(bgr.shape[:2]) < 100:
        return "bad_image", 0.0, None, raw, "解码失败"
    box = detect(bgr)
    if box[4] < MANUAL_TH:
        return "nowm", box[4], None, raw, f"未命中 score={box[4]:.3f}"
    if box[4] < HIT_TH:
        return "manual", box[4], None, raw, f"置信带内 score={box[4]:.3f}"
    mask = text_mask(bgr, box)
    if int((mask > 0).sum()) < MIN_MASK_PX:
        return "nowm", box[4], None, raw, "掩码过小按无水印处理"
    try:
        cleaned = inpaint_window(bgr.copy(), mask, box)
    except Exception as e:
        return "inpaint_fail", box[4], None, raw, f"{type(e).__name__}: {e}"
    # 复检：清洗后再检测，仍命中 → 人工
    re = detect(cleaned)
    if re[4] >= RECHECK_TH:
        return "manual", re[4], None, raw, f"复检仍命中 {box[4]:.3f}→{re[4]:.3f}"
    ok, buf = cv2.imencode(".jpg", cleaned, [cv2.IMWRITE_JPEG_QUALITY, 92])
    if not ok:
        return "encode_fail", box[4], None, raw, "编码失败"
    return "ok", box[4], buf.tobytes(), raw, f"复检 {box[4]:.3f}→{re[4]:.3f}"

def worker_init():
    get_lama()  # 每进程预热模型

def worker(task):
    url, work, qa = task
    try:
        return (url, *process_one(url, Path(work), qa))
    except Exception:
        return (url, "error", 0.0, None, None, traceback.format_exc(limit=2))

def qa_sheet(pairs, out: Path, cols=4, cw=560):
    from PIL import Image, ImageDraw
    rows = (len(pairs) + cols - 1) // cols
    cell_h = int(cw * 1.5)
    sheet = Image.new("RGB", (cols * cw, rows * cell_h), "white")
    for i, (before, after, tag) in enumerate(pairs):
        cell = Image.new("RGB", (cw, cell_h), "white")
        for j, data in enumerate((before, after)):
            if data:
                im = Image.open(io.BytesIO(data)).convert("RGB")
                im.thumbnail((cw, cell_h // 2))
                cell.paste(im, (0, j * cell_h // 2))
        d = ImageDraw.Draw(cell)
        d.text((6, 2), f"BEFORE {tag}", fill=(200, 0, 0))
        d.text((6, cell_h // 2 + 2), "AFTER", fill=(0, 140, 0))
        sheet.paste(cell, ((i % cols) * cw, (i // cols) * cell_h))
    sheet.save(out, quality=86)

def collect_db_urls():
    """从生产库收集 factories.images / cert_images 里的 http 图（alicdn 优先，其余单列统计）"""
    import pymysql, re
    from urllib.parse import urlparse
    env = {}
    for line in open(ROOT / ".env"):
        m = re.match(r"([A-Z0-9_]+)=(.*)", line.strip())
        if m:
            env[m.group(1)] = m.group(2).strip().strip('"').strip("'")
    u = urlparse(env["DATABASE_URL"])
    conn = pymysql.connect(host=u.hostname, port=u.port or 3306, user=u.username,
                           password=u.password, database=u.path.lstrip("/"),
                           connect_timeout=20, read_timeout=120)
    cur = conn.cursor()
    cur.execute("SELECT images, cert_images FROM factories WHERE images IS NOT NULL OR cert_images IS NOT NULL")
    urls = set()
    for images, certs in cur.fetchall():
        for col in (images, certs):
            if not col:
                continue
            try:
                j = json.loads(col) if isinstance(col, str) else col
            except Exception:
                continue
            if isinstance(j, dict):
                for v in j.values():
                    if isinstance(v, list):
                        urls.update(x for x in v if isinstance(x, str) and x.startswith("http"))
            elif isinstance(j, list):
                urls.update(x for x in j if isinstance(x, str) and x.startswith("http"))
    conn.close()
    return sorted(urls)

def rewrite_db(done_urls, work: Path, execute: bool):
    """把 DB 里清洗成功的 http URL 改写为 /api/img/local/{sha1}.{ext}（只换文件已落盘的）"""
    import pymysql, re
    from urllib.parse import urlparse
    env = {}
    for line in open(ROOT / ".env"):
        m = re.match(r"([A-Z0-9_]+)=(.*)", line.strip())
        if m:
            env[m.group(1)] = m.group(2).strip().strip('"').strip("'")
    u = urlparse(env["DATABASE_URL"])
    conn = pymysql.connect(host=u.hostname, port=u.port or 3306, user=u.username,
                           password=u.password, database=u.path.lstrip("/"),
                           connect_timeout=20, autocommit=False)
    cur = conn.cursor()
    changed = 0
    cur.execute("SELECT member_id, images, cert_images FROM factories WHERE images IS NOT NULL OR cert_images IS NOT NULL")
    rows = cur.fetchall()
    for mid, images, certs in rows:
        upd = {}
        for colname, col in (("images", images), ("cert_images", certs)):
            if not col:
                continue
            text = col if isinstance(col, str) else json.dumps(col, ensure_ascii=False)
            new = text
            for url in done_urls:
                name = f"{sha1(url)}.{ext_of(url)}"
                if url in new and (work / name).exists():
                    new = new.replace(url, f"/api/img/local/{name}")
            if new != text:
                upd[colname] = new
        if upd and execute:
            sets = ", ".join(f"{k}=%s" for k in upd)
            cur.execute(f"UPDATE factories SET {sets} WHERE member_id=%s", (*upd.values(), mid))
            changed += 1
        elif upd:
            changed += 1
    if execute:
        conn.commit()
    conn.close()
    return changed

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", action="store_true", help="从生产库收集 URL 并（--execute 时）回写")
    ap.add_argument("--urls", type=str, help="URL 清单文件（每行一个），单机测试用")
    ap.add_argument("--execute", action="store_true", help="正式执行（缺省干跑只统计）")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--concur", type=int, default=2)
    ap.add_argument("--out", type=str, default=str(ROOT / "uploads" / "img"),
                    help="图片工作目录（正式跑=app/uploads/img）")
    ap.add_argument("--qa-every", type=int, default=48, help="每 N 张成功出一张 QA 拼图")
    args = ap.parse_args()

    work = Path(args.out)
    work.mkdir(parents=True, exist_ok=True)
    qadir = work / "_wmclean" / "qa"
    manual_dir = work / "_wmclean" / "manual"
    qadir.mkdir(parents=True, exist_ok=True)
    manual_dir.mkdir(parents=True, exist_ok=True)

    if args.db:
        urls = collect_db_urls()
    elif args.urls:
        urls = [x.strip() for x in open(args.urls) if x.strip()]
    else:
        print("必须指定 --db 或 --urls"); sys.exit(2)
    if args.limit:
        urls = urls[:args.limit]
    print(f"[wm_clean] 待处理 URL {len(urls)} 个；工作目录 {work}", flush=True)

    log = log_open(work / "_wmclean")
    todo = [u for u in urls if log_get(log, u) not in ("ok", "nowm", "download_fail")]
    print(f"[wm_clean] 台账跳过 {len(urls)-len(todo)}，本轮 {len(todo)}", flush=True)
    if not args.execute:
        from collections import Counter
        c = Counter(log_get(log, u) or "pending" for u in urls)
        print("[dry-run] 台账状态分布:", dict(c), flush=True)
        return

    import multiprocessing as mp
    stats = {"ok": 0, "nowm": 0, "manual": 0, "fail": 0}
    qa_pairs, sheet_no, t0 = [], 0, time.time()
    done_ok = []
    tasks = [(u, str(work), None) for u in todo]
    with mp.Pool(args.concur, initializer=worker_init) as pool:
        for i, (url, status, score, cleaned, raw, note) in enumerate(pool.imap_unordered(worker, tasks, chunksize=1)):
            name = f"{sha1(url)}.{ext_of(url)}"
            if status == "ok" and cleaned:
                orig = work / f"{sha1(url)}.orig.{ext_of(url)}"
                if not orig.exists() and raw:
                    orig.write_bytes(raw)           # 原图备份（不对外服务）
                (work / name).write_bytes(cleaned)  # 清洗图继承正式文件名
                stale = work / f"{sha1(url)}.c.jpg"
                if stale.exists():
                    stale.unlink()                  # 旧压缩图作废，等 shrink 批重生成
                done_ok.append(url)
                stats["ok"] += 1
                if raw:
                    qa_pairs.append((raw, cleaned, f"{score:.2f}"))
            elif status == "manual" and raw:
                (manual_dir / name).write_bytes(raw)
                stats["manual"] += 1
            elif status == "nowm":
                stats["nowm"] += 1
            else:
                stats["fail"] += 1
            log_put(log, url, sha1(url), status, score, note[:400])
            if len(qa_pairs) >= args.qa_every:
                sheet_no += 1
                qa_sheet(qa_pairs, qadir / f"sheet_{sheet_no:03d}.jpg")
                qa_pairs = []
            if (i + 1) % 20 == 0:
                el = time.time() - t0
                eta = el / (i + 1) * (len(tasks) - i - 1) / 60
                print(f"[{i+1}/{len(tasks)}] ok={stats['ok']} nowm={stats['nowm']} manual={stats['manual']} fail={stats['fail']} ETA {eta:.0f}min", flush=True)
    if qa_pairs:
        sheet_no += 1
        qa_sheet(qa_pairs, qadir / f"sheet_{sheet_no:03d}.jpg")
    print(f"[done] {stats} 耗时 {(time.time()-t0)/60:.1f}min", flush=True)

    if args.db and done_ok:
        n = rewrite_db(done_ok, work, args.execute)
        print(f"[db] 回写 factories 行数 {n}（只换已落盘的 URL）", flush=True)

if __name__ == "__main__":
    main()
