#!/usr/bin/env python3
"""
Builds src/data/video-skills-catalog.json by indexing ALL installed skills in
.agents/skills/ along with their internal sub-sections (references, shot cards,
type playbooks, map engines, and frame presets).

Re-run whenever new skills are installed:
  python3 scripts/build-video-skill-catalog.py
"""
from __future__ import annotations

import glob
import json
import os
import re
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
SKILLS_DIR = ROOT / ".agents" / "skills"
OUT_PATH = ROOT / "src" / "data" / "video-skills-catalog.json"

CATEGORIES = [
    {"id": "opening_hook", "label": "Opening Hooks & Stingers", "description": "First-frame hooks, spatial openings, ink/ring/card flourishes"},
    {"id": "kinetic_typography", "label": "Kinetic Typography & Captions", "description": "Split-text reveals, word relays, captions, lower-thirds, ASCII type"},
    {"id": "threejs_3d_cinema", "label": "3D Cinema & Three.js Worlds", "description": "WebGL scenes, golden-hour ACES post-chain, PBR materials, atmospheres"},
    {"id": "logo_brand_reveal", "label": "Logo & Brand Identity Reveals", "description": "Uploaded user logos, SVG stroke draw-on, lockups, brand stingers"},
    {"id": "product_saas_ui", "label": "Product Promo, UI & Glassmorphism", "description": "SaaS launches, glass panels, cursor/scroll UI tours, 3D mockups"},
    {"id": "explainer_diagram_iso", "label": "Explainers, Diagrams & Isometric", "description": "Concept explainers, 2.5D isometric blocks, flowcharts, whiteboard scribes"},
    {"id": "map_travel_geo", "label": "Maps, Routes & Geography", "description": "Vox-style vector maps, 3D globe flyovers, city/travel routes"},
    {"id": "social_reels_countdown", "label": "Reels/Shorts, Countdowns & Wrapped", "description": "9:16 retention hooks, digit-flip countdowns, year-in-review stats"},
    {"id": "data_charts_metrics", "label": "Data Charts, Gauges & Timelines", "description": "Live curves, KPI counters, before/after sliders, milestone timelines"},
    {"id": "color_look_grade", "label": "Color Palettes, Looks & Presets", "description": "OKLCH palettes, gradients, motion backgrounds, frame presets, overlays"},
    {"id": "transitions_rhythm", "label": "Transitions, Camera & Beat Rhythm", "description": "Beat-synced cuts, crash zooms, iris/wipe/card-flip transitions"},
    {"id": "audio_sfx_post", "label": "Audio, SFX & FFmpeg Mastering", "description": "Procedural sound design, real-sound SFX, R128 loudness, mastering"},
]

