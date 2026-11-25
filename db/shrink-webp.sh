#!/bin/bash
# 把 jimp 压不了的剩余原图（假 jpg 真 webp、特殊 jpeg）用 ffmpeg 转成 .c.jpg
# 判定按"无 .c.jpg"而非扩展名——alicdn 的 av-auth-doc.jpg 大量是 webp 内容
cd /mnt/agents/output/app/uploads/img || exit 1
n=0; ok=0; fail=0
for f in *.jpg *.png; do
  case "$f" in *.c.jpg) continue;; esac
  [ -e "$f" ] || continue
  base="${f%.*}"
  out="${base}.c.jpg"
  [ -s "$out" ] && continue
  if ffmpeg -y -loglevel error -i "$f" -vf "scale='min(1280,iw)':-2" -frames:v 1 -update 1 -q:v 4 "${out}.part.jpg" 2>/dev/null; then
    mv "${out}.part.jpg" "$out"; ok=$((ok+1))
  else
    rm -f "${out}.part.jpg"; fail=$((fail+1))
  fi
  n=$((n+1))
  if [ $((n % 100)) -eq 0 ]; then echo "进度 $n 成功 $ok 失败 $fail"; fi
done
echo "完成：处理 $n 成功 $ok 失败 $fail"
