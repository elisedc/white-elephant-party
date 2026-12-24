import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { useWhiteElephant } from '@/hooks/useWhiteElephant'
import { Snowfall } from '@/components/common/Snowfall'
import { ChristmasHeader } from '@/components/common/ChristmasHeader'
import { RulesModal } from '@/components/common/RulesModal'
import { ResetGameModal } from '@/components/common/ResetGameModal'
import { RoomQrCodeModal } from '@/components/common/RoomQrCodeModal'
import { GameSetupForm } from '@/components/setup/GameSetupForm'
import { TurnStatusBanner } from '@/components/game/TurnStatusBanner'
import { LiveStreamFeed } from '@/components/game/LiveStreamFeed'
import { OpenGiftModal } from '@/components/game/OpenGiftModal'
import { StealGiftModal } from '@/components/game/StealGiftModal'
import { FinalSwapModal } from '@/components/game/FinalSwapModal'
import { FinalShowdownModal } from '@/components/game/FinalShowdownModal'
import { ParticipantsModal } from '@/components/game/ParticipantsModal'
import { OpenedGiftsModal } from '@/components/game/OpenedGiftsModal'
import { NextPlayerAnnounceModal } from '@/components/game/NextPlayerAnnounceModal'
import { DrawingRevealScreen } from '@/components/game/DrawingRevealScreen'
import { GameSummary } from '@/components/summary/GameSummary'
import { PlayerMobileView } from '@/components/player/PlayerMobileView'
import { LandingJoinScreen } from '@/components/home/LandingJoinScreen'
import { RoomRealtimeBridge } from '@/services/realtime/channel'
import { FloatingReactionsOverlay, useFloatingReactions } from '@/components/common/FloatingReactionsOverlay'
import { Button } from '@/components/ui/button'
import { Sparkles, Crown, Gift, Users, Flame, AlertCircle, Swords, RotateCcw } from 'lucide-react'
import { getEffectiveMaxSteals } from '@/lib/showdownLogic'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { GameState } from '@/types/game'

/**
 * Mobile Player Companion View
 */
function PlayerApp({
  roomId,
  onBackToLanding,
}: {
  roomId: string
  onBackToLanding?: () => void
}) {
  const bridge = useMemo(() => new RoomRealtimeBridge(roomId), [roomId])
  const [gameState, setGameState] = useState<GameState | null>(() => {
    try {
      const activeId = localStorage.getItem('white_elephant_active_game_id')
      if (activeId === roomId || !roomId) {
        const store = JSON.parse(localStorage.getItem('white_elephant_games_store_v1') || '{}')
        return store[activeId || roomId] || null
      }
    } catch {
      // ignore
    }
    return null
  })

  const [isRoomClosed, setIsRoomClosed] = useState(false)
  const [roomClosedMessage, setRoomClosedMessage] = useState('')

  useEffect(() => {
    let isCancelled = false

    const applyIncomingState = (incoming: GameState) => {
      if (incoming.isClosed) {
        setIsRoomClosed(true)
        setRoomClosedMessage('主辦人已離開或結束遊戲')
        return
      }
      setGameState((prev) => {
        if (prev && prev.id === incoming.id && (incoming.updatedAt || 0) < (prev.updatedAt || 0)) {
          return prev
        }
        return incoming
      })
    }

    // 1. Listen for state sync from host via bridge
    const unsubscribe = bridge.subscribe((msg) => {
      if (msg.type === 'SYNC_STATE' && msg.payload?.gameState) {
        applyIncomingState(msg.payload.gameState)
      } else if (msg.type === 'ROOM_CLOSED') {
        setIsRoomClosed(true)
        setRoomClosedMessage(msg.payload?.message || '主辦人已結束此局遊戲')
      }
    })

    // 2. Fetch room state via HTTP fallback immediately (instant sync for mobile devices)
    fetch(`/api/room-state?room=${encodeURIComponent(roomId)}`)
      .then((res) => res.json())
      .then((data) => {
        if (!isCancelled && data?.gameState) {
          applyIncomingState(data.gameState)
        }
      })
      .catch(() => {})

    // 3. Initial state request via bridge
    bridge.send('REQUEST_SYNC', {})

    // 4. Periodic heartbeat sync request to stay in sync
    const interval = setInterval(() => {
      if (isCancelled || isRoomClosed) return
      bridge.send('REQUEST_SYNC', {})
      fetch(`/api/room-state?room=${encodeURIComponent(roomId)}`)
        .then((res) => res.json())
        .then((data) => {
          if (!isCancelled && data?.gameState) {
            applyIncomingState(data.gameState)
          }
        })
        .catch(() => {})
    }, 2500)

    return () => {
      isCancelled = true
      unsubscribe()
      clearInterval(interval)
      bridge.destroy()
    }
  }, [bridge, roomId])

  return (
    <PlayerMobileView
      roomId={roomId}
      bridge={bridge}
      gameState={gameState}
      onBackToLanding={onBackToLanding}
      isRoomClosed={isRoomClosed}
      roomClosedMessage={roomClosedMessage}
    />
  )
}

