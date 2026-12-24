import React from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Gift as GiftIcon } from 'lucide-react'
import { GamePhase, GameSettings, Gift, Participant } from '@/types/game'
import { getEffectiveMaxSteals } from '@/lib/showdownLogic'

interface CurrentStandingsModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  participants: Participant[]
  gifts: Gift[]
  activeParticipantId?: string
  isStealReaction?: boolean
  displacedGiftId?: string
  myPlayerId?: string
  settings: GameSettings
  phase?: GamePhase
}

export const CurrentStandingsModal: React.FC<CurrentStandingsModalProps> = ({
  open,
  onOpenChange,
  participants,
  gifts,
  activeParticipantId,
  isStealReaction = false,
  displacedGiftId,
  myPlayerId,
  settings,
  phase,
}) => {
  const effectiveMaxSteals = getEffectiveMaxSteals(settings, phase)
  const displacedGift = displacedGiftId
    ? gifts.find((g) => g.id === displacedGiftId)
    : undefined

  const sorted = [...participants].sort((a, b) => {
    if (a.order && b.order) return a.order - b.order
    if (a.order) return -1
    if (b.order) return 1
    return 0
  })

  const isActionPhase =
    phase === 'PLAYING' || phase === 'FINAL_SWAP' || phase === 'FINAL_SHOWDOWN'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md sm:max-w-lg p-4 sm:p-5 bg-white border-stone-200 rounded-3xl text-stone-900 max-h-[85vh] flex flex-col">
        <DialogHeader className="text-left pb-2.5 border-b border-stone-100 shrink-0">
          <div className="flex items-center justify-between gap-2 pr-6">
            <div className="flex items-center gap-2">
              <GiftIcon className="w-4 h-4 text-rose-600" />
              <DialogTitle className="text-base font-extrabold text-stone-900">
                目前戰況
              </DialogTitle>
            </div>
            <span className="text-[11px] font-mono font-bold text-stone-600 bg-stone-100 px-2.5 py-0.5 rounded-full">
              {participants.length} 人
              {gifts.length > 0 ? ` • 已開 ${gifts.length} 份` : ''}
            </span>
          </div>
          <DialogDescription className="text-xs text-stone-500 pt-0.5">
            所有玩家的棒次與目前手上的禮物一覽
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-2 py-2 pr-1">
          {sorted.length === 0 ? (
            <div className="text-center py-6 text-xs text-stone-400">
              目前尚未有玩家入座
            </div>
          ) : (
            <>
              {displacedGift && (
                <div className="p-2.5 rounded-2xl border border-amber-200 bg-amber-50/80 text-xs flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-base shrink-0">🎁</span>
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold text-amber-800 block">
                        場上待認領禮物
                      </span>
                      <span className="font-bold text-stone-900 truncate block">
                        {displacedGift.title}
                      </span>
                    </div>
                  </div>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 shrink-0">
                    搶過 {displacedGift.stealCount}/{effectiveMaxSteals} 次
                  </span>
                </div>
              )}

              {sorted.map((p) => {
                const isMe = Boolean(myPlayerId && p.id === myPlayerId)
                const isActive = Boolean(isActionPhase && activeParticipantId === p.id)
                const gift = gifts.find(
                  (g) => g.currentOwnerId === p.id || (p.giftId && g.id === p.giftId)
                )

                return (
                  <div
                    key={p.id}
                    className={`p-2.5 rounded-2xl border text-xs transition-all space-y-1.5 ${isMe
                        ? 'bg-rose-50/90 border-rose-300 ring-2 ring-rose-500/25 shadow-xs'
                        : isActive
                          ? 'bg-amber-50/80 border-amber-300'
                          : 'bg-stone-50 border-stone-200'
                      }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono shrink-0">
                          {p.order > 0 ? (
                            <span
                              className={`inline-block font-extrabold px-2 py-0.5 rounded-lg text-[11px] ${isMe
                                  ? 'bg-rose-600 text-white shadow-2xs'
                                  : isActive
                                    ? 'bg-amber-500 text-white'
                                    : 'bg-white border border-stone-200 text-stone-700'
                                }`}
                            >
                              #{p.order}
                            </span>
                          ) : (
                            <span className="inline-block text-[10px] text-stone-400 bg-white border border-stone-200 px-1.5 py-0.5 rounded-lg">
                              待抽
                            </span>
                          )}
                        </span>

                        <span className="text-lg shrink-0">{p.avatarEmoji || '🎅'}</span>

                        <span
                          className={`font-bold truncate ${isMe ? 'text-rose-900 font-extrabold' : 'text-stone-900'
                            }`}
                        >
                          {p.name}
                        </span>

                        {isMe && (
                          <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-rose-600 text-white shrink-0">
                            你
                          </span>
                        )}
                        {isActive && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-500 text-white shrink-0">
                            行動中
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Player's current gift status */}
                    <div className="flex items-center justify-between gap-2 pl-1">
                      {gift ? (
                        <>
                          <span className="flex items-center gap-1.5 font-medium text-stone-800 min-w-0">
                            <span className="shrink-0">{gift.isFrozen ? '❄️' : '🎁'}</span>
                            <span className="truncate">{gift.title}</span>
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${gift.isFrozen
                                ? 'bg-cyan-100 text-cyan-800 border border-cyan-200'
                                : gift.stealCount > 0
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                          >
                            {gift.isFrozen
                              ? '已冰凍'
                              : gift.stealCount > 0
                                ? `搶過 ${gift.stealCount}/${effectiveMaxSteals} 次`
                                : '沒被搶過'}
                          </span>
                        </>
                      ) : (
                        <span className="text-[11px] text-stone-400">
                          {isActive && isStealReaction
                            ? '禮物被搶，反擊決定中'
                            : p.hasPlayed
                              ? '被搶待反擊'
                              : '尚未拆禮物'}
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

