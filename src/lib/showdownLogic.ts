import type { ActionLog, GamePhase, GameSettings, GameState, Gift, Participant, TurnState } from '@/types/game'

export type ShowdownEffect = 'victory' | 'freeze' | 'steal' | 'keep'

/**
 * Returns the effective steal limit for the current phase.
 * During FINAL_SHOWDOWN, the steal limit increases to 4 (only for that round).
 */
export function getEffectiveMaxSteals(settings: GameSettings, phase?: GamePhase): number {
  if (phase === 'FINAL_SHOWDOWN') {
    return Math.max(4, settings.maxSteals)
  }
  return settings.maxSteals
}

/**
 * Records that a participant just took a turn, updating actionSeqCounter and lastActionSeq.
 */
export function recordParticipantTurn(
  participants: Participant[],
  turnState: TurnState,
  participantId: string
): { participants: Participant[]; nextActionSeq: number } {
  const nextActionSeq = (turnState.actionSeqCounter || 0) + 1
  const updatedParticipants = participants.map((p) =>
    p.id === participantId ? { ...p, lastActionSeq: nextActionSeq } : p
  )
  return { participants: updatedParticipants, nextActionSeq }
}

/**
 * Returns participants currently holding a gift that has never been stolen (stealCount === 0),
 * ordered starting from the person who took a turn last.
 */
export function getShowdownEligibleParticipants(
  participants: Participant[],
  gifts: Gift[]
): Participant[] {
  const eligible = participants.filter((p) => {
    const heldGift = gifts.find(
      (g) => g.currentOwnerId === p.id || (p.giftId && g.id === p.giftId)
    )
    return Boolean(heldGift && heldGift.stealCount === 0)
  })

  return [...eligible].sort((a, b) => {
    const seqDiff = (b.lastActionSeq || 0) - (a.lastActionSeq || 0)
    if (seqDiff !== 0) return seqDiff
    return (b.order || 0) - (a.order || 0)
  })
}

function findNextShowdownParticipantId(
  queue: string[],
  actedIds: string[],
  participants: Participant[],
  gifts: Gift[],
  showdownLimit: number
): string | undefined {
  for (const pid of queue) {
    if (actedIds.includes(pid)) continue
    const participant = participants.find((p) => p.id === pid)
    if (!participant) continue

    const heldGift = gifts.find(
      (g) => g.currentOwnerId === pid || (participant.giftId && g.id === participant.giftId)
    )
    if (!heldGift || heldGift.stealCount !== 0) continue

    const hasStealableTarget = gifts.some(
      (g) => g.currentOwnerId !== pid && g.stealCount < showdownLimit
    )
    if (hasStealableTarget) {
      return pid
    }
  }
  return undefined
}

/**
 * Finalizes the game into FINISHED phase, syncing participant-gift pointers
 * and restoring standard maxSteals freeze status.
 */
export function finalizeGameState(
  baseState: GameState,
  gifts: Gift[],
  participants: Participant[],
  newLogs: ActionLog[]
): GameState {
  const syncedParticipants = participants.map((p) => {
    const ownedGift = gifts.find((g) => g.currentOwnerId === p.id)
    return ownedGift ? { ...p, giftId: ownedGift.id } : p
  })
  const syncedGifts = gifts.map((g) => {
    const owner = syncedParticipants.find((p) => p.giftId === g.id)
    return {
      ...g,
      currentOwnerId: owner ? owner.id : g.currentOwnerId,
      isFrozen: g.stealCount >= baseState.settings.maxSteals,
    }
  })

  return {
    ...baseState,
    phase: 'FINISHED',
    gifts: syncedGifts,
    participants: syncedParticipants,
    logs: [...newLogs, ...baseState.logs],
    turnState: {
      ...baseState.turnState,
      displacedGiftId: undefined,
      activeParticipantId: '',
      isStealReaction: false,
      lastStolenGiftId: undefined,
      lastVictimId: undefined,
      showdownQueue: undefined,
      showdownActedIds: undefined,
    },
  }
}

/**
 * Transitions from the end of regular rounds (or FINAL_SWAP) into FINAL_SHOWDOWN if enabled
 * and eligible un-stolen gift holders exist; otherwise transitions directly to FINISHED.
 */