/**
 * Host Big-Screen Interactive Game Console
 */
function HostApp({ onBackToLanding }: { onBackToLanding?: () => void }) {
  const {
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
    addLiveLog,
  } = useWhiteElephant()

  const [rulesOpen, setRulesOpen] = useState(false)
  const [resetModalOpen, setResetModalOpen] = useState(false)
  const [hostExitConfirmOpen, setHostExitConfirmOpen] = useState(false)
  const [qrModalOpen, setQrModalOpen] = useState(false)
  const [openGiftModalOpen, setOpenGiftModalOpen] = useState(false)
  const [stealGiftModalOpen, setStealGiftModalOpen] = useState(false)
  const [finalSwapModalOpen, setFinalSwapModalOpen] = useState(false)
  const [finalShowdownModalOpen, setFinalShowdownModalOpen] = useState(false)

  // Modals for secondary info
  const [participantsModalOpen, setParticipantsModalOpen] = useState(false)
  const [openedGiftsModalOpen, setOpenedGiftsModalOpen] = useState(false)

  // Auto popup announcement dialog when next scheduled player is up (not steal reactions!)
  const [announcedTurn, setAnnouncedTurn] = useState<number | null>(null)
  const [nextPlayerModalOpen, setNextPlayerModalOpen] = useState(false)

  // Google Meet style floating reactions for host screen
  const { reactions, triggerReaction } = useFloatingReactions()

  // Realtime communication bridge for remote player devices
  const bridge = useMemo(() => {
    if (!game?.id) return null
    return new RoomRealtimeBridge(game.id)
  }, [game?.id])

  const gameRef = useRef(game)
  gameRef.current = game

  const handleResetFresh = useCallback(async () => {
    if (bridge && gameRef.current) {
      const closedGame = { ...gameRef.current, isClosed: true }
      bridge.send('ROOM_CLOSED', { message: '主辦人已結束此局遊戲' })
      bridge.send('SYNC_STATE', { gameState: closedGame })
    }
    // Allow packets to flush across WS/BroadcastChannel before room code resets
    await new Promise((r) => setTimeout(r, 200))
    startNewGame()
  }, [bridge, startNewGame])

  const handleEndGameToLanding = useCallback(async () => {
    if (bridge && gameRef.current) {
      const closedGame = { ...gameRef.current, isClosed: true }
      bridge.send('ROOM_CLOSED', { message: '主辦人已結束此局遊戲' })
      bridge.send('SYNC_STATE', { gameState: closedGame })
    }
    // Allow packets to flush before unmounting HostApp
    await new Promise((r) => setTimeout(r, 200))
    startNewGame()
    onBackToLanding?.()
  }, [bridge, startNewGame, onBackToLanding])

  // Handle host leaving by closing tab, refreshing, or browser back
  useEffect(() => {
    const handleUnload = () => {
      if (bridge && gameRef.current) {
        const closedGame = { ...gameRef.current, isClosed: true }
        bridge.send('ROOM_CLOSED', { message: '主辦人已離開遊戲' })
        bridge.send('SYNC_STATE', { gameState: closedGame })
      }
    }
    window.addEventListener('beforeunload', handleUnload)
    window.addEventListener('pagehide', handleUnload)
    return () => {
      window.removeEventListener('beforeunload', handleUnload)
      window.removeEventListener('pagehide', handleUnload)
    }
  }, [bridge])

  const toSyncPayload = (g: GameState) => ({ gameState: { ...g, historyStack: [] } })

  // Sync state broadcast whenever game updates (omit host-only historyStack to keep payloads small)
  useEffect(() => {
    if (bridge && game) {
      bridge.send('SYNC_STATE', toSyncPayload(game))
    }
  }, [bridge, game])

  // Listen to remote player events (Join, Chat comment, Emoji reaction, Sync request)
  useEffect(() => {
    if (!bridge) return

    const unsubscribe = bridge.subscribe(async (msg) => {
      const currentGame = gameRef.current
      if (!currentGame) return

      if (msg.type === 'PLAYER_JOIN') {
        const { id, name, avatarEmoji } = msg.payload
        if (currentGame.phase === 'SETUP') {
          const updated = await addParticipant(name, avatarEmoji, 'online', false, id)
          if (updated) {
            bridge.send('SYNC_STATE', toSyncPayload(updated))
          }
        } else {
          // If already in PLAYING or later phase, still sync state so player companion has current view
          bridge.send('SYNC_STATE', toSyncPayload(currentGame))
        }
      } else if (msg.type === 'PLAYER_LEAVE') {
        const { id } = msg.payload
        if (currentGame.phase === 'SETUP') {
          const updated = await removeParticipant(id)
          if (updated) {
            bridge.send('SYNC_STATE', toSyncPayload(updated))
          }
        }
      } else if (msg.type === 'EMOJI_REACTION') {
        const { senderId, senderName, avatarEmoji, emoji } = msg.payload
        triggerReaction(emoji, senderName, avatarEmoji)
        addLiveLog({
          id: `emoji_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          timestamp: Date.now(),
          type: 'EMOJI_REACTION',
          actorId: senderId,
          actorName: senderName,
          actorAvatarEmoji: avatarEmoji,
          emoji,
          message: `傳送了 ${emoji}`,
        })
      } else if (msg.type === 'REQUEST_SYNC') {
        const latest = gameRef.current || currentGame
        bridge.send('SYNC_STATE', toSyncPayload(latest))
      }
    })

    return () => {
      unsubscribe()
    }
  }, [bridge, addParticipant, removeParticipant, addLiveLog, triggerReaction])

  useEffect(() => {
    if (game?.phase === 'PLAYING') {
      if (!game.turnState.isStealReaction && game.turnState.currentOrderNumber >= 2) {
        if (announcedTurn !== game.turnState.currentOrderNumber) {
          setAnnouncedTurn(game.turnState.currentOrderNumber)
          setNextPlayerModalOpen(true)
        }
      }
    } else if (game?.phase === 'SETUP' || game?.phase === 'DRAWING') {
      setAnnouncedTurn(null)
      setNextPlayerModalOpen(false)
    }
  }, [game?.phase, game?.turnState?.currentOrderNumber, game?.turnState?.isStealReaction, announcedTurn])

  // Automatically open final swap / showdown modal when active participant updates
  useEffect(() => {
    if (game?.phase === 'FINAL_SWAP') {
      setFinalSwapModalOpen(true)
    } else if (game?.phase === 'FINAL_SHOWDOWN') {
      setFinalShowdownModalOpen(true)
    }
  }, [game?.phase, game?.turnState?.activeParticipantId, game?.turnState?.displacedGiftId])

  if (isLoading || !game) {
    return (
      <div className="min-h-screen bg-[#faf7f2] flex flex-col items-center justify-center text-stone-700 space-y-3">
        <Gift className="w-8 h-8 text-rose-600 animate-bounce" />
        <p className="text-stone-600 font-semibold tracking-wide text-sm">
          載入白象交換禮物中...
        </p>
      </div>
    )
  }

  const activeParticipant = game.participants.find(
    (p) => p.id === game.turnState.activeParticipantId
  )
  const player1 = game.participants.find((p) => p.order === 1)
  const player1Gift = game.gifts.find((g) => g.id === player1?.giftId)
  const activeSwapParticipant =
    game.participants.find((p) => p.id === game.turnState.activeParticipantId) || player1
  const activeSwapGift = game.gifts.find(
    (g) => g.currentOwnerId === activeSwapParticipant?.id || g.id === activeSwapParticipant?.giftId
  )
  const displacedGift = game.turnState.displacedGiftId
    ? game.gifts.find((g) => g.id === game.turnState.displacedGiftId)
    : undefined
  const showdownLimit = getEffectiveMaxSteals(game.settings, game.phase)
  const hasHistory = (game.historyStack || []).length > 0

  // Can the active participant steal?
  const eligibleGiftsToSteal = game.gifts.filter(
    (g) =>
      g.currentOwnerId !== game.turnState.activeParticipantId &&
      !g.isFrozen &&
      (game.settings.allowImmediateStealBack || g.id !== game.turnState.lastStolenGiftId)
  )
  const canSteal = eligibleGiftsToSteal.length > 0 && (
    game.turnState.isStealReaction || game.turnState.currentOrderNumber > 1
  )

  const handleExportJson = () => {
    const jsonStr = exportGameJson()
    const blob = new Blob([jsonStr], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `white-elephant-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="h-screen flex flex-col relative bg-[#faf7f2] overflow-hidden">
      {/* Falling Snowflakes (Clean SVG) */}
      <Snowfall enabled={snowEnabled} />

      {/* Main Header */}
      <ChristmasHeader
        title={game.settings.title}
        phase={game.phase}
        snowEnabled={snowEnabled}
        onToggleSnow={() => setSnowEnabled(!snowEnabled)}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled(!soundEnabled)}
        onOpenRules={() => setRulesOpen(true)}
        onNewGame={() => setResetModalOpen(true)}
        onBackToLanding={() => setHostExitConfirmOpen(true)}
      />

      {/* Main Body */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-2.5 sm:py-3.5 flex flex-col min-h-0 overflow-y-auto">
        {/* Phase 1: SETUP */}
        {game.phase === 'SETUP' && (
          <GameSetupForm
            roomId={game.id}
            settings={game.settings}
            participants={game.participants}
            onUpdateSettings={updateSettings}
            onAddParticipant={addParticipant}
            onAddBatch={addParticipantsBatch}
            onRemoveParticipant={removeParticipant}
            onClearParticipants={clearParticipants}
            onStartDrawing={drawTurnOrder}
          />
        )}

        {/* Phase 1.5: DRAWING (Order Reveal Screen - announce game is starting) */}
        {game.phase === 'DRAWING' && (
          <DrawingRevealScreen
            participants={game.participants}
            onStartGame={startPlayingGame}
            onRedraw={() => drawTurnOrder(game.settings.mode)}
            onBackToSetup={backToSetup}
          />
        )}

        {/* Phase 2: PLAYING (Left: Main Turn & Actions, Right: Live Stream Chat Activity Feed) */}
        {game.phase === 'PLAYING' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch flex-1 min-h-0">
            {/* Left: Main Focus Stage (Whoever is up, Whoever is up next, Two Main Actions) */}
            <div className="lg:col-span-2">
              <TurnStatusBanner
                game={game}
                onOpenGiftClick={() => setOpenGiftModalOpen(true)}
                onStealGiftClick={() => setStealGiftModalOpen(true)}
                onUndoClick={undoLastAction}
                onOpenParticipants={() => setParticipantsModalOpen(true)}
                onOpenOpenedGifts={() => setOpenedGiftsModalOpen(true)}
                canSteal={canSteal}
              />
            </div>

            {/* Right: Live Stream Style Activity Log */}
            <div className="lg:col-span-1 h-full min-h-0 flex flex-col">
              <LiveStreamFeed logs={game.logs} />
            </div>
          </div>
        )}

        {/* Phase 3: FINAL_SWAP */}
        {game.phase === 'FINAL_SWAP' && activeSwapParticipant && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch flex-1 min-h-0">
            <div className="lg:col-span-2 space-y-6">
              <div className={`p-8 rounded-3xl border shadow-xs text-center space-y-4 ${
                !displacedGift
                  ? 'border-amber-300 bg-amber-50/80'
                  : 'border-rose-300 bg-rose-50/80'
              }`}>
                <span className={`text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 px-3 py-1 rounded-full border ${
                  !displacedGift
                    ? 'bg-amber-100 border-amber-200 text-amber-800'
                    : 'bg-rose-100 border-rose-200 text-rose-800'
                }`}>
                  {!displacedGift ? (
                    <Crown className="w-3.5 h-3.5 text-amber-700" />
                  ) : (
                    <Flame className="w-3.5 h-3.5 text-rose-600 fill-rose-600" />
                  )}
                  {!displacedGift
                    ? '最終搶禮特權 (The Final Steal)'
                    : '被搶反擊特權 (Steal Reaction)'}
                </span>

                <h2 className="text-3xl font-extrabold text-stone-900 tracking-tight">
                  {!displacedGift
                    ? `輪到第 1 棒【${activeSwapParticipant.name}】行使搶禮特權！`
                    : `【${activeSwapParticipant.name}】的禮物被搶走了！`}
                </h2>

                <p className="text-sm text-stone-600 max-w-md mx-auto">
                  {!displacedGift
                    ? '所有人都已拆開禮物，第 1 棒可以選擇搶其他尚未冷凍的禮物，或選擇不搶保留目前禮物！'
                    : `【${activeSwapParticipant.name}】可以選擇搶其他尚未冷凍的禮物，或選擇不搶並收下待認領禮物【${displacedGift?.title || '禮物'}】！`}
                </p>

                <div className="pt-2">
                  <Button
                    size="lg"
                    variant="default"
                    onClick={() => setFinalSwapModalOpen(true)}
                    className={`font-bold text-base h-12 px-8 text-white shadow-xs ${
                      !displacedGift
                        ? 'bg-amber-500 hover:bg-amber-600'
                        : 'bg-rose-600 hover:bg-rose-700'
                    }`}
                  >
                    {!displacedGift ? (
                      <Sparkles className="w-4 h-4 mr-2" />
                    ) : (
                      <Flame className="w-4 h-4 mr-2 fill-white" />
                    )}
                    進行搶禮決定
                  </Button>
                </div>
              </div>

              {/* Quick buttons */}
              <div className="flex items-center justify-center gap-3 text-xs">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setParticipantsModalOpen(true)}
                  className="border-stone-200 bg-white text-stone-700 shadow-2xs"
                >
                  <Users className="w-3.5 h-3.5 mr-1 text-stone-500" />
                  全體名單 ({game.participants.length})
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setOpenedGiftsModalOpen(true)}
                  className="border-stone-200 bg-white text-stone-700 shadow-2xs"
                >
                  <Gift className="w-3.5 h-3.5 mr-1 text-rose-500" />
                  已開禮物 ({game.gifts.length})
                </Button>
              </div>
            </div>

            {/* Right: Live Stream Feed */}
            <div className="lg:col-span-1 h-full min-h-0 flex flex-col">
              <LiveStreamFeed logs={game.logs} />
            </div>
          </div>
        )}

        {/* Phase 3.5: FINAL_SHOWDOWN */}
        {game.phase === 'FINAL_SHOWDOWN' && activeSwapParticipant && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch flex-1 min-h-0">
            <div className="lg:col-span-2 space-y-6">
              <div className={`p-8 rounded-3xl border shadow-xs text-center space-y-4 ${
                !displacedGift
                  ? 'border-purple-300 bg-purple-50/80'
                  : 'border-rose-300 bg-rose-50/80'
              }`}>
                <span className={`text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 px-3 py-1 rounded-full border ${
                  !displacedGift
                    ? 'bg-purple-100 border-purple-200 text-purple-800'
                    : 'bg-rose-100 border-rose-200 text-rose-800'
                }`}>
                  {!displacedGift ? (
                    <Swords className="w-3.5 h-3.5 text-purple-700" />
                  ) : (
                    <Flame className="w-3.5 h-3.5 text-rose-600 fill-rose-600" />
                  )}
                  {!displacedGift
                    ? `終極對決回合 (Final Showdown) • 上限 ${showdownLimit} 次`
                    : `終極對決反擊 (Steal Reaction) • 上限 ${showdownLimit} 次`}
                </span>

                <h2 className="text-3xl font-extrabold text-stone-900 tracking-tight">
                  {!displacedGift
                    ? `輪到【${activeSwapParticipant.name}】發動終極搶禮！`
                    : `【${activeSwapParticipant.name}】的禮物被搶走了！`}
                </h2>

                <p className="text-sm text-stone-600 max-w-md mx-auto">
                  {!displacedGift
                    ? `你手中的【${activeSwapGift?.title || '禮物'}】從未被搶過！本回合搶奪上限提升為 ${showdownLimit} 次，可搶其他禮物或選擇保留！`
                    : `可以選擇搶其他未滿 ${showdownLimit} 次的禮物，或選擇不搶並收下待認領禮物【${displacedGift?.title || '禮物'}】！`}
                </p>

                <div className="pt-2">
                  <Button
                    size="lg"
                    variant="default"
                    onClick={() => setFinalShowdownModalOpen(true)}
                    className={`font-bold text-base h-12 px-8 text-white shadow-xs ${
                      !displacedGift
                        ? 'bg-purple-600 hover:bg-purple-700'
                        : 'bg-rose-600 hover:bg-rose-700'
                    }`}
                  >
                    {!displacedGift ? (
                      <Swords className="w-4 h-4 mr-2" />
                    ) : (
                      <Flame className="w-4 h-4 mr-2 fill-white" />
                    )}
                    進行終極對決決定
                  </Button>
                </div>
              </div>

              {/* Quick buttons */}
              <div className="flex flex-wrap items-center justify-center gap-3 text-xs">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setParticipantsModalOpen(true)}
                  className="border-stone-200 bg-white text-stone-700 shadow-2xs"
                >
                  <Users className="w-3.5 h-3.5 mr-1 text-stone-500" />
                  全體名單 ({game.participants.length})
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setOpenedGiftsModalOpen(true)}
                  className="border-stone-200 bg-white text-stone-700 shadow-2xs"
                >
                  <Gift className="w-3.5 h-3.5 mr-1 text-rose-500" />
                  已開禮物 ({game.gifts.length})
                </Button>

                {hasHistory && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={undoLastAction}
                    className="text-xs h-8 px-3 text-stone-500 hover:text-stone-800"
                    title="復原上一步"
                  >
                    <RotateCcw className="w-3.5 h-3.5 mr-1" />
                    復原上一步
                  </Button>
                )}
              </div>
            </div>

            {/* Right: Live Stream Feed */}
            <div className="lg:col-span-1 h-full min-h-0 flex flex-col">
              <LiveStreamFeed logs={game.logs} />
            </div>
          </div>
        )}

        {/* Phase 4: FINISHED */}
        {game.phase === 'FINISHED' && (
          <GameSummary
            game={game}
            onRestartNewGame={() => setResetModalOpen(true)}
            onExportJson={handleExportJson}
          />
        )}
      </main>

      {/* QR Code Modal for Mobile Players */}
      <RoomQrCodeModal
        open={qrModalOpen}
        onOpenChange={setQrModalOpen}
        roomId={game.id}
        roomTitle={game.settings.title}
        participantCount={game.participants.length}
      />

      {/* Rules Modal */}
      <RulesModal open={rulesOpen} onOpenChange={setRulesOpen} />

      {/* Reset / New Game Modal */}
      <ResetGameModal
        open={resetModalOpen}
        onOpenChange={setResetModalOpen}
        participantCount={game.participants.length}
        onResetKeepParticipants={resetKeepParticipants}
        onResetFresh={handleResetFresh}
        onEndGameToLanding={handleEndGameToLanding}
      />

      {/* Open Gift Modal (Simple: Title & Tags only) */}
      <OpenGiftModal
        open={openGiftModalOpen}
        onOpenChange={setOpenGiftModalOpen}
        participantName={activeParticipant?.name || '玩家'}
        onSubmit={openGift}
      />

      {/* Steal Gift Modal */}
      <StealGiftModal
        open={stealGiftModalOpen}
        onOpenChange={setStealGiftModalOpen}
        gifts={game.gifts}
        participants={game.participants}
        activeParticipantId={game.turnState.activeParticipantId}
        lastStolenGiftId={game.turnState.lastStolenGiftId}
        settings={game.settings}
        onSteal={stealGift}
      />

      {/* Final Swap / Steal Modal */}
      {activeSwapParticipant && (
        <FinalSwapModal
          open={finalSwapModalOpen}
          onOpenChange={setFinalSwapModalOpen}
          activeParticipant={activeSwapParticipant}
          activeGift={activeSwapGift}
          displacedGift={displacedGift}
          gifts={game.gifts}
          participants={game.participants}
          lastStolenGiftId={game.turnState.lastStolenGiftId}
          allowImmediateStealBack={game.settings.allowImmediateStealBack}
          allowFinalShowdown={game.settings.allowFinalShowdown !== false}
          maxSteals={game.settings.maxSteals}
          onExecuteAction={executeFinalSwap}
        />
      )}

      {/* Final Showdown Modal */}
      {activeSwapParticipant && (
        <FinalShowdownModal
          open={finalShowdownModalOpen}
          onOpenChange={setFinalShowdownModalOpen}
          activeParticipant={activeSwapParticipant}
          activeGift={activeSwapGift}
          displacedGift={displacedGift}
          gifts={game.gifts}
          participants={game.participants}
          lastStolenGiftId={game.turnState.lastStolenGiftId}
          allowImmediateStealBack={game.settings.allowImmediateStealBack}
          showdownLimit={showdownLimit}
          onExecuteAction={executeFinalShowdown}
        />
      )}

      {/* Full Participants Roster Modal (1 Column, On-demand) */}
      <ParticipantsModal
        open={participantsModalOpen}
        onOpenChange={setParticipantsModalOpen}
        participants={game.participants}
        gifts={game.gifts}
        activeParticipantId={game.turnState.activeParticipantId}
        settings={game.settings}
        phase={game.phase}
      />

      {/* Opened Gifts List Modal (On-demand) */}
      <OpenedGiftsModal
        open={openedGiftsModalOpen}
        onOpenChange={setOpenedGiftsModalOpen}
        gifts={game.gifts}
        participants={game.participants}
        settings={game.settings}
        phase={game.phase}
      />

      {/* Next Player Announcement Modal (Auto opens on next scheduled player, skipped for steal reactions) */}
      <NextPlayerAnnounceModal
        open={nextPlayerModalOpen}
        onOpenChange={setNextPlayerModalOpen}
        player={activeParticipant}
        totalParticipants={game.participants.length}
        canSteal={canSteal}
        soundEnabled={soundEnabled}
      />

      {/* Google Meet Style Live Floating Reactions Overlay on Host Screen */}
      <FloatingReactionsOverlay reactions={reactions} showSenderName={true} />

      {/* Host Exit Confirmation Dialog */}
      <Dialog open={hostExitConfirmOpen} onOpenChange={setHostExitConfirmOpen}>
        <DialogContent className="max-w-md border-stone-200 bg-white text-stone-900">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-stone-900 flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-amber-600" />
              結束遊戲並返回大廳？
            </DialogTitle>
            <DialogDescription className="text-stone-500 text-xs">
              結束後將會關閉此房間，通知所有線上玩家返回大廳，並清除此局資料。
            </DialogDescription>
          </DialogHeader>

          <div className="flex justify-end gap-2 pt-3">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setHostExitConfirmOpen(false)}
              className="text-xs text-stone-600"
            >
              取消
            </Button>
            <Button
              type="button"
              variant="default"
              onClick={() => {
                setHostExitConfirmOpen(false)
                handleEndGameToLanding()
              }}
              className="text-xs bg-rose-600 hover:bg-rose-700 text-white font-bold"
            >
              確定結束並返回大廳
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Clean Footer - NO "本地存檔" text */}
      <footer className="border-t border-stone-200/80 bg-white py-2 px-4 text-center text-[11px] text-stone-500 shrink-0">
        <div className="max-w-7xl mx-auto flex items-center justify-center">
          <span>白象禮物交換 • 祝大家聖誕快樂！</span>
        </div>
      </footer>
    </div>
  )
}

