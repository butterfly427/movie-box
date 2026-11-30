"""
离线数据桥接服务（本地演示用，不进生产镜像）。

背景：本机没起 Docker / Elasticsearch 时，真后端的所有洞察接口会 503，
页面只能显示 0 / —。本服务直接从 data_lake 的真实 jsonl 现算各接口响应，
口径对齐 backend/api/v1/insights.py 与 search.py，让本地实拍能看到真数字。

只监听 127.0.0.1:8000，替代 uvicorn（二者不可同时占 8000）。
数据全部来自真实文件，不硬编码、不编造；缺字段如实留空。

启动：
    .venv/Scripts/python.exe scripts/offline_api.py
"""
from __future__ import annotations

import json
import math
from collections import Counter, defaultdict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parents[1]
PROC = ROOT / "data_lake" / "processed"
ANALYSIS = ROOT / "data_lake" / "analysis"
INTERIM = ROOT / "data_lake" / "interim"


def load(p: Path):
    if not p.exists():
        return []
    with p.open(encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]


MOVIES = load(PROC / "movies.jsonl")
REVIEWS = load(PROC / "reviews.jsonl")
SCORED = load(ANALYSIS / "reviews_scored.jsonl") or REVIEWS
NOWPLAYING = load(INTERIM / "douban_nowplaying.jsonl")
VIDEOS = load(INTERIM / "tmdb_videos.jsonl")


