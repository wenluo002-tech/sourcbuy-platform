#!/bin/bash
# 批次循环：反复调用驱动直到 ALL_DONE；沙箱回收后重跑本脚本即续
cd /mnt/agents/output/app || exit 1
export PYTHONPATH=/mnt/agents/output/app/.pylibs_min   # 只需 simple_lama(116KB)，torch/cv2/numpy 用沙箱自带
export TORCH_HOME=/mnt/agents/output/app/.torch_cache
LOG=uploads/img_full/_wmclean/batch_loop.log
if ps aux | grep -F "wm_batch_loop.sh" | grep -v grep | grep -v $$ > /dev/null; then
  echo "[loop] 已在运行"; exit 0
fi
echo "[loop] 启动 $(date '+%F %T')" >> "$LOG"
while true; do
  OUT=$(python3 db/wm_batch_driver.py 2000 2>&1)
  echo "$OUT" >> "$LOG"
  echo "$OUT" | grep -q "ALL_DONE" && { echo "[loop] 全部完成 $(date '+%F %T')" >> "$LOG"; break; }
  sleep 5
done
