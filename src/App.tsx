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
import { PhaseTransitionOverlay, TransitionVariant } from '@/components/game/PhaseTransitionOverlay'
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
import { Gift, AlertCircle } from 'lucide-react'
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

  // Modals for secondary info
  const [participantsModalOpen, setParticipantsModalOpen] = useState(false)
  const [openedGiftsModalOpen, setOpenedGiftsModalOpen] = useState(false)

  // Auto popup announcement dialog when next scheduled player is up (not steal reactions!)
  const [announcedTurn, setAnnouncedTurn] = useState<number | null>(null)
  const [nextPlayerModalOpen, setNextPlayerModalOpen] = useState(false)

  // Dramatic fullscreen transition overlay when entering FINAL_SWAP or FINAL_SHOWDOWN
  const [transitionVariant, setTransitionVariant] = useState<TransitionVariant | null>(null)
  const prevPhaseRef = useRef<GameState['phase'] | undefined>(undefined)
  const clearTransition = useCallback(() => setTransitionVariant(null), [])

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

  useEffect(() => {
    const currentPhase = game?.phase
    const prevPhase = prevPhaseRef.current
    if (currentPhase && prevPhase && prevPhase !== currentPhase) {
      if (currentPhase === 'FINAL_SWAP' && prevPhase === 'PLAYING') {
        setTransitionVariant('FINAL_SWAP')
      } else if (
        currentPhase === 'FINAL_SHOWDOWN' &&
        (prevPhase === 'PLAYING' || prevPhase === 'FINAL_SWAP')
      ) {
        setTransitionVariant('FINAL_SHOWDOWN')
      }
    }
    prevPhaseRef.current = currentPhase
  }, [game?.phase])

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
  const displacedGift = game.turnState.displacedGiftId
    ? game.gifts.find((g) => g.id === game.turnState.displacedGiftId)
    : undefined
  const effectiveMaxSteals = getEffectiveMaxSteals(game.settings, game.phase)
  const isReactionTurn =
    game.phase === 'PLAYING' ? game.turnState.isStealReaction : Boolean(displacedGift)

  // Can the active participant steal?
  const eligibleGiftsToSteal = game.gifts.filter(
    (g) =>
      g.currentOwnerId !== game.turnState.activeParticipantId &&
      g.id !== game.turnState.displacedGiftId &&
      g.stealCount < effectiveMaxSteals &&
      !g.isFrozen &&
      (!isReactionTurn ||
        game.settings.allowImmediateStealBack ||
        g.id !== game.turnState.lastStolenGiftId)
  )
  const canSteal =
    eligibleGiftsToSteal.length > 0 &&
    (game.phase !== 'PLAYING' ||
      game.turnState.isStealReaction ||
      game.turnState.currentOrderNumber > 1)

  const handlePassFinalRound = () => {
    if (game.phase === 'FINAL_SWAP') {
      void executeFinalSwap(null)
    } else if (game.phase === 'FINAL_SHOWDOWN') {
      void executeFinalShowdown(null)
    }
  }

  const handleStealAction = (targetGiftId: string) => {
    if (game.phase === 'FINAL_SWAP') {
      void executeFinalSwap(targetGiftId)
    } else if (game.phase === 'FINAL_SHOWDOWN') {
      void executeFinalShowdown(targetGiftId)
    } else {
      void stealGift(targetGiftId)
    }
  }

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

        {/* Phase 2 / 3 / 3.5: PLAYING, FINAL_SWAP, FINAL_SHOWDOWN */}
        {(game.phase === 'PLAYING' ||
          game.phase === 'FINAL_SWAP' ||
          game.phase === 'FINAL_SHOWDOWN') && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch flex-1 min-h-0">
            {/* Left: Main Focus Stage */}
            <div className="lg:col-span-2">
              <TurnStatusBanner
                game={game}
                onOpenGiftClick={() => setOpenGiftModalOpen(true)}
                onStealGiftClick={() => setStealGiftModalOpen(true)}
                onPassFinalRoundClick={handlePassFinalRound}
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
        displacedGiftId={game.turnState.displacedGiftId}
        isStealReaction={isReactionTurn}
        phase={game.phase}
        settings={game.settings}
        onSteal={handleStealAction}
      />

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

      {/* Dramatic Transition Overlay before FINAL_SWAP & FINAL_SHOWDOWN */}
      {transitionVariant && (
        <PhaseTransitionOverlay
          key={transitionVariant}
          variant={transitionVariant}
          playerName={activeParticipant?.name}
          playerAvatar={activeParticipant?.avatarEmoji}
          showdownLimit={effectiveMaxSteals}
          showdownCount={game.turnState.showdownQueue?.length || 0}
          soundEnabled={soundEnabled}
          onComplete={clearTransition}
        />
      )}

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
