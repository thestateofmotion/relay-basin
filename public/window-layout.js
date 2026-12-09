(() => {
  "use strict"

  const storageKey = "relay-basin.windowPositions.v1"
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value))
  const valid = r => r && [r.x, r.y, r.width, r.height].every(Number.isFinite) &&
    r.x >= 0 && r.x <= 1 && r.y >= 0 && r.y <= 1 && r.width > 0 && r.height > 0

  // Coordinates are saved as a fraction of the distance a window can move,
  // so the same arrangement follows a rotated phone without losing its original size.
  function mount({panels, tray, viewport, edges, storage, onChange}) {
    const positions = new Map()
    let stack = []
    let active = false
    let gesture = null
    let lastResizeTap = null
    try {
      const saved = JSON.parse(storage?.getItem(storageKey) || "null")
      for (const key of panels.keys()) {
        if (valid(saved?.positions?.[key])) positions.set(key, saved.positions[key])
      }
      if (Array.isArray(saved?.stack)) stack = [...new Set(saved.stack.filter(key => panels.has(key)))]
    } catch {}

    function save() {
      try { storage?.setItem(storageKey, JSON.stringify({positions:Object.fromEntries(positions), stack})) } catch {}
    }
    function raise(key) {
      if (!active || !panels.has(key) || stack.at(-1) === key) return
      stack = stack.filter(k => k !== key)
      stack.push(key)
      for (const [k,panel] of panels) panel.style.zIndex = String(stack.indexOf(k) + 2)
      if (positions.size) save()
    }
    function bounds() {
      const map = viewport.getBoundingClientRect()
      const inset = Math.max(4, parseFloat(getComputedStyle(tray).left) || 0)
      let top = map.top + 4
      for (const el of edges) {
        if (el.dataset.hudEdge !== "top" || el.id === "surge-cue") continue
        const r = el.getBoundingClientRect()
        if (r.width && r.height) top = Math.max(top, r.bottom + 3)
      }
      return {left:map.left+inset, right:map.right-inset, top,
        bottom:map.bottom-4, dock:document.getElementById("hud-dock-shell").getBoundingClientRect()}
    }
    function bottomAt(x, width, b) {
      return b.dock.width && x < b.dock.right && x+width > b.dock.left
        ? Math.min(b.bottom,b.dock.top-3) : b.bottom
    }
    function shape(wanted,b) {
      const availableWidth = Math.max(1,b.right-b.left)
      const width = clamp(wanted.width,Math.min(146,availableWidth),availableWidth)
      const x = clamp(wanted.x,b.left,b.right-width)
      const bottom = Math.max(b.top+1,bottomAt(x,width,b))
      const availableHeight = bottom-b.top
      const height = clamp(wanted.height,Math.min(108,availableHeight),availableHeight)
      return {x,y:clamp(wanted.y,b.top,bottom-height),width,height}
    }
    function apply(panel,r) {
      panel.dataset.floating = "true"
      for (const [name,value] of [["left",r.x],["top",r.y],["width",r.width],["height",r.height]]) {
        const css = Math.round(value)+"px"
        if (panel.style[name] !== css) panel.style[name] = css
      }
    }
    function remember(key,r,b) {
      const dx = b.right-b.left-r.width
      const dy = bottomAt(r.x,r.width,b)-b.top-r.height
      positions.set(key,{x:dx>0?clamp((r.x-b.left)/dx,0,1):0,y:dy>0?clamp((r.y-b.top)/dy,0,1):0,width:r.width,height:r.height})
      save()
    }
    function clearStyles(panel) {
      delete panel.dataset.floating
      for (const name of ["left","top","width","height","z-index"]) panel.style.removeProperty(name)
    }
    function refresh() {
      if (!active || gesture) return
      const b = bounds()
      for (const [key,p] of positions) {
        const panel=panels.get(key)
        if (panel.hidden) continue
        const width=Math.min(p.width,b.right-b.left)
        const x=b.left+p.x*(b.right-b.left-width)
        const y=b.top+p.y*Math.max(0,bottomAt(x,width,b)-b.top-p.height)
        apply(panel,shape({x,y,width,height:p.height},b))
      }
    }
    function setActive(value) {
      if (active === value) return
      active = value
      if (!value) {
        cancel()
        for (const panel of panels.values()) clearStyles(panel)
        return
      }
      for (const [key,panel] of panels) panel.style.zIndex=String(stack.indexOf(key)+2)
      refresh()
    }
    function fit(key) {
      const panel = panels.get(key)
      const content = panel?.querySelector(".hud-window-body")
      if (!content) return
      const b=bounds(), current=panel.getBoundingClientRect()
      // Reflow the contents at a readable width before measuring their full height.
      const target=shape({x:current.x,y:current.y,width:Math.max(current.width,330),height:108},b)
      apply(panel,target)
      target.height += content.scrollHeight - content.clientHeight
      const r=shape(target,b)
      apply(panel,r)
      remember(key,r,b)
      raise(key)
      onChange()
    }
    function reset() {
      cancel()
      positions.clear()
      stack=[]
      for (const panel of panels.values()) clearStyles(panel)
      save()
      onChange()
    }
    function cancel() {
      const g=gesture
      gesture=null
      lastResizeTap=null
      if (!g) return
      delete g.panel.dataset.adjusting
      if (g.grip.hasPointerCapture(g.id)) g.grip.releasePointerCapture(g.id)
      if (g.started) {
        clearStyles(g.panel)
        g.panel.style.zIndex=String(stack.indexOf(g.key)+2)
        refresh()
        onChange()
      }
    }
    function actionAt(target) {
      const panel=target.closest("[data-hud-panel]")
      if (!panel || !tray.contains(panel)) return null
      const resize=target.closest("[data-panel-resize]")
      const move=target.closest("[data-panel-move]")
      const header=target.closest(".hud-panel-head,.hud-sheet-head,#scores-card>.split")
      if (!move && !resize && (!header || target.closest("button,a,input,summary,select"))) return null
      return {panel,key:panel.dataset.hudPanel,grip:resize||move||header,resize:Boolean(resize)}
    }
    tray.addEventListener("pointerdown", event => {
      if (!active || !event.isPrimary || event.button !== 0 || gesture) return
      const panel=event.target.closest("[data-hud-panel]")
      if (panel) raise(panel.dataset.hudPanel)
      const action=actionAt(event.target)
      if (!action) return
      gesture={...action,id:event.pointerId,x:event.clientX,y:event.clientY,
        origin:action.panel.getBoundingClientRect(),bounds:bounds(),started:false}
      action.grip.setPointerCapture(event.pointerId)
    })
    tray.addEventListener("pointermove", event => {
      const g=gesture
      if (!g || g.id!==event.pointerId) return
      const dx=event.clientX-g.x,dy=event.clientY-g.y
      if (!g.started && Math.hypot(dx,dy)<4) return
      g.started=true
      g.panel.dataset.adjusting=g.resize?"size":"position"
      const r=g.origin
      g.latest=shape(g.resize ? {x:r.x,y:r.y,width:r.width+dx,height:r.height+dy}
        : {x:r.x+dx,y:r.y+dy,width:r.width,height:r.height},g.bounds)
      apply(g.panel,g.latest)
    })
    tray.addEventListener("pointerup", event => {
      const g=gesture
      if (!g || event.pointerId!==g.id) return
      gesture=null
      delete g.panel.dataset.adjusting
      if (g.started) {
        lastResizeTap=null
        remember(g.key,g.latest,g.bounds)
        onChange()
      } else if (g.resize) {
        const now=performance.now()
        if (lastResizeTap?.key===g.key && now-lastResizeTap.at<430) {
          lastResizeTap=null
          fit(g.key)
        } else lastResizeTap={key:g.key,at:now}
      } else lastResizeTap=null
    })
    for (const type of ["pointercancel","lostpointercapture"]) {
      tray.addEventListener(type,e=>{if (gesture?.id===e.pointerId) cancel()})
    }
    tray.addEventListener("focusin",e=>{
      const panel=e.target.closest("[data-hud-panel]")
      if (panel) raise(panel.dataset.hudPanel)
    })
    tray.addEventListener("keydown",event=>{
      if (!active || event.altKey || event.metaKey || event.ctrlKey) return
      const action=actionAt(event.target)
      if (!action) return
      if (action.resize && (event.key==="Enter" || event.key===" ")) {
        event.preventDefault()
        fit(action.key)
        return
      }
      const arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}
      if (!Object.hasOwn(arrows,event.key)) return
      event.preventDefault()
      const [dx,dy]=arrows[event.key], step=event.shiftKey?48:12
      const r=action.panel.getBoundingClientRect(), b=bounds()
      const next=shape(action.resize ? {x:r.x,y:r.y,width:r.width+dx*step,height:r.height+dy*step}
        : {x:r.x+dx*step,y:r.y+dy*step,width:r.width,height:r.height},b)
      apply(action.panel,next)
      remember(action.key,next,b)
      onChange()
    })
    document.getElementById("hud-reset-layout").addEventListener("click",()=>{if(active) reset()})
    window.addEventListener("resize",cancel)
    return {setActive, refresh, raise, get adjusting() {return Boolean(gesture?.started)}}
  }

  // Fit the map between freely placed windows. With at most five visible windows
  // we can evaluate every horizontal span and its free vertical gaps on release.
  function freeMapArea(area, windows) {
    const xs=[area.left,area.right], blocks=[]
    for (const r of windows) {
      const left=Math.max(area.left,r.left-3),right=Math.min(area.right,r.right+3)
      const top=Math.max(area.top,r.top-3),bottom=Math.min(area.bottom,r.bottom+3)
      if (right<=left || bottom<=top) continue
      xs.push(left,right)
      blocks.push({left,right,top,bottom})
    }
    xs.sort((a,b)=>a-b)
    blocks.sort((a,b)=>a.top-b.top)
    let best=null,score=0
    const aspect=viewportAspect()
    function consider(left,right,top,bottom) {
      const w=right-left,h=bottom-top
      if (w<120 || h<84) return
      const size=Math.min(w/aspect,h)
      const rank=size+Math.min(w*h/1000000,5)
      if (rank>score) {score=rank;best={left,top,right,bottom}}
    }
    for (let i=0;i<xs.length-1;i++) for (let j=i+1;j<xs.length;j++) {
      const left=xs[i],right=xs[j]
      if (right-left<120) continue
      let top=area.top
      for (const r of blocks) if (r.left<right && r.right>left) {
        consider(left,right,top,r.top)
        top=Math.max(top,r.bottom)
      }
      consider(left,right,top,area.bottom)
    }
    return best||area
  }
  function viewportAspect() {
    return window.innerWidth < window.innerHeight*.98 ? 760/1280 : 1280/760
  }
  window.BasinWindowLayout={mount,freeMapArea}
})()
