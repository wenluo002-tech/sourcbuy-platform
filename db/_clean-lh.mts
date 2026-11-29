process.loadEnvFile();
import { getDb } from "../api/queries/connection";
import { sql as dsql } from "drizzle-orm";
const db = getDb();
await db.execute(dsql`DELETE FROM verification_reports WHERE report_no = 'SB-VR-TEST-LH01'`);
console.log("cleaned");
process.exit(0);
