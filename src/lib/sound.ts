// Web Audio API synthesizer for Christmas bell chimes, steals, freezes, and celebrations!
class SoundEffects {
  private ctx: AudioContext | null = null

  private getContext() {
    if (typeof window === 'undefined') return null
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (AudioCtx) {
        this.ctx = new AudioCtx()
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume()
    }
    return this.ctx
  }

  // Christmas Jingle chime (high crisp bell notes)
  playJingle() {
    try {
      const ctx = this.getContext()
      if (!ctx) return
      const notes = [523.25, 659.25, 783.99, 1046.5] // C5, E5, G5, C6
      const now = ctx.currentTime
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(freq, now + idx * 0.08)
        gain.gain.setValueAtTime(0.15, now + idx * 0.08)
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.4)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(now + idx * 0.08)
        osc.stop(now + idx * 0.08 + 0.4)
      })
    } catch {
      // Audio playback might be prevented by browser policy before user interaction
    }
  }

  // Dramatic steal sound
  playSteal() {
    try {
      const ctx = this.getContext()
      if (!ctx) return
      const now = ctx.currentTime
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(300, now)
      osc.frequency.exponentialRampToValueAtTime(600, now + 0.2)
      gain.gain.setValueAtTime(0.12, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.3)
    } catch {}
  }

  // Ice / Freeze sound
  playFreeze() {
    try {
      const ctx = this.getContext()
      if (!ctx) return
      const now = ctx.currentTime
      const notes = [880, 1174.66, 1760] // A5, D6, A6
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(freq, now + idx * 0.06)
        gain.gain.setValueAtTime(0.18, now + idx * 0.06)
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.5)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(now + idx * 0.06)
        osc.stop(now + idx * 0.06 + 0.5)
      })
    } catch {}
  }

  // Fanfare / Final win sound
  playVictory() {
    try {
      const ctx = this.getContext()
      if (!ctx) return
      const chord = [523.25, 659.25, 783.99, 1046.5]
      const now = ctx.currentTime
      chord.forEach((freq) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(freq, now)
        gain.gain.setValueAtTime(0.2, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(now)
        osc.stop(now + 1.2)
      })
    } catch {}
  }

  // Dramatic intro fanfare for FINAL_SWAP / FINAL_SHOWDOWN transitions
  playDramaticIntro(variant: 'swap' | 'showdown') {
    try {
      const ctx = this.getContext()
      if (!ctx) return
      const now = ctx.currentTime

      if (variant === 'swap') {
        // Royal fanfare: G4 -> C5 -> E5 -> G5 (sustained)
        const seq = [
          { freq: 392.0, time: 0, dur: 0.14 },
          { freq: 523.25, time: 0.12, dur: 0.14 },
          { freq: 659.25, time: 0.24, dur: 0.16 },
          { freq: 783.99, time: 0.38, dur: 0.75 },
        ]
        seq.forEach(({ freq, time, dur }) => {
          const osc = ctx.createOscillator()
          const gain = ctx.createGain()
          osc.type = 'triangle'
          osc.frequency.setValueAtTime(freq, now + time)
          gain.gain.setValueAtTime(0.18, now + time)
          gain.gain.exponentialRampToValueAtTime(0.001, now + time + dur)
          osc.connect(gain)
          gain.connect(ctx.destination)
          osc.start(now + time)
          osc.stop(now + time + dur)
        })
      } else {
        // Showdown impact bass + rising heroic chord
        const bass = ctx.createOscillator()
        const bassGain = ctx.createGain()
        bass.type = 'sine'
        bass.frequency.setValueAtTime(110, now)
        bass.frequency.exponentialRampToValueAtTime(55, now + 0.5)
        bassGain.gain.setValueAtTime(0.28, now)
        bassGain.gain.exponentialRampToValueAtTime(0.001, now + 0.55)
        bass.connect(bassGain)
        bassGain.connect(ctx.destination)
        bass.start(now)
        bass.stop(now + 0.55)

        const notes = [293.66, 349.23, 440.0, 587.33, 880.0] // D4 F4 A4 D5 A5
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator()
          const gain = ctx.createGain()
          osc.type = idx === notes.length - 1 ? 'triangle' : 'sawtooth'
          const t = now + idx * 0.09
          const dur = idx === notes.length - 1 ? 0.9 : 0.22
          osc.frequency.setValueAtTime(freq, t)
          gain.gain.setValueAtTime(idx === notes.length - 1 ? 0.2 : 0.1, t)
          gain.gain.exponentialRampToValueAtTime(0.001, t + dur)
          osc.connect(gain)
          gain.connect(ctx.destination)
          osc.start(t)
          osc.stop(t + dur)
        })
      }
    } catch {}
  }
}

export const sounds = new SoundEffects()
