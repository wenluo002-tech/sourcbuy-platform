#!/bin/bash
# 全量水印清洗断点续跑：重复执行本脚本即可，台账自动跳过已完成项
cd /mnt/agents/output/app || exit 1
export TORCH_HOME=/mnt/agents/output/app/.torch_cache
export OMP_NUM_THREADS=1
if ps aux | grep -F "wm_clean.py --urls" | grep -v grep > /dev/null; then
  echo "[wm_full] 已在运行，无需重复启动"; tail -2 uploads/img_full/_wmclean/full_run.log; exit 0
fi
echo "[wm_full] 未在运行，启动/续跑 $(date '+%F %T')" >> uploads/img_full/_wmclean/full_run.log
setsid nohup python3 db/wm_clean.py --urls db/wm_assets/alicdn_urls_20261202.txt \
  --execute --concur 4 --out uploads/img_full \
  >> uploads/img_full/_wmclean/full_run.log 2>&1 < /dev/null &
echo "[wm_full] 已启动"
