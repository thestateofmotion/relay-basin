(() => {
  "use strict"
  const create = document.getElementById("create-room")
  const status = document.getElementById("create-status")
  const previous = document.getElementById("last-room")
  const validId = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
  const hostKey = id => "relay-basin.room."+id+".hostToken"
  function showStatus(message) {
    status.textContent = message
    status.hidden = false
  }
  function hostStorage() {
    for (const type of ["localStorage","sessionStorage"]) {
      try {
        const store = window[type]
        store.setItem("relay-basin.storage-check","1")
        store.removeItem("relay-basin.storage-check")
        return store
      } catch {}
    }
    return null
  }
  const hosted = location.protocol === "https:" || location.protocol === "http:"
  document.getElementById("play-online").hidden = hosted
  create.hidden = !hosted
  const storage = hosted ? hostStorage() : null
  if (storage) {
    const id = storage.getItem("relay-basin.lastRoom")
    if (validId.test(id) && storage.getItem(hostKey(id))) {
      previous.href = "/r/"+id+"/"
      previous.hidden = false
    }
  }
  create.addEventListener("click", async () => {
    if (!storage) return showStatus("Allow site storage in this browser so it can keep your host controls.")
    create.disabled = true
    showStatus("Opening your game room…")
    try {
      const response = await fetch("/api/rooms",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}",cache:"no-store"})
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "The game room could not be created.")
      const id = String(data.roomId || "").toLowerCase()
      const url = new URL(data.joinUrl, location.origin)
      if (!validId.test(id) || typeof data.hostToken !== "string" || !data.hostToken ||
        url.origin !== location.origin || url.pathname !== "/r/"+id+"/") throw new Error("The host returned an incomplete room address. Try again.")
      storage.setItem(hostKey(id),data.hostToken)
      storage.setItem("relay-basin.lastRoom",id)
      location.assign(url.pathname)
    } catch (error) {
      create.disabled = false
      showStatus(error.name === "TypeError" ? "Could not reach the game server. Try again." : error.message)
    }
  })
  const relayNames = ["Crown","Gale","Ember","Tide","Quarry"]
  const players = [
    {id:"jade",name:"Juniper",color:"#d5ec80",home:"juniper"},
    {id:"amber",name:"Copper",color:"#ed9675",home:"copper"},
    {id:"ice",name:"Glacier",color:"#8bcfdd",home:"glacier"},
    {id:"iris",name:"Iris",color:"#b6a9eb",home:"iris"}
  ]
  const homes = [[.16,.2],[.84,.2],[.84,.78],[.16,.78]]
  const nodes = players.map((player,i) => ({id:player.home,name:player.name,owner:player.id,kind:"base",units:12,x:homes[i][0],y:homes[i][1]}))
  relayNames.forEach((name,i) => {
    const a = i*Math.PI*2/5 - Math.PI/2
    nodes.push({id:name.toLowerCase(),name:name+" Relay",kind:"relay",x:.5+.25*Math.cos(a),y:.46+.22*Math.sin(a),
      owner:i===1 ? "jade" : i===3 ? "ice" : null,units:5,turret:i===1 || i===3,turretUpgrade:i===1 ? "range" : i===3 ? "rapid" : null})
  })
  const atlas = window.BasinAtlas.mount(document.getElementById("online-atlas"))
  atlas.update({phase:"lobby",mapSize:{width:1280,height:760},players,nodes,fleets:[],pings:[],missiles:[],impacts:[],turretShots:[]},{preview:true})
})()
