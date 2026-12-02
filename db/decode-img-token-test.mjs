import crypto from "node:crypto";
import fs from "node:fs";

// 读 .env 取 IMG_PROXY_KEY
const envRaw = fs.readFileSync("/opt/sourcbuy/.env", "utf8");
const m = envRaw.match(/^IMG_PROXY_KEY=(.+)$/m);
const imgKey = m ? m[1].trim() : null;
console.log("IMG_PROXY_KEY 前8位:", imgKey ? imgKey.slice(0,8) : null, "长度:", imgKey ? imgKey.length : 0);

const KEY = crypto.createHash("sha256").update(String(imgKey || "sb-img-proxy")).digest();
const token = process.argv[2];
const buf = Buffer.from(token, "base64url");
console.log("token buf 长度:", buf.length, "(需>=29)");
try {
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(buf.length - 16);
  const ct = buf.subarray(12, buf.length - 16);
  const decipher = crypto.createDecipheriv("aes-256-gcm", KEY, iv);
  decipher.setAuthTag(tag);
  const url = Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
  console.log("DECODE OK ->", url);
} catch (e) {
  console.log("DECODE FAIL:", e.message);
}
// 往返验证：加密一个已知URL再解开
const testUrl = "http://cbu01.alicdn.com/img/ibank/2020/787/378/22898873787.jpg";
const iv2 = crypto.createHmac("sha256", KEY).update(testUrl).digest().subarray(0, 12);
const c2 = crypto.createCipheriv("aes-256-gcm", KEY, iv2);
const ct2 = Buffer.concat([c2.update(testUrl, "utf8"), c2.final()]);
const tok2 = Buffer.concat([iv2, ct2, c2.getAuthTag()]).toString("base64url");
const buf2 = Buffer.from(tok2, "base64url");
const d2 = crypto.createDecipheriv("aes-256-gcm", KEY, buf2.subarray(0,12));
d2.setAuthTag(buf2.subarray(buf2.length-16));
const out2 = Buffer.concat([d2.update(buf2.subarray(12, buf2.length-16)), d2.final()]).toString("utf8");
console.log("往返验证:", out2 === testUrl ? "OK" : "MISMATCH", "->", out2);
