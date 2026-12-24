import React, { useEffect, useState, useRef } from 'react'
import { Crown, Swords, Sparkles } from 'lucide-react'
import confetti from 'canvas-confetti'
import { sounds } from '@/lib/sound'

export type TransitionVariant = 'FINAL_SWAP' | 'FINAL_SHOWDOWN'

interface PhaseTransitionOverlayProps {
  variant: TransitionVariant
  playerName?: string
  playerAvatar?: string
  showdownLimit?: number
  showdownCount?: number
  soundEnabled?: boolean
  onComplete: () => void
}

export const PhaseTransitionOverlay: React.FC<PhaseTransitionOverlayProps> = ({
  variant,
  playerName,
  playerAvatar,
  showdownLimit = 4,
  showdownCount = 0,
  soundEnabled = true,
  onComplete,
}) => {
  const [exiting, setExiting] = useState(false)
  const skipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (soundEnabled) {
      sounds.playDramaticIntro(variant === 'FINAL_SWAP' ? 'swap' : 'showdown')
    }

    confetti({
      particleCount: variant === 'FINAL_SHOWDOWN' ? 140 : 100,
      spread: 85,
      origin: { y: 0.55 },
      colors:
        variant === 'FINAL_SHOWDOWN'
          ? ['#9333ea', '#e11d48', '#fbbf24', '#ffffff']
          : ['#f59e0b', '#e11d48', '#fef08a', '#ffffff'],
    })

    const exitTimer = setTimeout(() => {
      setExiting(true)
    }, 2200)

    const doneTimer = setTimeout(() => {
      onComplete()
    }, 2650)

    return () => {
      clearTimeout(exitTimer)
      clearTimeout(doneTimer)
      if (skipTimerRef.current) {
        clearTimeout(skipTimerRef.current)
      }
    }
  }, [variant, soundEnabled, onComplete])

  const isShowdown = variant === 'FINAL_SHOWDOWN'

  return (
    <div
      onClick={() => {
        if (exiting) return
        setExiting(true)
        skipTimerRef.current = setTimeout(onComplete, 220)
      }}
      className={`fixed inset-0 z-[9998] flex items-center justify-center p-6 cursor-pointer select-none transition-opacity duration-400 ${
        exiting ? 'opacity-0' : 'opacity-100 phase-backdrop-enter'
      } ${
        isShowdown
          ? 'bg-gradient-to-br from-purple-950/95 via-stone-950/95 to-rose-950/95 backdrop-blur-md'
          : 'bg-gradient-to-br from-amber-950/95 via-stone-950/95 to-rose-950/95 backdrop-blur-md'
      }`}
    >
      {/* Ambient radial glow */}
      <div
        className={`pointer-events-none absolute h-[420px] w-[420px] rounded-full blur-3xl opacity-35 ${
          isShowdown ? 'bg-purple-500' : 'bg-amber-400'
        }`}
      />

      {/* Center Stage Card */}
      <div className="relative max-w-lg w-full text-center space-y-5 px-6 py-10 rounded-3xl border border-white/15 bg-white/5 shadow-2xl overflow-hidden backdrop-blur-sm">
        {/* Diagonal light sheen */}
        <div className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/25 to-transparent phase-light-sweep" />

        {/* Emblem with expanding shockwave rings */}
        <div className="relative mx-auto w-24 h-24 flex items-center justify-center">
          <span
            className={`absolute inset-0 rounded-3xl border-2 phase-ring-expand ${
              isShowdown ? 'border-purple-400' : 'border-amber-400'
            }`}
          />
          <span
            className={`absolute inset-0 rounded-3xl border-2 phase-ring-expand ${
              isShowdown ? 'border-rose-400' : 'border-rose-400'
            }`}
            style={{ animationDelay: '0.45s' }}
          />
          <div
            className={`relative h-24 w-24 rounded-3xl flex items-center justify-center shadow-2xl border-2 phase-emblem-slam ${
              isShowdown
                ? 'bg-gradient-to-br from-purple-500 to-rose-600 border-purple-200/70 text-white'
                : 'bg-gradient-to-br from-amber-400 to-rose-600 border-amber-200/70 text-white'
            }`}
          >
            {isShowdown ? (
              <Swords className="w-12 h-12 drop-shadow-md" />
            ) : (
              <Crown className="w-12 h-12 drop-shadow-md" />
            )}
          </div>
        </div>

        {/* Kicker */}
        <div className="phase-text-rise" style={{ animationDelay: '0.18s' }}>
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-[0.22em] px-3.5 py-1 rounded-full border ${
              isShowdown
                ? 'bg-purple-500/25 border-purple-300/40 text-purple-100'
                : 'bg-amber-500/25 border-amber-300/40 text-amber-100'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            {isShowdown ? 'FINAL SHOWDOWN' : 'THE FINAL STEAL'}
          </span>
        </div>

        {/* Main Title */}
        <h2
          className="text-3xl sm:text-5xl font-black text-white tracking-tight drop-shadow-md phase-text-rise"
          style={{ animationDelay: '0.3s' }}
        >
          {isShowdown ? '終極對決回合！' : '第 1 棒特權回合！'}
        </h2>

        {/* Subtitle / Details */}
        <div className="space-y-3 phase-text-rise" style={{ animationDelay: '0.45s' }}>
          <p className="text-sm sm:text-base text-stone-200 max-w-md mx-auto leading-relaxed">
            {isShowdown
              ? `所有「從未被搶過」禮物的玩家逆序登場！本回合搶奪上限臨時放寬至 ${showdownLimit} 次！`
              : '全員拆禮完畢！現在輪到第 1 棒行使最後的搶禮特權！'}
          </p>

          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-white/15 border border-white/20 text-white text-sm font-bold shadow-inner">
            <span className="text-xl">{playerAvatar || (isShowdown ? '⚔️' : '👑')}</span>
            <span>
              {isShowdown
                ? `共 ${showdownCount} 位玩家參戰 • 由【${playerName || '最後一棒'}】先攻`
                : `第 1 棒【${playerName || '玩家'}】準備出手`}
            </span>
          </div>
        </div>

        <p
          className="text-[11px] text-white/50 pt-2 phase-text-rise"
          style={{ animationDelay: '0.7s' }}
        >
          點擊畫面可略過
        </p>
      </div>
    </div>
  )
}