/**
 * Root Application Router: Role-based view selection with Landing Screen
 */
export function App() {
  const [searchParams] = useState(() => new URLSearchParams(window.location.search))
  const roleParam = searchParams.get('role')
  const roomParam = searchParams.get('room')

  // Initial view:
  // - If role=player in URL -> direct to player companion
  // - If role=host in URL -> direct to host dashboard
  // - Otherwise -> initial landing screen (enter 5-digit code or start new game)
  const [currentView, setCurrentView] = useState<'landing' | 'player' | 'host'>(() => {
    if (roleParam === 'player') return 'player'
    if (roleParam === 'host') return 'host'
    return 'landing'
  })

  const [activeRoomId, setActiveRoomId] = useState<string>(() => {
    if (roomParam) return roomParam
    return ''
  })

  // Handle joining a party with 5-digit code from landing screen
  const handleJoinParty = (code: string) => {
    const cleaned = code.trim().toUpperCase()
    setActiveRoomId(cleaned)
    setCurrentView('player')
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href)
      url.searchParams.set('role', 'player')
      url.searchParams.set('room', cleaned)
      window.history.pushState({}, '', url.toString())
    }
  }

  // Handle starting a new game as host from landing screen
  const handleStartNewGame = () => {
    setCurrentView('host')
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href)
      url.searchParams.set('role', 'host')
      url.searchParams.delete('room')
      window.history.pushState({}, '', url.toString())
    }
  }

  // Handle returning to landing screen
  const handleBackToLanding = () => {
    setCurrentView('landing')
    setActiveRoomId('')
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href)
      url.searchParams.delete('role')
      url.searchParams.delete('room')
      window.history.pushState({}, '', url.pathname)
    }
  }

  if (currentView === 'player' && activeRoomId) {
    return <PlayerApp roomId={activeRoomId} onBackToLanding={handleBackToLanding} />
  }

  if (currentView === 'host') {
    return <HostApp onBackToLanding={handleBackToLanding} />
  }

  return (
    <LandingJoinScreen
      onJoinParty={handleJoinParty}
      onStartNewGame={handleStartNewGame}
    />
  )
}

export default App