export function enterFinalShowdownOrFinish(
  state: GameState,
  prependedLogs: ActionLog[] = [],
  now = Date.now()
): GameState {
  const isShowdownEnabled = state.settings.allowFinalShowdown !== false
  if (!isShowdownEnabled) {
    const finishLog: ActionLog = {
      id: `log_${now}_finish`,
      timestamp: now + 1,
      type: 'GAME_FINISH',
      actorName: '系統',
      message: '交換禮物完美落幕！感謝所有人的熱情參與！Merry Christmas!',
    }
    return finalizeGameState(state, state.gifts, state.participants, [finishLog, ...prependedLogs])
  }

  const showdownLimit = Math.max(4, state.settings.maxSteals)
  const showdownGifts = state.gifts.map((g) => ({
    ...g,
    isFrozen: g.stealCount >= showdownLimit,
  }))

  const eligible = getShowdownEligibleParticipants(state.participants, showdownGifts)
  const queue = eligible.map((p) => p.id)
  const firstPid = findNextShowdownParticipantId(
    queue,
    [],
    state.participants,
    showdownGifts,
    showdownLimit
  )

  if (!firstPid) {
    const finishLog: ActionLog = {
      id: `log_${now}_finish`,
      timestamp: now + 1,
      type: 'GAME_FINISH',
      actorName: '系統',
      message:
        eligible.length === 0
          ? '場上所有禮物皆已被搶奪過，無須進行終極對決，交換禮物圓滿結束！Merry Christmas!'
          : '場上已無可搶奪的禮物，交換禮物圓滿結束！Merry Christmas!',
    }
    return finalizeGameState(state, state.gifts, state.participants, [finishLog, ...prependedLogs])
  }

  const firstPlayer = state.participants.find((p) => p.id === firstPid)!
  const showdownStartLog: ActionLog = {
    id: `log_${now}_showdown_start`,
    timestamp: now + 1,
    type: 'FINAL_SHOWDOWN',
    actorId: firstPlayer.id,
    actorName: firstPlayer.name,
    message: `進入【終極對決回合】！本回合搶奪上限提升為 ${showdownLimit} 次，共有 ${eligible.length} 位持有「從未被搶過」禮物的玩家可依序搶奪（由最後行動的【${firstPlayer.name}】先發動）！`,
  }

  return {
    ...state,
    phase: 'FINAL_SHOWDOWN',
    gifts: showdownGifts,
    logs: [showdownStartLog, ...prependedLogs, ...state.logs],
    turnState: {
      ...state.turnState,
      activeParticipantId: firstPid,
      isStealReaction: false,
      displacedGiftId: undefined,
      lastStolenGiftId: undefined,
      lastVictimId: undefined,
      turnStepCount: 0,
      showdownQueue: queue,
      showdownActedIds: [],
    },
  }
}

/**
 * Executes a single decision (pass/keep or steal) during FINAL_SHOWDOWN.
 */