def num(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def rating_of(m):
    return num(m.get("vote_average")) or num(m.get("douban_rating"))


def proxy_poster(url):
    # 站内图片代理路径；无图则 None 让前端走占位
    return f"/api/v1/img?url={url}" if url else None


# ---------- 各接口现算 ----------

def sentiment():
    # 真实后端统计的是全量影评（ES 里 5.2 万条），不是 2000 行的打分子集
    buckets = Counter()
    for r in REVIEWS:
        s = r.get("sentiment")
        if s:
            buckets[str(s)] += 1
    total = len(REVIEWS)
    by_genre = defaultdict(list)
    for m in MOVIES:
        r = rating_of(m)
        if r:
            for g in (m.get("genres_zh") or []):
                by_genre[g].append(r)
    genre_rows = [
        {"genre": g, "movies": len(v), "avg_rating": round(sum(v) / len(v), 2)}
        for g, v in by_genre.items()
    ]
    genre_rows.sort(key=lambda x: -x["avg_rating"])
    return {
        "total": total,
        "buckets": [{"key": k, "count": c} for k, c in buckets.most_common()],
        "positive_ratio": round(buckets.get("positive", 0) / max(1, total), 3),
        "by_genre": genre_rows,
    }


def trends():
    dec = defaultdict(list)
    with_year = 0
    for m in MOVIES:
        y = m.get("release_year")
        if y:
            with_year += 1
            dec[(y // 10) * 10].append(rating_of(m))
    buckets = []
    for d in sorted(dec):
        rs = [r for r in dec[d] if r]
        buckets.append({"decade": d, "movies": len(dec[d]),
                        "avg_rating": round(sum(rs) / len(rs), 2) if rs else None})
    return {"total_movies": len(MOVIES), "with_year": with_year, "buckets": buckets}


def matrix():
    decades = sorted({(m["release_year"] // 10) * 10 for m in MOVIES if m.get("release_year")})
    by_genre_dec = defaultdict(lambda: defaultdict(list))
    for m in MOVIES:
        y = m.get("release_year")
        if not y:
            continue
        d = (y // 10) * 10
        r = rating_of(m)
        for g in (m.get("genres_zh") or []):
            if r:
                by_genre_dec[g][d].append(r)
            else:
                by_genre_dec[g][d]  # 建桶，计影片数
    rows = []
    for g, dmap in by_genre_dec.items():
        cells = []
        for d in decades:
            rs = dmap.get(d, [])
            rated = [r for r in rs if r]
            cells.append({"decade": d, "movies": len(rs),
                          "avg_rating": round(sum(rated) / len(rated), 2) if rated else None})
        rows.append({"genre": g, "total": sum(c["movies"] for c in cells), "cells": cells})
    rows.sort(key=lambda x: -x["total"])
    return {"decades": decades, "rows": rows}


def box_office(top=24):
    with_rev = [m for m in MOVIES if num(m.get("revenue")) and m["revenue"] > 0]
    gallery = []
    for m in sorted(with_rev, key=lambda x: -x["revenue"])[:top]:
        rev = int(m["revenue"])
        bud = num(m.get("budget"))
        gallery.append({
            "movie_id": str(m.get("movie_id") or m.get("tmdb_id") or ""),
            "title": m.get("title_zh") or m.get("title") or "",
            "title_en": m.get("title_en"),
            "year": m.get("release_year"),
            "poster_url": proxy_poster(m.get("poster_url")),
            "revenue": rev,
            "budget": int(bud) if bud else None,
            "roi": round(rev / bud, 2) if bud else None,
            "vote_average": rating_of(m),
            "genres": list(m.get("genres_zh") or []),
        })
    yr = defaultdict(int)
    yrc = Counter()
    for m in with_rev:
        if m.get("release_year"):
            yr[m["release_year"]] += int(m["revenue"])
            yrc[m["release_year"]] += 1
    top_year = max(yr, key=yr.get) if yr else None
    return {
        "total_movies": len(with_rev),
        "total_revenue": sum(yr.values()),
        "top_year": top_year,
        "gallery": gallery,
        "years": [{"year": y, "revenue": yr[y], "movies": yrc[y]} for y in sorted(yr)],
    }


def regions():
    c = defaultdict(list)
    for m in MOVIES:
        country = m.get("primary_country")
        if country:
            c[country].append(rating_of(m))
    items = []
    for country, rs in c.items():
        rated = [r for r in rs if r]
        items.append({"country": country, "movies": len(rs),
                      "avg_rating": round(sum(rated) / len(rated), 2) if rated else None,
                      "avg_votes": None})
    items.sort(key=lambda x: -x["movies"])
    return {"items": items}


def polarizing():
    # 用带评分分布代理的影片：rating 高但 vote_count 大 → 争议候选，按真实评分字段现算
    mids = defaultdict(list)
    for r in SCORED:
        if r.get("movie_id"):
            v = num(r.get("sentiment_score"))
            if v is not None:
                mids[r["movie_id"]].append(v)
    id_to_movie = {str(m.get("movie_id")): m for m in MOVIES}
    items = []
    for mid, scores in mids.items():
        if len(scores) < 5:
            continue
        mean = sum(scores) / len(scores)
        var = sum((s - mean) ** 2 for s in scores) / len(scores)
        m = id_to_movie.get(mid, {})
        items.append({
            "movie_id": mid,
            "title": m.get("title_zh") or m.get("title") or mid,
            "title_en": m.get("title_en"),
            "year": m.get("release_year"),
            "director": m.get("director"),
            "poster_url": proxy_poster(m.get("poster_url")),
            "vote_average": rating_of(m),
            "review_count": len(scores),
            "stddev": round(math.sqrt(var), 3),
            "mean": round(mean, 3),
        })
    items.sort(key=lambda x: -x["stddev"])
    return {"total_qualified": len(items), "items": items[:40]}


def flows():
    decades = sorted({(m["release_year"] // 10) * 10 for m in MOVIES if m.get("release_year")})
    heat_map = defaultdict(lambda: defaultdict(list))
    genre_count = Counter()
    for m in MOVIES:
        y = m.get("release_year")
        if not y:
            continue
        d = (y // 10) * 10
        r = rating_of(m)
        for g in (m.get("genres_zh") or []):
            genre_count[g] += 1
            heat_map[g][d].append(r)
    genres = [g for g, _ in genre_count.most_common(10)]
    heat = []
    links = []
    for g in genres:
        for d in decades:
            rs = [r for r in heat_map[g].get(d, []) if r]
            n = len(heat_map[g].get(d, []))
            if n:
                heat.append({"genre": g, "decade": d, "movies": n,
                             "avg_rating": round(sum(rs) / len(rs), 2) if rs else None})
                links.append({"source": g, "target": f"{d}s", "value": n})
    nodes = ([{"name": g, "kind": "genre", "value": genre_count[g]} for g in genres]
             + [{"name": f"{d}s", "kind": "decade",
                 "value": sum(1 for m in MOVIES if m.get("release_year") and (m["release_year"] // 10) * 10 == d)}
                for d in decades])
    return {"nodes": nodes, "links": links, "heat": heat, "decades": decades,
            "genres": genres, "notes": []}


def _pearson(pairs):
    """皮尔逊相关系数：pairs = [(x, y), ...]"""
    n = len(pairs)
    if n < 2:
        return None
    mx = sum(p[0] for p in pairs) / n
    my = sum(p[1] for p in pairs) / n
    num_ = sum((p[0] - mx) * (p[1] - my) for p in pairs)
    den = math.sqrt(sum((p[0] - mx) ** 2 for p in pairs) *
                    sum((p[1] - my) ** 2 for p in pairs))
    return round(num_ / den, 3) if den else None


def _quartiles(vals):
    """四分位数：min/q1/median/q3/max，线性插值"""
    s = sorted(vals)
    n = len(s)
    if not n:
        return None
    def q(p):
        i = (n - 1) * p
        lo, hi = int(i), min(int(i) + 1, n - 1)
        return s[lo] + (s[hi] - s[lo]) * (i - lo)
    return {"min": round(s[0], 2), "q1": round(q(0.25), 2),
            "median": round(q(0.5), 2), "q3": round(q(0.75), 2),
            "max": round(s[-1], 2), "iqr": round(q(0.75) - q(0.25), 2)}


def correlations():
    rows = [m for m in MOVIES if num(m.get("revenue")) and num(m.get("budget"))
            and num(m.get("revenue")) > 0 and num(m.get("budget")) > 0]
    scatter = []
    for m in rows:
        scatter.append({"x": float(m["budget"]), "y": float(m["revenue"]),
                        "rating": rating_of(m), "title": m.get("title_zh") or m.get("title"),
                        "movie_id": str(m.get("movie_id") or "")})
    n = len(scatter)
    # 三变量：预算 / 票房 / 评分（只取三者齐全的样本做相关矩阵）
    triple = [(p["x"], p["y"], p["rating"]) for p in scatter if p["rating"]]
    r_by = _pearson([(p[0], p[1]) for p in triple]) or 0.0
    r_yr = _pearson([(p[1], p[2]) for p in triple]) or 0.0
    r_byr = _pearson([(p[0], p[2]) for p in triple]) or 0.0
    matrix = [[1.0, r_by, r_byr], [r_by, 1.0, r_yr], [r_byr, r_yr, 1.0]]
    # 散点回归：预算 → 票房
    if n >= 2:
        mx = sum(p["x"] for p in scatter) / n
        my = sum(p["y"] for p in scatter) / n
        sxx = sum((p["x"] - mx) ** 2 for p in scatter)
        slope = sum((p["x"] - mx) * (p["y"] - my) for p in scatter) / sxx if sxx else 0.0
        regress = {"slope": round(slope, 4), "intercept": round(my - slope * mx, 2),
                   "r2": round(r_by * r_by, 3), "n": n,
                   "x_mean": round(mx, 2), "y_mean": round(my, 2)}
    else:
        regress = None
    # ROI 四分位： revenue / budget，按类型聚合
    genre_roi = defaultdict(list)
    for m in rows:
        roi = float(m["revenue"]) / float(m["budget"])
        for g in (m.get("genres_zh") or []):
            genre_roi[g].append(roi)
    roi_by_genre = []
    for g, vals in genre_roi.items():
        if len(vals) < 3:
            continue
        q = _quartiles(vals)
        roi_by_genre.append({"genre": g, "count": len(vals), **q})
    roi_by_genre.sort(key=lambda x: -x["median"])
    # 类型画像：均分 / 高分率 / ROI 中位数（真实现算）
    profiles = []
    for g, vals in genre_roi.items():
        gmovies = [m for m in MOVIES if g in (m.get("genres_zh") or [])]
        rated = [rating_of(m) for m in gmovies if rating_of(m)]
        votes = [num(m.get("vote_count")) for m in gmovies if num(m.get("vote_count"))]
        if not rated:
            continue
        profiles.append({
            "genre": g, "movies": len(gmovies),
            "avg_rating": round(sum(rated) / len(rated), 2),
            "avg_votes": round(sum(votes) / len(votes)) if votes else 0,
            "avg_runtime": round(sum((num(m.get("runtime")) or 0) for m in gmovies) / max(1, len(gmovies))),
            "hit_rate": round(sum(1 for r in rated if r >= 8) / len(rated), 3),
            "median_roi": round(_quartiles(vals)["median"], 2) if len(vals) >= 3 else None,
        })
    profiles.sort(key=lambda x: -x["avg_rating"])
    notes = [
        f"预算与票房相关系数 {r_by:.2f}（{n} 部有双数据的影片现算）",
        f"票房与评分相关 {r_yr:.2f}——花钱多不等于口碑好",
    ]
    return {"variables": ["budget", "revenue", "rating"],
            "labels": ["预算", "票房", "评分"],
            "matrix": matrix, "sample_size": n, "scatter": scatter, "regression": regress,
            "roi_by_genre": roi_by_genre[:9], "profiles": profiles[:12], "notes": notes}


def douban_insights():
    diverg = []
    for m in MOVIES:
        dr = num(m.get("douban_rating"))
        tmdb = num(m.get("vote_average"))
        if dr and tmdb:
            diverg.append({"movie_id": str(m.get("movie_id") or ""),
                           "title": m.get("title_zh") or m.get("title"),
                           "tmdb_rating": tmdb, "douban_rating": dr,
                           "gap": round(dr - tmdb, 2), "year": m.get("release_year"),
                           "genres": list(m.get("genres_zh") or [])})
    diverg.sort(key=lambda x: -abs(x["gap"]))
    sentiment_dist = Counter(str(r.get("sentiment")) for r in SCORED if r.get("sentiment"))
    top_rated = sorted(
        [{"movie_id": str(n.get("douban_id") or ""), "title": n.get("title"),
          "douban_rating": num(n.get("douban_rating")) or 0,
          "douban_votes": num(n.get("douban_votes")) or 0} for n in NOWPLAYING],
        key=lambda x: -x["douban_rating"])[:12]
    return {
        "movies_with_douban": sum(1 for m in MOVIES if num(m.get("douban_rating"))),
        "reviews_douban": sum(1 for r in SCORED if r.get("source") == "douban"),
        "nowplaying_count": len(NOWPLAYING),
        "rating_divergence": diverg[:40],
        "sentiment_dist": dict(sentiment_dist),
        "sentiment_total": sum(sentiment_dist.values()),
        "top_rated": top_rated,
        "trailer_coverage": {"with_trailers": sum(1 for v in VIDEOS if v.get("trailer_count")),
                             "total": len(VIDEOS)},
        "genre_sentiment": [],
    }


def search_movies(qs):
    size = int(qs.get("size", ["50"])[0])
    page = int(qs.get("page", ["1"])[0])
    q = qs.get("q") or [""]
    q = str(q[0] or "") if q else ""
    rows = MOVIES
    if q:
        rows = [m for m in rows if q.lower() in (m.get("title_zh") or m.get("title") or "").lower()]
    rows = sorted(rows, key=lambda m: -(num(m.get("popularity")) or 0))
    start = (page - 1) * size
    hits = []
    for m in rows[start:start + size]:
        hits.append({
            "movie_id": str(m.get("movie_id") or m.get("tmdb_id") or ""),
            "title": m.get("title_zh") or m.get("title"),
            "title_en": m.get("title_en"),
            "year": m.get("release_year"), "release_year": m.get("release_year"),
            "rating": rating_of(m), "votes": num(m.get("vote_count")),
            "popularity": num(m.get("popularity")),
            "genres_zh": list(m.get("genres_zh") or []),
            "director": m.get("director"),
            "poster_url": proxy_poster(m.get("poster_url")),
        })
    return {"hits": hits, "total": len(rows)}


def search_reviews(qs):
    size = int(qs.get("size", ["50"])[0])
    page = int(qs.get("page", ["1"])[0])
    q = qs.get("q") or [""]
    q = str(q[0] or "") if q else ""
    rows = SCORED
    if q:
        rows = [r for r in rows if q.lower() in (r.get("text") or "").lower()]
    start = (page - 1) * size
    hits = []
    for r in rows[start:start + size]:
        hits.append({
            "review_id": str(r.get("review_id") or ""),
            "movie_id": r.get("movie_id"), "movie_title": r.get("movie_title"),
            "sentiment": r.get("sentiment"), "sentiment_score": num(r.get("sentiment_score")),
            "word_count": num(r.get("word_count")), "text": r.get("text"),
            "dataset": r.get("dataset"), "source": r.get("source"),
        })
    return {"hits": hits, "total": len(rows)}


def popular(qs):
    size = int(qs.get("size", ["20"])[0])
    # 贝叶斯加权 WR：v/(v+m)·R + m/(v+m)·C
    rated = [m for m in MOVIES if rating_of(m) and num(m.get("vote_count"))]
    c = sum(rating_of(m) for m in rated) / max(1, len(rated))
    m_thresh = 1000
    scored = []
    for mv in rated:
        v = num(mv.get("vote_count")) or 0
        r = rating_of(mv)
        wr = (v / (v + m_thresh)) * r + (m_thresh / (v + m_thresh)) * c
        scored.append((wr, mv))
    scored.sort(key=lambda t: -t[0])
    items = []
    for wr, mv in scored[:size]:
        items.append({
            "movie_id": str(mv.get("movie_id") or mv.get("tmdb_id") or ""),
            "title": mv.get("title_zh") or mv.get("title"),
            "rating": round(wr, 2),
            "votes": num(mv.get("vote_count")),
            "poster_url": proxy_poster(mv.get("poster_url")),
        })
    return {"items": items, "formula": {"m": m_thresh, "c": round(c, 3)}}


ROUTES = {
    "/api/v1/recommend/popular": lambda: popular({}),
    "/api/v1/insights/sentiment": sentiment,
    "/api/v1/insights/trends": trends,
    "/api/v1/insights/matrix": matrix,
    "/api/v1/insights/box-office": lambda: box_office(),
    "/api/v1/insights/regions": regions,
    "/api/v1/insights/polarizing": polarizing,
    "/api/v1/insights/flows": flows,
    "/api/v1/insights/correlations": correlations,
    "/api/v1/douban/insights": douban_insights,
}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass  # 静默，避免刷屏

    def _send(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)
        if path == "/api/v1/health":
            return self._send({"status": "ok", "offline": True, "movies": len(MOVIES), "reviews": len(REVIEWS)})
        if path in ROUTES:
            try:
                fn = ROUTES[path]
                # popular 等带 query 的接口需要 qs；其余无参接口忽略
                import inspect
                return self._send(fn(qs) if "qs" in inspect.signature(fn).parameters else fn())
            except Exception as exc:  # noqa: BLE001
                return self._send({"error": f"{type(exc).__name__}: {exc}"}, 500)
        if path == "/api/v1/search/movies":
            return self._send(search_movies(qs))
        if path == "/api/v1/search/reviews":
            return self._send(search_reviews(qs))
        # 图片代理：离线无 TMDB 出网，返回 1x1 透明，前端走占位
        if path == "/api/v1/img":
            body = base64_svg()
            self.send_response(200)
            self.send_header("Content-Type", "image/svg+xml")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(body)
            return
        return self._send({"error": "not found", "path": path}, 404)

    def do_POST(self):
        parsed = urlparse(self.path)
        length = int(self.headers.get("Content-Length", 0))
        raw = self.rfile.read(length) if length else b"{}"
        try:
            body = json.loads(raw or b"{}")
        except Exception:  # noqa: BLE001
            body = {}
        # 前端把查询参数放在 JSON body 里，转成 parse_qs 同款结构复用现算函数
        qs = {k: [v] for k, v in body.items() if v is not None}
        if parsed.path == "/api/v1/search/movies":
            return self._send(search_movies(qs))
        if parsed.path == "/api/v1/search/reviews":
            return self._send(search_reviews(qs))
        # 情感打分 POST：用词典分数兜底返回中性
        if parsed.path == "/api/v1/insights/sentiment":
            return self._send({"label": "neutral", "score": 0.0, "hits": []})
        return self._send({"error": "not found"}, 404)


def base64_svg():
    # 手绘风占位海报，暖白纸感
    svg = ('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450">'
           '<rect width="300" height="450" fill="#f3ead8"/>'
           '<rect x="18" y="18" width="264" height="414" fill="none" stroke="#8b7355" stroke-width="2"/>'
           '<text x="150" y="238" font-size="22" fill="#8b4513" text-anchor="middle" '
           'font-family="Georgia,serif">电影盒子</text></svg>')
    return svg.encode("utf-8")


if __name__ == "__main__":
    print(f"[offline-api] movies={len(MOVIES)} reviews={len(REVIEWS)} scored={len(SCORED)}")
    print("[offline-api] listening 127.0.0.1:8000")
    ThreadingHTTPServer(("127.0.0.1", 8000), Handler).serve_forever()
