// 全量压缩图片缓存：uploads/img 原图 → .c.jpg（最长边1280 q82）
// 目的：①瘦身发布包候选（线上冷启动不再依赖 alicdn 回源）②本地出图带宽下降
// 串行+单张 try/catch：jimp 大图解码是内存尖峰，绝不可并发（OOM 前科见 boot.ts 压缩闸注释）
import fs from "node:fs";
import path from "node:path";
import Jimp from "jimp";

const ROOT = path.resolve(process.cwd(), "uploads/img");
const files = fs.readdirSync(ROOT).filter((f) => !f.endsWith(".c.jpg") && !f.endsWith(".part"));
let done = 0, skip = 0, fail = 0;
const t0 = Date.now();
for (const f of files) {
  const abs = path.join(ROOT, f);
  const cAbs = abs.replace(/\.[a-z0-9]+$/i, "") + ".c.jpg";
  try {
    if (fs.existsSync(cAbs) && fs.statSync(cAbs).size > 100) { skip++; continue; }
    const raw = fs.readFileSync(abs);
    if (raw.length < 100) { fail++; continue; }
    const img = await Jimp.read(raw);
    if (img.bitmap.width > 1280) img.resize(1280, Jimp.AUTO);
    const out = await img.quality(82).getBufferAsync("image/jpeg");
    if (out.length > 0) {
      const part = cAbs + ".part";
      fs.writeFileSync(part, out);
      fs.renameSync(part, cAbs);
      done++;
    } else fail++;
  } catch { fail++; }
  if ((done + skip + fail) % 200 === 0) {
    console.log(`进度 ${done + skip + fail}/${files.length} 压缩${done} 跳过${skip} 失败${fail} ${(Date.now() - t0) / 1000 | 0}s`);
  }
}
console.log(`完成：压缩${done} 跳过${skip} 失败${fail}，总耗时 ${(Date.now() - t0) / 1000 | 0}s`);
