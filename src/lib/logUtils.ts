import type { ActionLog } from '@/types/game'

export interface GroupedLog extends ActionLog {
  emojis?: string[]
}

function isSameEmojiActor(a: ActionLog, b: ActionLog): boolean {
  if (a.actorId && b.actorId) return a.actorId === b.actorId
  return Boolean(a.actorName && b.actorName && a.actorName === b.actorName)
}

/**
 * Appends a live log (such as an emoji reaction) to newest-first `logs`.
 * - Consecutive EMOJI_REACTION entries from the same actor merge into one entry.
 * - Non-emoji game logs are always preserved (never evicted by emoji spam);
 *   only EMOJI_REACTION entries are capped at `maxEmojiLogs`.
 */
export function appendLiveLog(
  logs: ActionLog[],
  newLog: ActionLog,
  maxEmojiLogs = 50
): ActionLog[] {
  let nextLogs: ActionLog[]

  if (
    newLog.type === 'EMOJI_REACTION' &&
    logs.length > 0 &&
    logs[0].type === 'EMOJI_REACTION' &&
    isSameEmojiActor(logs[0], newLog)
  ) {
    const prev = logs[0]
    const mergedEmojis = [...(prev.emojis || (prev.emoji ? [prev.emoji] : []))]
    const incoming = newLog.emojis || (newLog.emoji ? [newLog.emoji] : [])
    for (const e of incoming) {
      if (e && !mergedEmojis.includes(e)) {
        mergedEmojis.push(e)
      }
    }
    const merged: ActionLog = {
      ...prev,
      timestamp: Math.max(prev.timestamp, newLog.timestamp),
      emojis: mergedEmojis,
      message: `傳送了 ${mergedEmojis.join(' ')}`,
    }
    nextLogs = [merged, ...logs.slice(1)]
  } else {
    const normalized =
      newLog.type === 'EMOJI_REACTION' && !newLog.emojis && newLog.emoji
        ? { ...newLog, emojis: [newLog.emoji] }
        : newLog
    nextLogs = [normalized, ...logs]
  }

  // Keep all non-emoji logs intact; cap only EMOJI_REACTION entries
  let emojiCount = 0
  return nextLogs.filter((entry) => {
    if (entry.type !== 'EMOJI_REACTION') return true
    emojiCount += 1
    return emojiCount <= maxEmojiLogs
  })
}

/**
 * Groups consecutive EMOJI_REACTION logs sent by the same player.
 * - If the player repeatedly sends the same emoji: displays that emoji once.
 * - If the player repeatedly sends different emojis: displays all emojis sent by that player, one of each.
 * Returns the grouped logs in chronological order (oldest to newest).
 */
export function groupConsecutiveLogs(logs: ActionLog[]): GroupedLog[] {
  if (!logs || logs.length === 0) return []

  // Logs in gameState.logs are stored newest-first (descending timestamp).
  // We sort by timestamp ascending to group in true chronological order.
  const chronological = [...logs].sort((a, b) => a.timestamp - b.timestamp)

  const grouped: GroupedLog[] = []

  for (const log of chronological) {
    if (log.type === 'EMOJI_REACTION') {
      const prev = grouped[grouped.length - 1]
      const incomingEmojis = log.emojis || (log.emoji ? [log.emoji] : [])

      if (prev && prev.type === 'EMOJI_REACTION' && isSameEmojiActor(log, prev)) {
        const currentEmojis = [...(prev.emojis || (prev.emoji ? [prev.emoji] : []))]
        for (const e of incomingEmojis) {
          if (e && !currentEmojis.includes(e)) {
            currentEmojis.push(e)
          }
        }
        prev.emojis = currentEmojis
        prev.timestamp = Math.max(prev.timestamp, log.timestamp)
        prev.message = `傳送了 ${currentEmojis.join(' ')}`
        continue
      }

      // First emoji in this streak
      grouped.push({
        ...log,
        emojis: [...incomingEmojis],
      })
    } else {
      grouped.push({ ...log })
    }
  }

  return grouped
}
