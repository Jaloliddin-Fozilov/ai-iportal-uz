'use client';

import React, { useState } from 'react';
import { Check, Sparkles } from 'lucide-react';
import {
  STUDIO_TEMPLATE_CATEGORIES,
  STUDIO_TEMPLATES,
  type StudioTemplateCategory,
  type StudioTemplateDefinition,
  type StudioTemplateId,
} from '@/lib/studio/templates';

interface TemplatePreviewThumbnailProps {
  tpl: StudioTemplateDefinition;
  compact?: boolean;
}

/**
 * Miniature visual preview artboard reflecting each template's real Canvas aesthetic
 * (colors, grid/stripes/frame chrome, typography family, and badge geometry).
 */
export const TemplatePreviewThumbnail: React.FC<TemplatePreviewThumbnailProps> = ({
  tpl,
  compact = false,
}) => {
  const { palette } = tpl;

  const bgPatternStyle: React.CSSProperties = (() => {
    switch (tpl.id) {
      case 'opus-dark-keynote':
        return {
          backgroundColor: '#05070c',
          backgroundImage:
            'radial-gradient(circle at 50% 10%, rgba(56,189,248,0.22), transparent 60%), linear-gradient(rgba(148,163,184,0.12) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.12) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 16px 16px, 16px 16px',
        };
      case 'opus-art-deco':
        return {
          background:
            'repeating-conic-gradient(from -12deg at 50% 55%, rgba(212,175,55,0.14) 0deg 7deg, transparent 7deg 18deg), radial-gradient(circle at 50% 50%, #1c150c, #070504 82%)',
        };
      case 'opus-archive-lighttable':
        return {
          backgroundColor: '#eaedf1',
          backgroundImage:
            'radial-gradient(circle at 50% 48%, rgba(255,255,255,0.92), rgba(203,213,225,0.45) 75%), radial-gradient(rgba(15,23,42,0.14) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 10px 10px',
        };
      case 'opus-radar-scan':
        return {
          backgroundColor: '#03060a',
          backgroundImage:
            'conic-gradient(from 215deg at 50% 52%, rgba(34,211,238,0.24) 0deg, transparent 58deg, transparent 360deg), linear-gradient(rgba(34,211,238,0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(34,211,238,0.1) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 14px 14px, 14px 14px',
        };
      case 'opus-briefing-board':
        return {
          backgroundColor: '#f3f4f6',
          backgroundImage: 'radial-gradient(rgba(17,24,39,0.16) 1px, transparent 1px)',
          backgroundSize: '10px 10px',
        };
      default:
        break;
    }
    switch (tpl.backdropStyle) {
      case 'emerald-godrays':
        return {
          background:
            'repeating-conic-gradient(from 0deg at 50% 50%, rgba(245,158,11,0.14) 0deg 8deg, transparent 8deg 20deg), radial-gradient(circle at 50% 50%, #152b1e, #050a07 78%)',
        };
      case 'crimson-wedge':
        return {
          background:
            'linear-gradient(112deg, #fafafa 0%, #fafafa 60%, #dc2626 60.5%, #dc2626 84%, #fafafa 84.5%)',
        };
      case 'stadium-billboard':
        return {
          background: 'linear-gradient(180deg, #f3e8d2 0%, #e6d4b5 80%, #0f172a 80.5%)',
        };
      case 'saas-choreography':
        return {
          background:
            'linear-gradient(135deg, #0c1428 0%, #0c1428 34%, #f4f1ea 34.5%, #f4f1ea 66%, #d97757 66.5%, #d97757 100%)',
        };
      case 'cad-studio':
        return {
          backgroundColor: '#f0ede4',
          backgroundImage:
            'linear-gradient(rgba(29,83,92,0.18) 1px, transparent 1px), linear-gradient(90deg, rgba(29,83,92,0.18) 1px, transparent 1px)',
          backgroundSize: '14px 14px',
        };
      case 'tower-skyline':
        return {
          background: 'linear-gradient(180deg, #3b82f6 0%, #93c5fd 55%, #fde68a 75%, #334155 75.5%)',
        };
      case 'paper-dots':
        return {
          backgroundColor: palette.ground,
          backgroundImage: 'radial-gradient(rgba(24,24,27,0.16) 1px, transparent 1px)',
          backgroundSize: '8px 8px',
        };
      case 'bento-dots':
        return {
          backgroundColor: palette.ground,
          backgroundImage: 'radial-gradient(rgba(148,163,184,0.22) 1px, transparent 1px)',
          backgroundSize: '9px 9px',
        };
      case 'blueprint-cad':
        return {
          backgroundColor: palette.ground,
          backgroundImage:
            'linear-gradient(rgba(147,197,253,0.16) 1px, transparent 1px), linear-gradient(90deg, rgba(147,197,253,0.16) 1px, transparent 1px)',
          backgroundSize: '12px 12px',
        };
      case 'cyber-matrix':
        return {
          backgroundColor: palette.ground,
          backgroundImage:
            'linear-gradient(rgba(0,229,160,0.13) 1px, transparent 1px), linear-gradient(90deg, rgba(0,229,160,0.13) 1px, transparent 1px)',
          backgroundSize: '14px 14px',
        };
      case 'swiss-grid':
        return {
          backgroundColor: palette.ground,
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.09) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.09) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        };
      case 'vhs-scanlines':
        return {
          backgroundColor: palette.ground,
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(0,0,0,0.3) 0px, rgba(0,0,0,0.3) 1px, transparent 1px, transparent 3px)',
        };
      case 'sport-stripes':
        return {
          backgroundColor: palette.ground,
          backgroundImage:
            'repeating-linear-gradient(-35deg, rgba(244,63,94,0.22) 0px, rgba(244,63,94,0.22) 8px, transparent 8px, transparent 22px)',
        };
      case 'pastel-mesh':
        return {
          background: `radial-gradient(circle at 20% 20%, rgba(244,114,182,0.35), transparent 55%), radial-gradient(circle at 82% 78%, rgba(251,191,36,0.28), transparent 55%), ${palette.ground}`,
        };
      case 'neon-beams':
        return {
          background: `radial-gradient(circle at 20% 25%, rgba(217,70,239,0.4), transparent 55%), radial-gradient(circle at 85% 75%, rgba(56,189,248,0.3), transparent 55%), ${palette.ground}`,
        };
      case 'broadcast-studio':
        return {
          background: `linear-gradient(115deg, rgba(239,68,68,0.35) 0%, rgba(239,68,68,0.35) 16%, transparent 16.5%), linear-gradient(135deg, #050e1e, #0f254a)`,
        };
      case 'keynote-halo':
        return {
          background: `radial-gradient(circle at 50% 15%, #ffffff, ${palette.ground} 75%)`,
        };
      default:
        return {
          background: `radial-gradient(circle at 25% 25%, ${palette.accentSoft}, transparent 60%), radial-gradient(circle at 80% 75%, ${palette.accentSoft}, transparent 60%), ${palette.ground}`,
        };
    }
  })();

  return (
    <div
      style={bgPatternStyle}
      className={`relative w-full overflow-hidden flex flex-col items-center justify-center px-2 select-none ${
        compact ? 'h-16 rounded-lg' : 'h-24 rounded-xl'
      }`}
    >
      {/* Signature Frame Overlays */}
      {tpl.id === 'opus-dark-keynote' && (
        <div
          className="absolute inset-x-3 inset-y-2 rounded-lg border pointer-events-none"
          style={{
            borderColor: 'rgba(148,163,184,0.28)',
            background: 'linear-gradient(180deg, rgba(255,255,255,0.06), rgba(255,255,255,0.01))',
          }}
        />
      )}
      {tpl.id === 'opus-art-deco' && (
        <>
          <div
            className="absolute inset-1.5 pointer-events-none border"
            style={{ borderColor: `${palette.accent}aa` }}
          />
          <div
            className="absolute inset-2.5 pointer-events-none border"
            style={{ borderColor: `${palette.accent}55` }}
          />
        </>
      )}
      {tpl.id === 'opus-archive-lighttable' && (
        <>
          <div className="absolute inset-x-3 inset-y-2 rounded-sm border border-slate-400/70 bg-white/75 shadow-xs pointer-events-none" />
          <div
            className="absolute bottom-1.5 right-2 w-4 h-4 rounded-full border-2 pointer-events-none"
            style={{ borderColor: palette.accent, backgroundColor: 'rgba(255,255,255,0.6)' }}
          />
        </>
      )}
      {tpl.id === 'opus-radar-scan' && (
        <>
          <div
            className="absolute w-14 h-14 rounded-full border pointer-events-none opacity-45"
            style={{ borderColor: palette.accent }}
          />
          <div
            className="absolute w-8 h-8 rounded-full border border-dashed pointer-events-none opacity-55"
            style={{ borderColor: palette.accent }}
          />
          <div className="absolute top-1.5 left-1.5 w-2 h-2 border-t border-l" style={{ borderColor: palette.accent }} />
          <div className="absolute top-1.5 right-1.5 w-2 h-2 border-t border-r" style={{ borderColor: palette.accent }} />
          <div className="absolute bottom-1.5 left-1.5 w-2 h-2 border-b border-l" style={{ borderColor: palette.accent }} />
          <div className="absolute bottom-1.5 right-1.5 w-2 h-2 border-b border-r" style={{ borderColor: palette.accent }} />
        </>
      )}
      {tpl.id === 'opus-briefing-board' && (
        <>
          <div className="absolute inset-x-3 inset-y-2 rounded border border-slate-300 bg-white/85 shadow-xs pointer-events-none" />
          <div className="absolute top-1.5 left-4 w-1.5 h-1.5 rounded-full bg-red-500 shadow-xs pointer-events-none" />
          <div className="absolute bottom-2 inset-x-6 h-0.5 bg-amber-400/80 rounded-full pointer-events-none" />
        </>
      )}
      {tpl.id === 'luxury-gold' && (
        <div
          className="absolute inset-1.5 pointer-events-none border"
          style={{ borderColor: `${palette.accent}88` }}
        />
      )}
      {tpl.id === 'cyber-hud' && (
        <>
          <div className="absolute top-1.5 left-1.5 w-2.5 h-2.5 border-t-2 border-l-2" style={{ borderColor: palette.accent }} />
          <div className="absolute top-1.5 right-1.5 w-2.5 h-2.5 border-t-2 border-r-2" style={{ borderColor: palette.accent }} />
          <div className="absolute bottom-1.5 left-1.5 w-2.5 h-2.5 border-b-2 border-l-2" style={{ borderColor: palette.accent }} />
          <div className="absolute bottom-1.5 right-1.5 w-2.5 h-2.5 border-b-2 border-r-2" style={{ borderColor: palette.accent }} />
        </>
      )}
      {tpl.id === 'news-broadcast' && (
        <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 text-[7px] font-black bg-red-600 text-white tracking-wider">
          ● EFIR
        </div>
      )}
      {tpl.id === 'retro-vhs' && (
        <div className="absolute top-1.5 left-2 text-[7px] font-mono font-bold text-amber-200">
          PLAY ►
        </div>
      )}
      {tpl.id === 'blueprint-cad' && (
        <div className="absolute inset-1.5 border border-sky-300/40 pointer-events-none" />
      )}
      {tpl.id === 'top-ranking-board' && (
        <div className="absolute inset-x-3 inset-y-2 rounded border-2 border-yellow-400 bg-[#0e1a36] pointer-events-none" />
      )}
      {tpl.id === 'cad-brand-blueprint' && (
        <div className="absolute inset-x-4 inset-y-2 border border-[#1d535c]/40 bg-[#faf8f2]/90 shadow-xs pointer-events-none" />
      )}
      {tpl.id === 'tower-stats-3d' && (
        <div className="absolute bottom-2 inset-x-4 flex items-end justify-center gap-2 pointer-events-none">
          <div className="w-3 h-7 bg-emerald-500 border border-emerald-700" />
          <div className="w-3 h-10 bg-violet-500 border border-violet-700" />
          <div className="w-3 h-6 bg-amber-400 border border-amber-600" />
        </div>
      )}
      {tpl.featured && (
        <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-emerald-500 text-slate-950 text-[7px] font-black tracking-wider uppercase z-10 shadow">
          PRO
        </span>
      )}

      {/* Mini Badge */}
      <div
        className="mb-1 px-1.5 py-0.5 text-[7px] font-bold tracking-wider uppercase leading-none"
        style={{
          backgroundColor:
            tpl.cardStyle === 'editorial-ink'
              ? '#fde047'
              : tpl.cardStyle === 'luxury-hairline'
              ? 'transparent'
              : palette.accent,
          color:
            tpl.cardStyle === 'editorial-ink'
              ? '#18181b'
              : tpl.cardStyle === 'luxury-hairline'
              ? palette.accent
              : palette.ground === '#f5f5f7' || palette.ground === '#faf4f0'
              ? '#ffffff'
              : '#0b0f17',
          borderRadius: tpl.cardRadius === 0 ? '0px' : tpl.cardRadius <= 6 ? '2px' : '999px',
          border: tpl.cardStyle === 'editorial-ink' ? '1px solid #18181b' : undefined,
        }}
      >
        {tpl.categoryLabel}
      </div>

      {/* Mini Headline */}
      <div
        className={`relative z-10 text-center leading-tight truncate max-w-full ${compact ? 'text-[10px]' : 'text-xs'}`}
        style={{
          fontFamily: tpl.fontDisplay,
          fontWeight: 800,
          fontStyle: tpl.headlineItalic ? 'italic' : 'normal',
          textTransform: tpl.headlineUppercase ? 'uppercase' : 'none',
          color: tpl.id === 'top-ranking-board' ? '#facc15' : palette.ink,
          textShadow: tpl.id === 'tower-stats-3d' || tpl.id === 'top-ranking-board' ? '0 1px 3px rgba(0,0,0,0.9)' : undefined,
          textDecoration: tpl.id === 'vox-editorial' ? 'underline' : undefined,
          textDecorationColor: tpl.id === 'vox-editorial' ? '#facc15' : undefined,
          textDecorationThickness: tpl.id === 'vox-editorial' ? '3px' : undefined,
        }}
      >
        {tpl.name}
      </div>

      {/* Mini Bottom Accent Line */}
      <div
        className="mt-1.5 h-0.5 w-8 rounded-full opacity-80"
        style={{ backgroundColor: palette.accent }}
      />
    </div>
  );
};

