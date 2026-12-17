# 1688 水印批量清洗 — 首尔服务器部署与运行手册

适用管线：`db/wm_clean.py`（检测 → 掩码 → LaMa 修复 → 复检 → 台账）。
目标数据：`uploads/img/` 下 29,705 张验厂图（av-auth-doc，alicdn 直链已本地化）。
本文档为首尔服务器一次性部署手册 + 日常运行口径。**不需要 tesseract**（OCR 闸已废弃，实测斜体半透明水印识别率为零）。

## 1. 环境依赖

```bash
# Python 3.10+，torch 用 CPU 版即可（LaMa CPU 实测 ~6 秒/张 @1024 窗口）
# 必须锁定 torch<2.16：2.16 起 torch.jit.load 被移除，模型加载直接崩
# （2.15 仅有 FutureWarning 可用；沙箱 12-16 实测踩坑，工人初始化崩溃主进程挂死）
pip install --index-url https://download.pytorch.org/whl/cpu "torch==2.15.0"
pip install opencv-python-headless numpy pillow simple-lama-inpainting
```

## 2. 模型文件 big-lama.pt

GitHub releases 直连在境外服务器也偏慢，统一走 ghfast.top 镜像（约 1MB/s，快 20 倍）：

```bash
mkdir -p ~/.torch_cache/hub/checkpoints
cd ~/.torch_cache/hub/checkpoints
wget -O big-lama.pt \
  "https://ghfast.top/https://github.com/enesmsahin/simple-lama-inpainting/releases/download/v0.1.0/big-lama.pt"
# 校验：197MB，能被 torch.jit.load 读取（JIT archive）
python3 -c "import torch; m=torch.jit.load('big-lama.pt', map_location='cpu'); print('ok')"
```

若模型放别处，设环境变量 `TORCH_HOME` 指向其父目录（simple-lama 从 `$TORCH_HOME/hub/checkpoints/big-lama.pt` 读）。

## 3. 必打补丁：simple_lama_inpainting 的 model.py

库源码默认 `torch.load` 读不了 JIT archive，必须改成 `torch.jit.load` 并显式 map_location：

文件：`<site-packages>/simple_lama_inpainting/models/model.py`，约第 23 行：

```python
# 改前
self.model = torch.jit.load(model_path)          # 某些版本是 torch.load(...)，两种都要改
# 改后
self.model = torch.jit.load(model_path, map_location=device)
```

补丁后自测：

```bash
python3 -c "from simple_lama_inpainting import SimpleLama; SimpleLama(); print('lama ok')"
```

## 4. 检测器参数（已用 120 张真值标定，勿随意改）

| 参数 | 值 | 含义 |
|---|---|---|
| 模板 | `db/wm_assets/tpl2.npy`（26×138） | 从真水印墨带提取的 "1688.com" 灰度模板 |
| 预处理 | 扁平化：gray ÷ GaussianBlur(σ=25) | 抵消深浅底极性不定 |
| 搜索窗 | x 0.25–0.85, y 0.15–0.85 | 中心带（全量统计水印均落此区间） |
| 尺度 | 绝对尺度 0.5–2.0 × 31 档 | 水印为**固定像素尺寸 68–257px**，不随图缩放 |
| 匹配 | TM_CCOEFF_NORMED 取 **\|abs\|** | 深底显亮/浅底显暗，极性不定，必须双极性 |
| HIT_TH | 0.50 | ≥0.50 自动修复（真值精度 47/47 = 100%） |
| MANUAL_TH | 0.33 | 0.33–0.50 进人工队列（基本仍是真水印但框可能偏） |
| RECHECK_TH | 0.40 | 清洗后复检仍 ≥0.40 → 转人工（保守拦截） |
| < 0.33 | — | 基本无水印，记 nowm 跳过 |

掩码口径（两轮教训后的定案）：框**只横向外扩 12%，纵向锁 2px**；blackhat+tophat（椭圆核 ≈0.35×框高，阈值 >12）；连通域过滤**只按高度** ch≤1.3×框高（水印 8 字符桥接成大横条，宽度不能作条件）；膨胀 ≈0.02×框宽。

## 5. 已知盲区（接受，已报罗总）

1. 营业执照类超淡水印 + 登记机关斜纹干扰（分数可 <0.33，漏检）→ 走"证照类下线/脱敏"拍板项兜底。
2. 机器/铭牌上**物理印刷**的 "1688" 字样：覆盖式水印可检，纯印刷体可能漏。
3. 两类均占个位数百分比，不影响一期目标（摘掉跳单风险最大的半透明 1688.com 水印）。

## 6. 运行

```bash
cd ~/app   # 代码目录
# 全量（建议 nohup / tmux，29,705 张预估 6–8 小时 + 下载/IO）
nohup python3 db/wm_clean.py \
  --img-dir uploads/img \
  --work-dir uploads/img/_wmclean \
  --jobs 4 \
  > wm_clean_full.log 2>&1 &
```

产出：
- 清洗后图片**原地覆盖**正式文件；原图自动备份为 `{sha1}.orig.{ext}`（**不对外服务**，回滚用）。
- 压缩副本 `{sha1}.c.jpg` 会被删除，由图床下次请求时自动重生成（旧压缩版带水印必须废掉）。
- 台账 `_wmclean/wm_clean.sqlite3`：每张的分数、状态（ok / manual / nowm / fail）、坐标。
- 人工队列 `_wmclean/manual/` 与 QA 拼图 `_wmclean/qa/`。

**上线前闸**：从 ok 集合随机抽 5% 拼 QA 图目检，有灼伤/涂抹/伤字不过闸——不过闸不上线。

## 7. 120 张端到端基线（2026-12-14，沙箱实测）

ok 43（36%）/ manual 33（27%，含复检仍命中 8 张保守拦截）/ nowm 44（37%）/ fail 0。
按此外推全量：约 50% 自动修复、25% 人工队列、25% 跳过。

## 8. 排雷记录（已修，勿回退）

1. **LaMa 返回尺寸向上对齐 8 的倍数**（如 125×303→128×304）——贴回前必须一律 resize 回原窗口尺寸，否则 broadcast 报错。
2. 掩码**四向外扩会吃掉水印上方招牌/证照大字**（Finicare 招牌被重绘成乱码）→ 只横向外扩、纵向锁 2px。
3. 连通域过滤**加宽度条件会把桥接成整条的水印误判删除** → 只按高度过滤。
4. 重跑前必须从 `.orig` 备份恢复正式文件再清台账，否则检测跑在已清洗图上分数全失真。
