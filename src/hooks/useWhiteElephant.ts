import { useState, useEffect, useCallback, useRef } from 'react'
import {
  GameState,
  GameSettings,
  Participant,
  Gift,
  ActionLog,
} from '@/types/game'
import { storage } from '@/services/storage'
import { sounds } from '@/lib/sound'
import { appendLiveLog } from '@/lib/logUtils'
import {
  applyFinalShowdownAction,
  enterFinalShowdownOrFinish,
  recordParticipantTurn,
} from '@/lib/showdownLogic'
import confetti from 'canvas-confetti'

const DEFAULT_SETTINGS: GameSettings = {
  title: '聖誕白象交換禮物',
  priceLimit: '約 $300 - $800 元',
  maxSteals: 3,
  allowPlayer1Swap: true,
  allowFinalShowdown: true,
  allowImmediateStealBack: false,
}

const AVATAR_EMOJIS = ['🎅', '🎄', '⛄', '🦌', '🎁', '❄️', '🔔', '🍪', '🧦', '⭐', '🕯️', '🐧', '🧤', '🎉']

export function useWhiteElephant() {
  const [game, setGame] = useState<GameState | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [snowEnabled, setSnowEnabled] = useState(true)
  const stateRef = useRef(game)
  stateRef.current = game
  const pendingLiveLogsRef = useRef<ActionLog[]>([])
  const liveLogFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Load initial active game or create a blank draft
  useEffect(() => {
    async function init() {
      try {
        const activeId = await storage.getActiveGameId()
        if (activeId) {
          const loaded = await storage.getGame(activeId)
          if (loaded) {
            if (
              loaded.phase === 'SETUP' &&
              loaded.participants.length === 0 &&
              !/^\d{5}$/.test(loaded.id)
            ) {
              const migrated = { ...loaded, id: generate5DigitRoomCode() }
              setGame(migrated)
              await storage.saveGame(migrated)
              await storage.setActiveGameId(migrated.id)
            } else {
              setGame(loaded)
            }
            setIsLoading(false)
            return
          }
        }
        // If no active game, initialize default setup
        const newGame = createInitialGameState()
        setGame(newGame)
        await storage.saveGame(newGame)
        await storage.setActiveGameId(newGame.id)
      } catch (err) {
        console.error('Failed to init game:', err)
      } finally {
        setIsLoading(false)
      }
    }
    init()
  }, [])

  // Auto-save on state change (folds any queued live emoji logs so bursts never overwrite actions)
  const saveState = useCallback(async (nextState: GameState) => {
    if (liveLogFlushTimerRef.current) {
      clearTimeout(liveLogFlushTimerRef.current)
      liveLogFlushTimerRef.current = null
    }
    let mergedLogs = nextState.logs
    if (pendingLiveLogsRef.current.length > 0) {
      const pending = pendingLiveLogsRef.current
      pendingLiveLogsRef.current = []
      for (const pendingLog of pending) {
        mergedLogs = appendLiveLog(mergedLogs, pendingLog)
      }
    }

    const stampedState: GameState = {
      ...nextState,
      logs: mergedLogs,
      updatedAt: Date.now(),
    }
    stateRef.current = stampedState
    setGame(stampedState)
    try {
      await storage.saveGame(stampedState)
      await storage.setActiveGameId(stampedState.id)
    } catch (err) {
      console.error('Failed to auto-save game:', err)
    }
  }, [])

  // Helper to record history snapshot for Undo
  const pushHistorySnapshot = (currentState: GameState): string[] => {
    const serialized = JSON.stringify({
      phase: currentState.phase,
      participants: currentState.participants,
      gifts: currentState.gifts,
      logs: currentState.logs,
      turnState: currentState.turnState,
      unopenedGiftsCount: currentState.unopenedGiftsCount,
    })
    return [...(currentState.historyStack || []).slice(-15), serialized]
  }

  function generate5DigitRoomCode(): string {
    return String(Math.floor(Math.random() * 100000)).padStart(5, '0')
  }

  function createInitialGameState(): GameState {
    const id = generate5DigitRoomCode()
    return {
      id,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      settings: { ...DEFAULT_SETTINGS, mode: 'online' },
      phase: 'SETUP',
      participants: [],
      gifts: [],
      logs: [
        {
          id: `log_${Date.now()}`,
          timestamp: Date.now(),
          type: 'GAME_START',
          actorName: '主辦人',
          message: '建立聖誕白象交換禮物聚會！',
        },
      ],
      turnState: {
        currentOrderNumber: 1,
        activeParticipantId: '',
        isStealReaction: false,
        turnStepCount: 0,
        actionSeqCounter: 0,
      },
      unopenedGiftsCount: 0,
      historyStack: [],
    }
  }

  // Create/Reset to fresh new game with empty participants
  const startNewGame = useCallback(async (customSettings?: Partial<GameSettings>) => {
    const freshGame: GameState = {
      ...createInitialGameState(),
      participants: [],
      unopenedGiftsCount: 0,
      settings: {
        ...DEFAULT_SETTINGS,
        ...customSettings,
      },
    }
    await saveState(freshGame)
    if (soundEnabled) sounds.playJingle()
  }, [saveState, soundEnabled])

  // Reset but keep participants for replaying
  const resetKeepParticipants = useCallback(async () => {
    if (!game) return
    const resetParticipants = game.participants.map((p) => ({
      ...p,
      order: 0,
      giftId: undefined,
      hasPlayed: false,
      lastActionSeq: undefined,
    }))
    const updated: GameState = {
      ...game,
      phase: 'SETUP',
      participants: resetParticipants,
      gifts: [],
      unopenedGiftsCount: resetParticipants.length,
      logs: [
        {
          id: `log_${Date.now()}`,
          timestamp: Date.now(),
          type: 'GAME_START',
          actorName: '主辦人',
          message: `重設遊戲並保留 ${resetParticipants.length} 位玩家，準備重新開始！`,
        },
      ],
      turnState: {
        currentOrderNumber: 1,
        activeParticipantId: '',
        isStealReaction: false,
        turnStepCount: 0,
        actionSeqCounter: 0,
      },
      historyStack: [],
    }
    await saveState(updated)
    if (soundEnabled) sounds.playJingle()
  }, [game, saveState, soundEnabled])

  // Update Game Settings
  const updateSettings = useCallback(async (settings: Partial<GameSettings>) => {
    if (!game) return
    const updated: GameState = {
      ...game,
      settings: { ...game.settings, ...settings },
    }
    await saveState(updated)
  }, [game, saveState])

  // Add Participant with joinedVia indicator ('online' vs 'local') and isManual flag
  const addParticipant = useCallback(async (
    name: string,
    customAvatarEmoji?: string,
    joinedVia: 'online' | 'local' = 'local',
    isManual?: boolean,
    customId?: string
  ): Promise<GameState | null> => {
    const currentGame = stateRef.current
    if (!currentGame || !name.trim()) return null
    const trimmed = name.trim()

    // Only treat as the same participant when reconnecting with the same unique customId;
    // distinct players with identical names must remain separate participants.
    const existingIndex = customId
      ? currentGame.participants.findIndex((p) => p.id === customId)
      : -1

    const participantId =
      existingIndex >= 0
        ? currentGame.participants[existingIndex].id
        : customId || `p_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`

    let updatedParticipants: Participant[]
    if (existingIndex >= 0) {
      updatedParticipants = [...currentGame.participants]
      updatedParticipants[existingIndex] = {
        ...updatedParticipants[existingIndex],
        name: trimmed,
        avatarEmoji: customAvatarEmoji || updatedParticipants[existingIndex].avatarEmoji,
        joinedVia,
      }
    } else {
      const newParticipant: Participant = {
        id: participantId,
        name: trimmed,
        order: 0,
        avatarEmoji: customAvatarEmoji || AVATAR_EMOJIS[currentGame.participants.length % AVATAR_EMOJIS.length],
        joinedVia,
        isManual,
      }
      updatedParticipants = [...currentGame.participants, newParticipant]
    }

    const joinLog: ActionLog = {
      id: `join_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: Date.now(),
      type: 'PLAYER_JOINED',
      actorId: participantId,
      actorName: trimmed,
      actorAvatarEmoji: customAvatarEmoji,
      message: `${customAvatarEmoji || '🎄'} ${trimmed} 透過手機加入遊戲！`,
    }

    const updated: GameState = {
      ...currentGame,
      participants: updatedParticipants,
      unopenedGiftsCount: updatedParticipants.length,
      logs: existingIndex >= 0 ? currentGame.logs : appendLiveLog(currentGame.logs, joinLog),
      historyStack: pushHistorySnapshot(currentGame),
    }
    await saveState(updated)
    return updated
  }, [saveState])

  // Add Participants in Batch (multiline or comma-separated)
  const addParticipantsBatch = useCallback(async (rawText: string, joinedVia: 'online' | 'local' = 'local') => {
    if (!game || !rawText.trim()) return
    const names = rawText
      .split(/[\n,，、\t]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
    if (names.length === 0) return

    const newParticipants: Participant[] = names.map((name, idx) => ({
      id: `p_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
      name,
      order: 0,
      avatarEmoji: AVATAR_EMOJIS[(game.participants.length + idx) % AVATAR_EMOJIS.length],
      joinedVia,
    }))

    const updatedParticipants = [...game.participants, ...newParticipants]
    const updated: GameState = {
      ...game,
      participants: updatedParticipants,
      unopenedGiftsCount: updatedParticipants.length,
      historyStack: pushHistorySnapshot(game),
    }
    await saveState(updated)
    if (soundEnabled) sounds.playJingle()
  }, [game, saveState, soundEnabled])

  // Remove Participant
  const removeParticipant = useCallback(async (id: string): Promise<GameState | null> => {
    const currentGame = stateRef.current
    if (!currentGame) return null
    const leaving = currentGame.participants.find((p) => p.id === id)
    const updatedParticipants = currentGame.participants.filter((p) => p.id !== id)

    const leaveLog: ActionLog | null = leaving
      ? {
          id: `leave_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          timestamp: Date.now(),
          type: 'CHAT_MESSAGE',
          actorName: leaving.name,
          actorAvatarEmoji: leaving.avatarEmoji,
          message: `${leaving.avatarEmoji || '👋'} ${leaving.name} 離開了遊戲`,
        }
      : null

    const updated: GameState = {
      ...currentGame,
      participants: updatedParticipants,
      unopenedGiftsCount: updatedParticipants.length,
      logs: leaveLog ? appendLiveLog(currentGame.logs, leaveLog) : currentGame.logs,
      historyStack: pushHistorySnapshot(currentGame),
    }
    await saveState(updated)
    return updated
  }, [saveState])

  // Clear Participants (by mode: 'local' or 'online', or all)
  const clearParticipants = useCallback(async (mode?: 'online' | 'local') => {
    if (!game) return
    const updatedParticipants = mode
      ? game.participants.filter((p) =>
          mode === 'online' ? p.joinedVia !== 'online' : p.joinedVia === 'online'
        )
      : []
    const updated: GameState = {
      ...game,
      participants: updatedParticipants,
      unopenedGiftsCount: updatedParticipants.length,
      historyStack: pushHistorySnapshot(game),
    }
    await saveState(updated)
  }, [game, saveState])

  // Draw Turn Order (Random shuffle & assign 1 to N)
  const drawTurnOrder = useCallback(async (activeMode?: 'online' | 'local') => {
    if (!game) return
    const currentMode = activeMode || game.settings.mode || 'online'
    const targetParticipants = game.participants.filter((p) =>
      currentMode === 'online' ? p.joinedVia === 'online' : p.joinedVia !== 'online'
    )
    if (targetParticipants.length < 2) return

    // Shuffle participants randomly
    const shuffled = [...targetParticipants]
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
    }

    const assigned = shuffled.map((p, idx) => ({
      ...p,
      order: idx + 1,
      giftId: undefined,
      hasPlayed: false,
      lastActionSeq: undefined,
    }))

    const firstPlayer = assigned.find((p) => p.order === 1)!

    const log: ActionLog = {
      id: `log_${Date.now()}`,
      timestamp: Date.now(),
      type: 'DRAW_ORDER',
      actorName: '系統抽籤',
      message: `完成了順序抽籤！共 ${assigned.length} 位玩家，由第 1 棒【${firstPlayer.name}】開場拆禮物！`,
    }

    const updated: GameState = {
      ...game,
      settings: {
        ...game.settings,
        mode: currentMode,
      },
      phase: 'DRAWING',
      participants: assigned,
      gifts: [],
      unopenedGiftsCount: assigned.length,
      logs: [log, ...game.logs],
      turnState: {
        currentOrderNumber: 1,
        activeParticipantId: firstPlayer.id,
        isStealReaction: false,
        turnStepCount: 0,
        actionSeqCounter: 0,
      },
      historyStack: pushHistorySnapshot(game),
    }

    await saveState(updated)

    if (soundEnabled) sounds.playVictory()
    confetti({
      particleCount: 100,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#e11d48', '#22c55e', '#fbbf24', '#ffffff'],
    })
  }, [game, saveState, soundEnabled])

  // Officially start playing the game after viewing the drawn order
  const startPlayingGame = useCallback(async () => {
    if (!game) return
    const firstPlayer = game.participants.find((p) => p.order === 1)
    const log: ActionLog = {
      id: `log_${Date.now()}`,
      timestamp: Date.now(),
      type: 'GAME_START',
      actorName: '遊戲正式開始',
      message: `白象交換禮物正式開始囉！第 1 棒【${firstPlayer?.name || '玩家 1'}】請拆開第一份全新禮物！`,
    }

    const updated: GameState = {
      ...game,
      phase: 'PLAYING',
      logs: [log, ...game.logs],
      turnState: {
        ...game.turnState,
        currentOrderNumber: 1,
        activeParticipantId: firstPlayer?.id || '',
        isStealReaction: false,
        turnStepCount: 0,
      },
      historyStack: pushHistorySnapshot(game),
    }

    await saveState(updated)
    if (soundEnabled) sounds.playJingle()
  }, [game, saveState, soundEnabled])

  // Return to setup phase if needed
  const backToSetup = useCallback(async () => {
    if (!game) return
    const updated: GameState = {
      ...game,
      phase: 'SETUP',
      historyStack: pushHistorySnapshot(game),
    }
    await saveState(updated)
  }, [game, saveState])

  // Advance turn to next scheduled player, or trigger Final Swap / Finished
  const advanceTurn = useCallback((
    currentState: GameState,
    currentScheduledOrder: number
  ): GameState => {
    const nextOrder = currentScheduledOrder + 1
    const totalParticipants = currentState.participants.length

    if (nextOrder > totalParticipants) {
      // All scheduled players went!
      // Check if Player 1 gets a final swap
      if (currentState.settings.allowPlayer1Swap) {
        const player1 = currentState.participants.find((p) => p.order === 1)
        const log: ActionLog = {
          id: `log_${Date.now()}`,
          timestamp: Date.now(),
          type: 'FINAL_SWAP',
          actorName: player1?.name || '第 1 棒',
          message: `所有人都已完成回合！進入最後高潮：第 1 棒【${player1?.name}】獲得最終搶禮特權！`,
        }
        return {
          ...currentState,
          phase: 'FINAL_SWAP',
          logs: [log, ...currentState.logs],
          turnState: {
            ...currentState.turnState,
            currentOrderNumber: 1,
            activeParticipantId: player1?.id || '',
            isStealReaction: false,
            turnStepCount: 0,
            displacedGiftId: undefined,
            lastStolenGiftId: undefined,
          },
        }
      } else {
        return enterFinalShowdownOrFinish(currentState)
      }
    }

    // Move to next player
    const nextPlayer = currentState.participants.find((p) => p.order === nextOrder)!
    return {
      ...currentState,
      turnState: {
        currentOrderNumber: nextOrder,
        activeParticipantId: nextPlayer.id,
        isStealReaction: false,
        turnStepCount: 0,
        lastStolenGiftId: undefined,
        lastVictimId: undefined,
      },
    }
  }, [])

  // Open an unopened gift from the central pile
  const openGift = useCallback(async (data: {
    title: string
    description?: string
    tags?: string[]
    imageUrl?: string
  }) => {
    if (!game) return
    const activeParticipant = game.participants.find(
      (p) => p.id === game.turnState.activeParticipantId
    )
    if (!activeParticipant) return

    const giftId = `gift_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`
    const newGift: Gift = {
      id: giftId,
      title: data.title.trim() || '神秘聖誕禮物',
      description: data.description?.trim(),
      tags: data.tags || [],
      imageUrl: data.imageUrl,
      currentOwnerId: activeParticipant.id,
      stealCount: 0,
      isFrozen: false,
      openedAtRound: game.turnState.currentOrderNumber,
    }

    const { participants: trackedParticipants, nextActionSeq } = recordParticipantTurn(
      game.participants,
      game.turnState,
      activeParticipant.id
    )
    const updatedParticipants = trackedParticipants.map((p) => {
      if (p.id === activeParticipant.id) {
        return { ...p, giftId, hasPlayed: true }
      }
      return p
    })

    const log: ActionLog = {
      id: `log_${Date.now()}`,
      timestamp: Date.now(),
      type: 'OPEN_GIFT',
      actorId: activeParticipant.id,
      actorName: activeParticipant.name,
      giftId,
      giftTitle: newGift.title,
      message: `${activeParticipant.name} 從中央禮物堆拆開了全新禮物：【${newGift.title}】！`,
    }

    const intermediateState: GameState = {
      ...game,
      participants: updatedParticipants,
      gifts: [...game.gifts, newGift],
      unopenedGiftsCount: Math.max(0, game.unopenedGiftsCount - 1),
      logs: [log, ...game.logs],
      turnState: {
        ...game.turnState,
        actionSeqCounter: nextActionSeq,
      },
      historyStack: pushHistorySnapshot(game),
    }

    // If opening was part of a steal reaction or standard turn, opening ends that branch!
    // Turn advances to the next scheduled order
    const nextState = advanceTurn(intermediateState, game.turnState.currentOrderNumber)
    await saveState(nextState)

    if (soundEnabled) sounds.playJingle()
    confetti({
      particleCount: 50,
      spread: 60,
      origin: { y: 0.7 },
      colors: ['#22c55e', '#fbbf24', '#ffffff'],
    })
  }, [game, advanceTurn, saveState, soundEnabled])

  // Steal an opened gift from another player
  const stealGift = useCallback(async (targetGiftId: string) => {
    if (!game) return
    const activeParticipant = game.participants.find(
      (p) => p.id === game.turnState.activeParticipantId
    )
    const targetGift = game.gifts.find((g) => g.id === targetGiftId)
    if (!activeParticipant || !targetGift) return

    if (targetGift.isFrozen) {
      alert('這份禮物已被冰凍鎖定，不能再被搶奪囉！')
      return
    }

    const victim = game.participants.find((p) => p.id === targetGift.currentOwnerId)
    if (!victim) return

    const newStealCount = targetGift.stealCount + 1
    const shouldFreeze = newStealCount >= game.settings.maxSteals

    // Update gift owner and steal count
    const updatedGifts = game.gifts.map((g) => {
      if (g.id === targetGiftId) {
        return {
          ...g,
          currentOwnerId: activeParticipant.id,
          stealCount: newStealCount,
          isFrozen: shouldFreeze,
        }
      }
      return g
    })

    // Update participants: active participant gets targetGift, victim loses it
    const { participants: trackedParticipants, nextActionSeq } = recordParticipantTurn(
      game.participants,
      game.turnState,
      activeParticipant.id
    )
    const updatedParticipants = trackedParticipants.map((p) => {
      if (p.id === activeParticipant.id) {
        return { ...p, giftId: targetGiftId, hasPlayed: true }
      }
      if (p.id === victim.id) {
        return { ...p, giftId: undefined }
      }
      return p
    })

    const logsToAdd: ActionLog[] = [
      {
        id: `log_${Date.now()}_steal`,
        timestamp: Date.now(),
        type: 'STEAL_GIFT',
        actorId: activeParticipant.id,
        actorName: activeParticipant.name,
        targetParticipantId: victim.id,
        targetParticipantName: victim.name,
        giftId: targetGift.id,
        giftTitle: targetGift.title,
        message: `${activeParticipant.name} 搶奪了 ${victim.name} 的【${targetGift.title}】！(已搶奪 ${newStealCount}/${game.settings.maxSteals} 次)`,
      },
    ]

    if (shouldFreeze) {
      logsToAdd.unshift({
        id: `log_${Date.now()}_freeze`,
        timestamp: Date.now() + 1,
        type: 'FREEZE_GIFT',
        actorId: activeParticipant.id,
        actorName: activeParticipant.name,
        giftId: targetGift.id,
        giftTitle: targetGift.title,
        message: `【${targetGift.title}】已達到 ${game.settings.maxSteals} 次搶奪上限，正式被【冰凍鎖定】！`,
      })
    }

    // Now it's the victim's turn to react!
    const nextState: GameState = {
      ...game,
      participants: updatedParticipants,
      gifts: updatedGifts,
      logs: [...logsToAdd, ...game.logs],
      turnState: {
        ...game.turnState,
        activeParticipantId: victim.id,
        isStealReaction: true,
        lastStolenGiftId: targetGiftId,
        lastVictimId: victim.id,
        turnStepCount: game.turnState.turnStepCount + 1,
        actionSeqCounter: nextActionSeq,
      },
      historyStack: pushHistorySnapshot(game),
    }

    await saveState(nextState)

    if (soundEnabled) {
      if (shouldFreeze) sounds.playFreeze()
      else sounds.playSteal()
    }
  }, [game, saveState, soundEnabled])

  // Final steal chain action (Player 1 or chained victims)
  const executeFinalSwap = useCallback(async (targetGiftId: string | null) => {
    const currentGame = stateRef.current || game
    if (!currentGame || currentGame.phase !== 'FINAL_SWAP') return

    const activeParticipant =
      currentGame.participants.find((p) => p.id === currentGame.turnState.activeParticipantId) ||
      currentGame.participants.find((p) => p.order === 1)
    if (!activeParticipant) return

    let nextGifts = [...currentGame.gifts]
    let nextParticipants = [...currentGame.participants]
    const logsToAdd: ActionLog[] = []
    const isPlayer1 = activeParticipant.order === 1
    const displacedGiftId = currentGame.turnState.displacedGiftId

    // Helper to transition to Final Showdown (if enabled & eligible) or finish the game
    const completeFinalSwapAndContinue = (
      gifts: Gift[],
      participants: Participant[],
      logs: ActionLog[],
      actionSeqCounter: number
    ): GameState => {
      const syncedParticipants = participants.map((p) => {
        const ownedGift = gifts.find((g) => g.currentOwnerId === p.id)
        return ownedGift ? { ...p, giftId: ownedGift.id } : p
      })
      const syncedGifts = gifts.map((g) => {
        const owner = syncedParticipants.find((p) => p.giftId === g.id)
        return owner ? { ...g, currentOwnerId: owner.id } : g
      })

      const stateAfterSwap: GameState = {
        ...currentGame,
        gifts: syncedGifts,
        participants: syncedParticipants,
        turnState: {
          ...currentGame.turnState,
          actionSeqCounter,
        },
        historyStack: pushHistorySnapshot(currentGame),
      }

      return enterFinalShowdownOrFinish(stateAfterSwap, logs)
    }

    // CASE 1: Active participant chooses NOT to steal ("不搶禮物")
    if (!targetGiftId) {
      const { participants: trackedParticipants, nextActionSeq } = recordParticipantTurn(
        nextParticipants,
        currentGame.turnState,
        activeParticipant.id
      )
      nextParticipants = trackedParticipants

      if (!displacedGiftId) {
        // Player 1 didn't steal; keeps their own gift
        const p1Gift = currentGame.gifts.find((g) => g.id === activeParticipant.giftId || g.currentOwnerId === activeParticipant.id)
        logsToAdd.push({
          id: `log_${Date.now()}_keep`,
          timestamp: Date.now(),
          type: 'FINAL_SWAP',
          actorId: activeParticipant.id,
          actorName: activeParticipant.name,
          message: `第 1 棒【${activeParticipant.name}】決定不搶禮物，保留自己手中的【${p1Gift?.title || '禮物'}】！`,
        })
      } else {
        // A victim whose gift was stolen chooses not to steal; receives the displaced gift!
        const displacedGift = nextGifts.find((g) => g.id === displacedGiftId)
        nextGifts = nextGifts.map((g) => {
          if (g.id === displacedGiftId) {
            return { ...g, currentOwnerId: activeParticipant.id }
          }
          return g
        })
        nextParticipants = nextParticipants.map((p) => {
          if (p.id === activeParticipant.id) {
            return { ...p, giftId: displacedGiftId }
          }
          return p
        })

        logsToAdd.push({
          id: `log_${Date.now()}_keep`,
          timestamp: Date.now(),
          type: 'FINAL_SWAP',
          actorId: activeParticipant.id,
          actorName: activeParticipant.name,
          message: `【${activeParticipant.name}】決定不搶禮物，收下待認領的【${displacedGift?.title || '禮物'}】！`,
        })
      }

      const finalState = completeFinalSwapAndContinue(
        nextGifts,
        nextParticipants,
        logsToAdd,
        nextActionSeq
      )
      await saveState(finalState)

      if (finalState.phase === 'FINISHED') {
        if (soundEnabled) sounds.playVictory()
        confetti({
          particleCount: 150,
          spread: 90,
          origin: { y: 0.5 },
          colors: ['#e11d48', '#22c55e', '#fbbf24', '#38bdf8', '#ffffff'],
        })
      } else {
        if (soundEnabled) sounds.playJingle()
      }
      return
    }

    // CASE 2: Active participant chooses to STEAL targetGiftId
    const targetGift = currentGame.gifts.find((g) => g.id === targetGiftId)
    const victim = currentGame.participants.find((p) => p.id === targetGift?.currentOwnerId)
    if (!targetGift || !victim) return

    // If there wasn't a displaced gift yet (Player 1's initial steal), Player 1's gift becomes displaced
    const nextDisplacedGiftId = displacedGiftId || activeParticipant.giftId || currentGame.gifts.find(g => g.currentOwnerId === activeParticipant.id)?.id
    const displacedGiftObj = currentGame.gifts.find((g) => g.id === nextDisplacedGiftId)

    const newStealCount = (targetGift.stealCount || 0) + 1
    const shouldFreeze = newStealCount >= currentGame.settings.maxSteals

    // Update gifts:
    // targetGift -> activeParticipant
    // displacedGift -> pool (currentOwnerId = '')
    nextGifts = nextGifts.map((g) => {
      if (g.id === targetGift.id) {
        return {
          ...g,
          currentOwnerId: activeParticipant.id,
          stealCount: newStealCount,
          isFrozen: shouldFreeze,
        }
      }
      if (g.id === nextDisplacedGiftId) {
        return {
          ...g,
          currentOwnerId: '',
        }
      }
      return g
    })

    // Update participants:
    // activeParticipant -> targetGift
    // victim -> undefined (waiting to steal or claim displaced gift)
    const { participants: trackedParticipants, nextActionSeq } = recordParticipantTurn(
      nextParticipants,
      currentGame.turnState,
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
      id: `log_${Date.now()}_steal`,
      timestamp: Date.now(),
      type: 'FINAL_SWAP',
      actorId: activeParticipant.id,
      actorName: activeParticipant.name,
      targetParticipantId: victim.id,
      targetParticipantName: victim.name,
      giftId: targetGift.id,
      giftTitle: targetGift.title,
      message: isPlayer1
        ? `第 1 棒【${activeParticipant.name}】發動最終特權，搶奪了 ${victim.name} 的【${targetGift.title}】！(已搶奪 ${newStealCount}/${currentGame.settings.maxSteals} 次)`
        : `【${activeParticipant.name}】發動反擊，搶奪了 ${victim.name} 的【${targetGift.title}】！(已搶奪 ${newStealCount}/${currentGame.settings.maxSteals} 次)`,
    })

    if (shouldFreeze) {
      logsToAdd.unshift({
        id: `log_${Date.now()}_freeze`,
        timestamp: Date.now() + 1,
        type: 'FREEZE_GIFT',
        actorId: activeParticipant.id,
        actorName: activeParticipant.name,
        giftId: targetGift.id,
        giftTitle: targetGift.title,
        message: `【${targetGift.title}】已達到 ${currentGame.settings.maxSteals} 次搶奪上限，正式被【冰凍鎖定】！`,
      })
    }

    // Check if victim can steal any other gift:
    // 1. Not victim's own
    // 2. Not the displaced gift (that is claimed via "不搶")
    // 3. Not frozen
    // 4. Not the gift just stolen from them if !allowImmediateStealBack
    const stealableGifts = nextGifts.filter((g) => {
      if (g.currentOwnerId === victim.id) return false
      if (g.id === nextDisplacedGiftId) return false
      if (g.isFrozen) return false
      if (!currentGame.settings.allowImmediateStealBack && g.id === targetGift.id) return false
      return true
    })

    if (stealableGifts.length > 0) {
      // Victim gets the turn to react (steal another gift or take displaced gift)
      logsToAdd.unshift({
        id: `log_${Date.now()}_victim_turn`,
        timestamp: Date.now() + 2,
        type: 'FINAL_SWAP',
        actorId: victim.id,
        actorName: victim.name,
        message: `【${victim.name}】的禮物被搶走了！可選擇搶其他尚未冷凍的禮物，或收下待認領的【${displacedGiftObj?.title || '禮物'}】！`,
      })

      const nextState: GameState = {
        ...currentGame,
        phase: 'FINAL_SWAP',
        gifts: nextGifts,
        participants: nextParticipants,
        logs: [...logsToAdd, ...currentGame.logs],
        turnState: {
          ...currentGame.turnState,
          activeParticipantId: victim.id,
          displacedGiftId: nextDisplacedGiftId,
          lastStolenGiftId: targetGift.id,
          lastVictimId: victim.id,
          isStealReaction: true,
          turnStepCount: currentGame.turnState.turnStepCount + 1,
          actionSeqCounter: nextActionSeq,
        },
        historyStack: pushHistorySnapshot(currentGame),
      }

      await saveState(nextState)

      if (soundEnabled) {
        if (shouldFreeze) sounds.playFreeze()
        else sounds.playSteal()
      }
    } else {
      // No other gifts can be stolen; victim automatically receives displacedGift!
      nextGifts = nextGifts.map((g) => {
        if (g.id === nextDisplacedGiftId) {
          return { ...g, currentOwnerId: victim.id }
        }
        return g
      })
      nextParticipants = nextParticipants.map((p) => {
        if (p.id === victim.id) {
          return { ...p, giftId: nextDisplacedGiftId }
        }
        return p
      })

      logsToAdd.unshift({
        id: `log_${Date.now()}_autoclaim`,
        timestamp: Date.now() + 2,
        type: 'FINAL_SWAP',
        actorName: '系統',
        message: `場上已無其他尚未冷凍的禮物可搶奪，【${victim.name}】收下【${displacedGiftObj?.title || '禮物'}】！`,
      })

      const finalState = completeFinalSwapAndContinue(
        nextGifts,
        nextParticipants,
        logsToAdd,
        nextActionSeq
      )
      await saveState(finalState)

      if (finalState.phase === 'FINISHED') {
        if (soundEnabled) sounds.playVictory()
        confetti({
          particleCount: 150,
          spread: 90,
          origin: { y: 0.5 },
          colors: ['#e11d48', '#22c55e', '#fbbf24', '#38bdf8', '#ffffff'],
        })
      } else {
        if (soundEnabled) sounds.playJingle()
      }
    }
  }, [game, saveState, soundEnabled])

  // Final Showdown action (for holders of never-stolen gifts, with steal limit 4)
  const executeFinalShowdown = useCallback(async (targetGiftId: string | null) => {
    const currentGame = stateRef.current || game
    if (!currentGame || currentGame.phase !== 'FINAL_SHOWDOWN') return

    const result = applyFinalShowdownAction(currentGame, targetGiftId)
    if (!result) return

    const nextState: GameState = {
      ...result.nextState,
      historyStack: pushHistorySnapshot(currentGame),
    }

    await saveState(nextState)

    if (result.effect === 'victory') {
      if (soundEnabled) sounds.playVictory()
      confetti({
        particleCount: 150,
        spread: 90,
        origin: { y: 0.5 },
        colors: ['#e11d48', '#22c55e', '#fbbf24', '#38bdf8', '#ffffff'],
      })
    } else if (result.effect === 'freeze') {
      if (soundEnabled) sounds.playFreeze()
    } else if (result.effect === 'steal') {
      if (soundEnabled) sounds.playSteal()
    } else {
      if (soundEnabled) sounds.playJingle()
    }
  }, [game, saveState, soundEnabled])

  // Undo last action
  const undoLastAction = useCallback(async () => {
    if (!game || !game.historyStack || game.historyStack.length === 0) return
    const prevSnapshotStr = game.historyStack[game.historyStack.length - 1]
    const remainingStack = game.historyStack.slice(0, -1)

    try {
      const prevData = JSON.parse(prevSnapshotStr)
      const restoredState: GameState = {
        ...game,
        ...prevData,
        historyStack: remainingStack,
      }
      await saveState(restoredState)
    } catch (err) {
      console.error('Failed to undo:', err)
    }
  }, [game, saveState])

  // Export game to JSON string
  const exportGameJson = useCallback(() => {
    if (!game) return ''
    return JSON.stringify(game, null, 2)
  }, [game])

  // Import game from JSON string
  const importGameJson = useCallback(async (jsonText: string) => {
    try {
      const parsed = JSON.parse(jsonText) as GameState
      if (!parsed.id || !parsed.participants || !parsed.settings) {
        throw new Error('無效的白象遊戲檔案格式')
      }
      await saveState(parsed)
      return true
    } catch (err) {
      console.error('Import failed:', err)
      return false
    }
  }, [saveState])

  // Add live chat or emoji log from realtime player (batched for emoji bursts)
  const addLiveLog = useCallback(async (log: ActionLog) => {
    const currentGame = stateRef.current
    if (!currentGame) return

    pendingLiveLogsRef.current.push(log)

    if (log.type !== 'EMOJI_REACTION') {
      await saveState(currentGame)
      return
    }

    if (!liveLogFlushTimerRef.current) {
      liveLogFlushTimerRef.current = setTimeout(() => {
        liveLogFlushTimerRef.current = null
        const latest = stateRef.current
        if (latest && pendingLiveLogsRef.current.length > 0) {
          void saveState(latest)
        }
      }, 250)
    }
  }, [saveState])

  useEffect(() => {
    return () => {
      if (liveLogFlushTimerRef.current) {
        clearTimeout(liveLogFlushTimerRef.current)
      }
    }
  }, [])

  return {
    game,
    isLoading,
    soundEnabled,
    setSoundEnabled,
    snowEnabled,
    setSnowEnabled,
    startNewGame,
    resetKeepParticipants,
    updateSettings,
    addParticipant,
    addParticipantsBatch,
    removeParticipant,
    clearParticipants,
    drawTurnOrder,
    startPlayingGame,
    backToSetup,
    openGift,
    stealGift,
    executeFinalSwap,
    executeFinalShowdown,
    undoLastAction,
    exportGameJson,
    importGameJson,
    addLiveLog,
  }
}
