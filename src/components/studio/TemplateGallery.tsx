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
    switch (tpl.backdropStyle) {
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
        className={`text-center leading-tight truncate max-w-full ${compact ? 'text-[10px]' : 'text-xs'}`}
        style={{
          fontFamily: tpl.fontDisplay,
          fontWeight: 800,
          fontStyle: tpl.headlineItalic ? 'italic' : 'normal',
          textTransform: tpl.headlineUppercase ? 'uppercase' : 'none',
          color: palette.ink,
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
