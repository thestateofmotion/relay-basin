(() => {
  "use strict"

  const detailKey = "relay-basin.hudDetail"
  const detailModes = ["icons", "labels", "help"]
  const commands = ["move", "train", "strike", "upgrades"]
  const layoutKey = "relay-basin.panelLayout.v1"
  const viewKey = "relay-basin.commandView.v1"
  const inspectorKey = "relay-basin.lastCommand.v1"

  function mount({storage, onToolChange, onLayoutChange}) {
    const byId = id => document.getElementById(id)
    const body = document.body
    const display = byId("hud-display")
    const guide = byId("guide")
    const fullscreen = byId("fullscreen")
    const headerActions = fullscreen.parentElement
    const buttons = [...document.querySelectorAll("button[data-hud-tool]")]
    const panels = new Map([...document.querySelectorAll("[data-hud-panel]")].map(panel => [panel.dataset.hudPanel, panel]))
    const tray = byId("hud-panels")
    const inspector = byId("hud-inspector")
    const dock = byId("hud-dock-shell")
    const switchView = byId("hud-view-switch")
    const placeholders = new Map()
    const edges = [...document.querySelectorAll("[data-hud-edge]")]
    const viewport = byId("map-window")
    const chrome = window.PanelChrome.mount(panels)
    const windows = window.BasinWindowLayout.mount({panels,tray,viewport,edges,storage,onChange:scheduleLayout})
    let matchId = null
    let view = "focus"
    let currentCommand = "move"
    let open = new Set(["move", "upgrades"])
    let pinned = new Set(open)
    let utility = null
    let lastTool = null
    let tap = null
    let guideWasOpen = false
    let layoutFrame = 0
    let insets = {top:0,right:0,bottom:0,left:0}
    try { if (storage?.getItem(viewKey) === "windows") view = "windows" } catch {}
    try {
      const saved = JSON.parse(storage?.getItem(layoutKey) || "null")
      if (Array.isArray(saved?.open) && Array.isArray(saved.pinned)) {
        open = new Set(saved.open.filter(key => commands.includes(key)))
        pinned = new Set(saved.pinned.filter(key => open.has(key)))
      }
    } catch {}
    for (const button of buttons) {
      const key = button.dataset.hudTool
      if (commands.includes(key)) {
        button.setAttribute("aria-describedby","hud-"+key+"-count hud-"+key+"-meta")
      }
    }

    function measure() {
      layoutFrame = 0
      if (!matchId || windows.adjusting) return
      const map = viewport.getBoundingClientRect()
      if (!map.width || !map.height) return
      windows.refresh()
      const visible = [...panels.values()].filter(panel=>!panel.hidden)
      const docked = visible.filter(panel=>panel.dataset.floating!=="true")
      const custom = docked.length!==visible.length
      tray.dataset.allFloating = String(custom && !docked.length)
      tray.dataset.count = String(docked.length)
      let next = {top:0,right:0,bottom:0,left:0}
      for (const element of edges) {
        if (view === "focus" && (element === tray || element === dock)) continue
        if (view === "windows" && element === inspector) continue
        if (custom && element===tray) continue
        const rect = element.getBoundingClientRect()
        if (!rect.width || !rect.height || rect.bottom <= map.top || rect.top >= map.bottom) continue
        const side = element === tray || element === inspector
          ? getComputedStyle(element).getPropertyValue("--hud-panel-edge").trim() || "bottom" : element.dataset.hudEdge
        const extent = {top:rect.bottom-map.top, bottom:map.bottom-rect.top,
          left:rect.right-map.left, right:map.right-rect.left}[side]
        if (extent !== undefined) next[side] = Math.max(next[side], Math.ceil(extent))
      }
      if (custom) {
        const area={left:map.left+next.left,top:map.top+next.top,right:map.right-next.right,bottom:map.bottom-next.bottom}
        const openArea=window.BasinWindowLayout.freeMapArea(area,visible.map(panel=>panel.getBoundingClientRect()))
        next={left:Math.ceil(openArea.left-map.left),top:Math.ceil(openArea.top-map.top),
          right:Math.ceil(map.right-openArea.right),bottom:Math.ceil(map.bottom-openArea.bottom)}
      }
      chrome.refresh()
      if (Object.keys(next).some(side => next[side] !== insets[side])) {
        insets = next
        onLayoutChange()
      }
    }
    function scheduleLayout() {
      if (matchId && !layoutFrame) layoutFrame = requestAnimationFrame(measure)
    }
    function setDetail(value) {
      const detail = detailModes.includes(value) ? value : "labels"
      display.value = detail
      body.dataset.hudDetail = detail
      scheduleLayout()
    }
    let preference
    try { preference = storage?.getItem(detailKey) } catch {}
    setDetail(preference)
    display.addEventListener("change", () => {
      setDetail(display.value)
      try { storage?.setItem(detailKey, display.value) } catch {}
    })
    function isOpen(key) {
      if (!matchId || !key) return false
      return view === "focus" ? key === (utility || currentCommand) : open.has(key) || utility === key
    }
    function paintLayout() {
      const focused = view === "focus"
      body.dataset.activeCommand = utility || currentCommand
      for (const [key,panel] of panels) {
        panel.hidden = !isOpen(key)
        panel.dataset.pinned = String(!focused && pinned.has(key))
        const pin = panel.querySelector("[data-hud-pin]")
        if (pin) {
          pin.setAttribute("aria-pressed",String(pinned.has(key)))
          pin.title = (pinned.has(key) ? "Unpin " : "Pin ")+key+" panel"
          pin.setAttribute("aria-label",pin.title)
          pin.querySelector("span").textContent = pinned.has(key) ? "Pinned" : "Pin"
        }
      }
      guide.open = isOpen("manual")
      for (const button of buttons) {
        const key = button.dataset.hudTool
        button.setAttribute("aria-expanded",String(isOpen(key)))
        button.dataset.pinned = String(!focused && pinned.has(key))
        if (commands.includes(key)) {
          button.title = button.getAttribute("aria-label") + (focused ? "" : " · Double-tap to pin or unpin")
          if (focused) button.setAttribute("aria-pressed",String(isOpen(key)))
          else button.removeAttribute("aria-pressed")
        }
      }
      const count = matchId ? (focused ? 1 : open.size + Number(Boolean(utility))) : 0
      tray.hidden = count === 0
      tray.dataset.count = String(count)
      tray.style.setProperty("--hud-panel-count",count)
      onToolChange()
      scheduleLayout()
    }
    function save() {
      try { storage?.setItem(layoutKey,JSON.stringify({open:[...open],pinned:[...pinned]})) } catch {}
    }
    function reveal(key,keyboard = false) {
      const panel = panels.get(key)
      if (!panel) return
      lastTool = key
      windows.raise(key)
      panel.scrollIntoView({block:"nearest", inline:"nearest"})
      if (keyboard) panel.querySelector("[data-hud-pin],[data-hud-close]")?.focus({preventScroll:true})
    }
    function showPanel(key,keyboard) {
      if (view === "focus") {
        if (commands.includes(key)) {
          currentCommand = key
          utility = null
          try { storage?.setItem(inspectorKey,JSON.stringify({matchId,command:key})) } catch {}
        } else utility = key
        paintLayout()
        return
      }
      if (commands.includes(key)) open.add(key)
      else utility = key
      paintLayout()
      save()
      reveal(key,keyboard)
    }
    function closePanel(key,restoreFocus = false) {
      if (view === "focus") {
        if (key !== utility) return
        utility = null
        paintLayout()
        if (restoreFocus) buttons.find(b=>b.dataset.hudTool===key)?.focus({preventScroll:true})
        return
      }
      if (commands.includes(key)) { open.delete(key); pinned.delete(key) }
      else if (utility === key) utility = null
      paintLayout()
      save()
      if (restoreFocus) buttons.find(b => b.dataset.hudTool === key)?.focus({preventScroll:true})
    }
    function togglePin(key) {
      if (pinned.has(key)) pinned.delete(key)
      else pinned.add(key)
      showPanel(key,false)
    }
    function clearTap(commitClose = false) {
      const pending = tap
      tap = null
      if (pending?.timer) {
        clearTimeout(pending.timer)
        if (commitClose) closePanel(pending.key)
      }
    }
    for (const button of buttons) button.addEventListener("click", event => {
      if (!matchId) return
      const key = button.dataset.hudTool
      if (view === "focus") {
        if (utility === key) closePanel(key,event.detail===0)
        else showPanel(key,false)
        return
      }
      const pointer = event.detail !== 0
      const now = performance.now()
      const double = pointer && commands.includes(key) &&
        ((tap?.key === key && now - tap.at <= 420) || event.detail === 2)
      clearTap(!double)
      if (double) { togglePin(key); return }
      if (pointer && commands.includes(key)) tap = {key,at:now}
      if (!isOpen(key)) { showPanel(key,!pointer); return }
      if (pinned.has(key)) { reveal(key,!pointer); return }
      // Only a potential close waits for the second tap. Opening is immediate.
      if (tap) tap.timer = setTimeout(() => { tap = null; closePanel(key) },420)
      else closePanel(key,!pointer)
    })
    byId("hud-dock").addEventListener("keydown",event=>{
      if (!matchId || view !== "focus" || event.ctrlKey || event.metaKey || event.altKey) return
      const key = event.target.closest("[data-hud-tool]")?.dataset.hudTool
      const index = commands.indexOf(key)
      if (index < 0) return
      const count = commands.length
      const buttonKeys = {ArrowLeft:(index+count-1)%count, ArrowRight:(index+1)%count, Home:0, End:count-1}
      if (!Object.hasOwn(buttonKeys,event.key)) return
      event.preventDefault()
      const next = commands[buttonKeys[event.key]]
      showPanel(next,false)
      buttons.find(button=>button.dataset.hudTool===next)?.focus({preventScroll:true})
    })
    for (const button of document.querySelectorAll("[data-hud-close],[data-hud-pin],[data-hud-open]")) {
      button.addEventListener("click", event => {
        if (!matchId) return
        clearTap()
        if (button.dataset.hudPin) togglePin(button.dataset.hudPin)
        else if (button.dataset.hudOpen) showPanel(button.dataset.hudOpen,event.detail === 0)
        else closePanel(button.dataset.hudClose,true)
      })
    }
    tray.addEventListener("focusin", event => {
      const key = event.target.closest("[data-hud-panel]")?.dataset.hudPanel
      if (key) lastTool = key
    })
    guide.addEventListener("toggle", () => {
      if (matchId && utility === "manual" && !guide.open) closePanel("manual",true)
    })
    document.addEventListener("keydown", event => {
      if (event.key !== "Escape" || event.defaultPrevented || !matchId) return
      if (view === "focus") {
        if (utility) closePanel(utility,true)
        return
      }
      const key = utility || lastTool
      if (isOpen(key) && !pinned.has(key)) { clearTap(); closePanel(key,true) }
    })
    if (window.ResizeObserver) {
      const observer = new ResizeObserver(scheduleLayout)
      for (const edge of edges) observer.observe(edge)
      observer.observe(viewport)
    }
    window.addEventListener("resize", scheduleLayout)
    function applyView() {
      if (matchId) body.dataset.commandView = view
      else delete body.dataset.commandView
      const destination = view === "focus" ? "Windows" : "Command"
      switchView.querySelector("[data-view-action]").textContent = destination
      switchView.title = view === "focus" ? "Switch to movable windows" : "Switch to the command panel"
      switchView.setAttribute("aria-label",switchView.title)
      windows.setActive(Boolean(matchId) && view === "windows")
    }
    switchView.addEventListener("click",()=>{
      if (!matchId) return
      clearTap()
      utility = null
      view = view === "focus" ? "windows" : "focus"
      try { storage?.setItem(viewKey,view) } catch {}
      applyView()
      paintLayout()
    })
    function setMatch(id) {
      if (id === matchId) return
      if (!matchId && id) guideWasOpen = guide.open
      if (id && !matchId) {
        for (const panel of [byId("scores-card"),guide]) {
          const marker = document.createComment(panel.id)
          panel.before(marker)
          placeholders.set(panel,marker)
          tray.append(panel)
        }
      }
      clearTap()
      lastTool = null
      utility = null
      matchId = id
      if (id) {
        currentCommand = "move"
        try {
          const saved = JSON.parse(storage?.getItem(inspectorKey) || "null")
          if (saved?.matchId === id && commands.includes(saved.command)) currentCommand = saved.command
        } catch {}
      }
      body.classList.toggle("battle-hud", Boolean(id))
      if (id) chrome.activate()
      applyView()
      if (!id) chrome.deactivate()
      const fullscreenContainer = id && byId("hud-screen-slot") || headerActions
      fullscreenContainer.append(fullscreen)
      paintLayout()
      if (!id) {
        for (const [panel,marker] of placeholders) marker.replaceWith(panel)
        placeholders.clear()
        guide.open = guideWasOpen
      }
    }
    return {setMatch, scheduleLayout, isOpen, get insets() {return insets}}
  }
  window.BattleControls = {mount}
})()
