"""Measure resident memory of running ftorium instances and their children on Linux."""
from collections import defaultdict
from pathlib import Path
from statistics import median
import argparse
import time


def snapshot(root):
    parents = defaultdict(list)
    names = {}
    for proc in Path("/proc").glob("[0-9]*"):
        try:
            status = dict(line.split(":", 1) for line in (proc / "status").read_text(
                errors="replace").splitlines() if ":" in line)
        except (FileNotFoundError, ProcessLookupError, PermissionError):
            continue
        pid = int(proc.name)
        names[pid] = status["Name"].strip()
        parents[int(status["PPid"])].append(pid)

    pending = [root] if root else [pid for pid, name in names.items() if name == "ftorium"]
    rows = {}
    while pending:
        pid = pending.pop()
        if pid in rows or pid not in names:
            continue
        pending.extend(parents[pid])
        try:
            lines = Path(f"/proc/{pid}/smaps_rollup").read_text().splitlines()
        except (FileNotFoundError, ProcessLookupError):
            continue
        except PermissionError:
            raise SystemExit(f"Нет доступа к памяти {names[pid]} (PID {pid}). Замер неполный.")
        fields = {line.split(":")[0]: int(line.split()[1]) for line in lines
                  if line.startswith(("Pss:", "Rss:"))}
        if "Pss" in fields:
            rows[pid] = (names[pid], fields["Pss"] / 1024, fields["Rss"] / 1024)
    if not rows or (root and root not in rows):
        raise SystemExit("Процесс не найден. Запустите ftorium и повторите замер.")
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pid", type=int, help="Измерить только дерево указанного процесса")
    parser.add_argument("--samples", type=int, default=11, help="Число замеров с интервалом 1 с")
    args = parser.parse_args()
    if args.samples < 1:
        parser.error("--samples должно быть положительным")
    totals = []
    for index in range(args.samples):
        if index:
            time.sleep(1)
        rows = snapshot(args.pid)
        totals.append(sum(pss for _, pss, _ in rows.values()))
        print(f"{index+1:2}/{args.samples}   PSS {totals[-1]:7.1f} МиБ   процессов {len(rows)}", flush=True)

    print("\nПоследний замер, МиБ")
    print(f"{'PID':>7}  {'Процесс':20} {'PSS':>8} {'RSS':>8}")
    for pid, (name, pss, rss) in sorted(rows.items(), key=lambda row: -row[1][1]):
        print(f"{pid:7}  {name:20} {pss:8.1f} {rss:8.1f}")
    print(f"Суммарная PSS, МиБ — медиана {median(totals):.1f}, "
          f"минимум {min(totals):.1f}, максимум {max(totals):.1f}")


if __name__ == "__main__":
    main()
