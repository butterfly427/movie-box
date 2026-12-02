"""
从 raw TMDB 电影详情提取「片中角色名」，写回 data_lake/processed/movies.jsonl。

为什么单独做这一步：
  ES 电影文档里只有演员名（cast = 周星驰/元秋…），没有角色名（Sing / Landlady）。
  要让模型扮演「片中人物」，必须先有真实的 角色名 ↔ 演员名 配对。
  TMDB credits.cast[].character 是唯一现成的真实来源（raw 里 1397 部，
  在库 491 部中 413 部有角色名），所以一次性提取进 processed，
  随 build --recreate 进 ES。不新增采集、不联网、不改爬虫。

过滤规则（宁缺毋滥，避免模型扮演一团乱码）：
  - 空 / 纯 self / archive footage / uncredited / (voice) 等元信息
  - 去掉 (voice) / (archive footage) 后缀，保留角色主名
  - 至少 2 个字符，剔除纯数字和分隔符
  - 每部片最多 24 个角色（按 TMDB order，主演在前，够用且控制上下文）

用法：
  python scripts/extract_cast_roles.py            # 写回 processed/movies.jsonl
  python scripts/extract_cast_roles.py --dry-run  # 只统计不写
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = ROOT / "data_lake" / "raw" / "tmdb" / "movie"
PROCESSED = ROOT / "data_lake" / "processed" / "movies.jsonl"
# 每部片保留的真实角色数：从 6 提到 24，让「角色墙」和详情页有足够多的
# 片中人物可选。仍按 TMDB order 排序（主演在前），不额外联网、不编造角色。
MAX_ROLES = 24

# 这些不是「片中角色」，是不出演或以本人身份出现，模型扮演没有意义
_SKIP = re.compile(
    r"^(self|himself|herself|themselves|myself|voice|narrator|archivist|"
    r"uncredited|extra|spectator|audience|guest|host|interviewee)$",
    re.I,
)
_SUFFIX = re.compile(r"\s*[\(（](?:voice|archive footage|uncredited|deleted scene)[\)）]\s*", re.I)


def _clean_character(raw: str) -> str:
    """清洗角色名，返回空串表示应当丢弃。"""
    if not raw:
        return ""
    name = _SUFFIX.sub("", str(raw)).strip()
    if not name or _SKIP.match(name):
        return ""
    # 去掉尾巴上的斜杠别名（如 "Boogle / Firewolf" 保留第一段即可）
    name = re.split(r"\s*[/／]\s*", name)[0].strip(" ,.;:·-")
    if len(name) < 2 or name.isdigit():
        return ""
    # 明显是乱码：不含字母/中文
    if not re.search(r"[A-Za-z\u4e00-\u9fff]", name):
        return ""
    return name[:60]


def extract_roles(tmdb_id: str | int | None) -> list[dict]:
    """读单片 raw TMDB，返回 [{name(演员), character(角色), order, profile_path}]。

    profile_path 是 TMDB 官方演员头像（image.tmdb.org 上的相对路径），
    前端角色卡直接展示真实演员照片 —— 比纯文字 pills 更像「人在陪你聊」。
    """
    if not tmdb_id:
        return []
    path = RAW_DIR / f"{tmdb_id}.json"
    if not path.exists():
        return []
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    data = raw.get("_response") or raw
    cast = (data.get("credits") or {}).get("cast") or []
    out: list[dict] = []
    seen: set[str] = set()
    for c in cast:
        character = _clean_character(c.get("character"))
        actor = re.sub(r"\s+", " ", str(c.get("name") or "")).strip()
        if not character or not actor:
            continue
        # 同一角色只留第一个演员（TMDB order 即戏份顺序）
        key = character.lower()
        if key in seen:
            continue
        seen.add(key)
        raw_order = c.get("order")
        profile = str(c.get("profile_path") or "").strip()
        out.append({
            "name": actor,
            "character": character,
            # order=0 是主演，不能用 `or 99`（0 是假值会变 99）
            "order": int(raw_order) if isinstance(raw_order, int) else 99,
            # 只有 TMDB 相对路径才收，避免脏数据混进 ES
            "profile_path": profile if profile.startswith("/") and profile.endswith((".jpg", ".png", ".webp")) else "",
        })
        if len(out) >= MAX_ROLES:
            break
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="只统计，不写文件")
    args = ap.parse_args()

    rows = [json.loads(line) for line in PROCESSED.read_text(encoding="utf-8").splitlines() if line.strip()]
    updated = 0
    total_roles = 0
    zh_roles = 0
    for row in rows:
        roles = extract_roles(row.get("tmdb_id"))
        if roles:
            updated += 1
            total_roles += len(roles)
            zh_roles += sum(any("\u4e00" <= ch <= "\u9fff" for ch in r["character"]) for r in roles)
        row["cast_roles"] = roles

    print(f"processed movies: {len(rows)}")
    print(f"with cast_roles : {updated}")
    print(f"total roles     : {total_roles} (zh character names: {zh_roles})")

    if args.dry_run:
        print("dry-run: 未写文件")
        return

    tmp = PROCESSED.with_suffix(".jsonl.tmp")
    tmp.write_text(
        "\n".join(json.dumps(row, ensure_ascii=False) for row in rows) + "\n",
        encoding="utf-8",
    )
    tmp.replace(PROCESSED)
    print(f"written: {PROCESSED}")


if __name__ == "__main__":
    main()