# Explicit mapping for all 59 top-level skills so every single installed skill gets
# an accurate domain category, tags, and pipeline affinity.
TOP_SKILL_META: dict[str, dict[str, Any]] = {
    "threejs-cinematic-scenes": {
        "category": "threejs_3d_cinema",
        "priority": 10,
        "pipeline": "hyperframes-html",
        "tags": ["3d", "threejs", "webgl", "cinema", "trailer", "post-chain", "bloom", "lighting", "volumetric", "space", "world"],
    },
    "hyperframes": {
        "category": "product_saas_ui",
        "priority": 10,
        "pipeline": "hyperframes-html",
        "tags": ["hyperframes", "html5", "gsap", "timeline", "launch", "promo", "render", "composition"],
    },
    "hyperframes-cli": {
        "category": "transitions_rhythm",
        "priority": 5,
        "pipeline": "hyperframes-html",
        "tags": ["cli", "render", "beats", "preview", "capture"],
    },
    "hyperframes-registry": {
        "category": "color_look_grade",
        "priority": 7,
        "pipeline": "hyperframes-html",
        "tags": ["components", "presets", "overlays", "titles", "transitions", "charts"],
    },
    "video-shotcraft": {
        "category": "product_saas_ui",
        "priority": 10,
        "pipeline": "hyperframes-html",
        "tags": ["shotcraft", "shot-cards", "ink-press", "promo", "camera", "typography", "product"],
    },
    "explainer-video": {
        "category": "explainer_diagram_iso",
        "priority": 10,
        "pipeline": "hyperframes-html",
        "tags": ["explainer", "tushuntirish", "qanday", "steps", "tutorial", "educational", "concept", "story"],
    },
    "diagram-animation": {
        "category": "explainer_diagram_iso",
        "priority": 9,
        "pipeline": "hyperframes-html",
        "tags": ["diagram", "flowchart", "architecture", "nodes", "workflow", "tizim", "sxema"],
    },
    "isometric-animation": {
        "category": "explainer_diagram_iso",
        "priority": 9,
        "pipeline": "hyperframes-html",
        "tags": ["isometric", "2.5d", "blocks", "cube", "architecture", "infographic", "stack", "3d"],
    },
    "whiteboard-animation": {
        "category": "explainer_diagram_iso",
        "priority": 8,
        "pipeline": "hyperframes-html",
        "tags": ["whiteboard", "draw-on", "sketch", "handwriting", "chizma", "taqdimot", "lesson"],
    },
    "map-animation": {
        "category": "map_travel_geo",
        "priority": 10,
        "pipeline": "hyperframes-html",
        "tags": ["map", "xarita", "travel", "route", "geo", "vox", "city", "samarqand", "toshkent", "country", "location"],
    },
    "remotion-maps": {
        "category": "map_travel_geo",
        "priority": 9,
        "pipeline": "hyperframes-html",
        "tags": ["map", "globe", "cesium", "mapbox", "flyover", "route", "xarita", "3d-map"],
    },
    "countdown-video": {
        "category": "social_reels_countdown",
        "priority": 9,
        "pipeline": "hyperframes-html",
        "tags": ["countdown", "timer", "taymer", "sanoq", "launch", "aksiya", "chegirma", "event"],
    },
    "short-form-video": {
        "category": "social_reels_countdown",
        "priority": 10,
        "pipeline": "hyperframes-html",
        "tags": ["reels", "tiktok", "shorts", "9:16", "vertical", "hook", "viral", "fakt", "fact"],
    },
    "caption-animation": {
        "category": "kinetic_typography",
        "priority": 8,
        "pipeline": "hyperframes-html",
        "tags": ["captions", "subtitles", "subtitr", "karaoke", "word-by-word", "reels"],
    },
    "wrapped-video": {
        "category": "social_reels_countdown",
        "priority": 9,
        "pipeline": "hyperframes-html",
        "tags": ["wrapped", "year-in-review", "hisobot", "statistika", "recap", "milestone", "stats"],
    },
    "agent-wrapped": {
        "category": "social_reels_countdown",
        "priority": 6,
        "pipeline": "hyperframes-html",
        "tags": ["wrapped", "recap", "developer", "usage", "summary"],
    },
    "repo-launch-video": {
        "category": "product_saas_ui",
        "priority": 8,
        "pipeline": "hyperframes-html",
        "tags": ["repo", "github", "cli", "software", "launch", "code", "terminal", "saas"],
    },
    "kinetic-typography": {
        "category": "kinetic_typography",
        "priority": 10,
        "pipeline": "both",
        "tags": ["typography", "headline", "split-text", "stagger", "quote", "text", "yozuv", "shrift"],
    },
    "logo-animation": {
        "category": "logo_brand_reveal",
        "priority": 10,
        "pipeline": "both",
        "tags": ["logo", "logotip", "brand", "brend", "reveal", "stinger", "intro", "wordmark", "rasm"],
    },
    "svg-animation": {
        "category": "logo_brand_reveal",
        "priority": 9,
        "pipeline": "hyperframes-html",
        "tags": ["svg", "stroke", "draw-on", "vector", "path", "signature", "morph", "icon"],
    },
    "glassmorphism": {
        "category": "product_saas_ui",
        "priority": 9,
        "pipeline": "hyperframes-html",
        "tags": ["glass", "frosted", "liquid-glass", "blur", "ui", "card", "modern", "apple"],
    },
    "motion-background": {
        "category": "color_look_grade",
        "priority": 9,
        "pipeline": "hyperframes-html",
        "tags": ["background", "aurora", "mesh", "gradient", "shader", "particles", "loop", "fon"],
    },
    "color-motion": {
        "category": "color_look_grade",
        "priority": 9,
        "pipeline": "both",
        "tags": ["color", "palette", "oklch", "gradient", "grade", "warm", "luxury", "neon", "rang"],
    },
    "motion-art-direction": {
        "category": "opening_hook",
        "priority": 9,
        "pipeline": "both",
        "tags": ["art-direction", "creative", "pacing", "hierarchy", "brand", "restraint", "director"],
    },
    "shot-composition": {
        "category": "transitions_rhythm",
        "priority": 9,
        "pipeline": "both",
        "tags": ["composition", "framing", "safe-area", "grid", "focal", "parallax", "camera"],
    },
    "beat-sync-editing": {
        "category": "transitions_rhythm",
        "priority": 9,
        "pipeline": "both",
        "tags": ["beat-sync", "rhythm", "pacing", "cuts", "speed-ramp", "music", "ritm"],
    },
    "animation-principles": {
        "category": "transitions_rhythm",
        "priority": 9,
        "pipeline": "both",
        "tags": ["easing", "overshoot", "bounce", "follow-through", "spring", "anticipation", "natural"],
    },
    "page-transition-animation": {
        "category": "transitions_rhythm",
        "priority": 8,
        "pipeline": "hyperframes-html",
        "tags": ["transition", "crossfade", "wipe", "morph", "shared-element", "cut"],
    },
    "micro-interaction": {
        "category": "product_saas_ui",
        "priority": 7,
        "pipeline": "hyperframes-html",
        "tags": ["ui", "button", "toggle", "pill", "click", "ripple", "badge", "interaction"],
    },
    "lower-thirds": {
        "category": "kinetic_typography",
        "priority": 8,
        "pipeline": "hyperframes-html",
        "tags": ["lower-third", "speaker", "name", "role", "caption", "bar", "badge"],
    },
    "ascii-animation": {
        "category": "kinetic_typography",
        "priority": 7,
        "pipeline": "hyperframes-html",
        "tags": ["ascii", "terminal", "cli", "retro", "hacker", "monospace", "matrix"],
    },
    "lottie-animation": {
        "category": "logo_brand_reveal",
        "priority": 6,
        "pipeline": "hyperframes-html",
        "tags": ["lottie", "vector", "json", "icon", "bodymovin"],
    },
    "gsap-web": {
        "category": "transitions_rhythm",
        "priority": 8,
        "pipeline": "hyperframes-html",
        "tags": ["gsap", "timeline", "stagger", "tween", "easing"],
    },
    "60fps-animation": {
        "category": "transitions_rhythm",
        "priority": 7,
        "pipeline": "hyperframes-html",
        "tags": ["performance", "60fps", "gpu", "transform", "opacity", "composite"],
    },
    "accessible-animation": {
        "category": "transitions_rhythm",
        "priority": 4,
        "pipeline": "both",
        "tags": ["minimal", "calm", "subtle", "accessible"],
    },
    "real-sound": {
        "category": "audio_sfx_post",
        "priority": 9,
        "pipeline": "both",
        "tags": ["sound", "sfx", "whoosh", "riser", "impact", "audio", "foley", "music", "ovoz"],
    },
    "earshot": {
        "category": "audio_sfx_post",
        "priority": 8,
        "pipeline": "both",
        "tags": ["sfx", "synth", "foley", "ui-sound", "tone", "chime"],
    },
    "media-use": {
        "category": "audio_sfx_post",
        "priority": 7,
        "pipeline": "hyperframes-html",
        "tags": ["media", "audio", "mix", "grade", "captions", "image", "photo"],
    },
    "ffmpeg-skill": {
        "category": "audio_sfx_post",
        "priority": 8,
        "pipeline": "both",
        "tags": ["ffmpeg", "lufs", "loudnorm", "bt709", "encode", "mp4", "hdr"],
    },
    "slideshow": {
        "category": "explainer_diagram_iso",
        "priority": 6,
        "pipeline": "hyperframes-html",
        "tags": ["slides", "deck", "presentation", "taqdimot", "slayd"],
    },
    "style-sampling": {
        "category": "explainer_diagram_iso",
        "priority": 7,
        "pipeline": "hyperframes-html",
        "tags": ["collage", "finance", "science", "3d-explainer", "episode", "style"],
    },
    "reverse-any-video": {
        "category": "transitions_rhythm",
        "priority": 5,
        "pipeline": "hyperframes-html",
        "tags": ["recreate", "match", "reference", "motion"],
    },
    "remotion-to-hyperframes": {
        "category": "product_saas_ui",
        "priority": 6,
        "pipeline": "hyperframes-html",
        "tags": ["port", "scene", "architecture", "components"],
    },
    "remotion-video": {
        "category": "product_saas_ui",
        "priority": 7,
        "pipeline": "both",
        "tags": ["data-driven", "template", "composition", "react-pattern"],
    },
    "remotion-markup": {
        "category": "kinetic_typography",
        "priority": 7,
        "pipeline": "both",
        "tags": ["effects", "highlights", "3d", "audio-viz", "transitions"],
    },
    "remotion-captions": {
        "category": "kinetic_typography",
        "priority": 6,
        "pipeline": "both",
        "tags": ["captions", "subtitles", "timed"],
    },
    "remotion-elements": {
        "category": "color_look_grade",
        "priority": 5,
        "pipeline": "both",
        "tags": ["elements", "titles", "backgrounds", "charts"],
    },
    "remotion-create": {
        "category": "opening_hook",
        "priority": 5,
        "pipeline": "both",
        "tags": ["layout", "video-layout", "scene"],
    },
    "remotion-best-practices": {
        "category": "transitions_rhythm",
        "priority": 5,
        "pipeline": "both",
        "tags": ["timing", "sequencing", "best-practices"],
    },
    "remotion-multimedia": {
        "category": "audio_sfx_post",
        "priority": 4,
        "pipeline": "both",
        "tags": ["duration", "audio", "video", "metadata"],
    },
    "remotion-render": {
        "category": "audio_sfx_post",
        "priority": 4,
        "pipeline": "both",
        "tags": ["render", "export", "alpha", "transparent"],
    },
    "remotion-interactivity": {
        "category": "product_saas_ui",
        "priority": 4,
        "pipeline": "both",
        "tags": ["timeline", "editable", "effects"],
    },
    "remotion-saas": {
        "category": "product_saas_ui",
        "priority": 4,
        "pipeline": "both",
        "tags": ["saas", "player", "render"],
    },
    "remotion-studio": {
        "category": "product_saas_ui",
        "priority": 3,
        "pipeline": "both",
        "tags": ["preview", "studio"],
    },
    "remotion-docs": {
        "category": "product_saas_ui",
        "priority": 2,
        "pipeline": "both",
        "tags": ["docs", "reference"],
    },
    "remotion-license": {
        "category": "product_saas_ui",
        "priority": 1,
        "pipeline": "both",
        "tags": ["license"],
    },
    "remotion-upgrade": {
        "category": "product_saas_ui",
        "priority": 1,
        "pipeline": "both",
        "tags": ["upgrade"],
    },
    "figma": {
        "category": "product_saas_ui",
        "priority": 6,
        "pipeline": "hyperframes-html",
        "tags": ["figma", "design-system", "tokens", "mockup", "brand"],
    },
    "after-effects": {
        "category": "transitions_rhythm",
        "priority": 4,
        "pipeline": "both",
        "tags": ["expressions", "inertial-bounce", "rigging", "curves"],
    },
}

