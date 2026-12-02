#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# V123 推荐语漂移审计归档（2026-12-02）：量化 review 快照与当前字段的矛盾面。
# 用法：python3 audit-review-drift.py  → 依赖 pymysql 与 SSH 隧道 127.0.0.1:13306
# 审计结论（当日）：7,761 家有推荐语，3,882 家（50.0%）任一维度与字段不符；
#   评分维度 99.2% 漂移（均值 +16 分）；自称"精悍小厂"但 emp≥100 或 area≥1500 的 1,128 家；
#   文案含"0㎡"5001 家；回头率≥90% 夸张断言 407 家。
# 修复：api/lib/review.ts 输出层实时组装，快照不再展示。本脚本保留作漂移复发监控。
import re, sys, pymysql

def main():
    db = pymysql.connect(host="127.0.0.1", port=13306, user="sourcbuy",
                         password=sys.argv[1], database="sourcbuy", charset="utf8mb4")
    cur = db.cursor()
    cur.execute("""SELECT id, years, score, employee_count, area_sqm, reply_rate, repurchase_rate, review
                   FROM factories WHERE dup_of IS NULL AND is_trader=0 AND review IS NOT NULL AND review != ''""")
    rows = cur.fetchall()
    mismatch = {"area": 0, "emp": 0, "rep": 0, "years": 0, "score": 0}
    checked = {k: 0 for k in mismatch}
    def fnum(x):
        try: return float(x)
        except: return None
    for (fid, years, score, emp, area, reply, rep, rv) in rows:
        m = re.search(r"(?<!\d)(\d+)㎡", rv)
        if m and area is not None:
            checked["area"] += 1
            if abs(int(m.group(1)) - fnum(area)) / max(fnum(area), 1) > 0.05: mismatch["area"] += 1
        m = re.search(r"(\d+) 人", rv)
        if m and emp is not None:
            checked["emp"] += 1
            if int(m.group(1)) != round(fnum(emp)): mismatch["emp"] += 1
        m = re.search(r"回头率\s*(\d+)%", rv)
        if m and rep is not None:
            checked["rep"] += 1
            if int(m.group(1)) != round(fnum(rep)): mismatch["rep"] += 1
        m = re.search(r"(?<![\d.])(\d+)\s*年", rv)
        if m and years is not None:
            checked["years"] += 1
            if abs(int(m.group(1)) - fnum(years)) > 0.6: mismatch["years"] += 1
        m = re.search(r"评分\s*([\d.]+)", rv)
        if m and score is not None:
            checked["score"] += 1
            if abs(float(m.group(1)) - fnum(score)) > 0.15: mismatch["score"] += 1
    print("维度 检查数/漂移数")
    for k in checked:
        print(f"  {k}: {checked[k]}/{mismatch[k]}")

if __name__ == "__main__":
    main()
