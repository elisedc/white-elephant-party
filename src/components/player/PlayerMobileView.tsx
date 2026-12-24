import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { GameState, Participant, ActionLog } from '@/types/game'
import { RoomRealtimeBridge } from '@/services/realtime/channel'
import { RealtimeMessage } from '@/services/realtime/types'
import { groupConsecutiveLogs } from '@/lib/logUtils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Gift as GiftIcon,
  Flame,
  Snowflake,
  Sparkles,
  AlertTriangle,
  Users,
  Check,
  ChevronRight,
  Smile,
  Crown,
  ArrowLeft,
  ArrowRightLeft,
  Radio,
  Shuffle,
  PartyPopper,
  MessageSquare,
  Swords,
} from 'lucide-react'
import { getEffectiveMaxSteals } from '@/lib/showdownLogic'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import confetti from 'canvas-confetti'
import { sounds } from '@/lib/sound'
import { FloatingReactionsOverlay, useFloatingReactions } from '@/components/common/FloatingReactionsOverlay'
import { PhaseTransitionOverlay, TransitionVariant } from '@/components/game/PhaseTransitionOverlay'

interface PlayerMobileViewProps {
  roomId: string
  bridge: RoomRealtimeBridge
  gameState: GameState | null
  onBackToLanding?: () => void
  onJoinSuccess?: (player: Participant) => void
  isRoomClosed?: boolean
  roomClosedMessage?: string
}

const AVATAR_OPTIONS = ['🎅', '🎄', '⛄', '🎁', '🦌', '🔔', '⭐', '🍪', '🧦', '🐧', '🐻', '🦊']
const QUICK_EMOJIS = ['🎉', '🔥', '😱', '👏', '🎁', '❄️']

