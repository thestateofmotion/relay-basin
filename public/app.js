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
  let preferredUpgradeSection = "mining"
  try { preferredUpgradeSection = storage?.getItem(storagePrefix+"upgradeSection") || "mining" } catch {}
  let mapZoomed = false
  let busy = false
  let revision = 0
  let pollVersion = 0
  let noticeTimer
  let connected = false
  let standings = null
  const teamNames = {amber:"Amber",teal:"Teal"}
  const teamColors = {amber:"#f3bd68",teal:"#62d4bf"}
  let lobbyMode = "ffa"
  let lobbyAssignments = new Map()
  let tableCallout = null
  const seenImpacts = new Set()
  let boardNeedsBaseline = true
  const atlas = window.BasinAtlas.mount(byId("atlas"), {onSelect: chooseNode})
  const boardSound = isBoard ? window.BasinBoardSound.mount(byId("board-sound")) : null
  const debrief = window.BasinDebrief.mount(byId("result"), {projector:isBoard,sound:boardSound})
  let mapPlaceholder = null
  const battle = window.BattleControls.mount({
    storage,
    onToolChange() {
      if (canOrder()) renderOrders()
    },
    onLayoutChange: updateAtlas
  })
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
    if (!online) { standings = null; show("surge-cue",false) }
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
      if (isBoard) detectTableEvent(state,next)
      state = next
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
  function chooseNode(id,role,gesture) {
    if (!canOrder()) return
    const choice = node(id)
    if (!choice) return
    if (role === "source") {
      if (choice.owner !== me()) return
      const oldFrom = selectedFrom
      const priorTo = gesture && "previousTo" in gesture ? gesture.previousTo : selectedTo
      selectedFrom = id
      selectedTo = priorTo === id ? (oldFrom !== id ? oldFrom : null) : priorTo
      renderOrders()
      updateAtlas()
      if (document.body.dataset.commandView !== "focus") notify("Source set to "+choice.name+".")
      return
    }
    if (!legalTarget(choice)) {
      notify("Home bases are protected. Choose a relay or your own HQ.")
      return
    }
    if (battle.isOpen("upgrades") && choice.kind === "relay" && choice.owner === me()) {
      fortifySite = choice.id
      turretSite = choice.id
      if (choice.id === selectedFrom && !byId("upgrade-content-defenses").hidden) {
        renderOrders()
        notify(choice.name+" selected for defenses.")
        return
      }
    }
    if (choice.id === selectedFrom) {
      notify(choice.name+" is your starting site. Use From to change it.")
      return
    }
    selectedTo = choice.id
    renderOrders()
    updateAtlas()
    if (document.body.dataset.commandView !== "focus") notify("Destination set to "+choice.name+".")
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
    atlas.update(view, {from:selectedFrom,to:selectedTo,me:me(),projector:isBoard,preview:!state?.match,
      battleHud:canOrder(),hudInsets:battle.insets})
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
    byId("map-zoom").dataset.hudHelp = zoomed ? "See the whole basin." : "Inspect sites."
    write("map-zoom",zoomed ? "Fit map" : "Zoom in")
    show("pan-hint",zoomed)
    write("pan-hint",canOrder() ? "Swipe to explore. Tap for To. Double-tap your site for From." : "Swipe to explore the basin.")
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
    const captures = now.nodes.filter(site => {
      const old = before.nodes.find(s => s.id === site.id)
      return site.kind === "relay" && site.owner && old && old.owner !== site.owner
    })
    const surge = now.surge?.phase === "active" && now.surge.nodeId
    const leader = match => {
      const sides = match.mode === "2v2" ? match.teams : match.players
      const best = Math.max(...sides.map(side => side.score))
      const top = sides.filter(side => side.score === best)
      return best > 0 && top.length === 1 ? top[0].id : null
    }
    const top = leader(now)
    if (surge && (before.surge?.phase !== "active" || captures.some(site => site.id === surge))) boardSound.play("surge")
    else if (top && top !== leader(before)) boardSound.play("lead")
    else if (captures.length) boardSound.play("capture")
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
  function setFinalMap(ended) {
    const field = byId("field-map")
    if (ended && !mapPlaceholder) {
      mapPlaceholder = document.createComment("tactical map")
      field.before(mapPlaceholder)
      byId("debrief-map-slot").append(field)
      if (mapZoomed) setMapZoom(false)
      requestAnimationFrame(() => {
        if (state?.phase !== "ended") return
        const heading = byId("winner")
        heading.tabIndex = -1
        heading.focus({preventScroll:true})
      })
    } else if (!ended && mapPlaceholder) {
      mapPlaceholder.replaceWith(field)
      mapPlaceholder = null
      byId("debrief-map").open = false
      debrief.clear()
    }
  }
  function setPage(phase) {
    for (const key of ["lobby","playing","ended"]) document.body.classList.toggle(key, phase === key)
    const joined = Boolean(me())
    const lobby = phase === "lobby"
    const ended = phase === "ended"
    battle.setMatch(canOrder() ? state.match.matchId : null)
    setFinalMap(ended)
    const canExpand = document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen
    show("fullscreen",Boolean(canExpand && (isBoard || canOrder())))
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
    const teamMatch = state.match?.mode === "2v2"
    const caption = boardEvent ? tableCallout.message : lobby ? lobbyCaption
      : joined ? state.seat.name + " · Select a site on the map to issue orders."
        : ended ? "Final standings by relay charge." : teamMatch ? "2v2 · Hold the relays to earn 100 team charge." : "Hold the relays to reach 100 charge."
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
    show("mining-guide",state.phase === "lobby" ? state.rulesVersion >= 7 : Boolean(state.private?.mining || state.match?.miningConvoys?.length))
    show("surge-guide",state.rulesVersion >= 5 || Boolean(state.match && "surge" in state.match))
    show("map-zoom",!isBoard)
    if (!canOrder()) show("scores-card",!lobby && !ended)
    show("result",ended)
    if (!canOrder()) show("guide",!isBoard && !ended)
    show("telemetry",!lobby && !ended)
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
    renderLobbyTeams(roster)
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
  function renderLobbyTeams(roster) {
    const available = !isBoard && state.canHost && state.rulesVersion >= 6
    show("mode-setup",available)
    if (!available) { lobbyMode = "ffa"; return }
    byId("match-mode").value = lobbyMode
    byId("mode-teams").disabled = roster.length > 4
    const inTeams = lobbyMode === "2v2"
    const canPlace = roster.length > 0 && roster.length <= 4
    show("team-preview",inTeams && canPlace)
    if (roster.length > 4) {
      write("mode-hint","2v2 supports up to four human commanders.")
      if (inTeams) write("start-hint","Switch to free-for-all, or have a commander leave before starting 2v2.")
      return
    }
    write("mode-hint",inTeams ? "Two seats per team. Both commanders earn shared charge." : "Each commander earns their own charge.")
    if (!inTeams || !canPlace) return
    const groups = {amber:[],teal:[]}
    const present = new Map()
    const smallerTeam = () => groups.amber.length <= groups.teal.length ? "amber" : "teal"
    for (const p of roster) {
      const team = lobbyAssignments.get(p.id)
      if (team && groups[team].length < 2) { groups[team].push(p); present.set(p.id,team) }
    }
    for (const p of roster) {
      if (present.has(p.id)) continue
      const team = smallerTeam()
      groups[team].push(p)
      present.set(p.id,team)
    }
    lobbyAssignments = present
    // Human seat order follows the server's roster. Fill the open seats in the same order as launch.
    for (const team of Object.keys(teamNames)) groups[team] = roster.filter(p => present.get(p.id) === team)
    const computers = ["Kestrel CPU","Flint CPU","Tern CPU"]
    for (let i=0;i<4-roster.length;i++) groups[smallerTeam()].push({name:computers[i],bot:true})
    function seat(p,team) {
      const name = escape(p.name)
      if (p.bot) return '<li class="cpu-seat"><span>'+name+'</span></li>'
      const other = team === "amber" ? "teal" : "amber"
      const rivals = groups[other].filter(member => !member.bot)
      let options = '<option value="'+team+'">'+teamNames[team]+'</option>'
      if (rivals.length < 2) options += '<option value="'+other+'">Move to '+teamNames[other]+'</option>'
      else options += rivals.map(rival => '<option value="swap:'+escape(rival.id)+'">Swap with '+escape(rival.name)+'</option>').join("")
      return '<li><span>'+name+(p.id===me() ? " (you)" : "")+'</span><select aria-label="Team for '+name+'" data-team-player="'+escape(p.id)+'">'+options+'</select></li>'
    }
    markup("team-preview",Object.keys(teamNames).map(team => '<section class="team-lineup" data-preview-team="'+team+'" style="--team:'+teamColors[team]+'"><h3>'+teamNames[team]+'</h3><ul>'+
      groups[team].map(p => seat(p,team)).join("")+'</ul></section>').join(""))
    write("start-hint",roster.length === 4 ? "All four commanders will play on the teams shown." : "Computer commanders fill the open seats shown above.")
  }
  function changeTeam(select) {
    const id = select.dataset.teamPlayer
    const before = lobbyAssignments.get(id)
    if (!before) return
    if (select.value.startsWith("swap:")) {
      const rivalId = select.value.slice(5)
      const other = lobbyAssignments.get(rivalId)
      if (!other || other === before) return
      lobbyAssignments.set(rivalId,before)
      lobbyAssignments.set(id,other)
    } else if (Object.hasOwn(teamNames,select.value)) {
      lobbyAssignments.set(id,select.value)
    }
    renderLobbyTeams(state.roster)
  }
  function renderMatch() {
    const match = state.match
    if (!match) return
    if (state.phase === "ended") {
      debrief.update(match,me())
      return
    }
    const scores = [...match.players].sort((a,b) => b.score - a.score)
    const readout = (label,value) => '<div class="readout"><small>'+label+'</small><b>'+escape(value)+'</b></div>'
    const commander = match.players.find(player => player.id===me())
    const teams = match.mode === "2v2" && match.teams?.length ? match.teams.map(team => ({
      ...team,color:teamColors[team.id],members:match.players.filter(p => p.teamId === team.id)
    })) : null
    const myTeam = teams && commander ? teams.find(team => team.id === commander.teamId) : null
    write("score-heading",teams ? "Team charge" : "Relay charge")
    markup("telemetry",(commander && state.private ? readout("Credits",number(state.private.credits))+
      readout(myTeam ? escape(myTeam.name)+" charge" : "Charge",number(myTeam?.score ?? commander.score)) : "")+
      readout("Time left",clock(Math.ceil(match.timeLeft))))
    if (isBoard || teams) renderStandings(match,teams || match.players)
    else markup("scores",'<ul class="score-list">'+scores.map(player =>
      '<li>'+marker(player)+'<span class="score-name">'+escape(player.name)+(player.id===me() ? " (you)" : "")+
      '</span><b class="score-value">'+number(player.score)+'</b></li>').join("")+'</ul>')
    if (canOrder()) renderOrders()
  }
  function renderSurge() {
    const match = state.match
    const surge = state.phase === "playing" && match?.surge
    const site = surge && match.nodes.find(site => site.id === surge.nodeId)
    const active = surge?.phase === "active"
    const visible = Boolean(site && (active || surge.phase === "warning") && Number.isFinite(surge.secondsLeft))
    show("surge-cue",visible)
    if (!visible) {
      delete byId("surge-cue").dataset.phase
      return
    }
    byId("surge-cue").dataset.phase = surge.phase
    write("surge-phase",active ? "Surge active" : "Surge incoming")
    write("surge-title",site.name)
    const owner = match.players.find(p => p.id === site.owner)
    const team = match.teams?.find(team => team.id === owner?.teamId)
    write("surge-owner",owner ? "Held by "+owner.name+(team ? " · "+team.name : "") : "Neutral relay")
    const seconds = Math.max(0,Math.ceil(surge.secondsLeft))
    const timer = byId("surge-clock")
    write("surge-clock",clock(seconds))
    timer.setAttribute("aria-label",(active ? "Ends in " : "Starts in ")+seconds+" seconds")
  }
  function scoreRow(player) {
    const row = document.createElement("li")
    if (player.members) row.dataset.teamId = player.id
    else row.dataset.playerId = player.id
    row.style.setProperty("--player",color(player.color))
    row.innerHTML = '<span class="score-rank"></span><span class="score-name"></span><b class="score-value"></b><span class="score-delta"></span>'
    row.querySelector(".score-name").textContent = player.name
    if (player.members) {
      const names = document.createElement("span")
      names.className = "team-members"
      names.innerHTML = player.members.map(p => '<span>'+marker(p)+escape(p.name)+(p.id===me() ? " (you)" : "")+'</span>').join("")
      row.append(names)
    }
    return row
  }
  function renderStandings(match,entries) {
    if (document.hidden) { standings = null; return }
    const host = byId("scores")
    const isTeamScore = match.mode === "2v2" && Boolean(entries[0]?.members)
    const scope = JSON.stringify([match.matchId || null,isTeamScore,entries.map(p => p.id).sort()])
    if (!standings || scope !== standings.scope || match.timeLeft > standings.lastTime + 2) {
      const list = document.createElement("ol")
      list.className = isTeamScore ? "ranked-list team-rankings" : "ranked-list"
      list.setAttribute("aria-label",isTeamScore ? "Teams ranked by shared relay charge" : "Commanders ranked by relay charge")
      list.style.setProperty("--rank-cols",entries.length)
      list.style.setProperty("--rank-cols-mid",Math.min(4,entries.length))
      list.style.setProperty("--rank-cols-small",Math.min(2,entries.length))
      host.replaceChildren(list)
      host._source = undefined
      standings = {scope,list,rows:new Map(),signature:""}
    }
    const {list,rows} = standings
    standings.lastTime = match.timeLeft
    const now = performance.now()
    for (const entry of rows.values()) {
      if (entry.gainUntil && now >= entry.gainUntil) {
        entry.row.querySelector(".score-delta").textContent = ""
        entry.gainUntil = 0
      }
    }
    const signature = JSON.stringify(entries.map(p => [p.id,p.score]))
    if (signature === standings.signature) return
    standings.signature = signature
    const ordered = [...entries].sort((a,b) => b.score-a.score ||
      (rows.get(a.id)?.index ?? a.slot ?? 0)-(rows.get(b.id)?.index ?? b.slot ?? 0))
    const moving = ordered.some((p,i) => rows.has(p.id) && rows.get(p.id).index !== i)
    const animate = typeof list.animate === "function" && !matchMedia("(prefers-reduced-motion: reduce)").matches
    const startRects = new Map()
    if (moving && animate) {
      for (const [id,{row}] of rows) startRects.set(id,row.getBoundingClientRect())
    }
    let rank = 0
    for (const [i,player] of ordered.entries()) {
      if (i === 0 || ordered[i-1].score !== player.score) rank = i+1
      const tied = i+1 !== rank || ordered[i+1]?.score === player.score
      const entry = rows.get(player.id) || {row:scoreRow(player),score:player.score,gainUntil:0}
      const {row} = entry
      row.dataset.rank = String(rank)
      row.classList.toggle("front-runner",rank===1 && player.score>0)
      row.querySelector(".score-rank").textContent = (tied ? "=" : "#")+rank
      const memberNames = player.members ? ", "+player.members.map(p => p.name).join(" and ") : ""
      row.setAttribute("aria-label",(tied ? "Tied rank " : "Rank ")+rank+", "+player.name+", "+number(player.score)+" charge"+memberNames)
      const value = row.querySelector(".score-value")
      value.textContent = number(player.score)
      const gain = number(player.score-entry.score)
      if (gain) {
        row.querySelector(".score-delta").textContent = "+"+gain
        entry.gainUntil = now+1850
        if (animate) value.animate([{color:"#fff3ae",transform:"scale(1.18)"},{transform:"scale(1)"}],{duration:440,easing:"ease-out"})
      }
      entry.score = player.score
      entry.index = i
      rows.set(player.id,entry)
      if (list.children[i] !== row) list.insertBefore(row,list.children[i] || null)
    }
    if (startRects.size) {
      for (const [id,first] of startRects) {
        const row = rows.get(id).row
        const last = row.getBoundingClientRect()
        const x = first.left-last.left, y = first.top-last.top
        if (x || y) row.animate([{transform:"translate("+x+"px,"+y+"px)"},{transform:"none"}],{duration:380,easing:"cubic-bezier(.2,.75,.2,1)"})
      }
    }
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
    write(key+"-owner",!site ? "Select a destination" : owner?.id === me() ? "You · "+owner.name :
      friendlyOwner(owner?.id) ? "Ally · "+owner.name : owner?.name || "Neutral")
    const strength = site ? [number(site.units)+" "+(site.units===1 ? "squad" : "squads")] : []
    if (site?.kind === "relay" && combatAvailable()) strength.push("Wall "+number(site.wall))
    if (site?.turret) strength.push(turretResearch[site.turretUpgrade] ? turretResearch[site.turretUpgrade].name+" turret" : "Turret")
    if (site?.kind === "base") strength.push("Protected")
    write(key+"-strength",strength.join(" · "))
    show(key+"-art",Boolean(site))
    if (key === "target") show("no-target-art",!site)
    if (site) thumbnail(key+"-art",{kind:site.kind==="base" ? "base" : site.id,ownerColor:tint,wall:number(site.wall),turret:Boolean(site.turret),turretUpgrade:site.turretUpgrade})
  }
  const techNames = {economy:"Economy",training:"Training",missiles:"Missile research",rigs:"Mining fleet",cargo:"Cargo capacity",drive:"Rig drive"}
  const miningBranches = ["rigs","cargo","drive"]
  const miningCostKey = {rigs:"rigCost",cargo:"cargoCost",drive:"driveCost"}
  function upgradePrice(stats,branch) {
    return miningCostKey[branch] ? stats.mining?.[miningCostKey[branch]] : stats[branch+"Cost"]
  }
  function renderMining(stats,tint) {
    const fleet = stats.mining
    show("mining-card",Boolean(fleet))
    if (!fleet) return
    write("mining-rigs",String(fleet.rigs))
    write("mining-cargo",String(fleet.cargo))
    write("mining-cycle",fleet.cycleSeconds+"s")
    write("mining-eta",Number.isFinite(fleet.nextDeliverySeconds) ? "in "+Math.ceil(fleet.nextDeliverySeconds)+"s" : "Awaiting dispatch")
    write("mining-payout",Number.isFinite(fleet.nextDeliveryCredits) ? "+"+fleet.nextDeliveryCredits+" cr" : "")
    thumbnail("mining-art",{kind:"mining",ownerColor:tint})
    const upgrades = {
      rigs:[fleet.rigs+" → "+(fleet.rigs+1)+" rigs",fleet.rigs+" rigs in fleet"],
      cargo:[fleet.cargo+" → "+fleet.nextCargo+" cr per haul",fleet.cargo+" cr per haul"],
      drive:[fleet.cycleSeconds+"s → "+fleet.nextCycleSeconds+"s per trip",fleet.cycleSeconds+"s per trip"]
    }
    for (const branch of miningBranches) {
      const cost = upgradePrice(stats,branch)
      const capped = cost == null
      const button = byId("buy-"+branch)
      const benefit = upgrades[branch][capped ? 1 : 0]
      const price = capped ? "Max" : cost+" cr"
      const shortfall = !capped ? Math.max(0,Math.ceil(cost-stats.credits)) : 0
      button.dataset.state = capped ? "max" : shortfall ? "saving" : "ready"
      button.setAttribute("aria-label",(branch === "rigs" ? "Buy rig" : techNames[branch])+". "+(capped ? "Fully upgraded. " : "Costs "+cost+" credits. ")+benefit+
        (shortfall ? ". Need "+shortfall+" more credits." : ""))
      write("price-"+branch,price)
      write("effect-"+branch,benefit)
    }
  }

  function renderUpgrades(stats,counts) {
    const available = {mining:Boolean(stats.mining),research:true,defenses:combatAvailable()}
    const selected = available[preferredUpgradeSection] === true ? preferredUpgradeSection : "research"
    for (const tab of byId("upgrades-pane").querySelectorAll("[data-upgrade-section]")) {
      const section = tab.dataset.upgradeSection
      const active = section === selected
      tab.hidden = !available[section]
      tab.tabIndex = active ? 0 : -1
      tab.setAttribute("aria-selected",String(active))
      const count = counts[section]
      tab.dataset.ready = String(count>0)
      tab.dataset.count = String(count)
      tab.setAttribute("aria-label",tab.textContent.trim()+", "+count+" "+(count===1 ? "upgrade" : "upgrades")+" available")
      show("upgrade-content-"+section,active)
    }
    const commander = state.match.players.find(player => player.id === me())
    const tint = color(commander?.color)
    if (selected === "mining") renderMining(stats,tint)
    else if (selected === "research") renderResearch(stats,tint)
    else renderDefenses(stats,tint)
  }

  function renderResearch(stats,tint) {
    const branches = stats.mining ? ["training"] : ["economy","training"]
    if (combatAvailable()) branches.push("missiles")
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
  }

  function renderDefenses(stats,tint) {
    show("wall-card",true)
    show("turret-card",turretsAvailable())
    const ownedRelays = state.match.nodes.filter(site => site.kind === "relay" && site.owner === me())
    const suggested = ownedRelays.find(s => s.id === selectedTo) || ownedRelays.find(s => s.id === selectedFrom) ||
      (ownedRelays.length === 1 ? ownedRelays[0] : null)
    if (!ownedRelays.some(site => site.id === fortifySite)) fortifySite = suggested?.id || null
    if (!ownedRelays.some(site => site.id === turretSite)) turretSite = suggested?.id || null
    markup("fortify-site",'<option value="">Choose owned relay</option>'+ownedRelays.map(option).join(""))
    byId("fortify-site").value = fortifySite || ""
    byId("fortify-site").disabled = ownedRelays.length === 0
    const wall = number(node(fortifySite)?.wall)
    const cost = number(stats.wallCost)
    write("wall-hint",!ownedRelays.length ? "Capture a relay to build its wall." : !fortifySite ? "Choose the relay you want to protect." :
      wall ? "Wall strength "+wall+" / "+stats.wallStrength+". Rebuild once depleted." :
      stats.credits < cost ? "Need "+Math.ceil(cost-stats.credits)+" more credits for this wall." : "Builds a "+stats.wallStrength+"-point wall at "+node(fortifySite).name+".")
    write("fortify",wall ? "Wall standing" : "Build wall · "+cost+" credits")
    thumbnail("wall-art",{kind:"wall",ownerColor:tint,wall})
    if (turretsAvailable()) renderTurret(ownedRelays,stats,tint)
  }
  function renderTurret(ownedRelays,stats,tint) {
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
  function friendlyOwner(ownerId) {
    if (!ownerId) return false
    if (ownerId === me()) return true
    const match = state.match
    const mine = match.players.find(p => p.id === me())
    return match.mode === "2v2" && Boolean(mine?.teamId) && match.players.some(p => p.id === ownerId && p.teamId === mine.teamId)
  }
  function missileTarget() {
    const site = node(selectedTo)
    return site?.kind === "relay" && !friendlyOwner(site.owner)
  }
  function affordableUpgrades(stats) {
    const canBuy = cost => Number.isFinite(cost) && cost <= stats.credits
    const research = stats.mining ? ["training"] : ["economy","training"]
    if (combatAvailable()) research.push("missiles")
    const purchasable = branches => branches.filter(branch => canBuy(upgradePrice(stats,branch))).length
    const counts = {mining:stats.mining ? purchasable(miningBranches) : 0,research:purchasable(research),defenses:0}
    for (const site of state.match.nodes) {
      if (site.kind !== "relay" || site.owner !== me()) continue
      if (!site.wall && combatAvailable() && canBuy(stats.wallCost)) counts.defenses++
      if (!site.turret && turretsAvailable() && canBuy(stats.turretCost)) counts.defenses++
      if (site.turret && !site.turretUpgrade && turretResearchAvailable() && canBuy(stats.turretUpgradeCost)) counts.defenses++
    }
    return counts
  }
  function showBatchActions(kind,stats,allowed) {
    const group = byId(kind+"-batches")
    const isTrain = kind === "train"
    const cost = isTrain ? stats.trainCost : stats.missileCost
    const quantity = Math.floor(stats.credits / cost)
    show(group.id,state.rulesVersion >= 6 && allowed && quantity >= 2)
    for (const button of group.querySelectorAll("button")) {
      const batches = Number(button.dataset.batches)
      button.hidden = quantity < batches
      const units = isTrain ? (batches*stats.trainSize)+" squads" : batches+" missiles"
      button.textContent = "×"+batches+" · "+units+" · "+(batches*cost)+" cr"
      button.setAttribute("aria-label",(isTrain ? "Train " : "Launch ")+units+" for "+(batches*cost)+" credits")
    }
  }
  function squadCount(amount) { return amount+" "+(amount===1 ? "squad" : "squads") }

  function renderRoute(source,target,scout) {
    const slots = number(source?.units)
    const focus = document.body.dataset.commandView === "focus"
    const halfCount = half(slots)
    write("send-half","Send half · "+halfCount)
    write("send-all","Send all · "+slots)
    show("quick-send",focus && !battle.isOpen("move") && Boolean(scout) && slots>0)
    write("quick-send-label","Send half · "+halfCount)
    if (scout) byId("quick-send").setAttribute("aria-label","Send half, "+squadCount(halfCount)+", from "+source.name+" to "+target.name)
    show("route-scout",Boolean(scout))
    if (!scout) {
      write("hud-selection",focus ? "Tap a destination on the map" : "From "+(source?.name || "headquarters"))
      write("command-route-detail",source ? source.name+" · "+squadCount(slots)+" ready" : "Choose a starting site you own.")
      return
    }
    const friendly = friendlyOwner(target.owner)
    const action = friendly ? "Reinforce" : target.owner ? "Attack" : "Capture"
    const moving = (state.match.fleets || []).reduce((n,f) =>
      n+(f.owner===me() && f.from===source.id && f.to===target.id ? number(f.units) : 0),0)
    const eta = scout.seconds+"s"
    const routeName = source.name+" → "+target.name
    write("hud-selection",focus ? routeName : routeName+" · "+eta)
    const detail = [action+" · "+eta+" ETA",slots+" ready"]
    if (moving) detail.push(moving+" en route")
    if (scout.approach) detail.push("Turret")
    write("command-route-detail",detail.join(" · "))
    const defense = friendly ? squadCount(number(target.units))+" stationed" : number(target.units)+" defenders"+
      (number(target.wall) ? " + "+number(target.wall)+" wall" : "")
    const threat = scout.approach ? " · Turret range after "+scout.entrySeconds+"s (final "+Math.round(scout.approach*100)+"%)" : ""
    write("route-scout",action+" · "+eta+" ETA · "+defense+threat)
    byId("route-scout").classList.toggle("threat",Boolean(scout.approach))
  }

  function renderOrders() {
    normalizeRoute()
    const sites = state.match.nodes
    markup("source",sites.filter(site => site.owner === me()).map(option).join(""))
    markup("target",'<option value="">Choose site</option>'+sites.filter(site => site.id!==selectedFrom && legalTarget(site)).map(option).join(""))
    byId("source").value = selectedFrom || ""
    byId("target").value = selectedTo || ""
    if (battle.isOpen("move")) {
      renderEndpoint("source",node(selectedFrom))
      renderEndpoint("target",node(selectedTo))
    }
    const source = node(selectedFrom), target = node(selectedTo)
    const available = number(source?.units)
    const stats = state.private
    const scout = window.RelayTravel?.scout(state.match,selectedFrom,selectedTo,me())
    renderRoute(source,target,scout)
    const upgradeCounts = affordableUpgrades(stats)
    const upgrades = upgradeCounts.mining+upgradeCounts.research+upgradeCounts.defenses
    const launches = stats.missileCost ? Math.floor(stats.credits/stats.missileCost) : 0
    const trainBatches = stats.trainCost ? Math.floor(stats.credits/stats.trainCost) : 0
    const armed = launches > 0 && Boolean(scout) && missileTarget()
    write("hud-move-count",String(available))
    write("hud-move-meta",available === 1 ? "squad" : "squads")
    write("hud-train-count",String(trainBatches))
    write("hud-train-meta",trainBatches === 1 ? "batch ready" : "batches ready")
    write("hud-strike-count",String(launches))
    write("hud-strike-meta",armed ? "ready" : "funded")
    write("hud-upgrades-count",String(upgrades))
    write("hud-upgrades-meta","available")
    byId("hud-move").dataset.ready = String(available > 0 && Boolean(scout))
    byId("hud-train").dataset.ready = String(trainBatches > 0)
    byId("hud-upgrades").dataset.ready = String(upgrades > 0)
    byId("hud-strike").dataset.ready = String(launches > 0)
    byId("hud-strike").dataset.armed = String(armed)
    write("train","Train "+stats.trainSize+" squads · "+stats.trainCost+" credits")
    const home = node(state.match.players.find(player => player.id===me())?.home)
    const garrison = number(home?.units)
    const trainingHint = stats.trainCost>stats.credits ? "Need "+Math.ceil(stats.trainCost-stats.credits)+" more credits." :
      "One batch brings it to "+squadCount(garrison+stats.trainSize)+"."
    write("train-hint",(home?.name || "Headquarters")+" has "+squadCount(garrison)+". "+trainingHint)
    showBatchActions("train",stats,true)
    show("strike-section",combatAvailable())
    if (combatAvailable()) {
      byId("strike-section").classList.toggle("armed",armed)
      write("missile-action","Launch missile · "+stats.missileCost+" credits")
      write("missile-power",launches+" affordable · "+stats.missileDamage+" damage each")
      showBatchActions("missile",stats,missileTarget())
      const targetHint = target ? target.name+" is friendly. Choose an enemy or neutral relay." : "Tap an enemy or neutral relay on the map, or choose a route."
      write("missile-hint",!missileTarget() ? targetHint : stats.credits < stats.missileCost ?
        "Need "+Math.ceil(stats.missileCost-stats.credits)+" more credits to strike "+target.name+"." :
        source.name+" → "+target.name+" · "+number(target.units)+" defenders"+(number(target.wall) ? " · "+target.wall+" wall" : "")+".")
    }
    if (battle.isOpen("upgrades")) renderUpgrades(stats,upgradeCounts)
    syncButtons()
  }
  function half(available) { return available ? Math.max(1,Math.floor(available/2)) : 0 }
  function syncButtons() {
    const locked = !connected || busy
    byId("join-button").disabled = locked || (state?.roster?.length || 0)>=8
    byId("start").disabled = locked || !state?.roster?.length || (lobbyMode === "2v2" && state.roster.length > 4)
    byId("reset").disabled = locked
    if (byId("leave")) byId("leave").disabled = locked
    if (canOrder()) {
      for (const b of byId("orders-pane").querySelectorAll(".batch-actions button")) {
        b.disabled = locked || b.hidden || b.parentElement.hidden
      }
      const cannotSend = locked || !canSend()
      byId("send-half").disabled = cannotSend
      byId("send-all").disabled = cannotSend
      byId("quick-send").disabled = cannotSend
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
      for (const button of byId("upgrades-pane").querySelectorAll("[data-upgrade]")) {
        const cost = upgradePrice(state.private,button.dataset.upgrade)
        button.disabled = locked || cost == null || state.private.credits < cost
      }
    }
  }
  function render() {
    setPage(state.phase)
    renderSurge()
    if (state.phase === "lobby") { standings = null; renderLobby() }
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
  byId("match-mode").addEventListener("change",event => {
    lobbyMode = event.target.value
    renderLobby()
    syncButtons()
  })
  byId("team-preview").addEventListener("change",event => {
    if (event.target.matches("select[data-team-player]")) changeTeam(event.target)
  })
  byId("start").addEventListener("click",() => {
    const setup = lobbyMode === "2v2" ? {mode:lobbyMode,teamAssignments:Object.fromEntries(lobbyAssignments)} : {}
    perform("/api/start",setup)
  })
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
  function canSend() {
    const source = node(selectedFrom), target = node(selectedTo)
    return canOrder() && source?.owner===me() && number(source.units)>0 && legalTarget(target) && target.id!==source.id
  }
  function send(useHalf) {
    if (busy || !connected || !canSend()) return
    const units = number(node(selectedFrom)?.units)
    const amount = useHalf ? half(units) : units
    const target = node(selectedTo)
    perform("/api/command",{type:"send",from:selectedFrom,to:selectedTo,amount},
      () => notify(squadCount(amount)+" moving to "+target.name+"."))
  }
  byId("quick-send").addEventListener("click",() => send(true))
  byId("send-half").addEventListener("click",() => send(true))
  byId("send-all").addEventListener("click",() => send(false))
  byId("ping").addEventListener("click",() => perform("/api/command",{type:"ping",to:selectedTo || selectedFrom},() => notify("Ping sent to the table.")))
  function purchaseOrder(kind,batches) {
    if (!canOrder() || busy || !connected) return
    const stats = state.private
    const isTrain = kind === "train"
    if (!isTrain && !missileTarget()) return
    if (stats.credits < batches*(isTrain ? stats.trainCost : stats.missileCost)) return
    const order = isTrain ? {type:"train"} : {type:"missile",from:selectedFrom,to:selectedTo}
    if (batches !== 1) order.batches = batches
    const home = node(state.match.players.find(player => player.id===me())?.home)
    const message = isTrain ? squadCount(stats.trainSize*batches)+" trained at "+(home?.name || "your base")+"." :
      (batches===1 ? "Missile launched" : batches+" missiles launched")+" toward "+node(selectedTo).name+"."
    perform("/api/command",order,() => notify(message))
  }
  for (const kind of ["missile","train"]) {
    byId(kind).addEventListener("click",() => purchaseOrder(kind,1))
    byId(kind+"-batches").addEventListener("click",event => {
      const button = event.target.closest("button[data-batches]")
      if (button && !button.disabled) purchaseOrder(kind,Number(button.dataset.batches))
    })
  }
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
  function chooseUpgradeSection(tab) {
    if (!canOrder() || !tab || tab.hidden) return
    preferredUpgradeSection = tab.dataset.upgradeSection
    try { storage?.setItem(storagePrefix+"upgradeSection",preferredUpgradeSection) } catch {}
    renderOrders()
  }
  byId("upgrades-pane").addEventListener("keydown",event => {
    const tab = event.target.closest("[data-upgrade-section]")
    if (!tab || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return
    const tabs = [...tab.parentElement.querySelectorAll("[data-upgrade-section]")].filter(t=>!t.hidden)
    const index = tabs.indexOf(tab)
    let next
    switch (event.key) {
      case "ArrowLeft": next = tabs[(index+tabs.length-1)%tabs.length]; break
      case "ArrowRight": next = tabs[(index+1)%tabs.length]; break
      case "Home": next = tabs[0]; break
      case "End": next = tabs[tabs.length-1]; break
      default: return
    }
    event.preventDefault()
    chooseUpgradeSection(next)
    next.focus({preventScroll:true})
  })
  byId("upgrades-pane").addEventListener("click",event => {
    const tab = event.target.closest("[data-upgrade-section]")
    if (tab) { chooseUpgradeSection(tab); return }
    const branch = event.target.closest("[data-upgrade]")?.dataset.upgrade
    if (branch && canOrder() && upgradePrice(state.private,branch) != null) {
      perform("/api/command",{type:"upgrade",branch},() => notify(branch === "rigs" ? "Mining rig purchased." : techNames[branch]+" upgraded."))
    }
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
