# -*- coding: utf-8 -*-
# 生成榜单解读 PPT 的图表:九维雷达图(中/英双版) + 排名收敛曲线(中/英双版)。
# 用法:python3 scripts/deck-charts.py [snapshot]   (snapshot 形如 2026-11-28,默认取 research/deck/ 下最新目录)
# 读取:research/deck/<snapshot>/deck-data.json + data/rank-history.json
import json, math, os, sys
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

plt.rcParams["font.family"] = ["Hiragino Sans GB", "Songti SC", "Arial Unicode MS"]
plt.rcParams["axes.unicode_minus"] = False

NAVY, GOLD, INK, MUTED = "#1B2F52", "#C9A227", "#171411", "#746B5F"
PAPER, LINE, RED = "#FFF8EC", (0.09, 0.08, 0.07, 0.16), "#B42318"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

snapshots = sorted((d for d in os.listdir(os.path.join(ROOT, "research", "deck")) if d.startswith("20")), reverse=True)
snapshot = sys.argv[1] if len(sys.argv) > 1 else snapshots[0]
OUT = os.path.join(ROOT, "research", "deck", snapshot, "images")
os.makedirs(OUT, exist_ok=True)

data = json.load(open(os.path.join(ROOT, "research", "deck", snapshot, "deck-data.json")))
h = json.load(open(os.path.join(ROOT, "data", "rank-history.json")))

DIMS_CN = data["dimsCn"]
DIMS_EN = data["dimsEn"]
periods = [str(p) for p in h["periods"]]

# ———— 雷达图(中/英) ————
# deck-data.json 的 dimsCn 是名称列表;分数按九维固定顺序取
DIM_ORDER = ["strategy_signal", "tech_partnership", "proprietary_assets", "delivery_production",
             "capital_ma", "industry_coverage", "client_value_proof", "governance_risk", "thought_leadership"]
RADAR_LABELS = data.get("radarLabels", {"cn": DIMS_CN, "en": DIMS_EN})
for lang, dims in [("cn", RADAR_LABELS["cn"]), ("en", RADAR_LABELS["en"])]:
    n = len(dims)
    angles = [i * 2 * math.pi / n for i in range(n)]
    for firm in data["top10"]:
        vals = [firm["dimScores"].get(k, 0) for k in DIM_ORDER]
        # 固定画布与边距:所有雷达同一几何比例,视觉面积严格等于数据面积(跨页可比)
        fig, ax = plt.subplots(figsize=(4.6, 4.2), dpi=200, subplot_kw={"projection": "polar"})
        fig.patch.set_facecolor(PAPER); ax.set_facecolor(PAPER)
        fig.subplots_adjust(left=0.16, right=0.84, top=0.80, bottom=0.09)
        ax.set_theta_offset(math.pi / 2); ax.set_theta_direction(-1)
        v = vals + vals[:1]; a = angles + angles[:1]
        ax.plot(a, v, color=NAVY, linewidth=2.2, zorder=3)
        ax.fill(a, v, color=NAVY, alpha=0.14, zorder=2)
        ax.scatter(a[:-1], vals, s=26, color=GOLD, edgecolor=NAVY, zorder=4)
        ax.set_xticks(angles)
        ax.set_xticklabels(dims, fontsize=10.5 if lang == "cn" else 9.5, color=INK)
        ax.set_ylim(0, 5); ax.set_yticks([1, 2, 3, 4, 5]); ax.set_yticklabels([])
        ax.grid(color=LINE, linewidth=0.8)
        ax.spines["polar"].set_color(LINE)
        mean = sum(vals) / n
        title = f"九维画像 · 均值 {mean:.1f}/5" if lang == "cn" else f"Nine-dimension profile · mean {mean:.1f}/5"
        ax.set_title(title, fontsize=11, color=MUTED, pad=18)
        plt.savefig(f"{OUT}/radar-{lang}-{firm['id']}.png", facecolor=PAPER)
        plt.close()

# ———— 收敛曲线(中/英) ————
churn = data["churn"]
x = range(len(churn["weeks"]))
for lang in ["cn", "en"]:
    fig, ax = plt.subplots(figsize=(8.6, 4.4), dpi=200)
    fig.patch.set_facecolor(PAPER); ax.set_facecolor(PAPER)
    ax.plot(x, churn["avg"], color=NAVY, linewidth=2.6, marker="o", markersize=4.5, markerfacecolor=GOLD, markeredgecolor=NAVY, zorder=3)
    ax.fill_between(x, churn["avg"], color=NAVY, alpha=0.08)
    ax.axhline(1.0, color=GOLD, linewidth=1.2, linestyle="--", alpha=0.85)
    last = len(churn["weeks"]) - 1
    if lang == "cn":
        ax.annotate(f"第2期:平均摆动 {churn['avg'][0]:.2f} 位\n({churn['movers'][0]}/17 家变动)", (0, churn["avg"][0]), xytext=(0.5, churn["avg"][0]-0.3), fontsize=10.5, color=MUTED)
        ax.annotate(f"第{len(churn['weeks'])+1}期:{churn['avg'][last]:.2f} 位\n({churn['movers'][last]}/17 家变动)", (last, churn["avg"][last]), xytext=(last-5.8, 1.3), fontsize=10.5, color=MUTED)
        ax.text(len(churn["weeks"])/2-2.2, 1.05, "平均摆动 = 1 位", fontsize=9.5, color="#8a7a3a")
        ax.set_title(f"每期排名波动(17 家 · {len(churn['weeks'])+1} 期):证据越厚,排名越稳", fontsize=14, color=INK, loc="left", pad=12)
        ax.set_ylabel("平均绝对名次变化", fontsize=10.5, color=MUTED)
    else:
        ax.annotate(f"Week 2: {churn['avg'][0]:.2f} avg swing\n({churn['movers'][0]}/17 firms moved)", (0, churn["avg"][0]), xytext=(0.5, churn["avg"][0]-0.3), fontsize=10, color=MUTED)
        ax.annotate(f"Week {len(churn['weeks'])+1}: {churn['avg'][last]:.2f}\n({churn['movers'][last]}/17 moved)", (last, churn["avg"][last]), xytext=(last-5.4, 1.3), fontsize=10, color=MUTED)
        ax.text(len(churn["weeks"])/2-1.8, 1.05, "average swing = 1.0 position", fontsize=9, color="#8a7a3a")
        ax.set_title(f"Rank churn per weekly snapshot (17 firms, {len(churn['weeks'])+1} weeks): thicker evidence, steadier ranks", fontsize=12.5, color=INK, loc="left", pad=12)
        ax.set_ylabel("Average absolute rank change", fontsize=10, color=MUTED)
    ax.set_xticks(list(x)); ax.set_xticklabels(churn["weeks"], fontsize=7.5, color=MUTED, rotation=45)
    ax.tick_params(axis="y", labelsize=9, colors=MUTED)
    for s in ["top", "right"]: ax.spines[s].set_visible(False)
    for s in ["left", "bottom"]: ax.spines[s].set_color(LINE)
    ax.grid(axis="y", color=LINE, linewidth=0.7, alpha=0.5)
    plt.tight_layout()
    plt.savefig(f"{OUT}/convergence-{lang}.png", facecolor=PAPER, bbox_inches="tight")
    plt.close()

print(f"charts done: {len(os.listdir(OUT))} files in research/deck/{snapshot}/images")
