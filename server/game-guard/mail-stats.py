#!/usr/bin/env python3
"""Read only minute totals from the game guard's retained Docker logs."""
import argparse
import datetime as dt
import json
import subprocess

TAIPEI = dt.timezone(dt.timedelta(hours=8))
FIELDS = ("invalid_domain", "rate_limited", "turnstile_failed", "dns_error")


def totals(lines, start, end):
    counts = dict.fromkeys(FIELDS, 0)
    for line in lines:
        try:
            row = json.loads(line)
            if not isinstance(row, dict) or row.get("event") != "ro_mail_blocks":
                continue
            when = dt.datetime.fromisoformat(row["minute"].replace("Z", "+00:00"))
            if not start <= when < end:
                continue
            if all(type(row.get(k)) is int and row[k] >= 0 for k in FIELDS):
                for key in FIELDS:
                    counts[key] += row[key]
        except (ValueError, KeyError, AttributeError, TypeError):
            continue
    return counts


def main():
    parser = argparse.ArgumentParser(description="RO Survivors 驗證信攔截統計（台灣時間）")
    window = parser.add_mutually_exclusive_group()
    window.add_argument("--today", action="store_true", help="從今天 00:00 起")
    window.add_argument("--hours", type=int, default=24, help="最近幾小時，預設 24")
    args = parser.parse_args()
    if not 1 <= args.hours <= 720:
        parser.error("查詢時數須介於 1 和 720 之間")
    end = dt.datetime.now(TAIPEI).replace(second=0, microsecond=0)
    start = end.replace(hour=0, minute=0) if args.today else end - dt.timedelta(hours=args.hours)
    # Each bucket is emitted just after it ends. Filter by bucket time as well.
    cmd = ["docker", "logs", "--since", str(int(start.timestamp())), "ro-game-guard"]
    with subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as process:
        counts = totals(process.stdout, start, end)
    if process.returncode:
        raise SystemExit("無法讀取 ro-game-guard 日誌，請檢查容器狀態和讀取權限。")
    print(f"台灣時間 {start:%Y-%m-%d %H:%M} 至 {end:%Y-%m-%d %H:%M} 前，僅統計已保留的完整分鐘")
    for label, key in zip(("無效網域", "寄信限流", "Turnstile 驗證失敗", "DNS 查詢異常"), FIELDS):
        print(f"{label}  {counts[key]} 次")
    print(f"合計  {sum(counts.values())} 次")


if __name__ == "__main__":
    main()
