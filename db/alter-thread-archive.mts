process.loadEnvFile();
import { getDb } from "../api/queries/connection";
import { sql } from "drizzle-orm";
const db = await getDb();
const [c]: any = await db.execute(sql`SHOW COLUMNS FROM chat_threads LIKE 'archived_at'`);
if (!c.length) {
  await db.execute(sql`ALTER TABLE chat_threads ADD COLUMN archived_at TIMESTAMP NULL DEFAULT NULL COMMENT '软删归档（用户视角永久删除，后台留痕）'`);
  console.log("ADDED archived_at");
} else console.log("EXISTS");
process.exit(0);
