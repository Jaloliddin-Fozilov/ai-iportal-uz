#!/usr/bin/env python3
"""
Builds a lean, high-signal src/data/video-skills-catalog.json containing ONLY
elite creative video archetypes, cinematography/Three.js modules, and motion-design
playbooks (curated to ~20 sharp skills with zero bloated noise so AI stays 100%
focused on meaningful storytelling and visual quality).

Re-run via:
  python3 scripts/build-video-skill-catalog.py
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
SKILLS_DIR = ROOT / ".agents" / "skills"
OUT_PATH = ROOT / "src" / "data" / "video-skills-catalog.json"

CATEGORIES = [
    {"id": "threejs_3d_cinema", "label": "3D Cinema & Three.js Worlds", "description": "WebGL 3D hero stages, ACESFilmic golden-hour lighting, PBR glass/metal"},
    {"id": "map_travel_geo", "label": "Maps, Routes & Geography", "description": "Animated route paths, city stops, travel storytellers, globe flyovers"},
    {"id": "explainer_diagram_iso", "label": "Explainers, Steps & Isometric 2.5D", "description": "Structured step-by-step explainers, 2.5D isometric layers, clear educational flow"},
    {"id": "product_saas_ui", "label": "Product, Brand Commercial & Glass UI", "description": "Commercial showcases, glassmorphism panels, labeled KPI bento metrics"},
    {"id": "social_reels_countdown", "label": "Vertical Hooks, Countdowns & Speed", "description": "9:16 immediate hooks, radial countdown arcs, crisp pacing"},
    {"id": "logo_brand_reveal", "label": "Logo & Brand Identity Reveals", "description": "User-uploaded logo lockups, spring settle, clean closing cards"},
    {"id": "kinetic_typography", "label": "Kinetic Typography & Captions", "description": "Mask-rise display copy, word highlights, contrast captions"},
    {"id": "color_look_grade", "label": "Color Grading, Lighting & Cohesion", "description": "Domain-matched color palettes, warm artisan tones, atmospheric gradients"},
]

CURATED_SKILLS: list[dict[str, Any]] = [
    {
        "id": "explainer-video",
        "parentSkill": "explainer-video",
        "category": "explainer_diagram_iso",
        "kind": "skill",
        "title": "Explainer Storyteller",
        "summary": "Hook -> concrete steps/facts -> clear takeaway narrative arc in natural fluent copy.",
        "tags": ["explainer", "tushuntirish", "qanday", "fakt", "facts", "dars", "story", "tarix", "steps"],
        "relPath": "explainer-video/SKILL.md",
        "pipeline": "hyperframes-html",
        "priority": 10,
    },
    {
        "id": "map-animation/vector-maps",
        "parentSkill": "map-animation",
        "category": "map_travel_geo",
        "kind": "recipe",
        "title": "Vector Route & City Map",
        "summary": "Animated SVG travel route path connecting real sequential cities and stop highlights.",
        "tags": ["map", "xarita", "route", "marshrut", "poyezd", "sayohat", "travel", "shahar", "city", "bekat", "vox"],
        "relPath": "map-animation/references/vector-maps.md",
        "pipeline": "hyperframes-html",
        "priority": 10,
    },
    {
        "id": "remotion-maps/cesium",
        "parentSkill": "remotion-maps",
        "category": "map_travel_geo",
        "kind": "recipe",
        "title": "3D Globe & Geo Flyover",
        "summary": "Orbital 3D wireframe globe paired with regional coordinates and geographical storytelling.",
        "tags": ["globe", "3d-map", "xarita", "geo", "earth", "flight", "davlat", "dunyo"],
        "relPath": "remotion-maps/techniques/cesium/TECHNIQUE.md",
        "pipeline": "hyperframes-html",
        "priority": 9,
    },
    {
        "id": "isometric-animation",
        "parentSkill": "isometric-animation",
        "category": "explainer_diagram_iso",
        "kind": "skill",
        "title": "2.5D Isometric Layer Stack",
        "summary": "Angled 2.5D isometric stacked modules illustrating system layers, tech stacks, or architecture.",
        "tags": ["isometric", "izometrik", "2.5d", "blocks", "bloklar", "arxitektura", "tizim", "platforma", "stack"],
        "relPath": "isometric-animation/SKILL.md",
        "pipeline": "hyperframes-html",
        "priority": 10,
    },
    {
        "id": "diagram-animation",
        "parentSkill": "diagram-animation",
        "category": "explainer_diagram_iso",
        "kind": "skill",
        "title": "Progressive Flowchart & Steps",
        "summary": "Step-by-step connected workflow timeline with numbered milestones and clear outcomes.",
        "tags": ["diagram", "sxema", "bosqich", "steps", "workflow", "process", "jarayon"],
        "relPath": "diagram-animation/SKILL.md",
        "pipeline": "hyperframes-html",
        "priority": 9,
    },
    {
        "id": "threejs-cinematic-scenes",
        "parentSkill": "threejs-cinematic-scenes",
        "category": "threejs_3d_cinema",
        "kind": "skill",
        "title": "Three.js ACESFilmic 3D Stage",
        "summary": "Real WebGL 3D sculpture lit by 13-deg golden-hour sun key, rim light, and FogExp2 depth.",
        "tags": ["3d", "threejs", "webgl", "cinema", "kosmos", "space", "ai", "futur", "kinematograf"],
        "relPath": "threejs-cinematic-scenes/SKILL.md",
        "pipeline": "hyperframes-html",
        "priority": 10,
    },
    {
        "id": "threejs-cinematic-scenes/hero-materials",
        "parentSkill": "threejs-cinematic-scenes",
        "category": "threejs_3d_cinema",
        "kind": "recipe",
        "title": "Three.js PBR Hero Materials",
        "summary": "Sculptural clearcoat glass, brushed gold, obsidian, and warm metallic material finishes.",
        "tags": ["materials", "pbr", "glass", "gold", "luxury", "kristall", "crystal"],
        "relPath": "threejs-cinematic-scenes/references/hero-materials.md",
        "pipeline": "hyperframes-html",
        "priority": 8,
    },
    {
        "id": "threejs-cinematic-scenes/post-chain",
        "parentSkill": "threejs-cinematic-scenes",
        "category": "threejs_3d_cinema",
        "kind": "recipe",
        "title": "Cinema Film/Lens Post Chain",
        "summary": "Hable ACESFilmic grade, subtle anamorphic horizontal flares, 24fps film grain, and vignette.",
        "tags": ["post-chain", "film", "cinema", "kinematograf", "anamorphic", "flare", "grain", "grade"],
        "relPath": "threejs-cinematic-scenes/references/post-chain.md",
        "pipeline": "hyperframes-html",
        "priority": 10,
    },
    {
        "id": "threejs-cinematic-scenes/sky-clouds-atmosphere",
        "parentSkill": "threejs-cinematic-scenes",
        "category": "threejs_3d_cinema",
        "kind": "recipe",
        "title": "Golden-Hour Sky & Atmosphere",
        "summary": "13-deg warm sun horizon haze, cool zenith shadow gradient, and depth FogExp2 scattering.",
        "tags": ["sky", "atmosphere", "golden-hour", "osmon", "quyosh", "horizon", "fog"],
        "relPath": "threejs-cinematic-scenes/references/sky-clouds-atmosphere.md",
        "pipeline": "hyperframes-html",
        "priority": 9,
    },
    {
        "id": "hyperframes/types/launch",
        "parentSkill": "hyperframes",
        "category": "product_saas_ui",
        "kind": "type-playbook",
        "title": "Commercial & Product Launch",
        "summary": "Authentic appetizing product photography + persuasion proof + strong brand call-to-action.",
        "tags": ["reklama", "commercial", "product", "mahsulot", "do'kon", "bakery", "non", "patir", "kafe", "launch", "saas"],
        "relPath": "hyperframes/references/types/launch.md",
        "pipeline": "hyperframes-html",
        "priority": 10,
    },
    {
        "id": "glassmorphism",
        "parentSkill": "glassmorphism",
        "category": "product_saas_ui",
        "kind": "skill",
        "title": "Frosted Glass Bento Panels",
        "summary": "Translucent specular-edged KPI cards with clear labels, values, and crisp explanations.",
        "tags": ["glass", "bento", "ui", "card", "statistika", "kpi", "metrics", "modern"],
        "relPath": "glassmorphism/SKILL.md",
        "pipeline": "hyperframes-html",
        "priority": 9,
    },
    {
        "id": "countdown-video",
        "parentSkill": "countdown-video",
        "category": "social_reels_countdown",
        "kind": "skill",
        "title": "Countdown Ring & Urgency Hook",
        "summary": "Circular sweeping arc gauge and crisp countdown counter for launches, deadlines, and offers.",
        "tags": ["countdown", "taymer", "sanoq", "timer", "aksiya", "chegirma", "tezda"],
        "relPath": "countdown-video/SKILL.md",
        "pipeline": "hyperframes-html",
        "priority": 9,
    },
    {
        "id": "short-form-video",
        "parentSkill": "short-form-video",
        "category": "social_reels_countdown",
        "kind": "skill",
        "title": "9:16 Retention & Fast Hook",
        "summary": "Immediate 0.0s visual hook inside 9:16 safe margins with punchy 3-second story beats.",
        "tags": ["9:16", "reels", "shorts", "tiktok", "vertical", "hook", "viral"],
        "relPath": "short-form-video/SKILL.md",
        "pipeline": "hyperframes-html",
        "priority": 10,
    },
    {
        "id": "logo-animation",
        "parentSkill": "logo-animation",
        "category": "logo_brand_reveal",
        "kind": "skill",
        "title": "Brand & Uploaded Logo Lockup",
        "summary": "Spring-overshoot showcase of user's real logo with generous clearspace and closing CTA.",
        "tags": ["logo", "logotip", "brend", "brand", "rasm", "reveal", "outro"],
        "relPath": "logo-animation/SKILL.md",
        "pipeline": "hyperframes-html",
        "priority": 10,
    },
    {
        "id": "kinetic-typography",
        "parentSkill": "kinetic-typography",
        "category": "kinetic_typography",
        "kind": "skill",
        "title": "Kinetic Typography & Quotes",
        "summary": "Baseline mask-rise titles, marker highlights, and contrasting quote framing.",
        "tags": ["typography", "matn", "yozuv", "sarlavha", "quote", "iqtibos", "headline"],
        "relPath": "kinetic-typography/SKILL.md",
        "pipeline": "hyperframes-html",
        "priority": 9,
    },
    {
        "id": "shotcraft/data/before-after-slider-scrub",
        "parentSkill": "video-shotcraft",
        "category": "product_saas_ui",
        "kind": "shot-card",
        "title": "Side-by-Side Comparison",
        "summary": "Split A vs B comparison cards highlighting concrete advantages clearly.",
        "tags": ["compare", "taqqosla", "vs", "oldin", "keyin", "before", "after", "farq"],
        "relPath": "video-shotcraft/references/shots/data/before-after-slider-scrub.md",
        "pipeline": "hyperframes-html",
        "priority": 8,
    },
    {
        "id": "shotcraft/sequences/promo-energy-arc",
        "parentSkill": "video-shotcraft",
        "category": "product_saas_ui",
        "kind": "recipe",
        "title": "Promo Energy Story Arc",
        "summary": "Multi-beat narrative structure: hook -> hero establishment -> concrete proof -> brand peak.",
        "tags": ["arc", "ssenariy", "script", "promo", "storyline", "reklama"],
        "relPath": "video-shotcraft/references/sequences/promo-energy-arc.md",
        "pipeline": "hyperframes-html",
        "priority": 9,
    },
    {
        "id": "color-motion",
        "parentSkill": "color-motion",
        "category": "color_look_grade",
        "kind": "skill",
        "title": "Cohesive Domain Color Grade",
        "summary": "Strict palette discipline: warm terracotta for food/bakery, ocean/emerald/violet per domain.",
        "tags": ["color", "rang", "palette", "grade", "warm", "terracotta", "luxury"],
        "relPath": "color-motion/SKILL.md",
        "pipeline": "hyperframes-html",
        "priority": 9,
    },
    {
        "id": "motion-art-direction",
        "parentSkill": "motion-art-direction",
        "category": "kinetic_typography",
        "kind": "skill",
        "title": "Editorial Direction & Restraint",
        "summary": "One clear focal point per beat, clean readability hold (>=1s), zero random filler clutter.",
        "tags": ["art-direction", "focus", "clarity", "editorial", "restraint", "clean"],
        "relPath": "motion-art-direction/SKILL.md",
        "pipeline": "hyperframes-html",
        "priority": 9,
    },
    {
        "id": "beat-sync-editing",
        "parentSkill": "beat-sync-editing",
        "category": "social_reels_countdown",
        "kind": "skill",
        "title": "Audio-Visual Beat Rhythm",
        "summary": "Narration-matched beat timing so cuts and reveals land cleanly with spoken sentences.",
        "tags": ["rhythm", "audio", "sync", "pacing", "cuts", "beats"],
        "relPath": "beat-sync-editing/SKILL.md",
        "pipeline": "hyperframes-html",
        "priority": 8,
    },
]


def main() -> None:
    verified: list[dict[str, Any]] = []
    by_cat: dict[str, int] = {c["id"]: 0 for c in CATEGORIES}

    for entry in CURATED_SKILLS:
        rel = SKILLS_DIR / entry["relPath"]
        if not rel.exists():
            print(f"WARN missing relPath: {entry['relPath']}")
            continue
        verified.append(entry)
        by_cat[entry["category"]] = by_cat.get(entry["category"], 0) + 1

    catalog = {
        "version": 2,
        "installedSkillFolders": len(verified),
        "totalEntries": len(verified),
        "categoryCounts": by_cat,
        "categories": CATEGORIES,
        "entries": verified,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote curated {OUT_PATH.relative_to(ROOT)}: {len(verified)} elite studio skills across {len(CATEGORIES)} categories")


if __name__ == "__main__":
    main()
