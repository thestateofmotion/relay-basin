(() => {
  "use strict"

  const palette = ["#55d9ce","#ff9568","#ab9bff","#f5d16a","#7ac9ff","#f497c8","#aad676","#e7d9bd"]
  const teamColors = {amber:"#f3bd68",teal:"#62d4bf"}
  const dashes = ["","7 3","2 3","9 3 2 3","5 4","11 4","3 2 6 2","1 3"]
  const metrics = [
    ["captures","Relay captures"],["squadsSent","Squads sent"],["squadsTrained","Squads trained"],
    ["oreDelivered","Ore delivered"],["missilesLaunched","Missiles launched"]
  ]
  const known = n => Number.isFinite(n) && n >= 0
  const display = n => known(n) ? String(n) : "—"
  const clock = seconds => {
    const whole = Math.floor(seconds)
    const fraction = Math.round((seconds-whole)*100)/100
    return Math.floor(whole/60)+":"+String(whole%60).padStart(2,"0")+(fraction ? String(fraction).slice(1) : "")
  }
  const safeColor = (color,fallback) => /^#[0-9a-f]{6}$/i.test(color || "") ? color : fallback

  function element(tag,className,text) {
    const el = document.createElement(tag)
    if (className) el.className = className
    if (text != null) el.textContent = text
    return el
  }
  function svgElement(tag,attrs,text) {
    const el = document.createElementNS("http://www.w3.org/2000/svg",tag)
    for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,String(value))
    if (text != null) el.textContent = text
    return el
  }
  function tableCell(tag,value,scope) {
    const cell = element(tag,"",value)
    if (scope) cell.scope = scope
    return cell
  }

  function standings(match,players) {
    const teamGame = match.mode === "2v2" && match.teams?.length
    const sides = (teamGame ? match.teams : players).map((side,i) => ({
      id:side.id,name:side.name,score:side.score,
      color:safeColor(side.color,teamColors[side.id] || palette[i%palette.length]),
      members:teamGame ? players.filter(p=>p.teamId===side.id) : [side]
    }))
    return sides.sort((a,b)=>(known(b.score)?b.score:-1)-(known(a.score)?a.score:-1))
  }
  function leaders(match,ranked) {
    const ids = new Set(match.winners?.length ? match.winners : match.winner ? [match.winner] : [])
    const recorded = ranked.filter(side=>side.members.some(p=>ids.has(p.id)) || ids.has(side.id))
    return recorded.length ? recorded : ranked.filter(side=>known(side.score) && side.score===ranked[0]?.score)
  }
  function race(match,ranked) {
    const report = match.report
    if (!report || !Array.isArray(report.seriesIds) || !Array.isArray(report.timeline)) return null
    const sides = report.seriesIds.map(id=>ranked.find(s=>s.id===id))
    if (!sides.length || sides.some(s=>!s) || new Set(report.seriesIds).size!==sides.length) return null
    const points = report.timeline
    if (points.length<2 || !points.every((p,i)=>known(p?.seconds) &&
      (!i || p.seconds>points[i-1].seconds) && Array.isArray(p.scores) &&
      p.scores.length===sides.length && p.scores.every((n,side)=>known(n) && (!i || n>=points[i-1].scores[side])))) return null
    const end = points[points.length-1].seconds
    if (!end) return null
    // Several commanders can share their entire recorded trajectory, including at zero.
    // Give an identical path one stroke and the same legend key for all its commanders.
    const same = new Map()
    for (const [i,side] of sides.entries()) {
      const pattern = points.map(p=>p.scores[i]).join(",")
      const group = same.get(pattern) || {indices:[],color:side.color,dash:dashes[i%dashes.length]}
      group.indices.push(i)
      if (group.indices.length>1) { group.color="#dfddc3"; group.dash="5 3" }
      same.set(pattern,group)
    }
    return {sides,points,end,groups:[...same.values()]}
  }

  function highlight(ranked,winners,history,stats) {
    if (history && winners.length===1) {
      const idx = history.sides.findIndex(s=>s.id===winners[0].id)
      let deficit=0,at=0
      if (idx!==-1 && history.sides.length>1) {
        for (const sample of history.points) {
          const behind=Math.max(...sample.scores)-sample.scores[idx]
          if (behind>deficit) {deficit=behind;at=sample.seconds}
        }
        if (deficit>0 && ranked[0].score>ranked[1]?.score) {
          return winners[0].name+" trailed by "+deficit+" charge at "+clock(at)+" and finished "+(ranked[0].score-ranked[1].score)+" ahead."
        }
      }
    }
    const captures = stats.filter(s=>known(s.captures)).sort((a,b)=>b.captures-a.captures)
    if (captures.length>1 && captures[0].captures>1 && captures[0].captures>captures[1].captures) {
      const player = ranked.flatMap(side=>side.members).find(p=>p.id===captures[0].id)
      if (player) return player.name+" led the field with "+captures[0].captures+" relay captures."
    }
    return ""
  }

  function mount(root,{projector=false}={}) {
    const get = id=>root.querySelector("#"+id)
    const selector = get("debrief-selector")
    const chart = get("debrief-chart")
    const art = get("debrief-art")
    const again = get("debrief-replay"), skip = get("debrief-skip")
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)")
    const played = new Set()
    const replayMs = 8000
    let current=null,scope=null,signature="",selected=null,lastChartSize=""
    let replay=null,frame=0,plot=null

    function renderRoster() {
      const {ranked,players,viewer,teamGame} = current
      const all = element("option","","All commanders")
      all.value = ""
      const options = players.map(p=>{
        const side = teamGame && ranked.find(s=>s.id===p.teamId)
        const suffix = [p.id===viewer ? "you" : "",p.bot ? "CPU" : "",side?.name].filter(Boolean)
        const option = element("option","",p.name+(suffix.length ? " · "+suffix.join(" · ") : ""))
        option.value = p.id
        return option
      })
      selector.replaceChildren(all,...options)
      selector.value = selected || ""
      const list = get("debrief-standings")
      list.replaceChildren(...ranked.map(side=>rankRow(side,false)))
      updateRanks(ranked.map(s=>s.score),[...list.children])
    }

    function rankRow(side,playing) {
      const row=element("li","debrief-rank")
      row.dataset.side=side.id
      row.style.setProperty("--series-color",side.color)
      const name=element("span","debrief-rank-name",side.name)
      if (current.teamGame) {
        name.append(element("small","debrief-members",side.members.map(p=>
          p.name+(p.bot ? " (CPU)" : "")+(playing ? "" : " · "+display(p.score))).join("   /   ")))
      } else if (side.members[0].bot) name.append(element("small","debrief-members debrief-bot","CPU"))
      row.append(element("span","debrief-rank-place"),name,element("strong","debrief-rank-score"))
      return row
    }

    function updateRanks(scores,rows) {
      let place=0
      for (let i=0;i<rows.length;i++) {
        const n=scores[i],rank=rows[i].firstElementChild,score=rows[i].lastElementChild
        if (!i || n!==scores[i-1]) place=i+1
        const tied=known(n) && (n===scores[i-1] || n===scores[i+1])
        rows[i].dataset.leading=String(known(n) && place===1)
        rank.textContent=known(n) ? (tied?"=":"#")+place : "—"
        rank.setAttribute("aria-label",known(n) ? (tied?"Tied rank ":"Rank ")+place : "Rank unavailable")
        score.textContent=display(n)
        score.setAttribute("aria-label",display(n)+" charge")
      }
    }

    function renderSummary() {
      const {match,ranked,winners,teamGame,viewer,players,history,stats} = current
      const won = winners.some(side=>side.members.some(p=>p.id===viewer))
      const tied = winners.length>1
      const top = winners[0]
      root.style.setProperty("--winner-color",winners.length===1 ? top.color : "#dfc68e")
      get("debrief-kicker").textContent = !viewer ? "Final result" : won ? (tied ? "Draw" : "Victory") : winners.length ? "Defeat" : "Match complete"
      get("winner").textContent = tied ? (winners.length===2 ? winners[0].name+" and "+winners[1].name+" tie" : winners.length+"-way draw")
        : top ? top.name+" wins" : "Match complete"
      const reason = match.report?.reason
      const result = tied && known(top.score) ? "Tied on "+top.score+" charge." : top && known(top.score) ? top.score+" charge" +
        (known(ranked[1]?.score) ? " · "+(top.score-ranked[1].score)+" ahead of "+ranked[1].name+"." : ".") : ""
      const finish = reason==="charge" ? "Charge goal reached." : reason==="time" ? "Time expired." : ""
      get("debrief-summary").textContent = [finish,result].filter(Boolean).join(" ")
      get("debrief-meta").textContent = [teamGame?"2v2":"Free-for-all",players.length+" commanders",
        known(match.report?.durationSeconds) ? clock(match.report.durationSeconds)+" played" : ""].filter(Boolean).join(" · ")
      const moment = highlight(ranked,winners,history,stats)
      get("debrief-moments").textContent=moment
      get("debrief-moments").hidden=!moment
      if (art && top) window.BasinAtlas?.drawThumbnail?.(art,{
        kind:tied ? "crown" : "base",ownerColor:tied ? "#dfc68e" : top.color
      })
    }

    function renderStats() {
      const {match,players,ranked,stats} = current
      const player = players.find(p=>p.id===selected)
      const records = (player ? [player] : players).map(p=>stats.find(s=>s.id===p.id)).filter(Boolean)
      const rows=[]
      const add=(label,value)=>{const item=element("div");item.append(element("dt","",label),element("dd","",value));rows.push(item)}
      const recorded = player ? records.length===1 : players.length>0 && records.length===players.length
      if (recorded) {
        for (const [key,label] of metrics) {
          const value = records.every(s=>known(s[key])) ? records.reduce((sum,entry)=>sum+entry[key],0) : null
          add(label,display(value)+(key==="oreDelivered" && value!==null ? " cr" : ""))
        }
      } else {
        const total = ranked.every(s=>known(s.score)) ? ranked.reduce((sum,s)=>sum+s.score,0) : null
        add(player?"Final charge":"Total final charge",display(player ? player.score : total))
      }
      const held = (match.nodes || []).filter(n=>n.kind==="relay" && (player ? n.owner===player.id : n.owner!=null)).length
      add("Relays held at finish",String(held))
      get("debrief-stat-title").textContent = player ? player.name+(recorded ? "’s operations" : " at the finish") : recorded ? "Field operations" : "Field at the finish"
      get("debrief-stats").replaceChildren(...rows)
    }

    function renderHistory() {
      const {history} = current
      get("debrief-chart-card").hidden=!history
      if (!history) {
        chart.replaceChildren()
        get("debrief-history-table").replaceChildren()
        get("debrief-legend").replaceChildren()
        return
      }
      if (replay) get("debrief-history-table").replaceChildren()
      else {
        const table = element("table")
        const header = table.createTHead().insertRow()
        header.append(tableCell("th","Time","col"),...history.sides.map(s=>tableCell("th",s.name,"col")))
        const body=table.createTBody()
        for (const p of history.points) {
          const row=body.insertRow()
          row.append(tableCell("th",clock(p.seconds),"row"),...p.scores.map(n=>tableCell("td",String(n))))
        }
        get("debrief-history-table").replaceChildren(table)
      }
      const legend=history.sides.map((side,i)=>{
        const group=history.groups.find(g=>g.indices.includes(i))
        const li=element("li")
        li.dataset.side=side.id
        li.style.setProperty("--series-color",group.color)
        const sample=svgElement("svg",{class:"debrief-legend-line",width:23,height:9,viewBox:"0 0 23 9","aria-hidden":"true"})
        sample.append(svgElement("path",{d:"M1 4.5H22",fill:"none",stroke:group.color,"stroke-width":2.8,"stroke-dasharray":group.dash || "none"}))
        li.append(sample,element("span","",side.name),element("small","",replay ? "" : display(side.score)))
        if (!replay && group.indices.length>1) li.title="Shared score line with "+group.indices.filter(j=>j!==i).map(j=>history.sides[j].name).join(", ")
        return li
      })
      get("debrief-legend").replaceChildren(...legend)
      drawChart()
    }

    function markSelection() {
      const player=current.players.find(p=>p.id===selected)
      const side=current.teamGame ? player?.teamId : selected
      for (const entry of root.querySelectorAll("[data-side]")) {
        entry.classList.toggle("is-inspected",!!side && entry.dataset.side===side)
      }
    }

    function chartSize() {
      const width=Math.max(265,Math.min(760,Math.round(chart.clientWidth || 620)))
      const height=replay && chart.clientHeight && chart.clientWidth ?
        Math.max(140,Math.round(chart.clientHeight*width/chart.clientWidth)) : width<440 ? 170 : 205
      return {width,height,key:width+"x"+height}
    }
    function drawChart() {
      const history = current?.history
      if (!history || !chart) return
      const {width,height,key}=chartSize()
      lastChartSize=key
      const left=34,right=20,top=23,bottom=38
      const peak=Math.max(1,...history.points.map(p=>Math.max(...p.scores)))
      const magnitude=10**Math.floor(Math.log10(Math.max(1,peak/4)))
      const step=([1,2,5,10].find(n=>n*magnitude>=peak/4) || 10)*magnitude
      const ceiling=Math.max(step,Math.ceil(peak/step)*step)
      const x=t=>left+t/history.end*(width-left-right)
      const y=v=>top+(1-v/ceiling)*(height-top-bottom)
      const player=current.players.find(p=>p.id===selected)
      const chosen=current.teamGame ? player?.teamId : selected
      const items=[svgElement("title",{id:"debrief-chart-name"},"Relay charge over time"),
        svgElement("desc",{id:"debrief-chart-description"},replay ? "A replay of recorded relay charge. The standings show scores at the most recent sample." :
          history.sides.length+" competitors at "+history.points.length+
          " recorded times. Lines connect sampled scores. Matching histories share a line. Exact scores follow in the score history table.")]
      chart.setAttribute("viewBox","0 0 "+width+" "+height)
      chart.setAttribute("role","img")
      chart.setAttribute("aria-labelledby","debrief-chart-name debrief-chart-description")
      const annotation=(value,xx,yy,anchor="start")=>svgElement("text",{x:xx,y:yy,"text-anchor":anchor,
        fill:"#bdccd4","font-family":"system-ui,sans-serif","font-size":11},value)
      items.push(annotation("Charge",left,13))
      for (let n=0;n<=ceiling;n+=step) {
        items.push(svgElement("path",{d:"M"+left+" "+y(n)+"H"+(width-right),stroke:n ? "#405560" : "#8399a3","stroke-width":1,
          "stroke-dasharray":n ? "2 4" : "none"}),annotation(n,left-7,y(n)+4,"end"))
      }
      const ticks=new Set([0,Math.floor(history.end/2),history.end])
      for (const t of ticks) items.push(annotation(clock(t),x(t),height-bottom+17,t===0?"start":t===history.end?"end":"middle"))
      items.push(annotation("Match time",(left+width-right)/2,height-2,"middle"))
      const groups=history.groups.map(group=>({...group,chosen:group.indices.some(i=>history.sides[i].id===chosen)}))
      groups.sort((a,b)=>Number(a.chosen)-Number(b.chosen))
      const traces=svgElement("g",{})
      plot=null
      if (replay) {
        const defs=svgElement("defs",{}),clip=svgElement("clipPath",{id:"debrief-chart-reveal"})
        const mask=svgElement("rect",{x:left-2,y:top-4,width:2,height:height-bottom-top+8})
        clip.append(mask);defs.append(clip);items.push(defs)
        traces.setAttribute("clip-path","url(#debrief-chart-reveal)")
        const cursor=svgElement("line",{x1:left,x2:left,y1:top,y2:height-bottom,stroke:"#edd99b","stroke-opacity":.65,"stroke-width":1})
        plot={mask,cursor,left,span:width-left-right}
      }
      for (const group of groups) {
        const i=group.indices[0]
        const points=history.points.map(p=>x(p.seconds).toFixed(1)+","+y(p.scores[i]).toFixed(1)).join(" ")
        traces.append(svgElement("polyline",{points,fill:"none",stroke:group.color,"stroke-width":group.chosen?3.6:2.3,
          "stroke-dasharray":group.dash || "none","stroke-linejoin":"round","stroke-linecap":"round"}))
        if (!replay) {
          const finish=history.points[history.points.length-1]
          traces.append(svgElement("circle",{cx:x(finish.seconds),cy:y(finish.scores[i]),r:group.chosen?4:3,fill:group.color,stroke:"#192b35","stroke-width":1.2}))
        }
      }
      items.push(traces)
      if (plot) items.push(plot.cursor)
      chart.replaceChildren(...items)
      if (replay) reveal(replay.time)
    }

    function canReplay() {
      const h=current?.history
      return !!(projector && h && h.points[0].seconds===0 && h.end===current.match.report.durationSeconds && h.sides.length===current.ranked.length &&
        h.sides.every((side,i)=>h.points[h.points.length-1].scores[i]===side.score))
    }

    function switchStage(playing) {
      root.dataset.replay=playing ? "playing" : "results"
      get("debrief-playback").hidden=!playing
      again.hidden=playing || !canReplay()
      skip.hidden=!playing
      for (const id of ["debrief-stats-card","debrief-data","debrief-map"]) get(id).hidden=playing
      get("debrief-ranks-title").textContent=playing ? "Standings" : "Final standings"
    }

    function reveal(seconds) {
      if (!plot) return
      const distance=plot.span*seconds/current.history.end
      plot.mask.setAttribute("width",String(2+distance))
      plot.cursor.setAttribute("x1",String(plot.left+distance))
      plot.cursor.setAttribute("x2",String(plot.left+distance))
    }

    function cancelRanking(run) {
      for (const animation of run.animations) animation.cancel()
      run.animations=[]
    }
    function showSample(index,animate) {
      const {points,sides}=current.history
      const run=replay,scores=points[index].scores
      const order=run.order.slice().sort((a,b)=>scores[b]-scores[a])
      const moved=order.some((side,i)=>side!==run.order[i])
      const list=get("debrief-standings")
      if (moved) {
        const positions=animate ? run.rows.map(row=>row.getBoundingClientRect().top) : null
        cancelRanking(run)
        for (const [i,side] of order.entries()) {
          if (list.children[i]!==run.rows[side]) list.insertBefore(run.rows[side],list.children[i] || null)
        }
        if (positions) {
          const next=points[index+1]
          const duration=next ? Math.min(240,(next.seconds-points[index].seconds)/current.history.end*replayMs*.8) : 0
          for (const [i,row] of run.rows.entries()) {
            const dy=positions[i]-row.getBoundingClientRect().top
            if (Math.abs(dy)>.5 && duration>20 && row.animate) run.animations.push(row.animate(
              [{transform:"translateY("+dy+"px)"},{transform:"translateY(0)"}],{duration,easing:"cubic-bezier(.2,.75,.25,1)"}))
          }
        }
      }
      updateRanks(order.map(i=>scores[i]),order.map(i=>run.rows[i]))
      run.legend.forEach((item,i)=>{item.textContent=display(scores[i])})
      const best=scores[order[0]],front=order.filter(i=>scores[i]===best)
      const names=front.map(i=>sides[i].name)
      const call=names.length===1 ? names[0]+" leads with "+best+" charge." :
        names.length===2 ? names.join(" and ")+" are tied on "+best+" charge." :
        front.length===sides.length ? "The field is level on "+best+" charge." : names.length+" commanders share the lead on "+best+" charge."
      get("debrief-replay-call").textContent=call
      run.order=order
      run.index=index
    }

    function tickReplay(run,now) {
      if (run!==replay) return
      frame=0
      const elapsed=Math.min(replayMs,Math.max(0,now-run.started))
      if (elapsed>=replayMs) {showResults(true);return}
      const h=current.history,time=elapsed/replayMs*h.end
      let index=Math.max(0,run.index)
      while (index+1<h.points.length && h.points[index+1].seconds<=time) index++
      if (index!==run.index) showSample(index,!run.discrete && run.index>=0)
      run.time=run.discrete ? h.points[index].seconds : time
      reveal(run.time)
      const gameTime=clock(Math.floor(run.time)),remaining=Math.ceil((replayMs-elapsed)/1000)+"s"
      if (run.clock.textContent!==gameTime) run.clock.textContent=gameTime
      if (run.remaining.textContent!==remaining) run.remaining.textContent=remaining
      run.progress.value=run.time/h.end
      if (!document.hidden) frame=requestAnimationFrame(ts=>tickReplay(run,ts))
    }

    function stopReplay() {
      cancelAnimationFrame(frame)
      frame=0
      if (replay) cancelRanking(replay)
      replay=null
      plot=null
    }
    function showResults(natural=false) {
      const restoreButton=replay && document.activeElement===skip
      stopReplay()
      if (natural && !motion.matches) root.dataset.replayReveal="true"
      else delete root.dataset.replayReveal
      switchStage(false)
      get("debrief-replay-call").textContent=""
      renderSummary()
      renderRoster()
      renderStats()
      renderHistory()
      markSelection()
      if (restoreButton && !again.hidden) again.focus({preventScroll:true})
    }

    function startReplay(manual,elapsed=0) {
      if (!canReplay()) return
      stopReplay()
      const history=current.history,now=performance.now()
      const run={started:now-elapsed,pausedAt:document.hidden ? now : null,time:elapsed/replayMs*history.end,
        discrete:motion.matches,index:-1,order:history.sides.map((s,i)=>i),animations:[],
        clock:get("debrief-replay-clock"),remaining:get("debrief-replay-remaining"),progress:get("debrief-replay-progress")}
      replay=run
      delete root.dataset.replayReveal
      switchStage(true)
      root.style.setProperty("--winner-color","#dfc68e")
      get("winner").textContent="Charge replay"
      get("debrief-kicker").textContent=(current.teamGame ? "2v2" : "Free-for-all")+" · "+current.players.length+" commanders"
      for (const id of ["debrief-summary","debrief-meta","debrief-moments","debrief-stats"]) get(id).replaceChildren()
      get("debrief-moments").hidden=true
      run.rows=history.sides.map(side=>rankRow(side,true))
      get("debrief-standings").replaceChildren(...run.rows)
      renderHistory()
      run.legend=[...get("debrief-legend").querySelectorAll("small")]
      tickReplay(run,now)
      if (manual && replay) skip.focus({preventScroll:true})
    }

    function firstViewing() {
      const match=current.match
      const id=match.matchId || JSON.stringify([current.history.sides.map(s=>s.id),current.history.points])
      if (played.has(id)) return false
      played.add(id)
      try {
        const key="relay-basin.replay.seen."+id
        if (sessionStorage.getItem(key)) return false
        sessionStorage.setItem(key,"1")
      } catch {}
      return true
    }

    again.addEventListener("click",()=>startReplay(true))
    skip.addEventListener("click",()=>{if (replay) showResults()})
    motion.addEventListener?.("change",()=>{if (motion.matches && replay) showResults()})
    document.addEventListener("visibilitychange",()=>{
      if (!replay) return
      const now=performance.now()
      if (document.hidden && replay.pausedAt===null) {
        replay.pausedAt=now
        cancelAnimationFrame(frame)
        frame=0
      } else if (!document.hidden && replay.pausedAt!==null) {
        replay.started+=now-replay.pausedAt
        replay.pausedAt=null
        tickReplay(replay,now)
      }
    })
    get("winner").setAttribute("aria-live","polite")
    selector.addEventListener("change",()=>{
      if (!current || replay) return
      selected=selector.value || null
      renderStats()
      drawChart()
      markSelection()
    })
    if (window.ResizeObserver && chart) {
      const observer=new ResizeObserver(()=>{
        if (current?.history && chart.clientWidth && chartSize().key!==lastChartSize) drawChart()
      })
      observer.observe(chart)
    }
    function update(match,playerId) {
      if (!match || match.phase!=="ended") {clear();return}
      const players=match.players || []
      const viewer=players.some(p=>p.id===playerId) ? playerId : null
      const nextScope=JSON.stringify([match.matchId || players.map(p=>p.id),viewer])
      const fingerprint=JSON.stringify([nextScope,match.mode,players,match.teams,match.winner,match.winners,match.report,
        (match.nodes || []).filter(n=>n.kind==="relay").map(n=>[n.id,n.owner])])
      if (fingerprint===signature) return
      const newScope=nextScope!==scope
      if (newScope) stopReplay()
      if (newScope || (selected && !players.some(p=>p.id===selected))) {
        selected=viewer
        const details=get("debrief-data")
        if (details) details.open=false
      }
      scope=nextScope
      signature=fingerprint
      const ranked=standings(match,players)
      current={match,viewer,players,ranked,winners:leaders(match,ranked),teamGame:match.mode==="2v2" && !!match.teams?.length,
        history:race(match,ranked),stats:Array.isArray(match.report?.stats) ? match.report.stats : []}
      if (canReplay() && replay) {
        // A corrected end snapshot can replace the samples without resetting the playback clock.
        startReplay(false,Math.min(replayMs,(replay.pausedAt ?? performance.now())-replay.started))
      } else if (canReplay() && firstViewing() && !motion.matches) startReplay(false)
      else showResults()
    }
    function clear() {
      if (!current) return
      stopReplay()
      delete root.dataset.replay
      delete root.dataset.replayReveal
      get("debrief-playback").hidden=true
      again.hidden=true
      skip.hidden=true
      current=null
      scope=null
      selected=null
      signature=""
      lastChartSize=""
    }
    return {update,clear}
  }
  window.BasinDebrief={mount}
})()
