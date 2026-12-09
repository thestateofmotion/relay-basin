(() => {
  "use strict"

  function button(attribute, key, title) {
    const control = document.createElement("button")
    control.type = "button"
    control.setAttribute(attribute, key)
    control.title = title
    return control
  }

  function move(node, parent, before = null) {
    if (parent.moveBefore && parent.isConnected && node.isConnected) parent.moveBefore(node,before)
    else parent.insertBefore(node,before)
  }

  function keepFocus(action) {
    const focus = document.activeElement
    action()
    if (focus && focus !== document.body && focus.isConnected && focus !== document.activeElement) {
      focus.focus({preventScroll:true})
    }
  }

  function mount(panels) {
    const windows = []
    let active = false, frame = 0, listeners, sizes, changes

    function refresh() {
      if (!active || frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        for (const win of windows) measure(win)
      })
    }

    function syncThumb(win) {
      const {body,thumb,range,travel} = win
      const progress = range > 0 ? Math.max(0,Math.min(1,body.scrollTop/range)) : 0
      thumb.style.transform = "translateY("+(progress*travel)+"px)"
      thumb.setAttribute("aria-valuenow", String(Math.round(progress*100)))
    }

    function measure(win) {
      const {body,rail,thumb} = win
      const range = body.scrollHeight - body.clientHeight
      const visible = body.clientHeight > 0 && range > 1
      if (rail.hidden === visible) rail.hidden = !visible
      const tab = visible ? 0 : -1
      if (body.tabIndex !== tab) body.tabIndex = tab
      if (!visible) return
      const length = rail.clientHeight
      // A short window still needs both a touchable thumb and usable track travel.
      const minimum = Math.min(44,length*.54)
      const thumbLength = Math.max(minimum,length*body.clientHeight/body.scrollHeight)
      win.range = body.scrollHeight - body.clientHeight
      win.travel = Math.max(0,length-thumbLength)
      thumb.style.height = thumbLength+"px"
      syncThumb(win)
    }

    function wireScrollbar(win, signal) {
      const {body,rail,thumb} = win
      let drag = null
      function updatePointer(event) {
        if (!drag || drag.id !== event.pointerId || !win.travel) return
        const y = event.clientY - rail.getBoundingClientRect().top - drag.offset
        body.scrollTop = Math.max(0,Math.min(1,y/win.travel))*win.range
        syncThumb(win)
      }
      rail.addEventListener("pointerdown", event => {
        if (event.button !== 0 || drag || !event.isPrimary) return
        measure(win)
        if (rail.hidden || !win.travel) return
        event.preventDefault()
        const rect = thumb.getBoundingClientRect()
        drag = {id:event.pointerId,offset:thumb.contains(event.target) ? event.clientY-rect.top : rect.height/2}
        thumb.focus({preventScroll:true})
        rail.setPointerCapture(event.pointerId)
        updatePointer(event)
      }, {signal})
      rail.addEventListener("pointermove", updatePointer, {signal})
      function endPointer(event) {
        if (!drag || drag.id !== event.pointerId) return
        drag = null
        if (rail.hasPointerCapture(event.pointerId)) rail.releasePointerCapture(event.pointerId)
      }
      for (const type of ["pointerup","pointercancel","lostpointercapture"]) rail.addEventListener(type,endPointer,{signal})
      body.addEventListener("scroll", () => {
        if (!rail.hidden) syncThumb(win)
      }, {passive:true,signal})
      rail.addEventListener("wheel", event => {
        if (event.ctrlKey || !event.deltaY) return
        event.preventDefault()
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? body.clientHeight : 1
        body.scrollTop += event.deltaY*unit
      }, {passive:false,signal})
      thumb.addEventListener("keydown", event => {
        if (event.altKey || event.ctrlKey || event.metaKey) return
        const page = Math.max(1,body.clientHeight-24)
        switch (event.key) {
          case "ArrowDown": body.scrollTop += 32; break
          case "ArrowUp": body.scrollTop -= 32; break
          case "PageDown": body.scrollTop += page; break
          case "PageUp": body.scrollTop -= page; break
          case " ": body.scrollTop += event.shiftKey ? -page : page; break
          case "Home": body.scrollTop = 0; break
          case "End": body.scrollTop = body.scrollHeight; break
          default: return
        }
        event.preventDefault()
        syncThumb(win)
      }, {signal})
    }

    function activate() {
      if (active) { refresh(); return }
      active = true
      listeners = new AbortController()
      sizes = window.ResizeObserver && new ResizeObserver(refresh)
      changes = new MutationObserver(records => {
        for (const record of records) {
          if (record.type !== "childList" || !record.target.classList?.contains("hud-window-body")) continue
          for (const node of record.removedNodes) if (node.nodeType === 1) sizes?.unobserve(node)
          for (const node of record.addedNodes) if (node.nodeType === 1) sizes?.observe(node)
        }
        refresh()
      })
      keepFocus(() => {
        for (const [key,panel] of panels) {
          const head = Array.from(panel.children).find(el => el.matches(".hud-panel-head,.hud-sheet-head,.split"))
          const title = head?.querySelector("h2")
          if (!title) continue
          const name = key === "scores" ? "Scores" : title.textContent.trim()
          const grip = button("data-panel-move",key,"Move "+name+" panel. Drag or use the arrow keys.")
          const words = Array.from(title.childNodes)
          title.append(grip)
          for (const word of words) move(word,grip)
          grip.setAttribute("aria-description","Drag or use the arrow keys to move this panel.")

          const body = document.createElement("div")
          body.className = "hud-window-body"
          body.id = "hud-body-"+key
          body.setAttribute("role","region")
          body.setAttribute("aria-label",name+" panel content")
          head.after(body)
          while (body.nextSibling) move(body.nextSibling,body)

          const rail = document.createElement("div")
          rail.className = "hud-scroll-rail"
          rail.hidden = true
          const thumb = button("data-panel-scroll",key,"Scroll "+name+" panel")
          thumb.setAttribute("role","scrollbar")
          thumb.setAttribute("aria-label",thumb.title)
          thumb.setAttribute("aria-orientation","vertical")
          thumb.setAttribute("aria-controls",body.id)
          thumb.setAttribute("aria-valuemin","0")
          thumb.setAttribute("aria-valuemax","100")
          thumb.setAttribute("aria-valuenow","0")
          rail.append(thumb)
          const resize = button("data-panel-resize",key,"Drag or use arrow keys to resize. Double-tap or press Enter to fit contents.")
          resize.setAttribute("aria-label","Resize "+name+" panel")
          panel.append(rail,resize)
          const win = {body,title,grip,rail,thumb,resize,range:0,travel:0}
          windows.push(win)
          wireScrollbar(win,listeners.signal)
          sizes?.observe(body)
          sizes?.observe(rail)
          for (const child of body.children) sizes?.observe(child)
          changes.observe(body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["class","style","open","hidden"]})
        }
      })
      window.addEventListener("resize",refresh,{passive:true,signal:listeners.signal})
      refresh()
    }

    function deactivate() {
      if (!active) return
      active = false
      listeners.abort()
      sizes?.disconnect()
      changes.disconnect()
      cancelAnimationFrame(frame)
      frame = 0
      keepFocus(() => {
        for (const {body,title,grip,rail,resize} of windows) {
          while (body.firstChild) move(body.firstChild,body.parentNode,body)
          while (grip.firstChild) move(grip.firstChild,title,grip)
          body.remove()
          grip.remove()
          rail.remove()
          resize.remove()
        }
      })
      windows.length = 0
    }

    return {activate,deactivate,refresh}
  }

  window.PanelChrome = {mount}
})()