SHOTCRAFT_CAT_TO_DOMAIN = {
    "opening": ("opening_hook", ["opening", "hook", "intro", "first-frame"]),
    "camera": ("transitions_rhythm", ["camera", "3d-camera", "zoom", "flyover", "parallax"]),
    "data": ("data_charts_metrics", ["data", "charts", "metrics", "gauge", "timeline", "statistika"]),
    "effects": ("color_look_grade", ["effects", "glow", "hud", "spotlight", "scanline", "impact"]),
    "interaction": ("product_saas_ui", ["ui", "interaction", "cursor", "typing", "theme-switch", "pill"]),
    "outro": ("logo_brand_reveal", ["outro", "lockup", "logo-morph", "brand", "cta"]),
    "rhythm": ("transitions_rhythm", ["rhythm", "beat-cut", "split-screen", "speed-ramp", "pacing"]),
    "transition": ("transitions_rhythm", ["transition", "wipe", "flip", "iris", "mosaic"]),
    "typography": ("kinetic_typography", ["typography", "text", "headline", "typewriter", "word-relay"]),
    "ui-entrance": ("product_saas_ui", ["ui-entrance", "cards", "carousel", "stack", "assemble"]),
}

SHOTCRAFT_SUMMARIES: dict[str, str] = {
    "basic-3d-scene": "Cards placed in 3D space with camera flying cleanly between nodes before pulling to full overview.",
    "crash-zoom-punch": "Fast 6-frame crash zoom punch onto a hero card with elastic overshoot or heavy impact shake.",
    "cursor-flyover": "Full-page overview followed by smooth cursor-guided zoom stops with ripple click highlights.",
    "depth-layer-moves": "Three-speed parallax layer glide creating crisp foreground/background spatial depth.",
    "graze-face-tour": "Low-angle surface flyover across floating typography and layered shadows over a hero UI plane.",
    "overhead-camera-moves": "Top-down tilt reveal or tabletop card array drop diving directly into the featured hero.",
    "space-camera-moves": "3D exploded layer separation along Z-axis or smooth drone-dive landing onto centerpiece.",
    "steep-tilt-glide": "60-degree perspective surface gliding past a fixed camera with floating labels settling into place.",
    "tension-camera-moves": "Bullet-time slow orbit around frozen climax moment or dramatic pull-back isolation reveal.",
    "terminal-3d": "Three angled terminal windows in 3D space with typewriter CLI commands and flying result lines.",
    "before-after-slider-scrub": "Interactive split slider sweeping rapidly then slowly across Before/After product states.",
    "chart-live-moves": "Live oscilloscope curve drawing with peak spikes, or unit-dot swarm regrouping into data bars.",
    "gauge-readout-moves": "Radial dial needle sweeping full arc for ignition self-test before locking cleanly on true KPI.",
    "scroll-brake-moves": "High-speed feed scroll with exponential braking onto a highlighted feature + corner lock brackets.",
    "timeline-travel": "Horizontal ruler camera travel passing milestone badges with crisp snap stops on key releases.",
    "assemble-then-type-flyin": "Dark architectural grid snapping wireframe blocks first, then flying 3D typography onto labels.",
    "aurora-bloom-bg-flip": "Warm ambient aurora glow rising over light neutral surface, then darkening cleanly for contrast hold.",
    "brand-frame-snap": "Bold brand-colored outer border frame snapping colors on beat to unify multi-chapter scenes.",
    "fui-hud-moves": "Four L-shaped corner targeting reticles flying in from edges with tight overshoot lock onto target.",
    "glow-flyline-moves": "Luminous ambient bokeh orbs paired with glowing Bezier arc flylines connecting nodes.",
    "icon-performance-moves": "Playful icon squash-and-stretch attention bounce before camera locks onto the feature badge.",
    "impact-feedback": "Frame-freeze hit counter or bold radial impact burst lines emphasizing key numerical milestone.",
    "light-play-moves": "Moving directional spotlight sweep across headline copy and crisp specular glass sheen pass.",
    "radial-ripple-phone-chips": "Concentric sand-toned breathing ripple rings framing a central mockup with floating spring badges.",
    "riso-print-hits": "Bold poster risograph split-channel chromatic snap lockup on heavy headline landing frame.",
    "scan-bracket-sweep": "Corner viewfinder brackets framing content while a luminous scanner sweep analyzes key details.",
    "scanline-annotate-focus": "Vertical scanline triggering spring brackets and monospace telemetry callouts across sections.",
    "scanline-assemble-flyin": "Blueprint wireframe grid swept by a light beam that materializes finished cards along its path.",
    "slam-entrance-moves": "High-energy perspective slam entrance with radial impact shockwave on bold numbers or titles.",
    "spotlight-sweep-moves": "Dramatic spotlight illumination waking dark UI panels cleanly left-to-right on beat.",
    "autolayout-gap-dial": "Dynamic spacing dial showing linked blocks expanding and compressing smoothly around a parameter.",
    "canvas-materialize-moves": "Table row or prompt pill detaching along a smooth Bezier arc to become a rich visual card.",
    "chip-grid-single-select-blackout": "Staggered pill grid where selected chip snaps high-contrast active while siblings dim.",
    "collab-cursor-moves": "Multi-user labeled cursors drifting, typing, and converging smoothly around an interactive workspace.",
    "glass-pill-dictation-typing": "Translucent glass prompt pill popping in with warm inner accent glow and rhythmic dictation typing.",
    "hashtag-to-pill-materialize": "Typed keyword cutting crisply into a hero capsule badge before transforming into full showcase view.",
    "picker-carousel-feature-cycle": "Vertical slot-style wheel scrolling options through a fixed center focus lens with depth falloff.",
    "segmented-thumb-hero": "Oversized segmented control toggle sliding crisply between product modes under cursor tap.",
    "theme-switch-moves": "Diagonal theme sweep or expanding palette ripple switching light/dark modes in one smooth beat.",
    "type-and-filter": "Live search typing filtering a dense card wall down to one gleaming hero card.",
    "voice-waveform-live": "Responsive multi-bar equalizer waveform reacting live to spoken voiceover before compact submit.",
    "brand-ink-open": "Precision architectural crosshair lines drawing in, stamping bold wordmark and clean tagline hold.",
    "crane-rise-reveal": "Close-up detail opening rising along vertical axis as full dashboard/world widens into view.",
    "dataviz-landscape-open": "Flowing glowing data streams converging toward main artery with floating coordinate callouts.",
    "fracture": "5x5 3D tiled fragments rotating smoothly into full poster lockup, holding title, then spinning away.",
    "icon-field-colorize": "Soft ambient icon field waking outward into vibrant brand hues around emerging centerpiece.",
    "letterspace-materialize": "Staggered hairline slots opening as wide-tracked display lettering tightens crisply into title lockup.",
    "magician-card-flourish": "Geometric wireframe line fanning smoothly into curved layered cards around a dark stage.",
    "orbit-ring-title-open": "Glowing angled elliptical orbit rings spinning swiftly into halo behind crisp emerging title.",
    "spotlight-hero-card": "Twin spotlight beams illuminating rising rounded hero surface before floating UI overlays dock.",
    "stroke-segment-build": "Dark minimal stroke path drafting clean geometric contour before warm accent fill blooms.",
    "text-as-mask": "Gigantic display typography acting as a live animated window mask revealing vibrant imagery inside.",
    "grain-dissolve": "Crisp analog film-grain dissolve melting typography into clean endcard stillness.",
    "logo-shrink-wordmark-lockup": "Enlarged emblem tightening cleanly into final brand mark beside crisp slide-out wordmark.",
    "neon-triple-marquee": "Three tilted kinetic brand marquee bands streaking across dark closing frame around lockup.",
    "outro-group-photo-launch": "Grid mosaic exploding smoothly from brand center into vibrant showcase wall with bottom CTA pill.",
    "ui-strip-away-outro": "Active UI panels stripping cleanly away leaving serene luminous logo mark and domain URL.",
    "ui-to-brand-morph": "Final product interface morphing smoothly across concentric rings into sovereign logo reveal.",
    "beat-cut-moves": "Tight 2-frame impact cuts alternating crisp feature closeups in lockstep with musical snare hits.",
    "beat-step-list-theme-cycle": "Numbered list steps cycling bold dark/light/brand backgrounds smoothly on every musical bar.",
    "panel-grid-moves": "Expanding modular bento grid cells dividing and morphing asynchronously across clean dividers.",
    "quad-split-parallel-scenes": "Single screen splitting crisply into 2x2 parallel synchronized views showcasing workflow variety.",
    "rhythm-interrupt-moves": "Deliberate rhythmic freeze or tempo drop just before maximum-impact visual payoff.",
    "sakuga-timing-shift": "Crisp stepped hold-and-snap animation accenting key impact moments like classic cel motion.",
    "speed-ramp-freeze": "Rapid motion rush ramping smoothly into slow-motion hero inspection before resuming velocity.",
    "trailer-grammar-moves": "Three-act teaser arc: silent intrigue hook -> rapid rhythmic montage -> sovereign closing mark.",
    "bottom-push-stack-wipe": "Full-width upward stack wipe pushing next bright chapter seamlessly over previous card.",
    "card-flip-reveal": "3D Y-axis card flip rotating front metric tile smoothly into detailed showcase back face.",
    "card-flock-tumble": "Staggered flock of angled feature cards tumbling cleanly in 3D space between scenes.",
    "circle-match-iris": "Circular geometric iris punch expanding cleanly from a dot or dial into full next scene.",
    "gradient-transition": "Silky translucent gradient veil gliding edge-to-edge to bridge two distinct visual moods.",
    "line-carry-transition": "Continuous accent hairline carried from outgoing element right into incoming frame structure.",
    "mosaic-reframe": "Animated multi-pane split reframe rearranging collage tiles into fresh layout focus.",
    "page-turn-transitions": "Crisp editorial paper fold or directional curtain turning smoothly to next story beat.",
    "print-texture-transitions": "Tactile halftone / warm paper texture wipe bridging editorial storytelling moments.",
    "shot-transitions": "Clean whip-pan, Z-punch zoom, and seamless orbital continuity bridges between camera cuts.",
    "tear-streak-transitions": "High-speed horizontal light-streak tear cut separating intense promo beats.",
    "transition-hidden-cut": "Seamless occlusion cut masked behind a sliding foreground card or object pass.",
    "transition-travel": "Visual anchor gliding directly from hero state into miniature badge inside next composition.",
    "white-flash-logo-simplify-cut": "Clean luminance flash dissolving busy scene straight into razor-sharp minimal brand logo.",
    "wipe-transitions": "Sharp directional curtain wipe with staggered text counter-motion for high-pace reels.",
    "blur-slide": "Kinetic words sliding inward while gaussian blur sharpens cleanly on landing frame.",
    "brace-expand": "Delicate curly braces or brackets sliding outward to reveal glowing highlighted centerpiece copy.",
    "countdown-arc-scatter": "Large circular progress ring sweeping rapidly through bold numbers before scattering cleanly.",
    "document-typewriter-reveal": "Crisp document cursor typing real insight line-by-line with subtle highlight sweep.",
    "flying-words": "Key statement words orbiting cleanly along Z-depth spiral before snapping readable center.",
    "glitch-cycle": "Micro chromatic glitch step cycling rapid noun/adjective swap cleanly on beat.",
    "gradient-word-sweep": "Luminous gradient highlight sweeping word-by-word across key statement for vocal sync.",
    "lead-word-zoom-assemble": "Anchor headline word snapping focus first while supporting phrase slides neatly alongside.",
    "marker-underline-title": "Hand-drawn highlighter stroke or accent underline wiping energetically under hero keyword.",
    "outline-word-fill": "Hollow outlined display letters flooding cleanly with bold brand color on key beat.",
    "paper-title-card": "Warm editorial paper card floating with subtle drop shadow and crisp serif/sans hierarchy.",
    "pill-chip-slot-cycle-handled": "Rotating pill chip cycling distinct benefits inside a glowing capsule badge slot.",
    "pill-slot-cycle": "Compact rounded word slot swapping dynamic use-cases smoothly above static headline.",
    "text-column-converge": "Dual flanking descriptor columns sweeping inward to lock cleanly around central focal word.",
    "title-demote-to-label": "Hero title shrinking smoothly from center stage into a refined persistent top-corner kicker.",
    "type-assembly-moves": "Scattered typographic glyphs converging along arcs into crisp balanced display lockup.",
    "type-entrance-moves": "Clean masked line-up, blur rise, and variable-weight breath typography entrances.",
    "type-rhythm-sync": "Staccato word bursts scaled rhythmically to spoken cadence or percussive downbeat.",
    "typewriter-moves": "Crisp blinking-caret terminal or editorial typing cadence revealing structured insights.",
    "vertical-word-roll-blur-cycle": "Slot-drum vertical word roller cycling sharp power verbs inside a headline sentence.",
    "word-relay-filmstrip": "Continuous horizontal ticker of crisp words pausing intentionally on key focal term.",
    "word-relay-geometry": "Typography anchored cleanly alongside orbiting geometric shapes passing baton shot-to-shot.",
    "avatar-bracket-carousel": "Portrait/avatar cards sliding through glowing corner focus brackets for testimonial beats.",
    "bezier-source-converge-merge": "Multiple input cards flowing along glowing curved Bezier channels into one unified outcome.",
    "card-stack": "3D angled fanned deck shuffling smoothly forward card-by-card on beat.",
    "carousel-3d": "Cylindrical 3D showcase carousel orbiting product/feature panels smoothly past camera front.",
    "cloner-depth-echo": "Layered depth-echo clones rippling outward behind primary hero object or UI card.",
    "deck-deal-flyin": "Tactile cards dealing swiftly across workspace grid like a curated storyboard spread.",
    "doc-park-left-pill-deal": "Tall showcase panel sliding aside smoothly to deal crisp numbered benefit pills alongside.",
    "draw-svg-trace": "Animated glowing dash tracing along connector lines linking multi-step workflow boxes.",
    "element-body-moves": "Modular card shells entering cleanly first followed rapidly by staggered inner badges and stats.",
    "integration-hub-map": "Central brand hub surrounded by radial orbital satellite icons connected with pulsing lines.",
    "list-reveal": "Clean staggered feature checklist lighting up icon checkmarks one row per beat.",
    "list-stack-press": "Stacked option rows pressing gently down on selection while expanding active detail strip.",
    "neon-frame-forerun": "Glowing neon perimeter stroke racing ahead of card fill to pre-announce incoming showcase.",
    "neon-frame-orbit-drop": "Floating luminous frame orbiting smoothly into rest position around media showcase.",
    "page-waterfall-wall": "Diagonal waterfall cascade of rich visual tiles panning smoothly behind clean headline.",
    "product-card-progressive-assemble": "E-commerce/product card assembling step-by-step: photo -> title -> price badge -> CTA pill.",
    "radial-wave": "Clean concentric pulse wave expanding across feature nodes simultaneously.",
    "research-card-stack-scroll": "Deep stacked editorial cards gliding upward cleanly with subtle scale-down stack depth.",
    "row-embed": "Compact strip row expanding smoothly in height to embed rich nested chart/photo preview.",
    "value-stagger-gradient": "Step value cards ascending with subtle warm gradient sheen highlighting final ROI row.",
    "wall-reveal-moves": "Camera sweeping outward across a rich multi-card showcase gallery wall before focusing back.",
}


