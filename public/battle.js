(() => {
  "use strict"

  const detailKey = "relay-basin.hudDetail"
  const detailModes = ["icons", "labels", "help"]
  const panels = {
    move: ["Move squads", "Tap a destination or double-tap an owned site to change your source. Check the route, then send half or all of the squads there."],
    train: ["Train at base", "New squads appear at your headquarters. Larger batches buy two or three training orders at the displayed total cost."],
    strike: ["Missile strike", "Choose a neutral or enemy relay as your destination. Missiles damage its wall and troops. Send squads to capture it."],
    upgrades: ["Upgrades", "Research improves your commander. Walls and turrets defend the owned relay you choose."],
    scores: ["Standings", "Hold relays to earn charge. In 2v2, both teammates contribute to the same score."],
    manual: ["Field manual", "Game rules and controls."]
  }

  function mount({storage, onToolChange, onLayoutChange}) {
    const byId = id => document.getElementById(id)
    const body = document.body
    const display = byId("hud-display")
    const guide = byId("guide")
    const fullscreen = byId("fullscreen")
    const headerActions = fullscreen.parentElement
    const buttons = [...document.querySelectorAll("button[data-hud-tool]")]
    const edges = [...document.querySelectorAll("[data-hud-edge]")]
    const viewport = byId("map-window")
    let matchId = null
    let tool = "none"
    let guideWasOpen = false
    let layoutFrame = 0
    let insets = {top:0,right:0,bottom:0,left:0}

    function measure() {
      layoutFrame = 0
      if (!matchId) return
      const map = viewport.getBoundingClientRect()
      if (!map.width || !map.height) return
      const next = {top:0,right:0,bottom:0,left:0}
      for (const element of edges) {
        const rect = element.getBoundingClientRect()
        if (!rect.width || !rect.height || rect.bottom <= map.top || rect.top >= map.bottom) continue
        const side = element.dataset.hudEdge
        const extent = {top:rect.bottom-map.top, bottom:map.bottom-rect.top,
          left:rect.right-map.left, right:map.right-rect.left}[side]
        if (extent !== undefined) next[side] = Math.max(next[side], Math.ceil(extent))
      }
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
    function select(next, focusPanel = false) {
      const previous = tool
      tool = Object.hasOwn(panels, next) ? next : "none"
      body.dataset.hudTool = tool
      for (const button of buttons) button.setAttribute("aria-expanded", String(button.dataset.hudTool === tool))
      guide.open = tool === "manual"
      if (tool !== "none") {
        byId("hud-sheet-title").textContent = panels[tool][0]
        byId("hud-panel-help").textContent = panels[tool][1]
      }
      onToolChange(tool)
      if (focusPanel && tool !== "none") {
        const panel = tool === "scores" ? byId("scores-card") : tool === "manual" ? guide : byId("orders-card")
        panel.querySelector("[data-hud-close]")?.focus({preventScroll:true})
      } else if (focusPanel && previous !== "none") {
        buttons.find(button => button.dataset.hudTool === previous)?.focus({preventScroll:true})
      }
      scheduleLayout()
    }
    for (const button of buttons) button.addEventListener("click", event => {
      if (matchId) select(tool === button.dataset.hudTool ? "none" : button.dataset.hudTool, event.detail === 0)
    })
    for (const button of document.querySelectorAll("[data-hud-close]")) {
      button.addEventListener("click", () => { if (matchId) select("none", true) })
    }
    guide.addEventListener("toggle", () => {
      if (matchId && tool === "manual" && !guide.open) select("none", true)
    })
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !event.defaultPrevented && matchId && tool !== "none") {
        select("none", true)
      }
    })
    if (window.ResizeObserver) {
      const observer = new ResizeObserver(scheduleLayout)
      for (const edge of edges) observer.observe(edge)
      observer.observe(viewport)
    }
    window.addEventListener("resize", scheduleLayout)
    function setMatch(id) {
      if (id === matchId) return
      if (!matchId && id) guideWasOpen = guide.open
      matchId = id
      body.classList.toggle("battle-hud", Boolean(id))
      const fullscreenContainer = id && byId("hud-screen-slot") || headerActions
      fullscreenContainer.append(fullscreen)
      select("none")
      if (!id) guide.open = guideWasOpen
    }
    return {setMatch, scheduleLayout, get tool() {return tool}, get insets() {return insets}}
  }
  window.BattleControls = {mount}
})()