export function applyFinalShowdownAction(
  state: GameState,
  targetGiftId: string | null,
  now = Date.now()
): { nextState: GameState; effect: ShowdownEffect } | null {
  if (state.phase !== 'FINAL_SHOWDOWN') return null

  const activeParticipant = state.participants.find(
    (p) => p.id === state.turnState.activeParticipantId
  )
  if (!activeParticipant) return null

  const showdownLimit = Math.max(4, state.settings.maxSteals)
  const queue = state.turnState.showdownQueue || []
  const prevActedIds = state.turnState.showdownActedIds || []
  const nextActedIds = prevActedIds.includes(activeParticipant.id)
    ? prevActedIds
    : [...prevActedIds, activeParticipant.id]

  const displacedGiftId = state.turnState.displacedGiftId
  let nextGifts = [...state.gifts]
  let nextParticipants = [...state.participants]
  const logsToAdd: ActionLog[] = []

  const advanceQueueOrFinish = (
    gifts: Gift[],
    participants: Participant[],
    actedIds: string[],
    logs: ActionLog[],
    actionSeqCounter: number,
    effectOnFinish: ShowdownEffect
  ): { nextState: GameState; effect: ShowdownEffect } => {
    const nextPid = findNextShowdownParticipantId(
      queue,
      actedIds,
      participants,
      gifts,
      showdownLimit
    )

    if (nextPid) {
      const nextPlayer = participants.find((p) => p.id === nextPid)!
      logs.unshift({
        id: `log_${now}_showdown_next`,
        timestamp: now + 3,
        type: 'FINAL_SHOWDOWN',
        actorId: nextPlayer.id,
        actorName: nextPlayer.name,
        message: `終極對決下一棒：輪到持有未曾被搶過禮物的【${nextPlayer.name}】決定是否搶奪！`,
      })

      return {
        nextState: {
          ...state,
          phase: 'FINAL_SHOWDOWN',
          gifts,
          participants,
          logs: [...logs, ...state.logs],
          turnState: {
            ...state.turnState,
            activeParticipantId: nextPid,
            isStealReaction: false,
            displacedGiftId: undefined,
            lastStolenGiftId: undefined,
            lastVictimId: undefined,
            actionSeqCounter,
            showdownQueue: queue,
            showdownActedIds: actedIds,
          },
        },
        effect: effectOnFinish,
      }
    }

    logs.unshift({
      id: `log_${now}_finish`,
      timestamp: now + 3,
      type: 'GAME_FINISH',
      actorName: '系統',
      message: '終極對決圓滿結束！所有人都帶著專屬聖誕禮物滿載而歸！Merry Christmas!',
    })

    return {
      nextState: finalizeGameState(
        {
          ...state,
          turnState: {
            ...state.turnState,
            actionSeqCounter,
          },
        },
        gifts,
        participants,
        logs
      ),
      effect: 'victory',
    }
  }

  // CASE 1: Pass / Don't steal
  if (!targetGiftId) {
    if (!displacedGiftId) {
      const keptGift = nextGifts.find(
        (g) => g.currentOwnerId === activeParticipant.id || g.id === activeParticipant.giftId
      )
      logsToAdd.push({
        id: `log_${now}_showdown_keep`,
        timestamp: now,
        type: 'FINAL_SHOWDOWN',
        actorId: activeParticipant.id,
        actorName: activeParticipant.name,
        message: `【${activeParticipant.name}】選擇保留自己未曾被搶過的【${keptGift?.title || '禮物'}】！`,
      })
    } else {
      const displacedGift = nextGifts.find((g) => g.id === displacedGiftId)
      nextGifts = nextGifts.map((g) =>
        g.id === displacedGiftId ? { ...g, currentOwnerId: activeParticipant.id } : g
      )
      nextParticipants = nextParticipants.map((p) =>
        p.id === activeParticipant.id ? { ...p, giftId: displacedGiftId } : p
      )
      logsToAdd.push({
        id: `log_${now}_showdown_claim`,
        timestamp: now,
        type: 'FINAL_SHOWDOWN',
        actorId: activeParticipant.id,
        actorName: activeParticipant.name,
        message: `【${activeParticipant.name}】決定不再搶奪，收下待認領的【${displacedGift?.title || '禮物'}】！`,
      })
    }

    return advanceQueueOrFinish(
      nextGifts,
      nextParticipants,
      nextActedIds,
      logsToAdd,
      state.turnState.actionSeqCounter || 0,
      'keep'
    )
  }

  // CASE 2: Steal targetGiftId
  const targetGift = nextGifts.find((g) => g.id === targetGiftId)
  const victim = nextParticipants.find((p) => p.id === targetGift?.currentOwnerId)
  if (!targetGift || !victim) return null

  if (targetGift.stealCount >= showdownLimit) return null
  if (displacedGiftId && targetGift.id === displacedGiftId) return null
  if (
    displacedGiftId &&
    !state.settings.allowImmediateStealBack &&
    targetGift.id === state.turnState.lastStolenGiftId
  ) {
    return null
  }

  const nextDisplacedGiftId =
    displacedGiftId ||
    activeParticipant.giftId ||
    nextGifts.find((g) => g.currentOwnerId === activeParticipant.id)?.id
  const displacedGiftObj = nextGifts.find((g) => g.id === nextDisplacedGiftId)

  const newStealCount = targetGift.stealCount + 1
  const shouldFreeze = newStealCount >= showdownLimit

  nextGifts = nextGifts.map((g) => {
    if (g.id === targetGift.id) {
      return {
        ...g,
        currentOwnerId: activeParticipant.id,
        stealCount: newStealCount,
        isFrozen: shouldFreeze,
      }
    }
    if (nextDisplacedGiftId && g.id === nextDisplacedGiftId) {
      return {
        ...g,
        currentOwnerId: '',
      }
    }
    return g
  })

  const { participants: trackedParticipants, nextActionSeq } = recordParticipantTurn(
    nextParticipants,
    state.turnState,
    activeParticipant.id
  )
  nextParticipants = trackedParticipants.map((p) => {
    if (p.id === activeParticipant.id) {
      return { ...p, giftId: targetGift.id }
    }
    if (p.id === victim.id) {
      return { ...p, giftId: undefined }
    }
    return p
  })

  logsToAdd.push({
    id: `log_${now}_showdown_steal`,
    timestamp: now,
    type: 'FINAL_SHOWDOWN',
    actorId: activeParticipant.id,
    actorName: activeParticipant.name,
    targetParticipantId: victim.id,
    targetParticipantName: victim.name,
    giftId: targetGift.id,
    giftTitle: targetGift.title,
    message: !displacedGiftId
      ? `【${activeParticipant.name}】在終極對決搶奪了 ${victim.name} 的【${targetGift.title}】！(已搶奪 ${newStealCount}/${showdownLimit} 次)`
      : `【${activeParticipant.name}】反擊搶奪了 ${victim.name} 的【${targetGift.title}】！(已搶奪 ${newStealCount}/${showdownLimit} 次)`,
  })

  if (shouldFreeze) {
    logsToAdd.unshift({
      id: `log_${now}_showdown_freeze`,
      timestamp: now + 1,
      type: 'FREEZE_GIFT',
      actorId: activeParticipant.id,
      actorName: activeParticipant.name,
      giftId: targetGift.id,
      giftTitle: targetGift.title,
      message: `【${targetGift.title}】在終極對決達到 ${showdownLimit} 次上限，正式【終極冰凍鎖定】！`,
    })
  }

  // Check if victim can steal any other gift under the showdown limit
  const victimStealableGifts = nextGifts.filter((g) => {
    if (g.currentOwnerId === victim.id) return false
    if (nextDisplacedGiftId && g.id === nextDisplacedGiftId) return false
    if (g.stealCount >= showdownLimit) return false
    if (!state.settings.allowImmediateStealBack && g.id === targetGift.id) return false
    return true
  })

  if (victimStealableGifts.length > 0) {
    logsToAdd.unshift({
      id: `log_${now}_showdown_victim`,
      timestamp: now + 2,
      type: 'FINAL_SHOWDOWN',
      actorId: victim.id,
      actorName: victim.name,
      message: `【${victim.name}】的禮物被搶走了！可選擇搶其他未滿 ${showdownLimit} 次的禮物，或收下待認領的【${displacedGiftObj?.title || '禮物'}】！`,
    })

    return {
      nextState: {
        ...state,
        phase: 'FINAL_SHOWDOWN',
        gifts: nextGifts,
        participants: nextParticipants,
        logs: [...logsToAdd, ...state.logs],
        turnState: {
          ...state.turnState,
          activeParticipantId: victim.id,
          displacedGiftId: nextDisplacedGiftId,
          lastStolenGiftId: targetGift.id,
          lastVictimId: victim.id,
          isStealReaction: true,
          turnStepCount: state.turnState.turnStepCount + 1,
          actionSeqCounter: nextActionSeq,
          showdownQueue: queue,
          showdownActedIds: nextActedIds,
        },
      },
      effect: shouldFreeze ? 'freeze' : 'steal',
    }
  }

  // Victim has no stealable gifts; auto-assign displaced gift to victim and advance queue
  if (nextDisplacedGiftId) {
    nextGifts = nextGifts.map((g) =>
      g.id === nextDisplacedGiftId ? { ...g, currentOwnerId: victim.id } : g
    )
    nextParticipants = nextParticipants.map((p) =>
      p.id === victim.id ? { ...p, giftId: nextDisplacedGiftId } : p
    )
  }

  const actedWithVictim = nextActedIds.includes(victim.id)
    ? nextActedIds
    : [...nextActedIds, victim.id]

  logsToAdd.unshift({
    id: `log_${now}_showdown_autoclaim`,
    timestamp: now + 2,
    type: 'FINAL_SHOWDOWN',
    actorId: victim.id,
    actorName: victim.name,
    message: `場上已無其他未滿 ${showdownLimit} 次的禮物可搶奪，【${victim.name}】直接收下【${displacedGiftObj?.title || '禮物'}】！`,
  })

  return advanceQueueOrFinish(
    nextGifts,
    nextParticipants,
    actedWithVictim,
    logsToAdd,
    nextActionSeq,
    shouldFreeze ? 'freeze' : 'steal'
  )
}