def clean_text(s: str, max_len: int = 135) -> str:
    s = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", s)
    s = re.sub(r"[`*_>#]+", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    if len(s) > max_len:
        s = s[: max_len - 1].rstrip() + "…"
    return s


def read_frontmatter_and_summary(md_path: Path) -> tuple[str, str]:
    txt = md_path.read_text(encoding="utf-8", errors="ignore")[:4000]
    name = md_path.stem
    desc = ""
    if txt.startswith("---"):
        parts = txt.split("---", 2)
        if len(parts) >= 3:
            fm = parts[1]
            m_name = re.search(r"(?m)^name:\s*['\"]?(.+?)['\"]?\s*$", fm)
            if m_name:
                name = m_name.group(1).strip()
            m_desc = re.search(r"(?m)^description:\s*['\"]?(.+?)['\"]?\s*$", fm)
            if m_desc:
                desc = m_desc.group(1).strip()
            txt_body = parts[2]
        else:
            txt_body = txt
    else:
        txt_body = txt

    if not desc:
        in_fence = False
        for line in txt_body.splitlines():
            l = line.strip()
            if l.startswith("```"):
                in_fence = not in_fence
                continue
            if (
                in_fence
                or not l
                or l.startswith("#")
                or l.startswith("---")
                or l.startswith("|")
                or l.startswith("<!--")
                or l.startswith("<")
                or l.startswith("npx ")
                or l.endswith("/")
                or len(l) < 18
            ):
                continue
            desc = l
            break

    # Strip boilerplate opener from iart-ai skills so the summary is punchy
    desc = re.sub(r"^This skill should be used when the user asks to\s*", "Best for: ", desc, flags=re.I)
    return clean_text(name, 60), clean_text(desc, 135)


def title_from_slug(slug: str) -> str:
    words = slug.replace("_", "-").split("-")
    acronyms = {"3d", "2d", "ui", "ux", "svg", "cli", "api", "fps", "60fps", "hud", "fui", "saas", "ai", "kpi", "bg", "cta"}
    out = []
    for w in words:
        lw = w.lower()
        if lw in acronyms:
            out.append(lw.upper())
        elif lw:
            out.append(lw.capitalize())
    return " ".join(out)


def infer_tags_from_slug(slug: str, extra: list[str]) -> list[str]:
    parts = [p.lower() for p in re.split(r"[-_/]", slug) if len(p) >= 2]
    merged: list[str] = []
    for t in parts + extra:
        lt = t.lower().strip()
        if lt and lt not in merged:
            merged.append(lt)
    return merged[:14]


def main() -> None:
    entries: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    def add_entry(entry: dict[str, Any]) -> None:
        eid = entry["id"]
        if eid in seen_ids:
            return
        seen_ids.add(eid)
        entries.append(entry)

    # 1. Index ALL 59 top-level skills
    top_dirs = sorted(d for d in os.listdir(SKILLS_DIR) if (SKILLS_DIR / d).is_dir())
    for skill_name in top_dirs:
        skill_md = SKILLS_DIR / skill_name / "SKILL.md"
        if not skill_md.exists():
            continue
        meta = TOP_SKILL_META.get(skill_name, {"category": "product_saas_ui", "priority": 5, "pipeline": "both", "tags": []})
        _, summary = read_frontmatter_and_summary(skill_md)
        add_entry({
            "id": skill_name,
            "parentSkill": skill_name,
            "category": meta["category"],
            "kind": "skill",
            "title": title_from_slug(skill_name),
            "summary": summary or f"Core {title_from_slug(skill_name)} workflow and guidelines.",
            "tags": infer_tags_from_slug(skill_name, meta.get("tags", [])),
            "relPath": f"{skill_name}/SKILL.md",
            "pipeline": meta.get("pipeline", "both"),
            "priority": meta.get("priority", 5),
        })

        # Index internal references/*.md of iart-ai and core skills
        refs_dir = SKILLS_DIR / skill_name / "references"
        if refs_dir.is_dir() and skill_name not in {"video-shotcraft", "hyperframes", "hyperframes-cli", "threejs-cinematic-scenes", "remotion-to-hyperframes", "real-sound", "ffmpeg-skill"}:
            for ref_md in sorted(refs_dir.glob("*.md")):
                slug = ref_md.stem
                _, r_summary = read_frontmatter_and_summary(ref_md)
                add_entry({
                    "id": f"{skill_name}/{slug}",
                    "parentSkill": skill_name,
                    "category": meta["category"],
                    "kind": "recipe",
                    "title": f"{title_from_slug(skill_name)}: {title_from_slug(slug)}",
                    "summary": r_summary or f"Runnable cookbook recipes for {title_from_slug(slug)}.",
                    "tags": infer_tags_from_slug(f"{skill_name}-{slug}", meta.get("tags", [])),
                    "relPath": f"{skill_name}/references/{ref_md.name}",
                    "pipeline": meta.get("pipeline", "hyperframes-html"),
                    "priority": max(meta.get("priority", 5) - 1, 3),
                })

    # 2. Index threejs-cinematic-scenes sub-modules cleanly
    threejs_map = {
        "post-chain": ("threejs_3d_cinema", 10, "ACESFilmic tone mapping, dual-threshold UnrealBloomPass, vignette, grain film-lens post chain.", ["post-chain", "acesfilmic", "bloom", "grain", "vignette", "dof", "3d"]),
        "hero-materials": ("threejs_3d_cinema", 9, "Sculptural PBR clearcoat glass, obsidian, brushed bronze, matte gold, and fabric materials.", ["materials", "pbr", "glass", "gold", "clearcoat", "metallic", "3d"]),
        "sky-clouds-atmosphere": ("threejs_3d_cinema", 9, "13-degree golden-hour directional sun, Fresnel atmosphere rim, volumetric FBM sky & stars.", ["sky", "clouds", "atmosphere", "golden-hour", "sun", "stars", "space", "3d"]),
        "terrain-vegetation": ("threejs_3d_cinema", 8, "Procedural terrain heightfields, rock outcrops, architectural courtyards, stylized organic forms.", ["terrain", "mountain", "landscape", "architecture", "tog", "samarqand", "3d"]),
        "vehicles-life": ("threejs_3d_cinema", 7, "Procedural geometric vehicles, kinetic rings, orbiting satellites, and environmental life motion.", ["vehicles", "objects", "car", "craft", "motion", "3d"]),
        "trailer-music-sound": ("audio_sfx_post", 9, "Multi-beat WebGL trailer pacing arc synced to whoosh/riser/impact cues and music bars.", ["trailer", "music", "beats", "riser", "impact", "pacing"]),
        "offline-render": ("audio_sfx_post", 7, "Deterministic frame-stepped WebGL capture and clean BT.709 color encode pipeline.", ["offline", "render", "bt709", "frames", "deterministic"]),
    }
    for mod, (cat, prio, summ, tags) in threejs_map.items():
        rel = f"threejs-cinematic-scenes/references/{mod}.md"
        if (SKILLS_DIR / rel).exists():
            add_entry({
                "id": f"threejs-cinematic-scenes/{mod}",
                "parentSkill": "threejs-cinematic-scenes",
                "category": cat,
                "kind": "recipe",
                "title": f"Three.js Cinema: {title_from_slug(mod)}",
                "summary": summ,
                "tags": tags,
                "relPath": rel,
                "pipeline": "hyperframes-html",
                "priority": prio,
            })

    # 3. Index hyperframes types, core guides, and 13 frame-presets
    hf_types = {
        "3d": ("threejs_3d_cinema", 10, "HyperFrames 3D type guide: orbiting WebGL hero object over matte dark/warm stage + sparse typography.", ["3d", "webgl", "threejs", "product", "object"]),
        "launch": ("product_saas_ui", 10, "HyperFrames Launch type guide: crisp product showcase cards, stats counter, feature beat cadence.", ["launch", "product", "promo", "saas", "reklama", "showcase"]),
        "explainer": ("explainer_diagram_iso", 10, "HyperFrames Explainer type guide: clear concept hook -> visual diagram/steps -> takeaway.", ["explainer", "tushuntir", "steps", "concept", "qanday"]),
        "data": ("data_charts_metrics", 9, "HyperFrames Data type guide: animated KPI figures, animated bars/curves, high contrast stat cards.", ["data", "charts", "kpi", "numbers", "statistika", "raqam"]),
        "vertical": ("social_reels_countdown", 10, "HyperFrames 9:16 Vertical type guide: safe margins, giant punchy headline, fast 1.5s first hook.", ["vertical", "9:16", "reels", "shorts", "tiktok", "mobil"]),
        "music": ("transitions_rhythm", 8, "HyperFrames Music type guide: beat-locked visual shifts, kinetic lyrics/titles, waveform energy.", ["music", "beat", "lyrics", "rhythm", "audio-viz"]),
        "character": ("explainer_diagram_iso", 7, "HyperFrames Character guide: expressive character/mascot SVG framing & conversational beat pacing.", ["character", "mascot", "avatar", "story"]),
    }
    for t_name, (cat, prio, summ, tags) in hf_types.items():
        rel = f"hyperframes/references/types/{t_name}.md"
        if (SKILLS_DIR / rel).exists():
            add_entry({
                "id": f"hyperframes/types/{t_name}",
                "parentSkill": "hyperframes",
                "category": cat,
                "kind": "type-playbook",
                "title": f"HyperFrames Type: {title_from_slug(t_name)}",
                "summary": summ,
                "tags": tags,
                "relPath": rel,
                "pipeline": "hyperframes-html",
                "priority": prio,
            })

    hf_refs = {
        "motion": ("transitions_rhythm", 9, "GSAP timeline easing, stagger rules, zero-opacity overlap prevention, snappy entrances."),
        "look": ("color_look_grade", 9, "Contrast typography, restrained palette discipline, layered backdrop atmosphere, visual hierarchy."),
        "overlays": ("color_look_grade", 8, "Subtle editorial badges, film grain, corner kickers, non-intrusive HUD annotations."),
        "sound": ("audio_sfx_post", 9, "Audio-first cut pacing, risers, whooshes, -15 LUFS loudness balance."),
        "captions": ("kinetic_typography", 8, "Readable phrase-timed captions inside lower safe-zone without overlapping cards."),
        "path-tracing": ("logo_brand_reveal", 8, "SVG stroke-dashoffset path draw-on mechanics for logos, connectors, and maps."),
    }
    for r_name, (cat, prio, summ) in hf_refs.items():
        rel = f"hyperframes/references/{r_name}.md"
        if (SKILLS_DIR / rel).exists():
            add_entry({
                "id": f"hyperframes/{r_name}",
                "parentSkill": "hyperframes",
                "category": cat,
                "kind": "recipe",
                "title": f"HyperFrames Core: {title_from_slug(r_name)}",
                "summary": summ,
                "tags": infer_tags_from_slug(f"hyperframes-{r_name}", []),
                "relPath": rel,
                "pipeline": "hyperframes-html",
                "priority": prio,
            })

    for frame_md in sorted((SKILLS_DIR / "hyperframes" / "assets" / "frame-presets").glob("*/FRAME.md")):
        preset = frame_md.parent.name
        _, p_sum = read_frontmatter_and_summary(frame_md)
        add_entry({
            "id": f"hyperframes/preset/{preset}",
            "parentSkill": "hyperframes",
            "category": "color_look_grade",
            "kind": "preset",
            "title": f"Frame Preset: {title_from_slug(preset)}",
            "summary": p_sum or f"Editorial frame preset style ({preset}) with curated typography and surfaces.",
            "tags": infer_tags_from_slug(f"preset-{preset}", ["frame", "style", "look", "theme"]),
            "relPath": f"hyperframes/assets/frame-presets/{preset}/FRAME.md",
            "pipeline": "hyperframes-html",
            "priority": 6,
        })

    # 4. Index remotion-maps engines (cesium, mapbox, maplibre, maptiler, static-map)
    for tech in ["cesium", "mapbox", "maplibre", "maptiler", "static-map"]:
        rel = f"remotion-maps/techniques/{tech}/TECHNIQUE.md"
        if (SKILLS_DIR / rel).exists():
            add_entry({
                "id": f"remotion-maps/{tech}",
                "parentSkill": "remotion-maps",
                "category": "map_travel_geo",
                "kind": "recipe",
                "title": f"Map Technique: {title_from_slug(tech)}",
                "summary": f"Cartographic camera flyover, route line animation & marker styling via {tech}.",
                "tags": ["map", "route", "geo", "xarita", "travel", tech],
                "relPath": rel,
                "pipeline": "hyperframes-html",
                "priority": 8,
            })

    # 5. Index key remotion-markup techniques
    rm_subs = {
        "3d": ("threejs_3d_cinema", 7, "Camera framing, lighting rigs, and depth-sorted meshes for 3D motion."),
        "audio-visualization": ("audio_sfx_post", 8, "Reactive frequency spectrum bars and bass-driven pulse animations."),
        "effects": ("color_look_grade", 8, "Shader/Canvas visual effects: bloom, vignette, chromatic shift, glow."),
        "light-leaks": ("color_look_grade", 7, "Warm organic cinematic light-leak bridge transitions between scenes."),
        "text-highlights": ("kinetic_typography", 8, "Hand-drawn box, underline, circle, and bracket highlight annotations over copy."),
        "transitions": ("transitions_rhythm", 8, "Structured scene transition patterns: slide, wipe, flip, clock, iris."),
        "arabic-text": ("kinetic_typography", 6, "Right-to-left & diacritic-safe word splitting rules for non-Latin scripts."),
    }
    for sub, (cat, prio, summ) in rm_subs.items():
        rel = f"remotion-markup/{sub}.md"
        if (SKILLS_DIR / rel).exists():
            add_entry({
                "id": f"remotion-markup/{sub}",
                "parentSkill": "remotion-markup",
                "category": cat,
                "kind": "recipe",
                "title": f"Motion Markup: {title_from_slug(sub)}",
                "summary": summ,
                "tags": infer_tags_from_slug(sub, ["motion", "markup"]),
                "relPath": rel,
                "pipeline": "both",
                "priority": prio,
            })

    # 6. Index video-shotcraft sequences & ALL 124 categorized shot cards cleanly
    sc_extra = {
        "sequences/promo-energy-arc": ("opening_hook", 10, "Full 15-60s launch energy arc: quiet hook -> hero establish -> rising feature steps -> brand peak."),
        "aesthetic-rules": ("color_look_grade", 9, "Production aesthetic discipline: high focal clarity, balanced contrast, zero generic filler."),
        "music-beat-sync": ("transitions_rhythm", 9, "Beat-grid alignment math syncing key transitions and kinetic hits to exact bar subdivisions."),
    }
    for sub, (cat, prio, summ) in sc_extra.items():
        rel = f"video-shotcraft/references/{sub}.md"
        if (SKILLS_DIR / rel).exists():
            add_entry({
                "id": f"shotcraft/{sub}",
                "parentSkill": "video-shotcraft",
                "category": cat,
                "kind": "recipe",
                "title": f"ShotCraft: {title_from_slug(sub.split('/')[-1])}",
                "summary": summ,
                "tags": infer_tags_from_slug(sub, ["shotcraft", "promo", "arc"]),
                "relPath": rel,
                "pipeline": "hyperframes-html",
                "priority": prio,
            })

    for shot_md in sorted(glob.glob(str(SKILLS_DIR / "video-shotcraft/references/shots/**/*.md"), recursive=True)):
        p = Path(shot_md)
        if p.name == "ATTRIBUTION.md":
            continue
        sc_cat = p.parent.name
        slug = p.stem
        domain_cat, extra_tags = SHOTCRAFT_CAT_TO_DOMAIN.get(sc_cat, ("product_saas_ui", []))
        summ = SHOTCRAFT_SUMMARIES.get(slug) or f"{title_from_slug(slug)} shot pattern ({sc_cat})."
        prio = 9 if slug in {
            "orbit-ring-title-open", "brand-ink-open", "crane-rise-reveal", "spotlight-hero-card",
            "crash-zoom-punch", "cursor-flyover", "depth-layer-moves", "chart-live-moves",
            "gauge-readout-moves", "before-after-slider-scrub", "timeline-travel", "glass-pill-dictation-typing",
            "ui-to-brand-morph", "logo-shrink-wordmark-lockup", "gradient-word-sweep", "marker-underline-title",
            "card-flip-reveal", "circle-match-iris", "carousel-3d", "card-stack", "product-card-progressive-assemble",
            "integration-hub-map", "bezier-source-converge-merge", "vertical-word-roll-blur-cycle",
        } else 7
        add_entry({
            "id": f"shotcraft/{sc_cat}/{slug}",
            "parentSkill": "video-shotcraft",
            "category": domain_cat,
            "kind": "shot-card",
            "title": f"{title_from_slug(sc_cat)}: {title_from_slug(slug)}",
            "summary": clean_text(summ, 130),
            "tags": infer_tags_from_slug(slug, extra_tags + [sc_cat]),
            "relPath": f"video-shotcraft/references/shots/{sc_cat}/{p.name}",
            "pipeline": "hyperframes-html",
            "priority": prio,
        })

    # Compute summary stats
    by_cat: dict[str, int] = {c["id"]: 0 for c in CATEGORIES}
    for e in entries:
        by_cat[e["category"]] = by_cat.get(e["category"], 0) + 1

    catalog = {
        "version": 1,
        "installedSkillFolders": len(top_dirs),
        "totalEntries": len(entries),
        "categoryCounts": by_cat,
        "categories": CATEGORIES,
        "entries": entries,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {OUT_PATH.relative_to(ROOT)}: {len(top_dirs)} skill folders -> {len(entries)} catalog entries")
    for k, v in by_cat.items():
        print(f"  {k}: {v}")


if __name__ == "__main__":
    main()
