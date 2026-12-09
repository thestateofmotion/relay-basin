(() => {
  "use strict"

  const byId = id => document.getElementById(id)
  const show = (id, visible) => { byId(id).hidden = !visible }
  const write = (id, value) => {
    const el = byId(id)
    if (el.textContent !== value) el.textContent = value
  }
  const markup = (id, value) => {
    const el = byId(id)
    if (el._source !== value) {
      el.innerHTML = value
      el._source = value
    }
  }
  const escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))
  const color = value => /^#[a-f0-9]{3,8}$/i.test(value || "") ? value : "#c4d393"
  const marker = player => '<i class="player-mark" style="--player:' + color(player.color) + '" aria-hidden="true"></i>'
  const number = value => Math.max(0, Math.floor(Number(value) || 0))
  const clock = seconds => Math.floor(seconds / 60) + ":" + String(number(seconds % 60)).padStart(2,"0")
  const room = location.pathname.match(/^\/r\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})(?:\/(board))?\/?$/i)
  const roomId = room?.[1].toLowerCase()
  const roomPath = roomId ? "/r/"+roomId : ""
  const isBoard = room ? room[2] === "board" : location.pathname.replace(/\/+$/, "") === "/board"
  const storagePrefix = roomId ? "relay-basin.room."+roomId+"." : "relay-basin."
  const storageKey = storagePrefix+"playerToken"
  let token = ""
  let hostToken = ""
  let storage
  if (!isBoard) {
    for (const type of ["localStorage","sessionStorage"]) {
      try {
        const candidate = window[type]
        candidate.setItem("relay-basin.storage-check","1")
        candidate.removeItem("relay-basin.storage-check")
        storage = candidate
        break
      } catch {}
    }
    token = storage?.getItem(storageKey) || ""
    if (roomId) hostToken = storage?.getItem(storagePrefix+"hostToken") || ""
  }
  let state = null
  let selectedFrom = null
  let selectedTo = null
  let routeScope = ""
  let savedRoute = ""
  let fortifySite = null
  let turretSite = null
  let mapZoomed = false
  let tab = "orders"
  let busy = false
  let revision = 0
  let pollVersion = 0
  let noticeTimer
  let connected = false
  let tableCallout = null
  const seenImpacts = new Set()
  let boardNeedsBaseline = true
  const atlas = window.BasinAtlas.mount(byId("atlas"), {onSelect: chooseNode})
  document.body.classList.toggle("board", isBoard)
  document.body.classList.toggle("online-room",Boolean(roomId))
  document.body.classList.add("lobby")
  byId("project-link").href = roomPath+"/board"
  if (roomId) {
    write("share-help",isBoard ? "Scan the code or open the invite link" : "Share this invite link with the other commanders.")
    byId("join-qr").alt = "Scan to join this game"
    document.title = "Relay Basin | Online game"
  }
  show("copy-invite",Boolean(roomId) && !isBoard)
  show("project-link", !isBoard)
  show("fullscreen", Boolean(isBoard && (document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen)))
  if (isBoard) {
    show("join-card", false)
    show("guide", false)
    byId("join-qr").src = roomPath+"/join-qr.svg"
    byId("page-desc").setAttribute("aria-live","polite")
    document.title = "Relay Basin | Projector"
  }

  const demoPlayers = [
    {id:"a",name:"Juniper",color:"#d5ec80",home:"base-a"},
    {id:"b",name:"Ember",color:"#ed9675",home:"base-b"},
    {id:"c",name:"Glacier",color:"#8bcfdd",home:"base-c"},
    {id:"d",name:"Iris",color:"#b6a9eb",home:"base-d"}
  ]
  const demoNodes = [
    {id:"base-a",name:"Juniper",kind:"base",x:.20,y:.19,owner:"a",units:12},
    {id:"base-b",name:"Ember",kind:"base",x:.80,y:.17,owner:"b",units:9},
    {id:"base-c",name:"Glacier",kind:"base",x:.82,y:.80,owner:"c",units:15},
    {id:"base-d",name:"Iris",kind:"base",x:.18,y:.81,owner:"d",units:10},
    {id:"r1",name:"North Spire",kind:"relay",x:.52,y:.26,owner:null,units:4},
    {id:"r2",name:"West Reach",kind:"relay",x:.32,y:.53,owner:null,units:4},
    {id:"r3",name:"East Reach",kind:"relay",x:.64,y:.65,owner:null,units:4}
  ]
  const previewRelays = [
    {id:"crown",name:"Crown Relay",x:.5,y:.24},
    {id:"gale",name:"Gale Relay",x:.738,y:.392,owner:"a",turret:true},
    {id:"ember",name:"Ember Relay",x:.647,y:.638},
    {id:"tide",name:"Tide Relay",x:.353,y:.638},
    {id:"quarry",name:"Quarry Relay",x:.262,y:.392}
  ].map(site => ({kind:"relay",owner:null,units:5,wall:0,...site}))
  const turretResearch = {
    range:{name:"Range",effect:"Tracks the final 70% of an incoming route, up from 45%."},
    rapid:{name:"Rapid fire",effect:"Fires every 0.75 seconds. A standard turret fires every 1.5 seconds."}
  }
  function previewApproach(origin,relay,branch,t) {
    const elapsed = t % 16
    const cycle = Math.floor(t / 16)
    const convoyId = "preview-"+relay.id+"-"+cycle
    const progress = elapsed / 16
    const lockAt = branch === "range" ? .30 : .55
    const interval = branch === "rapid" ? .75 : 1.5
    const position = fraction => ({x:origin.x+(relay.x-origin.x)*fraction,y:origin.y+(relay.y-origin.y)*fraction})
    const shots = []
    let fired = 0
    for (let time = 16*lockAt+1; time <= elapsed; time += interval) {
      fired++
      const ttl = 1.75-(elapsed-time)
      if (ttl<=0) continue
      const shot = {id:convoyId+"-shot-"+fired,node:relay.id,owner:relay.owner,target:convoyId,...position(time/16),ttl,damage:1,turretUpgrade:branch}
      if (branch === "rapid") shot.barrel = (fired-1)%2
      shots.push(shot)
    }
    const tracking = progress >= lockAt
    return {
      site:{...relay,turret:true,turretUpgrade:branch,turretTarget:tracking ? convoyId : null,turretAim:tracking ? position(progress) : null},
      fleet:{id:convoyId,owner:origin.owner,from:origin.id,to:relay.id,units:12-fired,progress},
      shots
    }
  }
  function preview() {
    const t = Date.now() / 1000
    if (turretsAvailable()) {
      const research = turretResearchAvailable()
      const approaches = [previewApproach(demoNodes[1],previewRelays[1],research ? "range" : null,t)]
      if (research) approaches.push(previewApproach(demoNodes[3],{...previewRelays[3],owner:"c"},"rapid",t))
      const sites = previewRelays.map(site => approaches.find(approach => approach.site.id === site.id)?.site || site)
      return {phase:"lobby",mapSize:{width:1280,height:760},timeLeft:540,players:demoPlayers,
        nodes:[...demoNodes.slice(0,4),...sites],fleets:[
          ...approaches.map(approach => approach.fleet),
          {id:"preview-c",owner:"c",from:"base-c",to:"ember",units:5,progress:(t/27)%1}
        ],turretShots:approaches.flatMap(approach => approach.shots),pings:[],impacts:[],winner:null}
    }
    return {phase:"lobby",timeLeft:540,players:demoPlayers,nodes:demoNodes,
      fleets:[{id:"demo-a",owner:"a",from:"base-a",to:"r2",units:4,progress:(t/19)%1},
        {id:"demo-c",owner:"c",from:"base-c",to:"r3",units:5,progress:(t/27)%1}],
      pings:[],winner:null}
  }

  function notify(message) {
    write("notice", message)
    show("notice", true)
    clearTimeout(noticeTimer)
    noticeTimer = setTimeout(() => show("notice", false), 3800)
  }
  function saveToken(value) {
    token = value || ""
    try {
      if (token) storage?.setItem(storageKey, token)
      else storage?.removeItem(storageKey)
    } catch {}
  }
  function markConnected(online) {
    connected = online
    document.body.classList.toggle("reconnecting",!online)
    const el = byId("connection")
    el.classList.toggle("online",online)
    el.classList.toggle("offline",!online)
    el.lastChild.textContent = online ? (roomId ? "Online session" : "Local session") : "Reconnecting"
  }
  function headers(path) {
    if (isBoard) return {}
    const result = token ? {"X-Player-Token":token} : {}
    if (hostToken && ["/api/state","/api/start","/api/reset"].includes(path)) result["X-Host-Token"] = hostToken
    return result
  }
  async function request(path, body) {
    const controller = new AbortController()
    const options = {cache:"no-store", headers:headers(path), signal:controller.signal}
    if (body !== undefined) {
      options.method = "POST"
      options.headers["Content-Type"] = "application/json"
      options.body = JSON.stringify(body)
    }
    const deadline = setTimeout(() => controller.abort(),5500)
    try {
      const response = await fetch(roomPath+path, options)
      const data = await response.json()
      if (!response.ok) {
        const error = new Error(data.error || "That action could not be completed.")
        error.status = response.status
        throw error
      }
      return data
    } finally { clearTimeout(deadline) }
  }
  async function refresh() {
    const requested = ++pollVersion
    const pending = revision
    try {
      const next = await request("/api/state")
      if (requested !== pollVersion || pending !== revision) return
      if (token && !isBoard && !next.seat) saveToken("")
      markConnected(true)
      const changed = next.phase !== state?.phase
      if (isBoard) detectTableEvent(state,next)
      state = next
      if (changed) {
        tab = "orders"
      }
      restoreRoute()
      render()
    } catch (error) {
      if (requested === pollVersion && pending === revision) {
        if (roomId && (error.status === 404 || error.status === 410)) {
          document.body.classList.add("room-unavailable")
          show("missing-room",true)
        }
        markConnected(false)
        syncButtons()
      }
    }
  }
  async function poll() {
    await refresh()
    if (!document.body.classList.contains("room-unavailable")) setTimeout(poll, document.hidden ? 1800 : state?.phase === "playing" ? 550 : 1050)
  }
  async function perform(path, body, onSuccess) {
    if (isBoard || busy) return
    busy = true
    revision++
    syncButtons()
    try {
      const data = await request(path,body)
      if (onSuccess) onSuccess(data)
    } catch (error) {
      notify(error.name === "AbortError" || error.message === "Failed to fetch" ? "Connection interrupted. Reconnecting to the host…" : error.message)
    } finally {
      revision++
      await refresh()
      busy = false
      syncButtons()
    }
  }

  function node(id) { return state?.match?.nodes.find(site => site.id === id) }
  function me() { return isBoard ? null : state?.seat?.id }
  function canOrder() { return Boolean(state?.phase === "playing" && me() && state.private) }
  function combatAvailable() {
    return state?.rulesVersion >= 2 || Number.isFinite(state?.private?.missileCost)
  }
  function turretsAvailable() {
    return state?.rulesVersion >= 3 || Number.isFinite(state?.private?.turretCost)
  }
  function turretResearchAvailable() {
    return state?.rulesVersion >= 4 || Number.isFinite(state?.private?.turretUpgradeCost)
  }
  function restoreRoute() {
    const id = me()
    const matchId = state?.match?.matchId
    const scope = state?.phase === "playing" && id ? JSON.stringify([id,matchId ?? null]) : ""
    if (scope === routeScope) return
    routeScope = scope
    selectedFrom = null
    selectedTo = null
    fortifySite = null
    turretSite = null
    savedRoute = ""
    if (!matchId || !scope) return
    try {
      const stored = JSON.parse(storage?.getItem(storagePrefix+"route."+id) || "null")
      if (stored?.matchId === matchId && stored.playerId === id) {
        selectedFrom = stored.from
        selectedTo = stored.to
      }
    } catch {}
  }
  function rememberRoute() {
    const matchId = state?.match?.matchId
    if (!matchId || !canOrder()) return
    const serialized = JSON.stringify({playerId:me(),matchId,from:selectedFrom,to:selectedTo})
    if (serialized === savedRoute) return
    savedRoute = serialized
    try { storage?.setItem(storagePrefix+"route."+me(),serialized) } catch {}
  }
  function legalTarget(site) { return site && (site.kind === "relay" || site.owner === me()) }
  function chooseNode(id) {
    if (!canOrder()) return
    const choice = node(id)
    if (!choice) return
    if (!legalTarget(choice)) {
      notify("Rival home bases are protected. Choose a relay.")
      return
    }
    if (choice.id === selectedFrom) {
      notify(choice.name+" is your starting site. Use From to change it.")
      return
    }
    selectedTo = choice.id
    tab = "orders"
    renderOrders()
    updateAtlas()
    notify("Destination set to "+choice.name+".")
  }
  function normalizeRoute() {
    if (!canOrder()) return
    const home = state.match.players.find(player => player.id === me())?.home
    if (node(selectedFrom)?.owner !== me()) {
      const owned = state.match.nodes.filter(site => site.owner === me())
      selectedFrom = home !== selectedTo && owned.some(site => site.id === home) ? home :
        (owned.find(site => site.id !== selectedTo) || owned[0])?.id || null
    }
    if (selectedTo === selectedFrom || !legalTarget(node(selectedTo))) selectedTo = null
    rememberRoute()
  }
  function updateAtlas() {
    const view = state?.match || preview()
    document.body.classList.toggle("wide-basin",view.mapSize?.width === 1280)
    atlas.update(view, {from:selectedFrom,to:selectedTo,me:me(),projector:isBoard,preview:!state?.match})
  }
  function setMapZoom(zoomed) {
    mapZoomed = zoomed
    const box = byId("map-window")
    box.classList.toggle("zoomed",zoomed)
    box.tabIndex = zoomed ? 0 : -1
    if (zoomed) {
      box.setAttribute("role","region")
      box.setAttribute("aria-label","Magnified battlefield, scroll to explore")
    } else {
      box.removeAttribute("role")
      box.removeAttribute("aria-label")
    }
    byId("map-zoom").setAttribute("aria-pressed",String(zoomed))
    write("map-zoom",zoomed ? "Fit map" : "Zoom in")
    show("pan-hint",zoomed)
    write("pan-hint",canOrder() ? "Swipe to explore. Tap a site to set your destination." : "Swipe to explore the basin.")
    requestAnimationFrame(() => {
      box.scrollLeft = zoomed ? (box.scrollWidth-box.clientWidth)/2 : 0
      box.scrollTop = zoomed ? (box.scrollHeight-box.clientHeight)/2 : 0
    })
  }
  function detectTableEvent(previous,next) {
    const hits = next.match?.impacts || []
    const newRound = next.match?.matchId !== previous?.match?.matchId
    if (newRound || previous?.phase !== "playing") seenImpacts.clear()
    const freshHits = hits.filter(hit => !seenImpacts.has(hit.id))
    for (const hit of hits) seenImpacts.add(hit.id)
    if (newRound || previous?.phase !== "playing" || next.phase !== "playing" || boardNeedsBaseline || document.hidden) {
      tableCallout = null
      boardNeedsBaseline = document.hidden
      return
    }
    const before = previous.match
    const now = next.match
    if (freshHits.length) {
      const hitSites = new Set(freshHits.map(hit => hit.node))
      const site = now.nodes.find(site => site.id === freshHits[0].node)
      const headline = hitSites.size === 1 && site ? site.name+" hit" :
        freshHits.length+" missiles hit "+hitSites.size+" relays"
      const losses = freshHits.reduce((total,hit) => total+number(hit.damage),0)
      const blocked = freshHits.reduce((total,hit) => total+number(hit.absorbed),0)
      const damage = losses+" "+(losses === 1 ? "squad" : "squads")+" lost"
      const shield = blocked ? " · Wall absorbed "+blocked : ""
      tableCallout = {message:headline+" · "+damage+shield,until:Date.now()+4500}
      return
    }
    const captures = now.nodes.filter(site => {
      const old = before.nodes.find(s => s.id === site.id)
      return site.kind === "relay" && site.owner && old && old.owner !== site.owner
    })
    const newPings = now.pings.filter(ping => {
      const old = before.pings.find(p => p.owner === ping.owner && p.node === ping.node)
      return !old || ping.ttl > old.ttl
    })
    const capture = captures[captures.length - 1]
    const ping = newPings[newPings.length - 1]
    const site = capture || (ping && now.nodes.find(s => s.id === ping.node))
    const player = now.players.find(p => p.id === (capture?.owner || ping?.owner))
    if (player && site) {
      const action = capture ? " captured " : " marked "
      tableCallout = {message:player.name+action+site.name,until:Date.now()+4500}
    }
  }
  function setPage(phase) {
    for (const key of ["lobby","playing","ended"]) document.body.classList.toggle(key, phase === key)
    const joined = Boolean(me())
    const lobby = phase === "lobby"
    const ended = phase === "ended"
    if (isBoard) {
      const intro = document.querySelector(".intro")
      const header = document.querySelector(".masthead")
      if (phase === "playing" && intro.parentElement !== header) header.insertBefore(intro,document.querySelector(".header-actions"))
      if (phase !== "playing" && intro.parentElement === header) document.querySelector("main").prepend(intro)
    }
    const control = Boolean(!isBoard && state.canHost)
    const title = lobby ? isBoard ? "Join the basin" : "Match lobby" : ended ? "Match complete" : joined ? "Command station" : "Live battlefield"
    write("page-title",title)
    const boardEvent = isBoard && phase === "playing" && tableCallout?.until > Date.now()
    const lobbyCaption = isBoard && turretResearchAvailable() ? "Map preview · Gale has Range. Tide has Rapid fire." :
      "Upgrade your base and hold the relays. The first commander to 100 charge wins."
    const caption = boardEvent ? tableCallout.message : lobby ? lobbyCaption
      : joined ? state.seat.name + " · Select a site on the map to issue orders."
        : ended ? "Final standings by relay charge." : "Hold the relays to reach 100 charge."
    write("page-desc",caption)
    byId("page-desc").classList.toggle("event-caption",Boolean(boardEvent))
    write("map-status",lobby ? "Map preview" : ended ? "Final map" : "Live map")
    byId("map-status").classList.toggle("live",!lobby && !ended)
    // Keep the marker in the status tag after updating its text.
    if (!byId("map-status").querySelector("i")) byId("map-status").prepend(document.createElement("i"))
    show("join-card",lobby && !isBoard)
    show("roster-card",lobby)
    show("share-card",lobby && (roomId || isBoard || control) && Boolean(state.joinUrl))
    show("orders-card",canOrder())
    show("back-to-orders",canOrder())
    show("map-scale",!canOrder())
    show("combat-guide",combatAvailable())
    show("turret-guide",turretsAvailable())
    show("map-zoom",!isBoard)
    show("scores-card",!lobby)
    show("result",ended)
    show("guide",!isBoard)
    show("telemetry",!lobby)
    show("host-lobby",lobby && control)
    show("reset",ended && control)
    show("join-form",!joined)
    show("seat-status",joined)
  }
  function renderLobby() {
    const roster = state.roster || []
    const joined = Boolean(me())
    write("seat-count",roster.length + " / 8")
    write("join-title",joined ? "You're in, " + state.seat.name : "Take command")
    if (joined) {
      const reminder = state.canHost ? "Start the match below when everyone has joined." : "The match begins when the host starts."
      markup("seat-status",'<p class="small">Your outpost is reserved. '+reminder+'</p><button class="text-button" id="leave" type="button">Leave lobby</button>')
    }
    markup("roster",roster.length ? '<ul class="roster-list">' + roster.map(player =>
      '<li>'+marker(player)+escape(player.name)+(player.id===me() ? " (you)" : "")+'</li>').join("")+'</ul>' :
      '<p class="empty">Waiting for the first commander.</p>')
    write("start-hint",!roster.length ? "A commander needs to join before launch." : roster.length === 1 ? "Solo launch adds three computer commanders." : "All joined commanders will play.")
    if (state.joinUrl) {
      try {
        const url = roomId ? new URL(roomPath+"/",location.origin) : new URL(state.joinUrl)
        if (["http:","https:"].includes(url.protocol)) {
          const link = byId("join-url")
          link.href = url.href
          link.textContent = url.host + (url.pathname === "/" ? "" : url.pathname)
        }
      } catch {}
    }
  }
  function renderMatch() {
    const match = state.match
    if (!match) return
    const scores = [...match.players].sort((a,b) => b.score - a.score)
    const readout = (label,value) => '<div class="readout"><small>'+label+'</small><b>'+escape(value)+'</b></div>'
    const commander = match.players.find(player => player.id===me())
    markup("telemetry",(commander && state.private ? readout("Credits",number(state.private.credits))+readout("Charge",number(commander.score)) : "")+
      readout("Time left",clock(Math.ceil(match.timeLeft))))
    markup("scores",'<ul class="score-list">'+scores.map(player =>
      '<li>'+marker(player)+'<span class="score-name">'+escape(player.name)+(player.id===me() ? " (you)" : "")+
      '</span><b class="score-value">'+number(player.score)+'</b></li>').join("")+'</ul>')
    if (state.phase === "ended") {
      const winner = match.players.find(player => player.id === match.winner)
      write("winner",winner ? winner.name + " wins" : "Draw on charge")
    }
    if (canOrder()) renderOrders()
  }
  function option(site) {
    return '<option value="'+escape(site.id)+'">'+escape(site.name)+'</option>'
  }
  function thumbnail(id,options) {
    const canvas = byId(id)
    if (canvas) window.BasinAtlas.drawThumbnail?.(canvas,options)
  }
  function renderEndpoint(key,site) {
    const owner = site && state.match.players.find(player => player.id === site.owner)
    const tint = color(owner?.color)
    byId(key).parentElement.style.setProperty("--owner",tint)
    write(key+"-name",site?.name || "Choose site")
    write(key+"-owner",!site ? "Select a destination" : owner?.id === me() ? "You · "+owner.name : owner?.name || "Neutral")
    const strength = site ? [number(site.units)+" "+(site.units===1 ? "squad" : "squads")] : []
    if (site?.kind === "relay" && combatAvailable()) strength.push("Wall "+number(site.wall))
    if (site?.turret) strength.push(turretResearch[site.turretUpgrade] ? turretResearch[site.turretUpgrade].name+" turret" : "Turret")
    if (site?.kind === "base") strength.push("Protected")
    write(key+"-strength",strength.join(" · "))
    show(key+"-art",Boolean(site))
    if (key === "target") show("no-target-art",!site)
    if (site) thumbnail(key+"-art",{kind:site.kind==="base" ? "base" : site.id,ownerColor:tint,wall:number(site.wall),turret:Boolean(site.turret),turretUpgrade:site.turretUpgrade})
  }
  const techNames = {economy:"Economy",training:"Training",missiles:"Missile research"}
  function renderUpgrades(stats) {
    const combat = combatAvailable()
    const branches = combat ? ["economy","training","missiles"] : ["economy","training"]
    const commander = state.match.players.find(player => player.id === me())
    const tint = color(commander?.color)
    markup("upgrades",branches.map(key =>
      '<div class="upgrade"><canvas id="art-'+key+'" width="94" height="84" aria-hidden="true"></canvas><div><div class="split"><strong>'+techNames[key]+'</strong><small id="level-'+key+'"></small></div><p class="small" id="effect-'+key+'"></p></div>'+
      '<div class="upgrade-controls"><button class="secondary wide" id="buy-'+key+'" data-upgrade="'+key+'" aria-describedby="effect-'+key+'"></button></div></div>').join(""))
    const effects = {economy:"Adds 0.35 credits per second.",training:"Adds two squads per training order.",missiles:"Adds two damage per missile."}
    for (const branch of branches) {
      const level = number(stats[branch])
      const cost = stats[branch+"Cost"]
      write("level-"+branch,"Lv "+level+" / "+(stats.maxLevel || 3))
      write("effect-"+branch,effects[branch])
      const action = branch === "missiles" ? "Research" : "Upgrade"
      write("buy-"+branch,cost == null ? "Fully upgraded" : action+" · "+cost+" credits")
      thumbnail("art-"+branch,{kind:branch,ownerColor:tint,level})
    }
    show("wall-card",combat)
    show("turret-card",turretsAvailable())
    if (!combat) return
    const ownedRelays = state.match.nodes.filter(site => site.kind === "relay" && site.owner === me())
    if (!ownedRelays.some(site => site.id === fortifySite)) fortifySite = null
    markup("fortify-site",'<option value="">Choose owned relay</option>'+ownedRelays.map(option).join(""))
    byId("fortify-site").value = fortifySite || ""
    byId("fortify-site").disabled = ownedRelays.length === 0
    const wall = number(node(fortifySite)?.wall)
    const cost = number(stats.wallCost)
    write("wall-hint",!ownedRelays.length ? "Capture a relay to build its wall." : !fortifySite ? "Choose the relay you want to protect." :
      wall ? "Wall strength "+wall+" / "+stats.wallStrength+". Rebuild once depleted." :
      stats.credits < cost ? "Requires "+cost+" credits." : "Builds a "+stats.wallStrength+"-point wall at "+node(fortifySite).name+".")
    write("fortify",wall ? "Wall standing" : "Build wall · "+cost+" credits")
    thumbnail("wall-art",{kind:"wall",ownerColor:tint,wall})
    if (turretsAvailable()) renderTurret(ownedRelays,stats,tint)
  }
  function renderTurret(ownedRelays,stats,tint) {
    if (!ownedRelays.some(site => site.id === turretSite)) turretSite = null
    markup("turret-site",'<option value="">Choose owned relay</option>'+ownedRelays.map(option).join(""))
    byId("turret-site").value = turretSite || ""
    byId("turret-site").disabled = ownedRelays.length === 0
    const site = node(turretSite)
    const cost = number(stats.turretCost)
    let hint = "Choose one of your relays. Its wall can stay in place."
    if (!ownedRelays.length) hint = "Capture a relay to build its turret."
    else if (site?.turret) hint = "Your turret at "+site.name+" is on watch."
    else if (site && stats.credits < cost) hint = "You need "+(cost-stats.credits)+" more credits to arm "+site.name+"."
    else if (site) hint = "Build one turret at "+site.name+". A takeover removes it."
    write("turret-hint",hint)
    write("build-turret",site?.turret ? "Turret installed" : "Build turret · "+cost+" credits")
    thumbnail("turret-art",{kind:"turret",ownerColor:tint,turret:true,turretUpgrade:site?.turretUpgrade})
    const researchOpen = turretResearchAvailable() && Boolean(site?.turret)
    show("turret-research",researchOpen)
    if (!researchOpen) return
    const installed = turretResearch[site.turretUpgrade]
    show("turret-choices",!installed)
    write("turret-research-title",installed ? installed.name+" installed" : "Choose turret research")
    if (installed) {
      write("turret-research-hint",installed.effect+" This upgrade lasts until the relay changes hands.")
      return
    }
    const price = stats.turretUpgradeCost
    const shortfall = Math.max(0,price-stats.credits)
    write("turret-research-hint","Choose one upgrade for "+site.name+". It lasts until the relay changes hands."+
      (shortfall ? " You need "+shortfall+" more credits." : ""))
    for (const [branch,tech] of Object.entries(turretResearch)) {
      const button = byId("turret-"+branch)
      write(branch+"-effect",tech.effect)
      button.querySelector(".branch-cost").textContent = price+" credits →"
      button.setAttribute("aria-label","Research "+tech.name+" for "+price+" credits")
      thumbnail(branch+"-art",{kind:"turret",turret:true,turretUpgrade:branch,ownerColor:tint})
    }
  }
  function missileTarget() {
    const site = node(selectedTo)
    return site?.kind === "relay" && site.owner !== me()
  }
  function renderOrders() {
    normalizeRoute()
    const sites = state.match.nodes
    markup("source",sites.filter(site => site.owner === me()).map(option).join(""))
    markup("target",'<option value="">Choose site</option>'+sites.filter(site => site.id!==selectedFrom && legalTarget(site)).map(option).join(""))
    byId("source").value = selectedFrom || ""
    byId("target").value = selectedTo || ""
    renderEndpoint("source",node(selectedFrom))
    renderEndpoint("target",node(selectedTo))
    byId("tab-orders").setAttribute("aria-selected",String(tab==="orders"))
    byId("tab-upgrades").setAttribute("aria-selected",String(tab==="upgrades"))
    show("orders-pane",tab==="orders")
    show("upgrades-pane",tab==="upgrades")
    const available = number(node(selectedFrom)?.units)
    write("send-half","Send half · "+half(available))
    write("send-all","Send all · "+available)
    const stats = state.private
    write("train","Train "+stats.trainSize+" squads · "+stats.trainCost+" credits")
    show("strike-section",combatAvailable())
    if (combatAvailable()) {
      write("missile","Fire missile · "+stats.missileCost+" credits")
      write("missile-power",stats.missileDamage+" damage")
      write("missile-hint",!missileTarget() ? "Choose an enemy or neutral relay as To." :
        stats.credits < stats.missileCost ? "Requires "+stats.missileCost+" credits." : "Strike "+node(selectedTo).name+" from "+node(selectedFrom).name+".")
    }
    renderUpgrades(stats)
    syncButtons()
  }
  function half(available) { return available ? Math.max(1,Math.floor(available/2)) : 0 }
  function syncButtons() {
    const locked = !connected || busy
    byId("join-button").disabled = locked || (state?.roster?.length || 0)>=8
    byId("start").disabled = locked || !state?.roster?.length
    byId("reset").disabled = locked
    if (byId("leave")) byId("leave").disabled = locked
    if (canOrder()) {
      const cannotSend = locked || !selectedTo || !number(node(selectedFrom)?.units)
      byId("send-half").disabled = cannotSend
      byId("send-all").disabled = cannotSend
      byId("train").disabled = locked || state.private.credits < state.private.trainCost
      byId("ping").disabled = locked || !node(selectedTo || selectedFrom)
      byId("missile").disabled = locked || !combatAvailable() || !missileTarget() || state.private.credits < state.private.missileCost
      const fort = node(fortifySite)
      byId("fortify").disabled = locked || !combatAvailable() || !fort || fort.owner !== me() || fort.wall > 0 || state.private.credits < state.private.wallCost
      const emplacement = node(turretSite)
      byId("build-turret").disabled = locked || !turretsAvailable() || !emplacement || emplacement.owner !== me() ||
        emplacement.turret || state.private.credits < state.private.turretCost
      const cannotResearch = locked || !turretResearchAvailable() || !emplacement?.turret || emplacement.owner !== me() ||
        Boolean(emplacement.turretUpgrade) || state.private.credits < state.private.turretUpgradeCost
      byId("turret-range").disabled = cannotResearch
      byId("turret-rapid").disabled = cannotResearch
      for (const button of byId("upgrades").querySelectorAll("[data-upgrade]")) {
        const cost = state.private[button.dataset.upgrade + "Cost"]
        button.disabled = locked || cost == null || state.private.credits < cost
      }
    }
  }
  function render() {
    setPage(state.phase)
    if (state.phase === "lobby") renderLobby()
    else renderMatch()
    syncButtons()
    updateAtlas()
  }

  byId("join-form").addEventListener("submit",event => {
    event.preventDefault()
    const name = byId("callsign").value.trim()
    if (!name) { byId("callsign").focus(); return }
    perform("/api/join",{name},data => { saveToken(data.token); byId("callsign").blur() })
  })
  byId("seat-status").addEventListener("click",event => {
    if (event.target.closest("#leave")) perform("/api/leave",{},() => saveToken(""))
  })
  byId("start").addEventListener("click",() => perform("/api/start",{}))
  byId("reset").addEventListener("click",() => perform("/api/reset",{}))
  byId("copy-invite").addEventListener("click",async () => {
    const link = byId("join-url")
    try {
      await navigator.clipboard.writeText(link.href)
      notify("Invite link copied.")
    } catch {
      const range = document.createRange()
      range.selectNodeContents(link)
      const selection = window.getSelection()
      if (selection) { selection.removeAllRanges(); selection.addRange(range) }
      notify("Use Copy to share the selected room link.")
    }
  })
  byId("map-zoom").addEventListener("click",() => setMapZoom(!mapZoomed))
  byId("source").addEventListener("change",event => {
    selectedFrom = event.target.value
    renderOrders(); updateAtlas()
  })
  byId("target").addEventListener("change",event => {
    selectedTo = event.target.value || null
    renderOrders(); updateAtlas()
  })
  byId("fortify-site").addEventListener("change",event => {
    fortifySite = event.target.value || null
    renderOrders()
  })
  byId("turret-site").addEventListener("change",event => {
    turretSite = event.target.value || null
    renderOrders()
  })
  for (const button of document.querySelectorAll("[data-tab]")) {
    button.addEventListener("click",() => { tab = button.dataset.tab; renderOrders() })
    button.addEventListener("keydown",event => {
      if (!["ArrowLeft","ArrowRight","Home","End"].includes(event.key)) return
      event.preventDefault()
      tab = event.key === "Home" ? "orders" : event.key === "End" ? "upgrades" : tab === "orders" ? "upgrades" : "orders"
      renderOrders()
      byId("tab-"+tab).focus()
    })
  }
  function send(useHalf) {
    const units = number(node(selectedFrom)?.units)
    const amount = useHalf ? half(units) : units
    if (!amount || !selectedTo) return
    const target = node(selectedTo)
    perform("/api/command",{type:"send",from:selectedFrom,to:selectedTo,amount},
      () => notify(amount+" "+(amount===1 ? "squad" : "squads")+" moving to "+target.name+"."))
  }
  byId("send-half").addEventListener("click",() => send(true))
  byId("send-all").addEventListener("click",() => send(false))
  byId("ping").addEventListener("click",() => perform("/api/command",{type:"ping",to:selectedTo || selectedFrom},() => notify("Ping sent to the table.")))
  byId("missile").addEventListener("click",() => {
    const destination = node(selectedTo)
    if (!canOrder() || !missileTarget()) return
    perform("/api/command",{type:"missile",from:selectedFrom,to:selectedTo},() => notify("Missile launched toward "+destination.name+"."))
  })
  byId("fortify").addEventListener("click",() => {
    const site = node(fortifySite)
    if (!site) return
    perform("/api/command",{type:"fortify",node:site.id},() => notify("Wall built at "+site.name+"."))
  })
  byId("build-turret").addEventListener("click",() => {
    const site = node(turretSite)
    if (!canOrder() || !site || site.owner !== me() || site.turret) return
    perform("/api/command",{type:"turret",node:site.id},() => notify("Turret built at "+site.name+"."))
  })
  byId("turret-choices").addEventListener("click",event => {
    const branch = event.target.closest("[data-turret-branch]")?.dataset.turretBranch
    const site = node(turretSite)
    if (!turretResearch[branch] || !canOrder() || !site?.turret || site.owner !== me() || site.turretUpgrade) return
    perform("/api/command",{type:"upgrade-turret",node:site.id,branch},() => notify(turretResearch[branch].name+" installed at "+site.name+"."))
  })
  byId("train").addEventListener("click",() => {
    const size = state.private.trainSize
    perform("/api/command",{type:"train"},() => notify(size+" squads trained at your base."))
  })
  byId("upgrades").addEventListener("click",event => {
    const branch = event.target.closest("[data-upgrade]")?.dataset.upgrade
    if (branch) perform("/api/command",{type:"upgrade",branch},() => notify(techNames[branch]+" upgraded."))
  })
  byId("fullscreen").addEventListener("click", async () => {
    try {
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        await (document.exitFullscreen || document.webkitExitFullscreen).call(document)
      } else {
        const doc = document.documentElement
        await (doc.requestFullscreen || doc.webkitRequestFullscreen).call(doc)
      }
    } catch { notify("Fullscreen is unavailable in this window.") }
  })
  document.addEventListener("visibilitychange",() => {
    if (document.hidden) boardNeedsBaseline = true
    else refresh()
  })
  syncButtons()
  updateAtlas()
  poll()
})()
