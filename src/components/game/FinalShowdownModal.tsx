import React, { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Swords, Sparkles, Flame, Check, Gift as GiftIcon, AlertCircle, ShieldAlert } from 'lucide-react'
import { Gift, Participant } from '@/types/game'

interface FinalShowdownModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  activeParticipant: Participant
  activeGift?: Gift
  displacedGift?: Gift
  gifts: Gift[]
  participants: Participant[]
  lastStolenGiftId?: string
  allowImmediateStealBack?: boolean
  showdownLimit: number
  onExecuteAction: (targetGiftId: string | null) => void
}

export const FinalShowdownModal: React.FC<FinalShowdownModalProps> = ({
  open,
  onOpenChange,
  activeParticipant,
  activeGift,
  displacedGift,
  gifts,
  participants,
  lastStolenGiftId,
  allowImmediateStealBack = false,
  showdownLimit,
  onExecuteAction,
}) => {
  const [selectedGiftId, setSelectedGiftId] = useState<string | null>(null)

  useEffect(() => {
    setSelectedGiftId(null)
  }, [activeParticipant?.id, displacedGift?.id, open])

  const isReaction = Boolean(displacedGift)

  // Eligible gifts that can be stolen during Final Showdown:
  // - Not owned by active participant
  // - Not the displaced gift (claimed via "不搶禮物")
  // - Not yet at the Final Showdown limit (4)
  // - Not the gift just stolen from them (when reacting, if allowImmediateStealBack is false)
  const eligibleGifts = gifts.filter((g) => {
    if (g.currentOwnerId === activeParticipant.id) return false
    if (displacedGift && g.id === displacedGift.id) return false
    if (g.stealCount >= showdownLimit) return false
    if (isReaction && !allowImmediateStealBack && lastStolenGiftId && g.id === lastStolenGiftId) {
      return false
    }
    return true
  })

  const handleDontSteal = () => {
    onExecuteAction(null)
    onOpenChange(false)
  }

  const handleSteal = () => {
    if (!selectedGiftId) return
    onExecuteAction(selectedGiftId)
    onOpenChange(false)
  }

  const getOwner = (ownerId: string) => participants.find((part) => part.id === ownerId)
  const selectedGiftObj = gifts.find((g) => g.id === selectedGiftId)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto border-stone-200 bg-white text-stone-900">
        <DialogHeader>
          <div className="flex items-center gap-2.5">
            <div
              className={`h-10 w-10 rounded-2xl flex items-center justify-center shrink-0 ${
                !isReaction ? 'bg-purple-100 text-purple-800' : 'bg-rose-100 text-rose-800'
              }`}
            >
              {!isReaction ? (
                <Swords className="w-5 h-5 text-purple-700" />
              ) : (
                <Flame className="w-5 h-5 text-rose-600 fill-rose-600" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <DialogTitle className="text-lg font-bold text-stone-900">
                  {!isReaction
                    ? `終極對決！【${activeParticipant.name}】搶禮機會`
                    : `終極對決！【${activeParticipant.name}】被搶反擊`}
                </DialogTitle>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200">
                  本回合上限 {showdownLimit} 次
                </span>
              </div>
              <DialogDescription className="text-stone-500 text-xs mt-0.5">
                {!isReaction
                  ? `你手中的禮物從未被搶過！本回合搶奪上限臨時放寬至 ${showdownLimit} 次（含原本 3 次鎖定的禮物），可選擇搶其他人的禮物或保留目前禮物！`
                  : `你的禮物在終極對決中被搶走了！你可以選擇搶場上其他未滿 ${showdownLimit} 次的禮物，或收下待認領的禮物！`}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Current / Displaced Gift status bar */}
        {!isReaction ? (
          <div className="p-3.5 rounded-xl border border-purple-200 bg-purple-50/70 space-y-1">
            <span className="text-xs font-semibold text-purple-800">
              你目前持有「從未被搶過」的禮物：
            </span>
            <h4 className="text-base font-bold text-stone-900 flex items-center gap-1.5">
              <GiftIcon className="w-4 h-4 text-purple-600" />
              {activeGift?.title || '未持有禮物'}
            </h4>
          </div>
        ) : displacedGift ? (
          <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/70 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
              <AlertCircle className="w-3.5 h-3.5 text-amber-700" />
              <span>目前場上待認領的禮物（若你選擇不搶，將直接收下此禮物）：</span>
            </div>
            <h4 className="text-base font-bold text-stone-900 flex items-center gap-1.5 pl-5">
              <GiftIcon className="w-4 h-4 text-amber-600" />
              {displacedGift.title}
            </h4>
          </div>
        ) : null}

        {/* Options */}
        <div className="space-y-3 pt-1">
          <p className="text-xs font-bold text-stone-700">請選擇你的決定：</p>

          {/* Option 1: 不搶禮物 */}
          <div
            onClick={() => setSelectedGiftId(null)}
            className={`cursor-pointer p-3.5 rounded-2xl border transition-all flex items-center justify-between ${
              selectedGiftId === null
                ? 'border-emerald-500 bg-emerald-50/80 ring-2 ring-emerald-400'
                : 'border-stone-200 bg-stone-50/50 hover:bg-stone-50'
            }`}
          >
            <div>
              <h5 className="font-bold text-sm text-stone-900 flex items-center gap-1.5">
                <Check className="w-4 h-4 text-emerald-600" />
                不搶禮物
              </h5>
              <p className="text-xs text-stone-600 mt-0.5">
                {!isReaction
                  ? `保留自己目前手中的【${activeGift?.title || '禮物'}】`
                  : `收下待認領的【${displacedGift?.title || '禮物'}】，不再搶奪其他人`}
              </p>
            </div>
            <div
              className={`h-5 w-5 rounded-full border flex items-center justify-center ${
                selectedGiftId === null ? 'border-emerald-600 bg-emerald-600' : 'border-stone-300'
              }`}
            >
              {selectedGiftId === null && <Check className="w-3 h-3 text-white font-bold" />}
            </div>
          </div>

          {/* Option 2: 搶場上未滿 4 次的禮物 */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs text-stone-600 font-semibold">
                或者，搶奪以下任一份未滿 {showdownLimit} 次的禮物：
              </p>
              {isReaction && !allowImmediateStealBack && lastStolenGiftId && (
                <span className="text-[10px] text-rose-700 flex items-center gap-1">
                  <ShieldAlert className="w-3 h-3" />
                  不可立即搶回剛被奪走的禮物
                </span>
              )}
            </div>

            {eligibleGifts.length === 0 ? (
              <p className="text-xs text-stone-400 p-3 rounded-xl border border-dashed border-stone-200 bg-stone-50 text-center">
                場上已無其他可搶奪的禮物，請選擇「不搶禮物」。
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {eligibleGifts.map((gift) => {
                  const isSelected = selectedGiftId === gift.id
                  const owner = getOwner(gift.currentOwnerId)

                  return (
                    <div
                      key={gift.id}
                      onClick={() => setSelectedGiftId(gift.id)}
                      className={`cursor-pointer p-3 rounded-2xl border transition-all flex flex-col justify-between gap-1.5 ${
                        isSelected
                          ? 'border-purple-500 bg-purple-50/90 ring-2 ring-purple-400'
                          : 'border-stone-200 bg-white hover:border-stone-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-sm text-stone-900 truncate">
                          {gift.title}
                        </span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded font-semibold shrink-0 ${
                            gift.stealCount === showdownLimit - 1
                              ? 'text-rose-800 bg-rose-100'
                              : 'text-amber-800 bg-amber-100'
                          }`}
                        >
                          搶過 {gift.stealCount}/{showdownLimit} 次
                        </span>
                      </div>
                      <span className="text-[11px] text-stone-600">
                        持有人：<strong className="text-stone-900">{owner?.name} {owner?.avatarEmoji}</strong>
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="pt-3">
          {selectedGiftId ? (
            <Button
              variant="default"
              onClick={handleSteal}
              className="w-full sm:w-auto font-bold bg-purple-600 hover:bg-purple-700 text-white shadow-xs"
            >
              <Flame className="w-4 h-4 mr-2 fill-white" />
              確認搶奪【{selectedGiftObj?.title}】
            </Button>
          ) : (
            <Button
              variant="default"
              onClick={handleDontSteal}
              className="w-full sm:w-auto font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
            >
              <Sparkles className="w-4 h-4 mr-2" />
              {!isReaction
                ? '不搶禮物（保留目前禮物）'
                : `不搶禮物（收下【${displacedGift?.title || '禮物'}】）`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

