#!/bin/bash
# 罗总手机入口（反代→3000）看门狗：V117.2 起 3000 改跑生产构建（vite dev 冷编译慢=罗总「非常慢进不去」的根因）。
# 与 guard.sh（3200）同逻辑：探 /api/healthz，连续 3 次失败才重启，真死 ~90s 拉起。
cd "$(dirname "$0")"
FAILS=0
while true; do
  if curl -s -o /dev/null --max-time 15 http://localhost:3000/api/healthz; then
    FAILS=0
  else
    FAILS=$((FAILS+1))
    echo "[$(date '+%F %T')] 3000 探测失败 ${FAILS}/3" >> guard3000.log
  fi
  if [ "$FAILS" -ge 3 ]; then
    echo "[$(date '+%F %T')] 3000 连续3次失败，重启服务" >> guard3000.log
    OLDPID=$(ps aux | grep "PORT=3000" | grep "[n]ode dist/[b]oot" | awk '{print $2}')
    [ -z "$OLDPID" ] && OLDPID=$(ps aux | grep "[n]ode dist/[b]oot.js" | awk '{print $2}' | while read p; do grep -q "PORT=3000" /proc/$p/environ 2>/dev/null && echo $p; done)
    [ -n "$OLDPID" ] && kill $OLDPID 2>/dev/null && sleep 1
    NODE_ENV=production PORT=3000 nohup node dist/boot.js >> server3000.log 2>&1 &
    sleep 8
    if curl -s -o /dev/null --max-time 15 http://localhost:3000/api/healthz; then
      echo "[$(date '+%F %T')] 3000 重启成功" >> guard3000.log
      FAILS=0
    fi
  fi
  sleep 15
done
