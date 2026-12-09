(() => {
  "use strict"

  const priority = {capture:1,surge:3,lead:2,finish:4}

  function mount(button) {
    const Context = window.AudioContext || window.webkitAudioContext
    const label = button.querySelector("[data-sound-label]")
    let context, loading, active
    let enabled = false, revision = 0
    const clips = new Map()

    function setButton() {
      button.setAttribute("aria-pressed",String(enabled))
      label.textContent = enabled ? "Sound on" : "Sound off"
      button.setAttribute("aria-label",enabled ? "Mute projector sound" : "Enable projector sound")
      button.title = button.getAttribute("aria-label")
    }

    function stop() {
      if (!active) return
      const {source,gain} = active
      active = null
      const now = context.currentTime
      gain.gain.cancelScheduledValues(now)
      gain.gain.setValueAtTime(gain.gain.value,now)
      gain.gain.linearRampToValueAtTime(0,now+.025)
      source.stop(now+.03)
    }

    function play(kind) {
      const buffer = clips.get(kind)
      if (!enabled || !buffer || document.hidden || context.state !== "running") return
      const now = context.currentTime
      // Give the featured cue room to sound when several relays move at once.
      if (active && now-active.start < .55 && priority[kind] <= priority[active.kind]) return
      stop()
      const source = context.createBufferSource(), gain = context.createGain()
      source.buffer = buffer
      gain.gain.value = .72
      source.connect(gain)
      gain.connect(context.destination)
      active = {kind,start:now,source,gain}
      source.onended = () => {
        if (active?.source === source) active = null
        source.disconnect()
        gain.disconnect()
      }
      source.start()
    }

    button.hidden = false
    setButton()
    if (!Context) {
      button.disabled = true
      button.title = "Projector audio is unavailable in this browser"
      return {play,stop}
    }
    async function loadClips() {
      await Promise.all(Object.keys(priority).map(async kind => {
        if (clips.has(kind)) return
        const response = await fetch("/sfx/"+kind+".mp3")
        if (!response.ok) throw new Error("Sound file unavailable")
        const buffer = await context.decodeAudioData(await response.arrayBuffer())
        clips.set(kind,buffer)
      }))
    }
    button.addEventListener("click",async () => {
      const version = ++revision
      enabled = !enabled
      setButton()
      if (!enabled) {stop();return}
      try {
        // Resume inside the click so touch browsers can grant audio playback.
        if (!context) context = new Context()
        const unlocked = context.resume()
        if (!loading) loading = loadClips().finally(() => {loading=null})
        await Promise.all([unlocked,loading])
      } catch {
        if (version !== revision) return
        enabled = false
        stop()
        setButton()
        button.title = "Couldn’t load projector sound. Tap to retry."
        button.setAttribute("aria-label",button.title)
      }
    })
    document.addEventListener("visibilitychange",() => {if (document.hidden) stop()})
    return {play,stop}
  }

  window.BasinBoardSound = {mount}
})()