export const PlayerMobileView: React.FC<PlayerMobileViewProps> = ({
  roomId,
  bridge,
  gameState,
  onBackToLanding,
  isRoomClosed,
  roomClosedMessage,
}) => {
  // Check if player has already joined this room
  const sessionKey = `we_player_${roomId}`
  const [myPlayer, setMyPlayer] = useState<Participant | null>(() => {
    try {
      const saved = localStorage.getItem(sessionKey)
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })

  // Leave room confirmation dialog
  const [showLeaveDialog, setShowLeaveDialog] = useState(false)

  // Room closed / Host ended game state
  const [closedInfo, setClosedInfo] = useState<{ isClosed: boolean; message: string }>({
    isClosed: Boolean(isRoomClosed),
    message: roomClosedMessage || '',
  })
  const [closedCountdown, setClosedCountdown] = useState(5)

  const handleExitToLanding = () => {
    if (myPlayer) {
      bridge.send('PLAYER_LEAVE', {
        id: myPlayer.id,
        name: myPlayer.name,
      })
    }
    try {
      localStorage.removeItem(sessionKey)
    } catch {
      // ignore
    }
    setMyPlayer(null)
    setShowLeaveDialog(false)
    setClosedInfo({ isClosed: false, message: '' })
    onBackToLanding?.()
  }

  // Update closedInfo if prop changes
  useEffect(() => {
    if (isRoomClosed && !closedInfo.isClosed) {
      setClosedInfo({
        isClosed: true,
        message: roomClosedMessage || '主辦人已結束此局遊戲',
      })
    }
  }, [isRoomClosed, roomClosedMessage, closedInfo.isClosed])

  // Update closedInfo if gameState has isClosed flag
  useEffect(() => {
    if (gameState?.isClosed && !closedInfo.isClosed) {
      setClosedInfo({
        isClosed: true,
        message: '主辦人已離開或結束此局遊戲',
      })
    }
  }, [gameState?.isClosed, closedInfo.isClosed])

  // Countdown timer when room is closed
  useEffect(() => {
    if (!closedInfo.isClosed) return
    setClosedCountdown(5)
    const timer = setInterval(() => {
      setClosedCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer)
          handleExitToLanding()
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [closedInfo.isClosed])

  // Join form state
  const [nameInput, setNameInput] = useState('')
  const [selectedAvatar, setSelectedAvatar] = useState(
    () => AVATAR_OPTIONS[Math.floor(Math.random() * AVATAR_OPTIONS.length)]
  )
  const [isJoining, setIsJoining] = useState(false)

  const { reactions, triggerReaction } = useFloatingReactions()

  // Modal / Dialog state
  const [showStatusDialog, setShowStatusDialog] = useState(false)
  const [acknowledgedTurn, setAcknowledgedTurn] = useState(false)
  const [transitionVariant, setTransitionVariant] = useState<TransitionVariant | null>(null)
  const prevPhaseRef = useRef<GameState['phase'] | undefined>(undefined)
  const clearTransition = useCallback(() => setTransitionVariant(null), [])

  useEffect(() => {
    const currentPhase = gameState?.phase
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
  }, [gameState?.phase])

  // Collapse consecutive emoji logs (oldest-to-newest from groupConsecutiveLogs, reversed for main feed)
  const displayLogs = useMemo(
    () => groupConsecutiveLogs(gameState?.logs || []),
    [gameState?.logs]
  )
  const newestFirstLogs = useMemo(() => [...displayLogs].reverse(), [displayLogs])

  const getLogIcon = (type: ActionLog['type']) => {
    switch (type) {
      case 'OPEN_GIFT':
        return <GiftIcon className="w-3.5 h-3.5 text-rose-600 shrink-0" />
      case 'STEAL_GIFT':
        return <Flame className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
      case 'FREEZE_GIFT':
        return <Snowflake className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
      case 'FINAL_SWAP':
        return <Crown className="w-3.5 h-3.5 text-amber-600 shrink-0" />
      case 'FINAL_SHOWDOWN':
        return <Swords className="w-3.5 h-3.5 text-purple-600 shrink-0" />
      case 'DRAW_ORDER':
        return <Shuffle className="w-3.5 h-3.5 text-purple-600 shrink-0" />
      case 'PLAYER_JOINED':
        return <Users className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
      case 'GAME_FINISH':
        return <PartyPopper className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
      case 'CHAT_MESSAGE':
        return <MessageSquare className="w-3.5 h-3.5 text-sky-600 shrink-0" />
      case 'EMOJI_REACTION':
        return <Smile className="w-3.5 h-3.5 text-amber-500 shrink-0" />
      default:
        return <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
    }
  }

  const formatTime = (ts: number) => {
    const d = new Date(ts)
    return d.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' })
  }

  // Send request for latest game state and announce presence on mount/reconnect
  useEffect(() => {
    if (myPlayer) {
      bridge.send('PLAYER_JOIN', myPlayer)
    }
    bridge.send('REQUEST_SYNC', {})
  }, [bridge, myPlayer?.id])

  // Listen to incoming messages
  useEffect(() => {
    const unsubscribe = bridge.subscribe((msg: RealtimeMessage) => {
      if (msg.type === 'EMOJI_REACTION') {
        triggerReaction(
          msg.payload.emoji,
          msg.payload.senderName,
          msg.payload.avatarEmoji
        )
      } else if (msg.type === 'ROOM_CLOSED') {
        setClosedInfo({
          isClosed: true,
          message: msg.payload?.message || '主辦人已結束此局遊戲',
        })
      }
    })
    return unsubscribe
  }, [bridge, triggerReaction])

  // Find updated participant info from gameState
  const currentParticipant = gameState?.participants.find((p) => p.id === myPlayer?.id)
  const isMyTurn = Boolean(
    gameState?.phase === 'PLAYING' &&
    gameState?.turnState.activeParticipantId === myPlayer?.id
  )
  const isMyStealReaction = isMyTurn && gameState?.turnState.isStealReaction

  // Reset acknowledged turn when turn changes
  const activeId = gameState?.turnState.activeParticipantId
  useEffect(() => {
    setAcknowledgedTurn(false)
  }, [activeId])

  // Vibrate phone and play sound when it becomes my turn!
  useEffect(() => {
    if (isMyTurn && !acknowledgedTurn) {
      if (typeof window !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate([250, 100, 250, 100, 400])
        } catch { }
      }
      sounds.playJingle()
      confetti({
        particleCount: 60,
        spread: 60,
        origin: { y: 0.4 },
      })
    }
  }, [isMyTurn, acknowledgedTurn])

  // Handle player joining room
  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault()
    if (!nameInput.trim()) return

    setIsJoining(true)
    const newPlayer: Participant = {
      id: `p_mob_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name: nameInput.trim(),
      order: 0,
      avatarEmoji: selectedAvatar,
    }

    // Save to local session
    localStorage.setItem(sessionKey, JSON.stringify(newPlayer))
    setMyPlayer(newPlayer)

    // Broadcast join to host
    bridge.send('PLAYER_JOIN', newPlayer)
    setIsJoining(false)
    sounds.playJingle()
  }

  // Send quick emoji reaction with Google Meet floating animation
  const handleSendEmoji = useCallback(
    (emoji: string, btnIndex?: number) => {
      if (!myPlayer) return

      bridge.send('EMOJI_REACTION', {
        senderId: myPlayer.id,
        senderName: myPlayer.name,
        avatarEmoji: myPlayer.avatarEmoji || '🎅',
        emoji,
        timestamp: Date.now(),
      })

      // Local Google Meet style floating emoji right above the tapped button
      const preferredX = btnIndex !== undefined ? 14 + btnIndex * 14.5 : 50
      triggerReaction(emoji, myPlayer.name, myPlayer.avatarEmoji, preferredX)
    },
    [bridge, myPlayer, triggerReaction]
  )

  // Press-and-hold rapid-fire emoji reaction support
  const holdTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const holdIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const [holdingEmoji, setHoldingEmoji] = useState<string | null>(null)

  const stopEmojiHold = useCallback(() => {
    if (holdTimeoutRef.current) {
      clearTimeout(holdTimeoutRef.current)
      holdTimeoutRef.current = null
    }
    if (holdIntervalRef.current) {
      clearInterval(holdIntervalRef.current)
      holdIntervalRef.current = null
    }
    setHoldingEmoji(null)
  }, [])

  useEffect(() => {
    window.addEventListener('pointerup', stopEmojiHold)
    window.addEventListener('pointercancel', stopEmojiHold)
    window.addEventListener('blur', stopEmojiHold)
    return () => {
      stopEmojiHold()
      window.removeEventListener('pointerup', stopEmojiHold)
      window.removeEventListener('pointercancel', stopEmojiHold)
      window.removeEventListener('blur', stopEmojiHold)
    }
  }, [stopEmojiHold])

  const startEmojiHold = (
    e: React.PointerEvent<HTMLButtonElement>,
    emoji: string,
    btnIndex: number
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.preventDefault()
    stopEmojiHold()
    setHoldingEmoji(emoji)
    handleSendEmoji(emoji, btnIndex)

    holdTimeoutRef.current = setTimeout(() => {
      holdIntervalRef.current = setInterval(() => {
        handleSendEmoji(emoji, btnIndex)
      }, 130)
    }, 220)
  }

  const renderRoomClosedDialog = () => (
    <Dialog open={closedInfo.isClosed} onOpenChange={() => {}}>
      <DialogContent
        className="max-w-xs p-6 bg-white border-stone-200 rounded-3xl text-center shadow-xl"
        onPointerDownOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <div className="w-14 h-14 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3 text-2xl border border-rose-100">
          🚪
        </div>
        <DialogTitle className="text-lg font-extrabold text-stone-900">
          遊戲已結束
        </DialogTitle>
        <DialogDescription className="text-xs text-stone-600 pt-1 leading-relaxed">
          {closedInfo.message || '主辦人已結束此局遊戲，請返回大廳。'}
        </DialogDescription>

        <div className="py-2 text-[11px] text-stone-400 font-medium">
          {closedCountdown > 0 ? `${closedCountdown} 秒後自動返回大廳...` : '正在返回大廳...'}
        </div>

        <div className="pt-2">
          <Button
            type="button"
            variant="default"
            onClick={handleExitToLanding}
            className="w-full text-sm h-10 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl shadow-xs"
          >
            返回大廳
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )

  // -------------------------------------------------------------
  // VIEW 1: JOIN SCREEN (If player has not joined yet)
  // -------------------------------------------------------------
  if (!myPlayer) {
    return (
      <div className="min-h-screen bg-[#faf7f2] flex flex-col justify-between p-4 max-w-md mx-auto">
        {/* Top Navigation Bar */}
        <div className="flex items-center justify-between pt-1 pb-1">
          {onBackToLanding ? (
            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-500 hover:text-stone-900 px-2.5 py-1.5 rounded-lg hover:bg-stone-200/60 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              返回首頁
            </button>
          ) : (
            <div />
          )}
          <span className="text-[11px] font-mono text-stone-400">房間：{roomId}</span>
        </div>

        <div className="pt-2 pb-4 text-center space-y-2">
          <div className="w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-3xl mx-auto shadow-2xs">
            🎁
          </div>
          <h1 className="text-2xl font-extrabold text-stone-900 tracking-tight">
            {gameState?.settings.title || '聖誕白象交換禮物'}
          </h1>
          <p className="text-xs text-stone-500">
            請輸入你的姓名與挑選頭像，加入交換禮物聚會！
          </p>
        </div>

        <form onSubmit={handleJoin} className="bg-white p-6 rounded-3xl border border-stone-200 shadow-xs space-y-5">
          {/* Avatar Picker */}
          <div>
            <label className="text-xs font-semibold text-stone-700 block mb-2">
              挑選你的代表頭像：
            </label>
            <div className="grid grid-cols-6 gap-2">
              {AVATAR_OPTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => setSelectedAvatar(emoji)}
                  className={`h-11 rounded-xl text-xl flex items-center justify-center transition-all ${selectedAvatar === emoji
                    ? 'bg-rose-100 border-2 border-rose-500 scale-105 shadow-2xs'
                    : 'bg-stone-50 border border-stone-200 hover:bg-stone-100'
                    }`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          {/* Name Input */}
          <div>
            <label className="text-xs font-semibold text-stone-700 block mb-1.5">
              你的姓名 / 暱稱 <span className="text-rose-600">*必填</span>
            </label>
            <Input
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="例如：小美、Ken、David..."
              className="bg-white border-stone-300 text-stone-900 placeholder:text-stone-400 h-11 text-base"
              required
              autoFocus
            />
          </div>

          <Button
            type="submit"
            disabled={!nameInput.trim() || isJoining}
            className="w-full h-12 bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-base shadow-none rounded-xl"
          >
            加入交換禮物
          </Button>
        </form>

        <div className="py-4 text-center space-y-1.5">
          <div className="text-xs text-stone-400">
            房間代碼：<span className="font-mono font-bold text-stone-600">{roomId}</span>
          </div>
          {onBackToLanding && (
            <button
              type="button"
              onClick={onBackToLanding}
              className="text-xs text-stone-500 hover:text-rose-600 hover:underline block mx-auto transition-colors"
            >
              或是返回首頁輸入其他代碼
            </button>
          )}
        </div>

        {renderRoomClosedDialog()}
      </div>
    )
  }

  // Find active participant currently taking action on stage
  const activeParticipant = gameState?.participants.find(
    (p) => p.id === gameState.turnState.activeParticipantId
  )
  const myGift = gameState?.gifts.find((g) => g.currentOwnerId === myPlayer.id)

  // -------------------------------------------------------------
  // VIEW 2: ACTIVE GAME COMPANION (After joining)
  // -------------------------------------------------------------
  return (
    <div className="h-[100dvh] bg-[#faf7f2] flex flex-col relative overflow-hidden">

      {/* FULL SCREEN TURN TAKEOVER ALERT WHEN IT'S MY TURN */}
      {isMyTurn && !acknowledgedTurn && (
        <div className="fixed inset-0 z-50 bg-stone-900/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in zoom-in-95">
          <div className="w-full max-w-sm bg-white rounded-3xl p-6 text-center space-y-4 shadow-2xl border-2 border-rose-400">
            {isMyStealReaction ? (
              <>
                <div className="w-20 h-20 rounded-3xl bg-red-100 border border-red-300 text-red-600 flex items-center justify-center text-4xl mx-auto animate-pulse">
                  <AlertTriangle className="w-10 h-10 text-red-600" />
                </div>
                <div className="space-y-1">
                  <span className="text-xs font-bold px-3 py-1 rounded-full bg-rose-600 text-white">
                    禮物被搶！反擊時間
                  </span>
                  <h2 className="text-2xl font-extrabold text-stone-900 pt-2">
                    你的禮物剛剛被搶走了！
                  </h2>
                  <p className="text-xs text-stone-600">
                    現在輪到你反擊！請抬頭看主持人螢幕，決定拆開全新禮物或搶回其他人的禮物！
                  </p>
                </div>
              </>
            ) : (
              <>
                <div className="w-20 h-20 rounded-3xl bg-amber-50 border border-amber-300 flex items-center justify-center text-4xl mx-auto animate-bounce">
                  {myPlayer.avatarEmoji || '🎉'}
                </div>
                <div className="space-y-1">
                  <span className="text-xs font-bold px-3 py-1 rounded-full bg-rose-600 text-white">
                    輪到你登場！
                  </span>
                  <h2 className="text-2xl font-extrabold text-stone-900 pt-2">
                    {myPlayer.name}，換你了！
                  </h2>
                  <p className="text-xs text-stone-600">
                    請到台前挑選禮物（拆新禮物或搶場上禮物）！
                  </p>
                </div>
              </>
            )}

            <Button
              size="lg"
              onClick={() => setAcknowledgedTurn(true)}
              className="w-full h-12 bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-base rounded-2xl shadow-none"
            >
              我知道了！
            </Button>
          </div>
        </div>
      )}

      {/* Mobile Top Header */}
      <header className="shrink-0 z-20 w-full bg-white/95 backdrop-blur-md border-b border-stone-200 px-3.5 py-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          {onBackToLanding && (
            <button
              type="button"
              onClick={() => setShowLeaveDialog(true)}
              className="p-1.5 -ml-1 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition-colors"
              title="返回首頁"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}

          <span className="text-xl">{myPlayer.avatarEmoji || '🎅'}</span>
          <div>
            <h2 className="font-extrabold text-sm text-stone-900 tracking-tight leading-none">
              {myPlayer.name}
            </h2>
            <span className="text-[10px] text-stone-500 font-mono">
              {currentParticipant?.order ? `第 ${currentParticipant.order} 棒` : '等待抽籤'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowStatusDialog(true)}
            className="text-xs h-7 px-2.5 border-stone-200 text-stone-700 bg-white hover:bg-stone-50 rounded-lg shadow-2xs font-semibold flex items-center gap-1.5"
          >
            <GiftIcon className="w-3.5 h-3.5 text-rose-600" />
            <span>目前戰況</span>
          </Button>

          <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" title="即時連線中" />
        </div>
      </header>

      {/* Main Body Content */}
      <main
        className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 max-w-md w-full mx-auto"
        style={{ overflowAnchor: 'none' }}
      >
        {/* WAITING FOR SYNC */}
        {!gameState && (
          <div className="bg-white p-6 rounded-3xl border border-stone-200 text-center space-y-3 shadow-xs">
            <div className="w-10 h-10 rounded-full border-2 border-rose-500 border-t-transparent animate-spin mx-auto" />
            <h3 className="text-base font-bold text-stone-900">
              連線至交換禮物大螢幕中...
            </h3>
            <p className="text-xs text-stone-500">
              正在同步遊戲即時進度（房間代碼：<span className="font-mono font-bold text-stone-700">{roomId}</span>）
            </p>
            {onBackToLanding && (
              <div className="pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setShowLeaveDialog(true)}
                  className="text-xs text-rose-600 hover:text-rose-700 hover:underline font-medium"
                >
                  房間代碼不符？返回首頁重新輸入或掃碼
                </button>
              </div>
            )}
          </div>
        )}

        {/* PHASE: SETUP */}
        {gameState?.phase === 'SETUP' && (
          <div className="bg-white p-6 rounded-3xl border border-stone-200 text-center space-y-3 shadow-xs">
            <span className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              <Check className="w-3.5 h-3.5" />
              已成功加入房間
            </span>
            <h3 className="text-xl font-bold text-stone-900">
              等待主持人開始抽籤...
            </h3>
            <p className="text-xs text-stone-500">
              現場共有 {gameState.participants.length} 位玩家入座。主持人即將開始抽籤決定遊戲順序！
            </p>
          </div>
        )}

        {/* PHASE: DRAWING */}
        {gameState?.phase === 'DRAWING' && (
          <div className="bg-white p-6 rounded-3xl border border-amber-300 bg-amber-50/60 text-center space-y-3 shadow-xs">
            <span className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              順序抽籤揭曉
            </span>
            <div className="text-4xl">{myPlayer.avatarEmoji}</div>
            <h3 className="text-2xl font-extrabold text-stone-900">
              你是第 {currentParticipant?.order} 棒！
            </h3>
            <p className="text-xs text-stone-600">
              請注意聆聽主持人說明，遊戲馬上就要正式開始囉！
            </p>
          </div>
        )}

        {/* PHASE: PLAYING / FINAL_SWAP / FINAL_SHOWDOWN */}
        {(gameState?.phase === 'PLAYING' ||
          gameState?.phase === 'FINAL_SWAP' ||
          gameState?.phase === 'FINAL_SHOWDOWN') && (() => {
          const effectiveMaxSteals = getEffectiveMaxSteals(gameState.settings, gameState.phase)

          return (
            <>
              {/* Top Stage Banner per Phase */}
              {gameState.phase === 'PLAYING' && (
                <div className="bg-white p-5 rounded-3xl border border-stone-200 shadow-xs space-y-3">
                  <div className="flex items-center justify-between text-xs text-stone-500 border-b border-stone-100 pb-2">
                    <span>
                      第 {gameState.turnState.currentOrderNumber} 棒 / 共 {gameState.participants.length} 位
                    </span>
                    {gameState.turnState.isStealReaction ? (
                      <span className="text-rose-700 font-bold bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
                        反擊時間
                      </span>
                    ) : (
                      <span className="text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                        行動中
                      </span>
                    )}
                  </div>

                  {/* Who is up */}
                  <div className="flex items-center gap-3">
                    <div className="w-14 h-14 rounded-2xl bg-stone-50 border border-stone-200 flex items-center justify-center text-3xl shrink-0">
                      {activeParticipant?.avatarEmoji || '🎅'}
                    </div>
                    <div>
                      <span className="text-[11px] text-stone-400 font-medium">
                        目前輪到行動：
                      </span>
                      <h3 className="text-xl font-extrabold text-stone-900">
                        {activeParticipant?.name}
                        {activeParticipant?.id === myPlayer.id && (
                          <span className="ml-2 text-xs font-bold px-2 py-0.5 rounded-md bg-rose-600 text-white">
                            就是你！
                          </span>
                        )}
                      </h3>
                    </div>
                  </div>

                  <div className="pt-1 text-xs text-stone-500 bg-stone-50 p-2.5 rounded-xl border border-stone-200/60">
                    剩餘未拆禮物：<strong className="text-stone-800">{gameState.unopenedGiftsCount}</strong> 份 •
                    場上已開出：<strong className="text-stone-800">{gameState.gifts.length}</strong> 份
                  </div>
                </div>
              )}

              {gameState.phase === 'FINAL_SWAP' && (() => {
                const activeSwapPlayer =
                  gameState.participants.find((p) => p.id === gameState.turnState.activeParticipantId) ||
                  gameState.participants.find((p) => p.order === 1)
                const isMe = activeSwapPlayer?.id === myPlayer?.id
                const displacedGift = gameState.turnState.displacedGiftId
                  ? gameState.gifts.find((g) => g.id === gameState.turnState.displacedGiftId)
                  : undefined

                return (
                  <div
                    className={`p-5 rounded-3xl border text-center space-y-2 ${
                      isMe
                        ? 'border-amber-400 bg-amber-50/90 ring-2 ring-amber-300'
                        : 'border-amber-300 bg-amber-50/70'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1 rounded-full bg-amber-100 text-amber-800">
                      {!displacedGift ? (
                        <Crown className="w-3.5 h-3.5 text-amber-600" />
                      ) : (
                        <Flame className="w-3.5 h-3.5 text-rose-600 fill-rose-600" />
                      )}
                      {!displacedGift ? '最終搶禮特權' : '被搶反擊特權'}
                    </span>
                    <h3 className="text-xl font-bold text-stone-900">
                      {isMe
                        ? !displacedGift
                          ? '輪到你行使搶禮特權了！'
                          : '你的禮物被搶走了！輪到你做決定！'
                        : !displacedGift
                        ? `輪到第 1 棒【${activeSwapPlayer?.name}】行使特權！`
                        : `【${activeSwapPlayer?.name}】的禮物被搶走了！`}
                    </h3>
                    <p className="text-xs text-stone-600">
                      {isMe
                        ? !displacedGift
                          ? '請看大螢幕，選擇搶其他尚未冷凍的禮物，或選擇不搶保留目前禮物！'
                          : `請看大螢幕，選擇搶其他尚未冷凍的禮物，或選擇不搶收下待認領禮物【${displacedGift?.title || '禮物'}】！`
                        : !displacedGift
                        ? '全體禮物已拆封完畢，第 1 棒正在大螢幕決定是否搶奪場上禮物！'
                        : '正在大螢幕決定是否搶奪其他尚未冷凍的禮物！'}
                    </p>
                  </div>
                )
              })()}

              {gameState.phase === 'FINAL_SHOWDOWN' && (() => {
                const activeShowdownPlayer = gameState.participants.find(
                  (p) => p.id === gameState.turnState.activeParticipantId
                )
                const isMe = activeShowdownPlayer?.id === myPlayer?.id
                const displacedGift = gameState.turnState.displacedGiftId
                  ? gameState.gifts.find((g) => g.id === gameState.turnState.displacedGiftId)
                  : undefined

                return (
                  <div
                    className={`p-5 rounded-3xl border text-center space-y-2 ${
                      isMe
                        ? 'border-purple-400 bg-purple-50/90 ring-2 ring-purple-300'
                        : 'border-purple-300 bg-purple-50/70'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1 rounded-full bg-purple-100 text-purple-800">
                      {!displacedGift ? (
                        <Swords className="w-3.5 h-3.5 text-purple-600" />
                      ) : (
                        <Flame className="w-3.5 h-3.5 text-rose-600 fill-rose-600" />
                      )}
                      {!displacedGift
                        ? `終極對決回合 • 上限 ${effectiveMaxSteals} 次`
                        : `終極對決反擊 • 上限 ${effectiveMaxSteals} 次`}
                    </span>
                    <h3 className="text-xl font-bold text-stone-900">
                      {isMe
                        ? !displacedGift
                          ? '輪到你發動終極對決搶禮！'
                          : '你的禮物被搶走了！輪到你做決定！'
                        : !displacedGift
                        ? `輪到【${activeShowdownPlayer?.name}】發動終極搶禮！`
                        : `【${activeShowdownPlayer?.name}】的禮物被搶走了！`}
                    </h3>
                    <p className="text-xs text-stone-600">
                      {isMe
                        ? !displacedGift
                          ? `你的禮物從未被搶過！請看大螢幕，可搶任一份未滿 ${effectiveMaxSteals} 次的禮物或保留目前禮物！`
                          : `請看大螢幕，可搶其他未滿 ${effectiveMaxSteals} 次的禮物，或收下待認領禮物【${displacedGift?.title || '禮物'}】！`
                        : `本回合搶奪上限提升為 ${effectiveMaxSteals} 次，持有未曾被搶過禮物的玩家正依序進行最終對決！`}
                    </p>
                  </div>
                )
              })()}
            </>
          )
        })()}

        {/* PHASE: FINISHED */}
        {gameState?.phase === 'FINISHED' && (
          <div className="bg-white p-6 rounded-3xl border border-stone-200 text-center space-y-3">
            <div className="text-4xl">🎉</div>
            <h3 className="text-2xl font-extrabold text-stone-900">
              交換禮物圓滿結束！
            </h3>
            <p className="text-xs text-stone-600">
              祝大家聖誕快樂！你拿到的禮物是：
            </p>
            {myGift && (
              <div className="p-3 bg-stone-50 rounded-xl border border-stone-200 font-bold text-stone-900 text-base">
                🎁 {myGift.title}
              </div>
            )}
          </div>
        )}

        {/* LIVE ACTIVITY FEED (Displayed directly on player main page) */}
        {gameState && (
          <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between pb-1.5 border-b border-stone-100">
              <div className="flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-rose-600 animate-pulse" />
                <span className="text-xs font-bold text-stone-900">
                  即時動態紀錄
                </span>
              </div>
              <span className="text-[11px] font-mono text-stone-500 bg-stone-100 px-2 py-0.5 rounded-full">
                {newestFirstLogs.length} 則
              </span>
            </div>

            {newestFirstLogs.length === 0 ? (
              <div className="text-center py-6 text-xs text-stone-400">
                目前尚無動態紀錄，等待大家開始互動！
              </div>
            ) : (
              <div className="space-y-2">
                {newestFirstLogs.map((log) => {
                  const isSteal = log.type === 'STEAL_GIFT'
                  const isFreeze = log.type === 'FREEZE_GIFT'
                  const isOpen = log.type === 'OPEN_GIFT'
                  const isShowdown = log.type === 'FINAL_SHOWDOWN'
                  const isChat = log.type === 'CHAT_MESSAGE'
                  const isEmoji = log.type === 'EMOJI_REACTION'
                  const displayEmojis = log.emojis || (log.emoji ? [log.emoji] : [])

                  return (
                    <div
                      key={log.id}
                      className={`p-2.5 rounded-2xl border text-xs transition-all ${
                        isChat
                          ? 'border-sky-200 bg-sky-50/70 text-sky-950'
                          : isEmoji
                          ? 'border-amber-200 bg-amber-50/60 text-amber-950'
                          : isShowdown
                          ? 'border-purple-200 bg-purple-50/70 text-purple-950'
                          : isFreeze
                          ? 'border-cyan-200 bg-cyan-50/70 text-cyan-950'
                          : isSteal
                          ? 'border-amber-200 bg-amber-50/70 text-amber-950'
                          : isOpen
                          ? 'border-rose-200 bg-rose-50/50 text-rose-950'
                          : 'border-stone-200/80 bg-stone-50/60 text-stone-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="inline-flex items-center gap-1 font-bold text-[11px] truncate">
                          {getLogIcon(log.type)}
                          <span className="truncate">
                            {log.actorAvatarEmoji ? `${log.actorAvatarEmoji} ` : ''}
                            {log.actorName}
                          </span>
                        </span>
                        <span className="text-[10px] text-stone-400 font-mono shrink-0">
                          {formatTime(log.timestamp)}
                        </span>
                      </div>
                      {isEmoji ? (
                        <div className="pl-4 py-0.5 flex items-center gap-1.5 flex-wrap">
                          {displayEmojis.map((e, idx) => (
                            <span
                              key={idx}
                              className="text-2xl inline-block animate-bounce"
                              style={{ animationDelay: `${idx * 100}ms` }}
                            >
                              {e}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="leading-snug text-stone-700 pl-4 font-normal">
                          {log.message}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Bottom Interaction Bar (Emoji Reactions) */}
      <footer
        className="shrink-0 z-30 w-full bg-white/95 backdrop-blur-md border-t border-stone-200/90 px-3 pt-2.5 max-w-md mx-auto"
        style={{ paddingBottom: 'max(1.25rem, calc(env(safe-area-inset-bottom, 0px) + 0.75rem))' }}
      >
        {/* Quick Emoji Reaction Buttons */}
        <div className="flex items-center justify-around gap-2">
          {QUICK_EMOJIS.map((emoji, idx) => (
            <button
              key={emoji}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onPointerDown={(e) => startEmojiHold(e, emoji, idx)}
              onPointerUp={stopEmojiHold}
              onPointerLeave={stopEmojiHold}
              onPointerCancel={stopEmojiHold}
              onContextMenu={(e) => e.preventDefault()}
              onClick={(e) => {
                // Keep keyboard Enter/Space working; pointer taps already fire on pointerdown
                if (e.detail === 0) {
                  handleSendEmoji(emoji, idx)
                }
              }}
              className={`h-11 flex-1 rounded-2xl text-2xl flex items-center justify-center transition-transform shadow-2xs select-none touch-manipulation ${
                holdingEmoji === emoji
                  ? 'bg-rose-100 scale-90 ring-2 ring-rose-300'
                  : 'bg-stone-100/90 hover:bg-stone-200/90 active:scale-90'
              }`}
              title={`點擊或長按連發 ${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>
      </footer>

      {/* Google Meet Floating Reactions Overlay */}
      <FloatingReactionsOverlay reactions={reactions} showSenderName={false} />

      {/* Dramatic Phase Transition Overlay */}
      {transitionVariant && gameState && (
        <PhaseTransitionOverlay
          key={transitionVariant}
          variant={transitionVariant}
          playerName={activeParticipant?.name}
          playerAvatar={activeParticipant?.avatarEmoji}
          showdownLimit={getEffectiveMaxSteals(gameState.settings, gameState.phase)}
          showdownCount={gameState.turnState.showdownQueue?.length || 0}
          soundEnabled={false}
          onComplete={clearTransition}
        />
      )}

      {/* Leave Room Confirmation Dialog */}
      <Dialog open={showLeaveDialog} onOpenChange={setShowLeaveDialog}>
        <DialogContent className="max-w-xs p-5 bg-white border-stone-200 rounded-3xl text-center">
          <DialogHeader className="items-center text-center">
            <div className="w-11 h-11 rounded-2xl bg-stone-100 text-stone-700 flex items-center justify-center mb-1 text-lg">
              🏠
            </div>
            <DialogTitle className="text-base font-extrabold text-stone-900">
              返回遊戲首頁？
            </DialogTitle>
            <DialogDescription className="text-xs text-stone-500 pt-1 leading-relaxed">
              {gameState?.phase === 'SETUP' ? (
                <>
                  你目前已加入房間【<span className="font-mono font-bold text-stone-800">{roomId}</span>】。確認離開將會把你從主螢幕名單中移除。
                </>
              ) : (
                <>
                  你目前已加入房間【<span className="font-mono font-bold text-stone-800">{roomId}</span>】。你可以隨時再輸入代碼回到房間。
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2 pt-3">
            <Button
              type="button"
              variant="default"
              onClick={handleExitToLanding}
              className="w-full text-xs h-9 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl"
            >
              確定返回首頁
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setShowLeaveDialog(false)}
              className="w-full text-xs h-9 text-stone-600 hover:text-stone-900 hover:bg-stone-100 rounded-xl font-medium"
            >
              留在房間
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Room Closed / Host Ended Game Dialog */}
      {renderRoomClosedDialog()}

      {/* Unified Status & Participants Dialog */}
      <Dialog open={showStatusDialog} onOpenChange={setShowStatusDialog}>
        <DialogContent className="max-w-xs sm:max-w-sm p-4 sm:p-5 bg-white border-stone-200 rounded-3xl text-stone-900 max-h-[85vh] flex flex-col">
          <DialogHeader className="text-left pb-2.5 border-b border-stone-100 shrink-0">
            <div className="flex items-center justify-between gap-2 pr-6">
              <div className="flex items-center gap-2">
                <GiftIcon className="w-4 h-4 text-rose-600" />
                <DialogTitle className="text-base font-extrabold text-stone-900">
                  目前戰況
                </DialogTitle>
              </div>
              <span className="text-[11px] font-mono font-bold text-stone-600 bg-stone-100 px-2 py-0.5 rounded-full">
                {gameState?.participants.length || 0} 人
                {gameState && gameState.gifts.length > 0
                  ? ` • 已開 ${gameState.gifts.length} 份`
                  : ''}
              </span>
            </div>
            <DialogDescription className="text-xs text-stone-500 pt-0.5">
              所有玩家的棒次與目前手上的禮物一覽
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto space-y-2 py-2 pr-1">
            {(() => {
              const participants = gameState?.participants || []
              const gifts = gameState?.gifts || []
              const effectiveMaxSteals = gameState
                ? getEffectiveMaxSteals(gameState.settings, gameState.phase)
                : 3
              const displacedGift = gameState?.turnState.displacedGiftId
                ? gifts.find((g) => g.id === gameState.turnState.displacedGiftId)
                : undefined

              const sorted = [...participants].sort((a, b) => {
                if (a.order && b.order) return a.order - b.order
                if (a.order) return -1
                if (b.order) return 1
                return 0
              })

              if (sorted.length === 0) {
                return (
                  <div className="text-center py-6 text-xs text-stone-400">
                    目前尚未有玩家入座
                  </div>
                )
              }

              return (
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
                    const isMe = p.id === myPlayer.id
                    const isActive =
                      (gameState?.phase === 'PLAYING' ||
                        gameState?.phase === 'FINAL_SWAP' ||
                        gameState?.phase === 'FINAL_SHOWDOWN') &&
                      gameState?.turnState.activeParticipantId === p.id
                    const gift = gifts.find(
                      (g) => g.currentOwnerId === p.id || (p.giftId && g.id === p.giftId)
                    )

                    return (
                      <div
                        key={p.id}
                        className={`p-2.5 rounded-2xl border text-xs transition-all space-y-1.5 ${
                          isMe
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
                                  className={`inline-block font-extrabold px-2 py-0.5 rounded-lg text-[11px] ${
                                    isMe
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
                              className={`font-bold truncate ${
                                isMe ? 'text-rose-900 font-extrabold' : 'text-stone-900'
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
                                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                                  gift.isFrozen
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
                              {isActive && gameState?.turnState.isStealReaction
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
              )
            })()}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