interface TemplateGalleryProps {
  selectedId: StudioTemplateId | 'auto';
  onSelect: (id: StudioTemplateId | 'auto') => void;
  allowAuto?: boolean;
  compact?: boolean;
  onQuickStartTemplate?: (id: StudioTemplateId) => void;
}

export const TemplateGallery: React.FC<TemplateGalleryProps> = ({
  selectedId,
  onSelect,
  allowAuto = false,
  compact = false,
  onQuickStartTemplate,
}) => {
  const [category, setCategory] = useState<StudioTemplateCategory>('all');

  const filtered =
    category === 'all'
      ? STUDIO_TEMPLATES
      : category === 'featured'
      ? STUDIO_TEMPLATES.filter((t) => Boolean(t.featured))
      : STUDIO_TEMPLATES.filter((t) => t.category === category);

  return (
    <div className="space-y-3">
      {/* Category Filter Pills */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1">
        {STUDIO_TEMPLATE_CATEGORIES.map((cat) => {
          const active = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold whitespace-nowrap border transition-colors cursor-pointer ${
                active
                  ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-300'
                  : 'bg-[#161922] border-[#242937] text-slate-400 hover:text-white'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Cards Grid */}
      <div
        className={
          compact
            ? 'grid grid-cols-2 gap-2'
            : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3'
        }
      >
        {allowAuto && category === 'all' && (
          <button
            type="button"
            onClick={() => onSelect('auto')}
            className={`group text-left rounded-xl border p-2 transition-all cursor-pointer flex flex-col justify-between ${
              selectedId === 'auto'
                ? 'bg-emerald-500/10 border-emerald-400 ring-1 ring-emerald-400/30'
                : 'bg-[#111318] border-[#232836] hover:border-[#39425a]'
            }`}
          >
            <div className="h-24 rounded-xl bg-gradient-to-br from-[#162129] via-[#121620] to-[#1a1528] border border-white/10 flex flex-col items-center justify-center gap-1.5 px-2 text-center">
              <Sparkles className="w-5 h-5 text-emerald-400" />
              <span className="text-[11px] font-bold text-white">Avto Tanlov</span>
            </div>
            <div className="pt-2 px-0.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-bold text-white truncate">AI Avto Shablon</span>
                {selectedId === 'auto' && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
              </div>
              <p className="text-[10px] text-slate-400 line-clamp-1 mt-0.5">
                Mavzuga mos eng zo‘r shablonni tanlaydi
              </p>
            </div>
          </button>
        )}

        {filtered.map((tpl) => {
          const active = selectedId === tpl.id;
          return (
            <div
              key={tpl.id}
              onClick={() => onSelect(tpl.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(tpl.id);
                }
              }}
              className={`group text-left rounded-xl border p-2 transition-all cursor-pointer flex flex-col justify-between ${
                active
                  ? 'bg-emerald-500/10 border-emerald-400 ring-1 ring-emerald-400/30'
                  : 'bg-[#111318] border-[#232836] hover:border-[#3a435c]'
              }`}
            >
              <TemplatePreviewThumbnail tpl={tpl} compact={compact} />

              <div className="pt-2 px-0.5 space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <span className={`${compact ? 'text-[11px]' : 'text-xs'} font-bold text-white truncate`}>
                    {tpl.name}
                  </span>
                  {active && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                </div>
                {!compact && (
                  <p className="text-[10px] text-slate-400 line-clamp-2 leading-snug">
                    {tpl.tagline}
                  </p>
                )}
                {onQuickStartTemplate && !compact && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onQuickStartTemplate(tpl.id);
                    }}
                    className="mt-1.5 w-full py-1 rounded-lg bg-[#1a1f2b] hover:bg-emerald-500 hover:text-slate-950 text-[10px] font-semibold text-slate-300 transition-colors cursor-pointer"
                  >
                    Shablondan boshlash
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
