import React from 'react'
import { Button } from '@/components/ui/button'
import {
  Gift,
  Flame,
  RotateCcw,
  AlertTriangle,
  Sparkles,
  ChevronRight,
  ArrowRight,
  Users,
  Crown,
  Swords,
  Check,
} from 'lucide-react'
import { GameState } from '@/types/game'
import { getEffectiveMaxSteals } from '@/lib/showdownLogic'

interface TurnStatusBannerProps {
  game: GameState
  onOpenGiftClick: () => void
  onStealGiftClick: () => void
  onPassFinalRoundClick?: () => void
  onUndoClick: () => void
  onOpenParticipants: () => void
  onOpenOpenedGifts: () => void
  canSteal: boolean
}

export const TurnStatusBanner: React.FC<TurnStatusBannerProps> = ({
  game,
  onOpenGiftClick,
  onStealGiftClick,
  onPassFinalRoundClick,
  onUndoClick,
  onOpenParticipants,
  onOpenOpenedGifts,
  canSteal,
}) => {
  const activeParticipant = game.participants.find(
    (p) => p.id === game.turnState.activeParticipantId
  )
  const isFinalSwap = game.phase === 'FINAL_SWAP'
  const isFinalShowdown = game.phase === 'FINAL_SHOWDOWN'
  const isFinalPhase = isFinalSwap || isFinalShowdown

  const displacedGift = game.turnState.displacedGiftId
    ? game.gifts.find((g) => g.id === game.turnState.displacedGiftId)
    : undefined
  const activeGift = game.gifts.find(
    (g) => g.currentOwnerId === activeParticipant?.id || g.id === activeParticipant?.giftId
  )

  const isStealReaction = isFinalPhase
    ? Boolean(displacedGift)
    : game.turnState.isStealReaction
  const hasHistory = (game.historyStack || []).length > 0
  const isFirstTurn =
    game.phase === 'PLAYING' && game.turnState.currentOrderNumber === 1 && !isStealReaction

  const effectiveMaxSteals = getEffectiveMaxSteals(game.settings, game.phase)

  // Calculate next scheduled player (for PLAYING) or next showdown player (for FINAL_SHOWDOWN)
  const nextOrderNumber = game.turnState.currentOrderNumber + 1
  const nextParticipant = game.participants.find((p) => p.order === nextOrderNumber)

  // Eligible gifts that can be stolen right now
  const stealableGiftsCount = game.gifts.filter(
    (g) =>
      g.currentOwnerId !== game.turnState.activeParticipantId &&
      g.id !== game.turnState.displacedGiftId &&
      g.stealCount < effectiveMaxSteals &&
      !g.isFrozen &&
      (!isStealReaction ||
        game.settings.allowImmediateStealBack ||
        g.id !== game.turnState.lastStolenGiftId)
  ).length

  // For FINAL_SWAP: check whether passing will enter FINAL_SHOWDOWN instead of ending the game
  const showdownLimit = Math.max(4, game.settings.maxSteals)
  const simulatedGiftsAfterSwapPass = displacedGift && activeParticipant
    ? game.gifts.map((g) =>
        g.id === displacedGift.id ? { ...g, currentOwnerId: activeParticipant.id } : g
      )
    : game.gifts
  const hasFinalShowdownNext =
    isFinalSwap &&
    game.settings.allowFinalShowdown !== false &&
    simulatedGiftsAfterSwapPass.some(
      (g) =>
        g.stealCount === 0 &&
        g.currentOwnerId !== '' &&
        simulatedGiftsAfterSwapPass.some(
          (other) => other.currentOwnerId !== g.currentOwnerId && other.stealCount < showdownLimit
        )
    )

  return (
    <div className="space-y-4">
      {/* Main Turn Card */}
      <div
        className={`rounded-3xl border p-6 sm:p-7 shadow-xs text-center transition-all ${
          isStealReaction
            ? 'border-rose-300 bg-rose-50/80 ring-1 ring-rose-200'
            : isFinalSwap
            ? 'border-amber-300 bg-amber-50/70'
            : isFinalShowdown
            ? 'border-purple-300 bg-purple-50/70'
            : 'border-stone-200 bg-white'
        }`}
      >
        {/* Phase Pill */}
        <div className="flex flex-wrap items-center justify-center gap-2 mb-3">
          <span className="font-mono text-xs font-bold px-3 py-1 rounded-full bg-stone-100 text-stone-700 border border-stone-200">
            第 {activeParticipant?.order || game.turnState.currentOrderNumber} 棒 / 共{' '}
            {game.participants.length} 位
          </span>

          {isFinalSwap ? (
            isStealReaction ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full bg-rose-600 text-white shadow-2xs">
                <AlertTriangle className="w-3.5 h-3.5 text-white" />
                第 1 棒特權反擊時間
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                <Crown className="w-3.5 h-3.5 text-amber-700" />
                第 1 棒最終搶禮特權
              </span>
            )
          ) : isFinalShowdown ? (
            isStealReaction ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full bg-rose-600 text-white shadow-2xs">
                <AlertTriangle className="w-3.5 h-3.5 text-white" />
                終極對決反擊 • 上限 {effectiveMaxSteals} 次
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full bg-purple-100 text-purple-800 border border-purple-200">
                <Swords className="w-3.5 h-3.5 text-purple-700" />
                終極對決回合 • 上限 {effectiveMaxSteals} 次
              </span>
            )
          ) : isStealReaction ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full bg-rose-600 text-white shadow-2xs">
              <AlertTriangle className="w-3.5 h-3.5 text-white" />
              禮物被搶！反擊時間
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
              輪到行動
            </span>
          )}
        </div>

        {/* Current Active Player (Whoever is up) */}
        <div className="flex flex-col items-center justify-center space-y-2">
          <div className="h-20 w-20 rounded-3xl bg-stone-50 border border-stone-200 flex items-center justify-center text-4xl shadow-xs">
            {activeParticipant?.avatarEmoji || '🎅'}
          </div>

          <h2 className="text-3xl sm:text-4xl font-extrabold text-stone-900 tracking-tight">
            {activeParticipant?.name || '玩家'}
          </h2>

          <p className="text-xs sm:text-sm text-stone-500 max-w-md">
            {isFinalSwap
              ? isStealReaction
                ? '你的禮物剛剛被搶走，請選擇【收下待認領禮物】或【搶奪場上禮物】！'
                : '所有人都已拆開禮物！請選擇【保留目前禮物】或【搶奪場上禮物】'
              : isFinalShowdown
              ? isStealReaction
                ? `你的禮物剛剛被搶走，請選擇【收下待認領禮物】或【搶奪其他未滿 ${effectiveMaxSteals} 次的禮物】！`
                : `你手中的禮物從未被搶過！本回合搶奪上限提升為 ${effectiveMaxSteals} 次，請選擇保留或搶奪`
              : isStealReaction
              ? '你的禮物剛剛被搶走，請選擇拆新禮物或搶奪其他人的禮物！'
              : isFirstTurn
              ? '第 1 棒開場，請先拆開一份全新的禮物'
              : '請選擇【拆開全新禮物】或【搶奪場上禮物】'}
          </p>
        </div>

        {/* Status / Next Player Preview */}
        <div className="mt-5 pt-3.5 border-t border-stone-100 flex items-center justify-center gap-2 text-xs text-stone-500">
          {isFinalPhase ? (
            isStealReaction && displacedGift ? (
              <span className="font-semibold text-amber-800 bg-amber-50 px-3 py-1 rounded-lg border border-amber-200 flex items-center gap-1.5">
                <Gift className="w-3.5 h-3.5 text-amber-600" />
                場上待認領禮物：<strong>{displacedGift.title}</strong>
              </span>
            ) : (
              <span className="font-semibold text-stone-700 bg-stone-100 px-3 py-1 rounded-lg border border-stone-200 flex items-center gap-1.5">
                <Gift className="w-3.5 h-3.5 text-rose-500" />
                目前持有禮物：<strong>{activeGift?.title || '未持有禮物'}</strong>
                {isFinalShowdown && (
                  <span className="text-purple-700 font-bold">（從未被搶過）</span>
                )}
              </span>
            )
          ) : (
            <>
              <span>下一位順序：</span>
              {nextParticipant ? (
                <span className="font-bold text-stone-800 bg-stone-100 px-2.5 py-1 rounded-lg border border-stone-200 flex items-center gap-1">
                  <ArrowRight className="w-3 h-3 text-stone-400" />
                  第 {nextParticipant.order} 棒 • {nextParticipant.name}{' '}
                  {nextParticipant.avatarEmoji}
                </span>
              ) : (
                <span className="font-semibold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200">
                  已是最後一位玩家！後續將進入最終高潮
                </span>
              )}
            </>
          )}
        </div>

        {/* THE TWO MAIN ACTIONS (Primary Style: Solid Color w/ White Text) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6">
          {/* Action 1: Open New Gift (PLAYING) OR Keep / Claim Displaced Gift (FINAL_SWAP / FINAL_SHOWDOWN) */}
          {isFinalPhase ? (
            <button
              type="button"
              onClick={onPassFinalRoundClick}
              className="group text-left p-5 rounded-2xl transition-all flex flex-col justify-between min-h-[140px] bg-emerald-700 hover:bg-emerald-800 active:scale-[0.99] text-white shadow-md border border-emerald-600 cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <div className="h-11 w-11 rounded-xl flex items-center justify-center text-xl bg-white/20 text-white">
                  <Check className="w-5 h-5 text-white" />
                </div>
                <span className="text-xs px-2.5 py-0.5 rounded-full font-bold border bg-white/20 text-white border-white/30">
                  不搶禮物
                </span>
              </div>

              <div className="pt-3">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-xl text-white">
                    {isStealReaction ? '收下待認領禮物' : '保留目前禮物'}
                  </span>
                  <ChevronRight className="w-5 h-5 text-white/80 group-hover:text-white group-hover:translate-x-1 transition-all" />
                </div>
                <p className="text-xs text-emerald-100 mt-1">
                  {isFinalSwap
                    ? isStealReaction
                      ? `收下【${displacedGift?.title || '禮物'}】，${
                          hasFinalShowdownNext ? '進入終極對決回合' : '結束交換禮物'
                        }`
                      : `保留【${activeGift?.title || '禮物'}】，${
                          hasFinalShowdownNext ? '進入終極對決回合' : '結束交換禮物'
                        }`
                    : isStealReaction
                    ? `收下待認領的【${displacedGift?.title || '禮物'}】，不再搶奪其他人`
                    : `保留自己未曾被搶過的【${activeGift?.title || '禮物'}】`}
                </p>
              </div>
            </button>
          ) : (
            <button
              type="button"
              disabled={game.unopenedGiftsCount <= 0}
              onClick={onOpenGiftClick}
              className={`group text-left p-5 rounded-2xl transition-all flex flex-col justify-between min-h-[140px] ${
                game.unopenedGiftsCount > 0
                  ? 'bg-rose-600 hover:bg-rose-700 active:scale-[0.99] text-white shadow-md border border-rose-500 cursor-pointer'
                  : 'bg-stone-200 text-stone-400 border border-stone-200 opacity-60 cursor-not-allowed'
              }`}
            >
              <div className="flex items-center justify-between">
                <div
                  className={`h-11 w-11 rounded-xl flex items-center justify-center text-xl ${
                    game.unopenedGiftsCount > 0
                      ? 'bg-white/20 text-white'
                      : 'bg-stone-300 text-stone-400'
                  }`}
                >
                  <Gift className="w-5 h-5 text-white" />
                </div>
                <span
                  className={`text-xs px-2.5 py-0.5 rounded-full font-bold border ${
                    game.unopenedGiftsCount > 0
                      ? 'bg-white/20 text-white border-white/30'
                      : 'bg-stone-300 text-stone-500 border-stone-300'
                  }`}
                >
                  剩 {game.unopenedGiftsCount} 份未拆
                </span>
              </div>

              <div className="pt-3">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-xl text-white">
                    拆開全新禮物
                  </span>
                  <ChevronRight className="w-5 h-5 text-white/80 group-hover:text-white group-hover:translate-x-1 transition-all" />
                </div>
                <p className="text-xs text-rose-100 mt-1">
                  從中央挑選一份未開封禮物當場揭曉
                </p>
              </div>
            </button>
          )}

          {/* Action 2: Steal Opened Gift */}
          <button
            type="button"
            disabled={!canSteal}
            onClick={onStealGiftClick}
            className={`group text-left p-5 rounded-2xl transition-all flex flex-col justify-between min-h-[140px] ${
              canSteal
                ? isFinalPhase
                  ? 'bg-rose-600 hover:bg-rose-700 active:scale-[0.99] text-white shadow-md border border-rose-500 cursor-pointer'
                  : 'bg-emerald-700 hover:bg-emerald-800 active:scale-[0.99] text-white shadow-md border border-emerald-600 cursor-pointer'
                : 'bg-stone-200 text-stone-400 border border-stone-200 opacity-60 cursor-not-allowed'
            }`}
          >
            <div className="flex items-center justify-between">
              <div
                className={`h-11 w-11 rounded-xl flex items-center justify-center text-xl ${
                  canSteal ? 'bg-white/20 text-white' : 'bg-stone-300 text-stone-400'
                }`}
              >
                <Flame className="w-5 h-5 fill-current text-white" />
              </div>
              {canSteal ? (
                <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-white/20 text-white border border-white/30">
                  {stealableGiftsCount} 份可搶奪
                </span>
              ) : (
                <span className="text-xs text-stone-500">
                  {isFirstTurn ? '第 1 棒開場無法掠奪' : '場上無可搶禮物'}
                </span>
              )}
            </div>

            <div className="pt-3">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-xl text-white">
                  搶奪場上禮物
                </span>
                <ChevronRight className="w-5 h-5 text-white/80 group-hover:text-white group-hover:translate-x-1 transition-all" />
              </div>
              <p
                className={`text-xs mt-1 ${
                  canSteal
                    ? isFinalPhase
                      ? 'text-rose-100'
                      : 'text-emerald-100'
                    : 'text-stone-500'
                }`}
              >
                {isFinalShowdown
                  ? `搶奪場上未滿 ${effectiveMaxSteals} 次的禮物，讓被搶者反擊`
                  : isFinalSwap
                  ? '搶奪場上尚未冷凍的禮物，讓被搶者反擊'
                  : '奪取前面玩家已開禮物，讓被搶者反擊'}
              </p>
            </div>
          </button>
        </div>
      </div>

      {/* Secondary Information Buttons */}
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <Button
          variant="outline"
          size="sm"
          onClick={onOpenParticipants}
          className="text-xs h-9 px-3.5 border-stone-200 bg-white hover:bg-stone-50 text-stone-700 shadow-2xs"
        >
          <Users className="w-3.5 h-3.5 mr-1.5 text-stone-500" />
          查看玩家名單 ({game.participants.length})
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={onOpenOpenedGifts}
          className="text-xs h-9 px-3.5 border-stone-200 bg-white hover:bg-stone-50 text-stone-700 shadow-2xs"
        >
          <Gift className="w-3.5 h-3.5 mr-1.5 text-rose-500" />
          已開禮物清單 ({game.gifts.length})
        </Button>

        {hasHistory && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onUndoClick}
            className="text-xs h-9 px-3 text-stone-500 hover:text-stone-800"
            title="復原上一步"
          >
            <RotateCcw className="w-3.5 h-3.5 mr-1" />
            復原上一步
          </Button>
        )}
      </div>
    </div>
  )
}
