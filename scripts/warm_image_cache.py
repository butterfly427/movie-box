"""预热角色墙图片到后端磁盘缓存（部署运维脚本，不参与应用运行）。

背景：
  容器出网不稳，图片代理取不到图时会返回手绘占位 SVG。角色墙一次展示
  60 部片 + 360 个真实演员头像，占位图太多就没有「真人在陪你聊」的感觉。
  宿主机代理可用，这里批量下载后按后端缓存命名规则落盘，再 docker cp
  进后端容器 —— 之后无论网络通不通，这批图都能直接命中本地缓存。

命名规则必须和 backend/api/v1/img.py 的 _cache_path 一致：
  sha1(原始图片URL)[:24] + 原扩展名

用法：
  .venv/Scripts/python.exe scripts/warm_image_cache.py             # 下载并推进容器
  .venv/Scripts/python.exe scripts/warm_image_cache.py --dry-run   # 只统计 URL
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data_lake" / "cache" / "warm_tmp"
CONTAINER = "yjzs-backend:/app/data_lake/cache/posters"
ES = "http://127.0.0.1:9200"
PROXY = os.environ.get("IMAGE_FETCH_PROXY", "127.0.0.1:12001")
UA = "Mozilla/5.0 (compatible; MovieBoxCacheWarmer/1.0)"


def cache_name(url: str) -> str:
    digest = hashlib.sha1(url.encode("utf-8")).hexdigest()[:24]
    ext = Path(urlsplit(url).path).suffix.lower()
    return f"{digest}{ext if ext in ('.jpg', '.jpeg', '.png', '.webp', '.gif') else '.jpg'}"


def fetch_urls() -> list[str]:
    """从 ES 取角色墙那批影片的海报和真实演员头像，去重后返回。"""
    import httpx

    with httpx.Client(timeout=30) as client:
        resp = client.get(f"{ES}/movies/_search", params={"size": 120})
        resp.raise_for_status()
        hits = resp.json()["hits"]["hits"]

    urls: set[str] = set()
    for hit in hits:
        s = hit.get("_source") or {}
        poster = s.get("poster_url")
        if isinstance(poster, str) and poster.startswith("https://image.tmdb.org/"):
            urls.add(poster)
        for role in s.get("cast_roles") or []:
            profile = role.get("profile_path")
            if profile:
                urls.add(f"https://image.tmdb.org/t/p/w342{profile}")
    return sorted(urls)


def download(url: str) -> tuple[str, bool, str]:
    path = OUT / cache_name(url)
    if path.exists() and path.stat().st_size > 1000:
        return url, True, "cached"
    opener = urllib.request.build_opener(
        urllib.request.ProxyHandler({"https": f"http://{PROXY}", "http": f"http://{PROXY}"}),
    )
    opener.addheaders = [("User-Agent", UA)]
    try:
        with opener.open(url, timeout=20) as resp:
            data = resp.read()
        if len(data) < 1000:
            return url, False, f"too small ({len(data)}B)"
        path.write_bytes(data)
        return url, True, f"{len(data) // 1024}KB"
    except Exception as exc:  # noqa: BLE001 —— 运维脚本，单张失败不中断
        return url, False, type(exc).__name__


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="只统计 URL，不下载")
    args = ap.parse_args()

    urls = fetch_urls()
    print(f"unique images: {len(urls)}")
    if args.dry_run:
        print("\n".join(urls[:5]))
        return

    OUT.mkdir(parents=True, exist_ok=True)
    ok = 0
    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = [pool.submit(download, u) for u in urls]
        for i, future in enumerate(as_completed(futures), 1):
            _, good, why = future.result()
            ok += int(good)
            if i % 50 == 0:
                print(f"  {i}/{len(urls)} downloaded={ok}")
    print(f"downloaded: {ok}/{len(urls)}")

    if ok:
        cp = subprocess.run(
            ["docker", "cp", f"{OUT}/.", CONTAINER],
            capture_output=True, text=True,
        )
        print("docker cp:", "ok" if cp.returncode == 0 else cp.stderr.strip()[:200])


if __name__ == "__main__":
    main()
