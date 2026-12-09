/* Reconstruct the field from the same match clock used by the charge replay. */
(() => {
  "use strict";

  function mount(card) {
    const canvas=card.querySelector("canvas"),caption=card.querySelector("#debrief-replay-site");
    const cutoffLabel=card.querySelector(".replay-map-cutoff");
    let atlas=null,field=null,initial=null,captures=[],cutoff=null,next=0,clock=-1,focus=null;
    let nodesById=new Map(),playersById=new Map();

    function clear() {
      atlas?.destroy();atlas=null;field=null;
      initial=null;captures=[];cutoff=null;next=0;clock=-1;focus=null;
      nodesById.clear();playersById.clear();
      delete card.dataset.focusNode;delete card.dataset.focusKind;
      card.hidden=true;canvas.hidden=false;cutoffLabel.hidden=true;caption.textContent="";
    }

    function start(match) {
      clear();
      const report=match?.report,relays=match?.nodes?.filter(n=>n.kind==="relay");
      if (!relays?.length || !report?.initialOwners || !Array.isArray(report.events) ||
          !relays.every(n=>Object.hasOwn(report.initialOwners,n.id))) return;
      initial=report.initialOwners;
      captures=report.events.filter(e=>e.type==="capture" && Object.hasOwn(initial,e.nodeId));
      cutoff=Number.isFinite(report.captureCutoffSeconds) ? report.captureCutoffSeconds : null;
      // Home sites are immutable. Only their original occupant and site coordinates are used.
      const players=match.players.map(({id,name,color,home})=>({id,name,color,home}));
      const homes=new Map(players.map(p=>[p.home,p.id]));
      const nodes=match.nodes.map(({id,name,kind,x,y})=>({
        id,name,kind,x,y,owner:kind==="base" ? homes.get(id) ?? null : initial[id]
      }));
      nodesById=new Map(nodes.map(n=>[n.id,n]));playersById=new Map(players.map(p=>[p.id,p]));
      field={matchId:match.matchId,phase:"ended",mapSize:match.mapSize,players,nodes,
        mineSites:Boolean(match.miningConvoys?.length)};
      card.hidden=false;
      atlas=window.BasinAtlas.mount(canvas);
      update(0);
    }

    function update(seconds,focusEvent) {
      if (!field || !Number.isFinite(seconds)) return;
      const rewound=seconds<clock;
      let changed=clock<0 || rewound;
      if (rewound) {
        next=0;focus=null;
        for (const n of field.nodes) if (n.kind==="relay") n.owner=initial[n.id];
      }
      clock=seconds;
      if (cutoff!==null && seconds>=cutoff) {
        if (!canvas.hidden) {
          canvas.hidden=true;cutoffLabel.hidden=false;caption.textContent="";
          delete card.dataset.focusNode;delete card.dataset.focusKind;
        }
        return;
      }
      if (canvas.hidden) {canvas.hidden=false;cutoffLabel.hidden=true;changed=true;}
      let justCaptured=null;
      while (next<captures.length && captures[next].seconds<=seconds) {
        const event=captures[next++];
        nodesById.get(event.nodeId).owner=event.toOwner;
        justCaptured={nodeId:event.nodeId,seconds:event.seconds,kind:"capture",id:"capture-"+next};
        changed=true;
      }
      const eligible=focusEvent && focusEvent.seconds<=seconds && Object.hasOwn(initial,focusEvent.nodeId);
      let candidate=justCaptured;
      if (eligible && (!candidate || focusEvent.seconds>=candidate.seconds)) candidate=focusEvent;
      if (focusEvent?.kind==="lead" && !focusEvent.nodeId) {
        if (focus) {focus=null;changed=true;}
      } else if (candidate && (!focus || candidate.seconds>=focus.seconds)) {
        const key=[candidate.kind,candidate.id ?? "",candidate.seconds,candidate.nodeId].join("|");
        if (key!==focus?.key) {
          focus={...candidate,key,expires:performance.now()+600,narrated:candidate===focusEvent};
          changed=true;
        }
      } else if (!eligible && focus && (focus.narrated || performance.now()>=focus.expires)) {
        focus=null;changed=true;
      }
      if (!changed) return;
      const relays=field.nodes.filter(n=>n.kind==="relay");
      const occupant=n=>playersById.get(n.owner)?.name || "Neutral";
      canvas.setAttribute("aria-label","Relay control. "+relays.map(n=>n.name+", "+occupant(n)).join(". ")+".");
      const site=focus && nodesById.get(focus.nodeId);
      if (site) {
        caption.textContent=site.name+" · "+occupant(site);
        caption.style.setProperty("--site-color",playersById.get(site.owner)?.color || "#d7c58c");
        card.dataset.focusNode=site.id;card.dataset.focusKind=focus.kind;
      } else {
        const held=relays.filter(n=>n.owner!=null).length;
        caption.textContent=held ? held+" of "+relays.length+" relays held" : "All relays neutral";
        caption.style.removeProperty("--site-color");
        delete card.dataset.focusNode;delete card.dataset.focusKind;
      }
      atlas.update(field,{projector:true,ownershipReplay:true,focusNode:site?.id,focusKey:focus?.key});
    }

    return {start,update,clear};
  }

  window.BasinReplayMap={mount};
})();
