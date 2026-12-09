/* The field atlas is drawn locally, so the projector and controllers share one map. */
(() => {
  'use strict';

  const originalMap = { width:800, height:600 };
  const TAU = Math.PI * 2;
  const BRASS = '#dfc68e';
  const hasKey = (object,key) => Object.prototype.hasOwnProperty.call(object,key);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const noiseValues = new Uint8Array(256 * 256);
  let seed = 482071;
  function nextRandom() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = 0; i < noiseValues.length; i++) noiseValues[i] = nextRandom() * 256;

  function noise(x, y) {
    const a = Math.floor(x), b = Math.floor(y);
    let u = x - a, v = y - b;
    u *= u * (3 - 2 * u);
    v *= v * (3 - 2 * v);
    const top = (b & 255) << 8, bottom = ((b + 1) & 255) << 8;
    return lerp(
      lerp(noiseValues[top + (a & 255)], noiseValues[top + ((a + 1) & 255)], u),
      lerp(noiseValues[bottom + (a & 255)], noiseValues[bottom + ((a + 1) & 255)], u), v
    ) / 255;
  }

  function polygon(ctx, color, points) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.closePath();
    ctx.fill();
  }

  function line(ctx, color, width, points) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.stroke();
  }

  function ellipse(ctx, color, x, y, rx, ry) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function tree(ctx, x, y, size) {
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(size, size);
    polygon(ctx, 'rgba(12,34,36,.42)', [-4,0, 2,2, 12,0, 7,-4]);
    ctx.fillStyle = '#625e43';
    ctx.fillRect(-1, -4, 2, 5);
    polygon(ctx, '#234c3e', [-6,-2, -4,-6, -5,-6, -2,-11, 0,-19, 4,-10, 3,-9, 6,-3, 1,-1]);
    polygon(ctx, '#4b7950', [-6,-3, -1,-11, 1,-10, 0,-3]);
    polygon(ctx, '#689361', [-5,-7, -2,-10, 0,-17, 1,-8, -1,-9]);
    polygon(ctx, '#375e42', [0,-17, 4,-9, 1,-10, 3,-6, 0,-7]);
    line(ctx,'#8fa770',.65,[-1,-14,0,-18]);
    ctx.restore();
  }

  function stone(ctx, x, y, s) {
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(s, s);
    polygon(ctx, 'rgba(26,40,39,.40)', [-6,0, 1,2, 9,0, 6,-2]);
    polygon(ctx, '#84907b', [-6,-1, -3,-5, 1,-7, 5,-4, 6,-1, 0,1]);
    polygon(ctx, '#b3b29a', [-6,-1, -3,-5, 1,-7, 0,-3]);
    polygon(ctx, '#626f62', [0,-3, 5,-4, 6,-1, 0,1]);
    ctx.restore();
  }

  // Fixed coastal shelves continue past the playable area on wide or tall displays.
  const shelves = [
    [-125,116,132,65], [20,350,83,49], [155,277,70,46], [312,429,70,52],
    [500,108,62,37], [640,237,66,36], [770,361,103,48], [925,116,110,70],
    [889,530,112,75], [-115,556,98,60], [300,-54,85,55], [542,644,115,61],
    [313,260,39,21], [540,395,35,23], [407,540,48,25], [590,280,33,19],
  ];

  function terrainPoint(x,y,world,portrait) {
    return portrait ? {x:world.height-y,y:x} : {x,y};
  }

  function pier(ctx,edge,ux,uy,length) {
    const nx=-uy,ny=ux;
    const vertex=(d,side,drop=0)=>[edge.x+ux*d+nx*side,edge.y+uy*d+ny*side+drop];
    polygon(ctx,'rgba(15,45,46,.55)',[...vertex(-3,-5,4),...vertex(length,-5,4),...vertex(length,6,5),...vertex(-3,6,5)]);
    polygon(ctx,'#53605a',[...vertex(-4,-5),...vertex(length,-5),...vertex(length,5),...vertex(-4,5)]);
    polygon(ctx,'#baad80',[...vertex(-4,-4),...vertex(length,-4),...vertex(length,4),...vertex(-4,4)]);
    for(let d=1;d<length;d+=3.5) line(ctx,'#79806b',.9,[...vertex(d,-4),...vertex(d,4)]);
    for(let d=2;d<=length;d+=9) {
      for(const side of [-5,5]) {
        const [x,y]=vertex(d,side);
        line(ctx,'#46554e',2.5,[x,y-2,x,y+3.5]);
        ellipse(ctx,'#d6c295',x,y-2,1.4,.9);
      }
    }
  }

  function groundedFreighter(ctx,x,y) {
    // A split, rusted hull in the central tidal basin is visible from either shoreline.
    ctx.save();ctx.translate(x,y);
    ellipse(ctx,'rgba(12,43,49,.47)',4,4,28,7);
    polygon(ctx,'#6e5749',[-28,0,-18,-6,8,-6,13,-3,7,-1,13,2,5,6,-18,6]);
    polygon(ctx,'#ac8361',[-26,-1,-17,-6,7,-6,10,-4,4,-1,8,1,-19,3]);
    polygon(ctx,'#514f48',[-21,-1,-15,-4,3,-4,0,-1,-13,1]);
    polygon(ctx,'#a8a487',[-19,0,-17,-7,-12,-9,-8,-5,-8,0,-13,2]);
    polygon(ctx,'#d3c3a0',[-17,-7,-12,-9,-8,-6,-13,-4]);
    line(ctx,'#6a5e4d',1.8,[-6,-2,-9,-17,-5,-14]);
    line(ctx,'#bfb89b',.75,[-8,-14,1,-3]);
    polygon(ctx,'#8b6954',[16,-5,29,-3,34,0,25,4,15,3,19,0]);
    polygon(ctx,'#c19a72',[17,-5,28,-4,32,-1,24,1,18,0]);
    line(ctx,'rgba(189,220,197,.7)',1.5,[-28,3,-18,7,-7,7]);
    line(ctx,'rgba(189,220,197,.65)',1,[19,5,25,5,33,1]);
    ctx.restore();
  }

  function decoratePorts(ctx,nodes,world,portrait,field,grid) {
    function altitude(x,y) {
      const col=Math.floor((x-grid.left)/grid.cell),row=Math.floor((y-grid.top)/grid.cell);
      return field[clamp(row,0,grid.rows-1)*grid.cols+clamp(col,0,grid.cols-1)];
    }
    for(const node of nodes) {
      const wx=node.x*world.width,wy=node.y*world.height;
      const inward=Math.atan2(world.height*.46-wy,world.width*.5-wx);
      let heading=inward,length=Infinity;
      for(const turn of [0,-.58,.58,-1.08,1.08]) {
        const angle=inward+turn,dx=Math.cos(angle),dy=Math.sin(angle);
        for(let d=28;d<=116;d+=4) {
          if(altitude(wx+dx*d,wy+dy*d)>-.026) continue;
          if(d<length) {length=d;heading=angle;}
          break;
        }
      }
      if(!Number.isFinite(length)) continue;
      const start=terrainPoint(wx,wy,world,portrait);
      const shore=terrainPoint(wx+Math.cos(heading)*length,wy+Math.sin(heading)*length,world,portrait);
      const dx=(shore.x-start.x)/length,dy=(shore.y-start.y)/length,nx=-dy,ny=dx;
      const works={x:start.x+dx*length*.66+nx*4,y:start.y+dy*length*.66+ny*4};
      const road=[start.x,start.y,works.x,works.y,shore.x,shore.y];
      ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
      line(ctx,'rgba(63,70,51,.72)',5.8,road);
      line(ctx,'#bbae7c',3.5,road);
      if(node.kind==='base' || node.id==='tide' || node.id==='ember') {
        pier(ctx,shore,dx,dy,node.kind==='base' ? 24 : 17);
        const x=works.x+nx*7,y=works.y+ny*7;
        workshop(ctx,x,y,7,5,3,'#c5a375');
        workshop(ctx,x+5,y+3,5,4,3,'#a49165');
        if(node.kind==='base') {
          line(ctx,'#5c6558',2.6,[x-2,y-1,x-2,y-14,x+7,y-17]);
          line(ctx,'#e2b16d',1.2,[x-3,y-1,x-3,y-15,x+8,y-18,x-1,y-10]);
          line(ctx,'#7a806f',.8,[x+7,y-17,x+7,y-10]);
        }
      } else if(node.id==='quarry') {
        for(let i=0;i<4;i++) stone(ctx,works.x+nx*(5+i*2.9),works.y+ny*(5+i*2.9),.6+i*.12);
      } else {
        for(const side of [-1,1]) {
          const x=works.x+nx*side*6,y=works.y+ny*side*6;
          line(ctx,'#52624e',2,[x,y+1,x,y-4]);
          ellipse(ctx,'#d8ca8c',x,y-4,1.4,.85);
        }
      }
      ctx.restore();
    }
  }

  // Continuous elevation colors, from the deep channel through the tidal shelf to upland grass.
  const colorStops=[
    [-.62,11,35,50],[-.44,17,54,69],[-.33,23,69,81],[-.23,31,88,96],
    [-.14,47,112,112],[-.075,73,137,127],[-.026,120,163,141],
    [.012,163,169,131],[.040,185,173,122],[.095,148,156,102],
    [.19,124,146,90],[.40,111,140,84],[.62,136,148,99],[.85,162,163,120],[1.1,171,165,126]
  ];
  const terrainRamp=new Uint8Array(1024*3);
  const colorScale=1023/(1.1+.62);
  for(let i=0,stop=0;i<1024;i++) {
    const h=i/colorScale-.62;
    while(stop<colorStops.length-2 && h>colorStops[stop+1][0]) stop++;
    const lo=colorStops[stop],hi=colorStops[stop+1];
    const t=clamp((h-lo[0])/(hi[0]-lo[0]),0,1);
    for(let channel=0;channel<3;channel++) terrainRamp[i*3+channel]=lerp(lo[channel+1],hi[channel+1],t);
  }

  function paintSurface(field,cols,rows,cell,portrait) {
    const raster=document.createElement('canvas');
    raster.width=cols*cell;raster.height=rows*cell;
    const ctx=raster.getContext('2d'),image=ctx.createImageData(raster.width,raster.height);
    const pixels=image.data,light=new Float32Array(field.length),tint=new Float32Array(field.length);
    // The expensive geological field stays coarse. Interpolate heights *before* choosing a material:
    // a shore can cross any pixel instead of following the elevation grid's square boundaries.
    for(let row=0;row<rows;row++) {
      for(let col=0;col<cols;col++) {
        const i=row*cols+col,h=field[i],x=col*cell,y=row*cell;
        const west=portrait ? field[Math.min(rows-1,row+1)*cols+col] : field[row*cols+Math.max(0,col-1)];
        const north=portrait ? field[row*cols+Math.max(0,col-1)] : field[Math.max(0,row-1)*cols+col];
        if(h>-.05) {
          tint[i]=(noise(x/45+31,y/39+19)-.5)*1.8;
          light[i]=clamp(((h-west)*620+(h-north)*750)/cell,-32,30)+(noise(x/17,y/14+58)-.5)*5;
        } else {
          tint[i]=(noise(x/110+9,y/75+5)-.5);
          const swell=noise((x+y*.45)/44,(y-x*.18)/6+17);
          light[i]=(swell-.5)*6.6+(noise(x/130+37,y/89)-.5)*5;
        }
      }
    }
    const heights=new Float32Array(cols+1),behind=new Float32Array(cols+1);
    const brightness=new Float32Array(cols+1),colors=new Float32Array(cols+1);
    const cliffDepth=Math.max(1,Math.round(10/cell));
    for(let py=0;py<raster.height;py++) {
      const row=Math.floor(py/cell),fy=py/cell-row;
      const row0=row*cols,row1=Math.min(rows-1,row+1)*cols;
      const back0=Math.max(0,row-cliffDepth)*cols,back1=Math.max(0,row+1-cliffDepth)*cols;
      for(let col=0;col<cols;col++) {
        heights[col]=lerp(field[row0+col],field[row1+col],fy);
        const backCol=portrait?Math.max(0,col-cliffDepth):col;
        behind[col]=portrait?heights[backCol]:lerp(field[back0+col],field[back1+col],fy);
        brightness[col]=lerp(light[row0+col],light[row1+col],fy);
        colors[col]=lerp(tint[row0+col],tint[row1+col],fy);
      }
      heights[cols]=heights[cols-1];behind[cols]=behind[cols-1];
      brightness[cols]=brightness[cols-1];colors[cols]=colors[cols-1];
      const grainRow=(py&255)<<8;
      let out=py*raster.width*4;
      for(let col=0;col<cols;col++) {
        let h=heights[col],back=behind[col],sun=brightness[col],color=colors[col];
        const dh=(heights[col+1]-h)/cell,db=(behind[col+1]-back)/cell;
        const ds=(brightness[col+1]-sun)/cell,dc=(colors[col+1]-color)/cell;
        for(let sub=0;sub<cell;sub++,h+=dh,back+=db,sun+=ds,color+=dc) {
          const index=Math.max(0,Math.min(1023,Math.round((h+.62)*colorScale)))*3;
          const grain=noiseValues[grainRow+((col*cell+sub)&255)]/255-.5;
          const shade=sun+grain*(h>0?3.6:1.4);
          let r=terrainRamp[index]+shade+color*(h>0?15:1);
          let g=terrainRamp[index+1]+shade+color*2;
          let b=terrainRamp[index+2]+shade-color*(h>0?6:2);
          if(h<.079 && h>-.40) {
            // A narrow broken wash on open beaches. On the near bank a raised rock face meets
            // the water farther out, producing a separate dark foot and soft line of breakers.
            let foam=Math.max(0,1-Math.abs(h+.030+color*.018)*27)*.38;
            if(back>.01 && back>h) {
              const face=clamp((back-.032)*19,0,1)*clamp((.066-h)*22,0,1);
              if(face>0) {
                const depth=clamp((.065-h)/(back-h),0,1);
                const seam=Math.max(0,1-Math.abs(depth-.64)*8)*6;
                const rock=sun*.42+color*9+grain*5-seam;
                r=lerp(r,143-depth*52+rock,face);
                g=lerp(g,135-depth*42+rock,face);
                b=lerp(b,108-depth*25+rock,face);
              }
              const wash=Math.max(0,1-Math.abs(back-.033)*27)*clamp((-h-.020)*14,0,1);
              foam=Math.max(foam*(1-face),wash*.66);
            }
            r=lerp(r,193,foam);g=lerp(g,214,foam);b=lerp(b,190,foam);
          }
          pixels[out++]=r;pixels[out++]=g;pixels[out++]=b;pixels[out++]=255;
        }
      }
    }
    ctx.putImageData(image,0,0);
    return raster;
  }

  function miningSites(nodes,world) {
    const sites=new Map(),placed=[];
    const scale=world.width/1280;
    const guards=nodes.map(n=>({x:n.x*world.width,y:n.y*world.height}));
    for(const [i,n] of nodes.entries()) {
      if(n.kind!=='base') continue;
      const home=guards[i],inward=Math.atan2(.46*world.height-home.y,.5*world.width-home.x);
      let best=null,bestScore=-Infinity;
      for(const turn of [.80,-.80,1.30,-1.30,.35,-.35,1.85,-1.85]) {
        const a=inward+turn,x=home.x+Math.cos(a)*139*scale,y=home.y+Math.sin(a)*139*scale;
        const margin=Math.min(x-.055*world.width,world.width*.945-x,y-.07*world.height,world.height*.855-y);
        const clearance=Math.min(...guards.filter(p=>p!==home).concat(placed).map(p=>Math.hypot(x-p.x,y-p.y)));
        const score=Math.min(clearance,150*scale)+Math.min(0,margin)*4-Math.abs(turn)*2;
        if(score>bestScore) {bestScore=score;best={x,y};}
      }
      placed.push(best);
      const dx=best.x-home.x,dy=best.y-home.y;
      const control={x:(home.x+best.x)*.5-dy*.16,y:(home.y+best.y)*.5+dx*.16};
      sites.set(n.id,{home,control,pit:best});
    }
    return sites;
  }

  function roadPoint(site,t) {
    const q=1-t,{home,control,pit}=site;
    return {x:q*q*home.x+2*t*q*control.x+t*t*pit.x,y:q*q*home.y+2*t*q*control.y+t*t*pit.y};
  }

  function haulRoad(ctx,site,world,portrait) {
    const project=t=>{const p=roadPoint(site,t);return terrainPoint(p.x,p.y,world,portrait);};
    const a=project(0),b=terrainPoint(site.control.x,site.control.y,world,portrait),c=project(1);
    const path=new Path2D();path.moveTo(a.x,a.y);path.quadraticCurveTo(b.x,b.y,c.x,c.y);
    ctx.save();ctx.lineCap='round';
    for(const [w,color] of [[11,'#586451'],[8.5,'#a69d7c'],[5,'#736f58']]) {
      ctx.lineWidth=w;ctx.strokeStyle=color;ctx.stroke(path);
    }
    ctx.lineCap='butt';ctx.setLineDash([3,8]);ctx.strokeStyle='#c0af82';ctx.lineWidth=.9;ctx.stroke(path);
    ctx.restore();
    for(const t of [.34,.67,.9]) {
      const p=project(t),next=project(t+.01),dx=next.x-p.x,dy=next.y-p.y,l=Math.hypot(dx,dy)||1;
      const x=p.x-6*dy/l,y=p.y+6*dx/l;
      line(ctx,'#364944',2.6,[x,y,x,y-4]);ellipse(ctx,'#ffe39a',x,y-4,1.55,1.05);
    }
  }

  function makeTerrain(nodes,world,portrait,hasMining) {
    const cell = world.width >= 1000 ? 3 : 2;
    const left=-320, top=-140;
    const cols=Math.ceil((world.width-2*left)/cell),rows=Math.ceil((world.height-2*top)/cell);
    const width=cols*cell,height=rows*cell;
    const field = new Float32Array(cols * rows);
    const coast=shelves.map(([x,y,rx,ry])=>[x*world.width/800,y*world.height/600,rx,ry]);
    if (world.width>=1000) {
      for (const [x,y,rx,ry] of [[.13,.35,54,32],[.33,.88,65,34],[.75,.17,54,30],
        [.57,.62,42,23],[.77,.80,76,45],[.46,.31,44,26],[.10,.67,37,20]]) {
        coast.push([x*world.width,y*world.height,rx,ry]);
      }
      // A breached reef around the namesake basin, with a navigable channel on its east side.
      for(let i=0;i<8;i++) {
        const angle=(78+i*30)*Math.PI/180;
        coast.push([world.width*.50+Math.cos(angle)*81,world.height*.475+Math.sin(angle)*49,
          31+(i%3)*4,21+(i%2)*5]);
      }
    }
    const centers=nodes.map(n=>({x:n.x*world.width,y:n.y*world.height}));
    const mines=hasMining ? miningSites(nodes,world) : new Map();
    const mounds = coast.concat(nodes.map(n => [
      n.x * world.width, n.y * world.height,
      n.kind === 'base' ? 78 : 64, n.kind === 'base' ? 58 : 45,
    ]));
    for (const [index,n] of nodes.entries()) {
      const a=index*2.4+.63, headland=n.kind==='base' ? 51 : 42;
      mounds.push([n.x*world.width+headland*Math.cos(a),n.y*world.height+headland*.70*Math.sin(a),43,28]);
      mounds.push([n.x*world.width-headland*.95*Math.cos(a+.65),n.y*world.height-headland*.63*Math.sin(a+.65),33,23]);
    }
    for(const site of mines.values()) {
      for(const t of [.3,.55,.78,1]) {
        const p=roadPoint(site,t);
        centers.push(p);
        mounds.push([p.x,p.y,t===1?46:40,t===1?39:32]);
      }
    }
    // Index nearby headlands once. Most open-water samples have no land to evaluate.
    const bucketSize=96, bucketCols=Math.ceil(width/bucketSize), bucketRows=Math.ceil(height/bucketSize);
    const buckets=Array.from({length:bucketCols*bucketRows},()=>[]);
    for (const [mx,my,rx,ry] of mounds) {
      const item={x:mx,y:my,ix:1/rx,iy:1/ry};
      const minX=clamp(Math.floor((mx-rx-24-left)/bucketSize),0,bucketCols-1);
      const maxX=clamp(Math.floor((mx+rx+24-left)/bucketSize),0,bucketCols-1);
      const minY=clamp(Math.floor((my-ry-23-top)/bucketSize),0,bucketRows-1);
      const maxY=clamp(Math.floor((my+ry+23-top)/bucketSize),0,bucketRows-1);
      for(let by=minY;by<=maxY;by++) for(let bx=minX;bx<=maxX;bx++) buckets[by*bucketCols+bx].push(item);
    }
    const outputLeft=portrait ? world.height-top-height : left, outputTop=portrait ? left : top;
    const canvas = document.createElement('canvas');
    canvas.width = portrait ? height : width;
    canvas.height = portrait ? width : height;
    const ctx = canvas.getContext('2d');
    for (let row = 0; row < rows; row++) {
      const y = top + row * cell;
      const bucketRow=Math.floor(row*cell/bucketSize)*bucketCols;
      for (let col = 0; col < cols; col++) {
        const x = left + col * cell, idx = row * cols + col;
        const warpX = 46 * (noise(x / 56, y / 48) - 0.5);
        const warpY = 40 * (noise(x / 57 + 77, y / 37) - 0.5);
        let shelf = 0;
        for (const m of buckets[bucketRow+Math.floor(col*cell/bucketSize)]) {
          const dx = (x + warpX - m.x)*m.ix, dy = (y + warpY - m.y)*m.iy;
          const d = 1 - (dx * dx + dy * dy);
          if (d > shelf) shelf = d;
        }
        const coastalRelief = .55 + Math.min(1,shelf*2)*.65;
        field[idx] = shelf * .91 - .32 + coastalRelief * (
          .33 * (noise(x / 103, y / 48 + 28) - .5) +
          .24 * (noise(x / 28 + 6, y / 19) - .5) +
          .075 * (noise(x / 6, y / 7) - .5));
      }
    }
    const raster=paintSurface(field,cols,rows,cell,portrait);
    ctx.imageSmoothingEnabled=true;
    ctx.translate(-outputLeft,-outputTop);
    ctx.save();
    if(portrait) {ctx.translate(world.height,0);ctx.rotate(Math.PI/2);}
    ctx.drawImage(raster,left,top,width,height);
    ctx.restore();
    // A stable field of scattered spruces, rock spurs and water ripples.
    seed = 390861;
    const scenery = [];
    for (let i = 0; i < 11500; i++) {
      const x = left + nextRandom() * width, y = top + nextRandom() * height;
      const idx = Math.floor((y - top) / cell) * cols + Math.floor((x - left) / cell);
      const h = field[idx], p = nextRandom();
      const site=terrainPoint(x,y,world,portrait);
      if (h < -.10 && p < .16) {
        const sw=3+p*55,crest=.7+noise(x/70,y/62)*1.7;
        ctx.strokeStyle=h>-.20?'rgba(182,226,201,.24)':'rgba(155,206,196,.16)';
        ctx.lineWidth=.65+p;
        ctx.beginPath();ctx.moveTo(site.x-sw,site.y);
        ctx.bezierCurveTo(site.x-sw*.35,site.y+crest*.4,site.x,site.y-crest,site.x+sw,site.y-crest*.50);
        ctx.stroke();
      }
      if (h < .09 || centers.some(n => Math.abs(n.x-x) < (portrait?24:36) && Math.abs(n.y-y) < (portrait?36:24))) continue;
      const grove = noise(x / 43 + 93, y / 39);
      if (grove > .48 && p < .83) scenery.push({ ...site,s:.58+p*.87,tree:true });
      else if (grove < .40 && p < .45) scenery.push({ ...site,s:.60+p*1.6,tree:false });
    }
    decoratePorts(ctx,nodes,world,portrait,field,{left,top,cols,rows,cell});
    scenery.sort((a,b) => a.y - b.y);
    for (const item of scenery) (item.tree ? tree : stone)(ctx, item.x, item.y, item.s);
    for(const site of mines.values()) haulRoad(ctx,site,world,portrait);
    if(world.width>=1000) {
      const wreck=terrainPoint(world.width*.50+31,world.height*.475+4,world,portrait);
      groundedFreighter(ctx,wreck.x,wreck.y);
    }
    // Dissolve the farthest, off-board coast into the sea texture on ultrawide projections.
    ctx.setTransform(1,0,0,1,0,0);
    ctx.globalCompositeOperation='destination-out';
    for(const [x0,y0,x1,y1] of [[0,0,44,0],[canvas.width,0,canvas.width-44,0],
      [0,0,0,44],[0,canvas.height,0,canvas.height-44]]) {
      const edge=ctx.createLinearGradient(x0,y0,x1,y1);
      edge.addColorStop(0,'#000');edge.addColorStop(1,'rgba(0,0,0,0)');
      ctx.fillStyle=edge;
      ctx.fillRect(Math.min(x0,x1),Math.min(y0,y1),x0===x1?canvas.width:44,y0===y1?canvas.height:44);
    }
    return {canvas,left:outputLeft,top:outputTop,mines};
  }

  // Isometric workshops have lit roof ridges, shadow walls, vents and faction panels.
  function workshop(ctx, x, y, length, depth, height, color) {
    ctx.save();
    ctx.translate(x, y);
    const d = depth * .48, l = length * .48, h = height;
    polygon(ctx, '#273b39', [0,0, length,-l, length,-l-h, 0,-h]);
    polygon(ctx, '#535e53', [-depth,-d, 0,0, 0,-h, -depth,-h-d]);
    polygon(ctx, '#b6b293', [-depth,-d-h, length-depth,-d-l-h, length,-l-h, 0,-h]);
    polygon(ctx, '#83907d', [-depth+2,-d-h, length-depth,-d-l-h+1, length-2,-l-h, 0,-h-2]);
    polygon(ctx, color, [-depth+3,-d-h-.2, length-depth,-d-l-h+1, length-depth+3,-d-l-h+2, -depth+6,-d-h+1]);
    for (let k = 3; k < length - 1; k += 4) {
      line(ctx, '#727c6c', .75, [k-depth,-d-k*.48-h, k,-k*.48-h]);
      line(ctx, '#9caa92', .8, [k,-k*.48-2, k,-k*.48-h+1]);
    }
    polygon(ctx, '#243c3b', [-depth+2,-d+1, -3,-1, -3,-h+2, -depth+2,-h-d+3]);
    line(ctx, '#5f7064', .8, [-depth+3,-d-h*.45, -3,-1-h*.45]);
    line(ctx, '#d7c193', .9, [-depth,-d-h, 0,-h, length,-l-h]);
    ctx.restore();
  }

  function flag(ctx, x, y, color) {
    line(ctx, '#d9d0a2', 1.2, [x,y, x,y-15]);
    polygon(ctx, color, [x+1,y-15, x+11,y-13, x+8,y-10, x+1,y-11]);
  }

  function headquarters(ctx, color) {
    ellipse(ctx, 'rgba(10,24,24,.30)', 5, 3, 32, 10);
    polygon(ctx, '#425349', [-32,1, -5,-14, 27,-1, 27,3, -1,17, -32,5]);
    polygon(ctx, '#9d9e7f', [-32,1, -5,-13, 27,0, -1,14]);
    polygon(ctx, '#78846d', [-29,1, -5,-11, 24,0, -1,12]);
    // Utility tanks, loading bay and the glazed watchroom form one coastal command station.
    for(const x of [-15,-9]) {
      polygon(ctx,'#69766b',[x-3,-7,x-3,-16,x+3,-16,x+3,-7,x,-5]);
      ellipse(ctx,'#bdc3a1',x,-16,3,1.65);
      line(ctx,'#91a38a',.9,[x-2,-14,x-2,-8]);
    }
    workshop(ctx, -10, 0, 14, 9, 8, color);
    workshop(ctx, 8, 4, 15, 11, 11, color);
    workshop(ctx, -7, 8, 8, 7, 5, '#c5a278');
    // Glass lookout over the command hall.
    polygon(ctx, '#2c4039', [-7,-14, -1,-11, 7,-15, 7,-27, -1,-23, -7,-26]);
    polygon(ctx, '#94ceb2', [-7,-23, -1,-20, -1,-16, -7,-19]);
    polygon(ctx, '#4b8a80', [-1,-20, 7,-24, 7,-20, -1,-16]);
    polygon(ctx, '#d5ceb0', [-9,-26, 1,-31, 9,-27, -1,-22]);
    polygon(ctx, '#50867c', [-7,-26, 1,-30, 7,-27, -1,-23]);
    line(ctx, '#ded9b0', 1.2, [2,-28, 2,-36]);
    ellipse(ctx, '#ffc783', 2,-36, 1.5,1.5);
    polygon(ctx,color,[10,-10,22,-16,22,-12.8,10,-7]);
    for(const x of [10,14,18]) {
      const y=1-(x-8)*.48;
      line(ctx,'#b0d7c4',1.35,[x,y-5,x+2,y-6]);
    }
    flag(ctx, -19, -2, color);
    line(ctx, color, 2, [-25,6, -15,10]);
  }

  function foundation(ctx, color) {
    ellipse(ctx, 'rgba(9,26,24,.4)', 5,4, 26,9);
    polygon(ctx, '#45554c', [-26,1, -2,-11, 24,0, 24,3, 0,15, -26,4]);
    polygon(ctx, '#aaa788', [-26,1, -2,-11, 24,0, 0,12]);
    polygon(ctx, '#798579', [-22,1, -2,-9, 20,0, 0,10]);
    line(ctx,color,2,[-21,4, -10,9]);
  }

  function oreCrystal(ctx,x,y,size) {
    ctx.save();ctx.translate(x,y);ctx.scale(size,size);
    polygon(ctx,'#ae542a',[-3,0,-4,-5,0,-12,4,-7,3,-1,0,1]);
    polygon(ctx,'#ffae46',[-3,0,-4,-5,0,-12,0,-3]);
    polygon(ctx,'#ffe7a0',[0,-12,4,-7,0,-3,-1,-7]);
    ctx.restore();
  }

  function driftMine(ctx,color) {
    ellipse(ctx,'rgba(19,33,31,.4)',2,3,24,8);
    // A cut rock face, steel portal and suspended ore chute share the same loading apron.
    polygon(ctx,'#454f4e',[-22,1,-20,-13,-12,-22,-1,-25,9,-18,15,-6,14,3,1,9]);
    polygon(ctx,'#858673',[-22,0,-20,-13,-12,-22,-3,-24,-9,-15,-13,-6]);
    polygon(ctx,'#686f61',[-12,-15,-3,-24,3,-22,9,-18,6,-13,1,-17,-8,-9]);
    polygon(ctx,'#56645b',[-21,-1,-13,-6,-8,-11,-9,2,-16,5]);
    line(ctx,'#c2aa74',1.1,[-20,-8,-14,-13,-11,-13,-8,-18]);
    oreCrystal(ctx,-15,-1,.65);oreCrystal(ctx,-19,-3,.46);oreCrystal(ctx,-12,-4,.36);
    oreCrystal(ctx,5,-16,.55);oreCrystal(ctx,9,-14,.34);
    polygon(ctx,'#172b2c',[-10,3,-10,-9,-4,-16,5,-16,11,-10,11,4,0,8]);
    polygon(ctx,'#344a49',[-10,3,-10,-9,-4,-16,5,-16,11,-10,11,4,7,5,7,-8,3,-12,-2,-12,-6,-7,-6,5]);
    line(ctx,'#c7b48b',2.5,[-10,2,-10,-9,-4,-16,5,-16,11,-10,11,2]);
    line(ctx,'#f0ac50',1.1,[-7,2,-7,-8,-3,-13,4,-13,8,-9,8,2]);
    polygon(ctx,'#b48c52',[-9,3,3,-1,14,3,1,10]);
    line(ctx,'#4c554c',1.4,[-5,5,3,2,9,4]);line(ctx,'#4c554c',1.2,[-1,7,7,4]);
    line(ctx,'#f5d375',1.5,[-3,-9,2,-10]);line(ctx,'#c18440',1.1,[-5,-4,0,-5]);
    // An angled gantry holds a hopper over the truck, with a faction stripe and work lights.
    workshop(ctx,14,1,6,5,6,'#d79d53');
    line(ctx,'#334548',3.6,[15,-4,15,-17,5,-20,-2,-17]);
    line(ctx,'#e7b365',2,[16,-4,16,-18,6,-21,-2,-18,7,-16,15,-17]);
    polygon(ctx,'#414f49',[-4,-18,3,-20,6,-17,4,-12,0,-10,-3,-14]);
    polygon(ctx,color,[-3,-17,3,-19,5,-17,-1,-15]);
    ellipse(ctx,'#fff0a7',-1,-13,1.4,.9);ellipse(ctx,'#fff1ac',11,-10,1.5,.95);
    line(ctx,'#374646',3.4,[-6,-16,-11,-20,-17,-11]);
    line(ctx,'#d2a065',1.5,[-6,-17,-11,-21,-17,-12]);
    cuttingHead(ctx,0);
  }

  function cuttingHead(ctx,angle) {
    ctx.save();ctx.translate(-16,-9);ctx.scale(.84,1);
    ellipse(ctx,'#30403c',0,0,5.3,5.3);
    ctx.rotate(angle);
    for(let i=0;i<5;i++) {
      ctx.rotate(TAU/5);
      polygon(ctx,'#e0b86d',[.7,-1.1,1.5,-4.8,3.4,-3.8,1.7,-1]);
    }
    ellipse(ctx,'#a2e2da',0,0,1.4,1.4);ctx.restore();
  }

  function oreHauler(ctx,color,load,tip) {
    ellipse(ctx,'rgba(10,26,28,.45)',1,2,13,4.3);
    polygon(ctx,'#222f30',[-12,-2,4,-5,12,-1,12,3,-3,6,-12,3]);
    for(const x of [-8,-2,7]) {
      const y=3.6-x*.12;
      ellipse(ctx,'#253236',x,y,2.9,2.65);
      ellipse(ctx,'#88918a',x,y,1.45,1.5);
      ellipse(ctx,'#424d47',x,y,.65,.7);
    }
    // Lifting the front of the bed empties the ore over the rear axle.
    ctx.save();ctx.translate(-9,0);ctx.rotate(-tip*.48);ctx.translate(9,0);
    polygon(ctx,'#514b3d',[-12,-6,-2,-9,5,-6,4,-1,-6,2,-11,0]);
    polygon(ctx,'#d5a35c',[-12,-6,-5,-3,5,-6,4,-2,-6,1,-11,-1]);
    polygon(ctx,'#303c37',[-12,-6,-2,-9,5,-6,-5,-3]);
    line(ctx,'#f3cd83',1.1,[-12,-6,-2,-9,5,-6,-5,-3,-12,-6]);
    if(load>0) {
      oreCrystal(ctx,-6,-4,.55*load);oreCrystal(ctx,-2,-5,.78*load);
      oreCrystal(ctx,1,-5,.48*load);
    } else {
      line(ctx,'#799084',.85,[-8,-6,-4,-4.8]);line(ctx,'#799084',.85,[-4,-7,-.3,-5.8]);
    }
    ctx.restore();
    polygon(ctx,'#476468',[4,-1,4,-7,8,-10,12,-8,14,-2,13,1,8,3]);
    polygon(ctx,color,[4,-7,8,-10,12,-8,9,-6]);
    polygon(ctx,'#bde6d9',[6,-6,9,-7,11,-7,12,-4,7,-3]);
    polygon(ctx,'#617873',[5,-1,13,-3,13,1,8,3]);
    line(ctx,'#fff3ac',1.6,[12,-2,14,-2.6]);
    line(ctx,color,1.5,[5,.3,8,1.2,11,.4]);
  }

  function beacon(ctx,x,y,height) {
    ctx.save();
    ctx.translate(x,y);
    polygon(ctx,'#4c5049',[-4,0, -2,-height+4, 1,-height, 5,-1, 0,2]);
    polygon(ctx,'#cfb880',[-4,0, -2,-height+4, 0,-height, 0,2]);
    line(ctx,'#f7e6b1',1,[-3,-2, -1,-height+4]);
    polygon(ctx,'#9b7747',[-4,-height+3, 0,-height+5, 4,-height+3, 3,-height-1, -2,-height-1]);
    polygon(ctx,'#ffeeb6',[-2,-height+1, -1,-height-5, 1,-height-6, 2,-height+1, 0,-height+2]);
    ctx.restore();
  }

  function crownRelay(ctx,color) {
    foundation(ctx,color);
    // Three gold points and a suspended brass gallery give Crown its skyline.
    beacon(ctx,-11,-1,22);
    beacon(ctx,12,0,26);
    line(ctx,'#715e44',2.4,[-11,-17, -2,-12, 12,-20]);
    line(ctx,'#edd298',1.2,[-11,-19, -2,-14, 12,-22]);
    workshop(ctx,0,6,12,12,7,color);
    beacon(ctx,0,1,34);
    polygon(ctx,'#f1d28f',[-7,-18, -2,-20, 6,-17, 0,-14]);
    polygon(ctx,'#876f50',[-7,-18, 0,-14, 6,-17, 6,-14, 0,-11, -7,-15]);
    ctx.fillStyle = '#fff1bd'; ctx.fillRect(-2,-7,3,3);
  }

  function stack(ctx,x,y,width,height,glowing) {
    ctx.save(); ctx.translate(x,y);
    const r=width/2;
    polygon(ctx,'#55483f',[-r,0, -r+1,-height, r-1,-height, r,0, 0,2]);
    polygon(ctx,'#ab7660',[-r,0, -r+1,-height, 0,-height, 0,2]);
    for (const f of [.28,.72]) {
      polygon(ctx,'#373f3b',[-r,-height*f, 0,-height*f+1.6, r,-height*f, r,-height*f-2, 0,-height*f-1, -r,-height*f-2]);
    }
    ellipse(ctx,'#c69b72',0,-height,r,2);
    ellipse(ctx,glowing ? '#ff864b' : '#454a44',0,-height,r*.68,1);
    ctx.restore();
  }

  function emberRelay(ctx,color) {
    foundation(ctx,color);
    stack(ctx,-11,-4,8,20,false);
    stack(ctx,6,-6,10,27,true);
    workshop(ctx,-3,4,17,12,10,'#d47b52');
    polygon(ctx,'#954b36',[-17,-12, -8,-23, 5,-26, 11,-18, -2,-10]);
    polygon(ctx,'#cb7950',[-17,-12, -8,-23, -3,-15, -2,-10]);
    line(ctx,'#fbb56e',1,[-8,-23, 5,-26, 11,-18]);
    polygon(ctx,'#552e28',[-14,-3, -14,-10, -10,-12, -6,-8, -6,1]);
    polygon(ctx,'#f78c49',[-13,-3, -13,-8, -10,-10, -7,-7, -7,0]);
    polygon(ctx,'#ffe9a0',[-12,-3, -11,-6, -9,-5, -8,-1]);
    for (const x of [-12,-9]) line(ctx,'#81503c',.8,[x,-9, x,-1]);
    workshop(ctx,10,4,7,5,4,color);
  }

  function tideRelay(ctx,color) {
    foundation(ctx,color);
    workshop(ctx,3,4,14,12,6,'#6bafa4');
    polygon(ctx,'#4d6e6a',[-10,1, -7,-19, -1,-18, 3,3, -3,4]);
    polygon(ctx,'#b7ccb3',[-10,1, -7,-19, -5,-19, -6,2]);
    ctx.save(); ctx.translate(-3,-21); ctx.rotate(-.47);
    ctx.beginPath();ctx.moveTo(-17,0);ctx.bezierCurveTo(-15,10, 10,16, 17,0);
    ctx.fillStyle='#759892';ctx.fill();
    ellipse(ctx,'#d6e1c8',0,0,18,6);
    ellipse(ctx,'#88bbb1',0,-.1,15.8,4.6);
    ellipse(ctx,'#628e89',1,1,11,2.5);
    line(ctx,'#e8efce',1.35,[-14,0, 1,-12, 12,0]);
    ellipse(ctx,'#d2e4c0',1,-12,2,1.5);
    ctx.restore();
    for (const x of [13,17]) line(ctx,'#9cc6b5',1.4,[x,0, x,-11]);
    line(ctx,color,2,[12,-10,18,-13]);
  }

  function galeRelay(ctx,color) {
    foundation(ctx,color);
    workshop(ctx,6,4,10,9,6,'#a8bbca');
    polygon(ctx,'#788f9b',[-7,2,-4,-25,-1,-28,1,2,-2,4]);
    line(ctx,'#daebdb',1.5,[-5,1,-3,-27]);
    ctx.save();ctx.translate(-3,-26);
    for (let i=0;i<3;i++) {
      ctx.rotate(TAU/3);
      polygon(ctx,'#607883',[-2,0,-4,-7,-2,-17,1,-21,2,-6,2,-1]);
      polygon(ctx,'#e1e9d9',[-2,0,-4,-7,-2,-17,1,-21,-.3,-7]);
      line(ctx,'#8ac6c3',1,[-3,-13,.7,-16]);
    }
    ellipse(ctx,'#4f6e74',0,0,4,3);
    ellipse(ctx,'#f2d29d',-.8,-.8,2.4,1.8);
    ctx.restore();
    line(ctx,'#e1d4ad',1.2,[14,0,14,-17]);
    polygon(ctx,'#d5a67b',[14,-16,23,-14,26,-11,17,-12]);
  }

  function quarryRelay(ctx,color) {
    foundation(ctx,color);
    polygon(ctx,'#4b4940',[-19,1,-4,-6,13,0,-1,7]);
    polygon(ctx,'#a98160',[-16,1,-4,-4,10,0,-1,5]);
    polygon(ctx,'#625c54',[-11,1,-3,-2,5,1,-1,4]);
    // Mineral veins cut through terraced ochre rock at the gantry's feet.
    for(const [x,y,h] of [[-14,2,8],[-9,3,12],[-4,4,6]]) {
      polygon(ctx,'#886785',[x-3,y,x-3,y-h+2,x,y-h-2,x+3,y-h+1,x+2,y-1]);
      polygon(ctx,'#d1a6b8',[x-3,y-h+2,x,y-h-2,x,y-1,x-3,y]);
    }
    workshop(ctx,10,1,9,7,7,color);
    line(ctx,'#685b45',4,[10,-5,10,-27,-11,-21]);
    line(ctx,'#e3b66c',2.2,[8,-5,8,-29,-12,-23,8,-18]);
    line(ctx,'#faf0bb',1,[7,-27,2,-22,-3,-24,-8,-21]);
    line(ctx,'#c1b99d',1,[-10,-22,-10,-12]);
    polygon(ctx,'#72634d',[-14,-12,-6,-12,-8,-7,-12,-7]);
    line(ctx,'#e7b875',1.2,[-14,-12,-6,-12]);
  }

  const relayKinds = { crown:crownRelay, ember:emberRelay, tide:tideRelay, gale:galeRelay, quarry:quarryRelay };
  const relayTips = { crown:[0,-38],ember:[6,-33],tide:[-7,-33],gale:[-3,-26],quarry:[8,-29] };
  function relayKind(node) {
    if (hasKey(relayKinds,node.id)) return node.id;
    if (node.id === 'r2') return 'tide';
    if (node.id === 'r3') return 'ember';
    return 'crown';
  }

  function wallRun(ctx,x1,y1,x2,y2,height,color) {
    const dx=x2-x1,dy=y2-y1;
    const left=dx>0 ? '#637675' : '#465e60';
    polygon(ctx,left,[x1,y1, x2,y2, x2,y2-height, x1,y1-height]);
    polygon(ctx,'#adc0a6',[x1,y1-height, x1+2,y1-height-2.3, x2+2,y2-height-2.3, x2,y2-height]);
    line(ctx,'#d4d3b5',.7,[x1,y1-height, x2,y2-height]);
    for (let i=0;i<4;i++) {
      const x=x1+dx*i/4,y=y1+dy*i/4;
      line(ctx,'#384b4b',1,[x,y,x,y-height+1]);
      line(ctx,i%2 ? '#bbc0a0' : color,1.4,[x+dx*.05,y+dy*.05-height+2, x+dx*.15,y+dy*.15-height+2]);
    }
  }

  function bastion(ctx,x,y,height,color) {
    workshop(ctx,x,y,5,5,height,color);
    ctx.fillStyle='#d5d9b4';ctx.fillRect(x-.7,y-height-4,1.5,2);
  }

  function fortifications(ctx,color,wall,front) {
    const h=3+Math.min(wall,5)*.68;
    if (front) {
      wallRun(ctx,-22,1, -3,11,h,color);
      wallRun(ctx,4,10, 24,0,h,color);
      bastion(ctx,-2,12,h+2,color);
      bastion(ctx,6,10,h+2,color);
      bastion(ctx,24,1,h+2,color);
    } else {
      wallRun(ctx,-23,1, -3,-9,h,color);
      wallRun(ctx,-3,-9, 23,0,h,color);
      bastion(ctx,-22,1,h+2,color);
      bastion(ctx,-3,-8,h+2,color);
    }
  }

  const turretOffset={x:29,y:3};
  const standardPort={x:22,y:0},rangePort={x:38,y:0};
  const rapidPorts=[{x:18,y:-5.5},{x:18,y:5.5}];

  function scanner(ctx) {
    line(ctx,'#34464a',3.5,[-8,2,-9,-15]);
    line(ctx,'#d4d6ad',1.2,[-10,1,-10,-15]);
    ctx.save();ctx.translate(-10,-16);ctx.rotate(-.47);
    ctx.beginPath();ctx.moveTo(-7.5,0);ctx.quadraticCurveTo(-2,10,7.5,0);
    ctx.fillStyle='#58787b';ctx.fill();
    ellipse(ctx,'#b5d3ca',0,0,8.5,3.2);
    ellipse(ctx,'#70969c',0,0,6.4,1.9);
    line(ctx,'#e0e4c4',1,[-5,0,0,-5.5,4,0]);
    ellipse(ctx,'#eff8bd',0,-5.4,1.25,1);
    ctx.restore();
  }

  function rangeBarrel(ctx,color) {
    // A single slender emitter, with an exposed bright spine past the thicker breech.
    polygon(ctx,'#2b4049',[1,-4,12,-4.5,16,-2.6,33,-2.3,38,-1.3,38,1.6,33,2.6,16,2.7,12,4.2,1,4]);
    polygon(ctx,'#99b7b4',[1,-3.5,12,-3.8,16,-1.8,34,-1.6,37,-.6,15,-.2,11,-1,1,-.6]);
    polygon(ctx,'#4e7278',[1,1.2,13,1,17,.8,34,.4,35,1.9,14,2.4,10,3.1,1,3.4]);
    polygon(ctx,'#bac4a3',[10,-4.9,14,-4,15,-2,12,-2.3,10,-3]);
    polygon(ctx,'#ced5b1',[27,-3.4,32,-3.1,33,-1.9,27,-2.1]);
    line(ctx,color,1.4,[2,-2.5,8,-2.9]);
    line(ctx,'#d2f6de',1.6,[rangePort.x-1,-1.6,rangePort.x-1,1.7]);
  }

  function rapidBarrels(ctx,color) {
    // Individual breeches and an open slot separate the two short emitters at phone scale.
    for(const port of rapidPorts) {
      ctx.save();ctx.translate(0,port.y);
      polygon(ctx,'#2c3a42',[-12,-2,-9,-4.2,-2,-4.7,3,-3.4,14,-3.2,18,-2,18,2,14,3.2,2,3.3,-2,4.4,-9,4.2,-12,2]);
      polygon(ctx,'#9a9e8f',[-12,-2,-9,-4,-2,-4.3,3,-2.4,0,-.8,-9,-.5]);
      polygon(ctx,'#6b706d',[-8,.9,-1,.4,3,-.6,3,2.7,-2,3.6,-8,3.2]);
      polygon(ctx,'#b6bba7',[2,-2.3,14,-2.3,17,-1.2,17,0,2,.4]);
      polygon(ctx,'#677c80',[2,.7,17,.1,17,1.5,13,2.4,2,2.5]);
      line(ctx,'#d7b781',1.4,[10,-2.4,10,2.4]);
      line(ctx,color,2,[-8,-2.3,-3,-2.6]);
      line(ctx,'#c0f1d7',1.7,[port.x-1,-2,port.x-1,1.9]);
      ctx.restore();
    }
  }

  function standardBarrel(ctx) {
    polygon(ctx,'#293a41',[1,-3,17,-3.8,22,-2,22,2,17,3.7,1,3]);
    polygon(ctx,'#c5d1b9',[2,-2.5,17,-3,17,-1,2,0]);
    polygon(ctx,'#687d77',[2,.2,17,-.8,17,2,2,2.3]);
    polygon(ctx,'#6c8184',[15,-4,20,-4,22,-2,22,2,16,3.6,14,2]);
    line(ctx,'#c7fbde',1.8,[standardPort.x-1,-2.3,standardPort.x-1,2.1]);
  }

  function emplacement(ctx,color,angle,upgrade) {
    // A separate octagonal plinth and swiveling barrel keep the upgrade legible in silhouette.
    ellipse(ctx,'rgba(13,30,29,.42)',2,5,15,5);
    polygon(ctx,'#354853',[-13,1,-8,-5,4,-7,13,-2,13,4,5,8,-6,8,-13,5]);
    polygon(ctx,'#98a99a',[-13,1,-8,-5,4,-7,13,-2,7,2,-6,4]);
    line(ctx,color,1.9,[-10,5,-5,7,2,7]);
    line(ctx,'#d4d7b6',1.1,[6,5,11,2]);
    ellipse(ctx,'#b2eed0',-8,2,1.4,1);
    ellipse(ctx,'#b2eed0',7,1,1.4,1);
    if(upgrade==='range') scanner(ctx);
    ellipse(ctx,'#3a4e55',0,1,8.5,5);
    ctx.save();ctx.rotate(angle);
    polygon(ctx,'#26383d',[-8,-6,1,-7,5,-4,5,4,1,6,-7,6,-10,2,-10,-2]);
    polygon(ctx,'#8d9a8a',[-8,-5,1,-6,6,-3,2,1,-7,1,-10,-1]);
    line(ctx,color,2.1,[-7,-4,-2,-4]);
    line(ctx,'#e7d7a4',1,[-7,-1,0,-1]);
    if(upgrade==='rapid') rapidBarrels(ctx,color);
    else if(upgrade==='range') rangeBarrel(ctx,color);
    else standardBarrel(ctx);
    ellipse(ctx,'#d7c591',-3,-2,1.8,1.5);
    ctx.restore();
  }

  function economyYard(ctx,color,level) {
    foundation(ctx,color);
    // Gold roof and gantry over stacks of freshly minted supply crates.
    workshop(ctx,6,0,11,10,10,'#eabf68');
    line(ctx,'#665c40',4,[-15,2, -15,-28, 7,-22]);
    line(ctx,'#e6be6b',2,[-16,1, -16,-29, 7,-23, -15,-19]);
    line(ctx,'#f0d193',1,[-15,-27, -11,-21, -7,-25, -4,-23]);
    line(ctx,'#555e51',1,[5,-23,5,-13, 2,-12]);
    const crates=[[-4,5],[4,8],[12,5]];
    if (level>0) crates.push([4,5]);
    for (const [x,y] of crates) {
      polygon(ctx,'#a86e3e',[x-4,y-2,x,y,x+5,y-2,x+5,y-7,x,y-5,x-4,y-7]);
      polygon(ctx,'#e8bb70',[x-4,y-7,x+1,y-9,x+5,y-7,x,y-5]);
      line(ctx,'#efcd8b',.8,[x-2,y-6, x-2,y-2]);
    }
  }

  function trainingYard(ctx,color,level) {
    foundation(ctx,color);
    workshop(ctx,-4,-2,16,14,8,'#98b994');
    // A field tent with a ridgeline and a cutaway entrance.
    polygon(ctx,'#99ad88',[-19,-13, -9,-25, 10,-20, -1,-8]);
    polygon(ctx,'#68876d',[-9,-25, 0,-17, 8,-10, 10,-20]);
    line(ctx,'#cdd4a5',1,[-19,-13, -9,-25, 10,-20]);
    polygon(ctx,'#2c5049',[-17,-4, -12,-12, -9,-2]);
    flag(ctx,13,-1,color);
    const crew=[[-7,5],[1,9],[6,4],[13,7]];
    if(level>1) crew.push([18,4]);
    for (const [x,y] of crew) {
      line(ctx,'#3f4541',2,[x-1,y+1, x,y-4, x+2,y]);
      polygon(ctx,'#638c81',[x-2,y-6, x+2,y-6, x+3,y-2, x-2,y-3]);
      ellipse(ctx,'#c8b48c',x+.25,y-7.2,1.6,2);
      ellipse(ctx,'#c0d4a7',x+.2,y-8,2.2,1.4);
    }
  }

  function missileLab(ctx,color) {
    foundation(ctx,color);
    workshop(ctx,5,2,11,10,8,'#afa3c2');
    // Faceted survey rocket in a violet gantry.
    line(ctx,'#515269',3,[-10,2, -10,-26, 1,-30]);
    line(ctx,'#b8b2d1',1.3,[-12,2, -12,-28, 1,-32, -10,-22, -8,-12, -12,-6]);
    polygon(ctx,'#786283',[-4,-4, -3,-24, 2,-38, 7,-26, 6,-4, 3,0]);
    polygon(ctx,'#e9dce6',[-3,-24, 2,-38, 2,-9, -4,-4]);
    polygon(ctx,'#b9adcf',[2,-38, 7,-26, 6,-4, 2,-9]);
    polygon(ctx,'#6f668b',[-3,-11, -9,-4, -9,0, -3,-3]);
    polygon(ctx,'#a78db9',[5,-12, 10,-7, 12,-1, 5,-4]);
    line(ctx,'#dbb4e6',2,[-3,-18, 2,-15, 6,-18]);
    ellipse(ctx,'#835baf',1,-22,2.1,3);
    ellipse(ctx,'#e5d5ff',.5,-22.9,1.1,1.6);
    line(ctx,color,2,[9,1, 15,-2]);
  }

  const thumbColors={
    base:['#293d3b','#718d78'],crown:['#302f29','#af9159'],ember:['#402f2b','#bc724b'],
    tide:['#1e353d','#6aada9'],economy:['#36392c','#aa955c'],training:['#273a32','#87a788'],
    missiles:['#312f42','#927eaa'],wall:['#2b363a','#849d9c'],turret:['#233839','#6bafaa'],
    gale:['#2a363f','#88abbc'],quarry:['#39302e','#b18b79'],mining:['#293334','#c59251'],
  };
  const thumbCache=new WeakMap();
  function drawThumbnail(canvas,{kind='base',ownerColor=BRASS,level=0,wall=0,turret=false,turretUpgrade=null}={}) {
    if (!canvas || typeof canvas.getContext !== 'function') return;
    if (!hasKey(thumbColors,kind)) kind='base';
    const dpr=canvas.clientWidth && canvas.clientHeight ? Math.min(window.devicePixelRatio||1,2) : 1;
    const prev=thumbCache.get(canvas);
    const w=canvas.clientWidth || prev?.w || canvas.width || 80;
    const h=canvas.clientHeight || prev?.h || canvas.height || 62;
    const key=[kind,ownerColor,level,wall,turret,turretUpgrade,w,h,dpr].join('|');
    if (prev?.key === key && canvas.width===prev.bitmapWidth && canvas.height===prev.bitmapHeight) return;
    const ctx=canvas.getContext('2d');
    if (!ctx) return;
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    // Unstyled canvases use their bitmap as their layout size. Preserve that size.
    if (canvas.clientWidth && Math.abs(canvas.clientWidth-w)>1) canvas.width=w;
    if (canvas.clientHeight && Math.abs(canvas.clientHeight-h)>1) canvas.height=h;
    const [dark,accent]=thumbColors[kind];
    ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    ctx.fillStyle=dark;ctx.fillRect(0,0,w,h);
    const glow=ctx.createRadialGradient(w*.34,h*.28,0,w*.34,h*.28,Math.max(w*.75,h));
    glow.addColorStop(0,accent);glow.addColorStop(1,dark);
    ctx.globalAlpha=.48;ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);ctx.globalAlpha=1;
    const s=Math.min(w/70,h/63);
    ctx.translate(w/2,h/2+11*s);ctx.scale(s,s);
    for (let i=-42;i<=48;i+=8) {
      line(ctx,'rgba(223,232,200,.07)',.65,[-52,i, 52,i-42]);
      line(ctx,'rgba(223,232,200,.05)',.65,[-52,i-42, 52,i]);
    }
    ellipse(ctx,'rgba(6,16,19,.38)',2,6,29,9);
    const color=ownerColor || BRASS;
    if (hasKey(relayKinds,kind)) {
      if(turret) {
        const hasLongBarrel=turretUpgrade==='range';
        ctx.translate(hasLongBarrel ? -8 : -5,0);
        const fit=hasLongBarrel ? .76 : .84;
        ctx.scale(fit,fit);
      }
      if(wall>0)fortifications(ctx,color,wall,false);
      relayKinds[kind](ctx,color);
      if(wall>0)fortifications(ctx,color,wall,true);
      if(turret) {
        ctx.translate(turretOffset.x,turretOffset.y);
        emplacement(ctx,color,-.76,turretUpgrade);
      }
    } else if (kind==='base') headquarters(ctx,color);
    else if (kind==='economy') economyYard(ctx,color,level);
    else if (kind==='mining') {
      ctx.translate(-5,-2);driftMine(ctx,color);ctx.translate(13,12);ctx.scale(1.05,1.05);
      oreHauler(ctx,color,1,0);
    }
    else if (kind==='training') trainingYard(ctx,color,level);
    else if (kind==='missiles') missileLab(ctx,color);
    else if (kind==='turret') {
      foundation(ctx,color);
      const fit=turretUpgrade==='range' ? 1.28 : 1.55;
      ctx.translate(turretUpgrade==='range' ? -7 : -3,-6);
      ctx.scale(fit,fit);
      emplacement(ctx,color,-.60,turretUpgrade);
    }
    else {
      foundation(ctx,color);
      ctx.scale(1.12,1.12);
      fortifications(ctx,color,5,false);
      workshop(ctx,-1,1,8,7,13,color);
      flag(ctx,-1,-14,color);
      fortifications(ctx,color,5,true);
    }
    thumbCache.set(canvas,{key,w,h,bitmapWidth:canvas.width,bitmapHeight:canvas.height});
  }

  function ownerShape(ctx, slot, x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    if (slot === 0) ctx.arc(x,y,r,0,TAU);
    else {
      const sides = [0,4,3,4,6,5,6,8][slot % 8] || 4;
      const angle = (slot === 3 || slot === 6) ? Math.PI / 4 : -Math.PI / 2;
      for (let i = 0; i < sides; i++) {
        const a = angle + i * TAU / sides, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
        if (i) ctx.lineTo(px,py); else ctx.moveTo(px,py);
      }
    }
    ctx.closePath();
    ctx.fill();
  }

  function intersects(a, b) {
    return a.x < b.x + b.w + 1 && a.x + a.w + 1 > b.x && a.y < b.y + b.h + 1 && a.y + a.h + 1 > b.y;
  }

  function positionMarker(ctx,radius,isTarget,color) {
    ctx.save();
    if (isTarget) {
      // A diamond sight with cut corners. The arrow points directly at the site.
      const x=radius+3,y=radius*.63;
      const points=[[-x*.53,-y*.49,-x,0,-x*.53,y*.49],
        [x*.53,-y*.49,x,0,x*.53,y*.49],[-x*.30,-y*.70,0,-y,x*.30,-y*.70],
        [-x*.30,y*.70,0,y,x*.30,y*.70]];
      for (const edge of points) {
        line(ctx,'#3e3027',4.8,edge);line(ctx,'#ffe0a0',2.4,edge);
      }
    } else {
      ctx.beginPath();ctx.ellipse(0,0,radius,radius*.53,0,0,TAU);
      ctx.strokeStyle='#213a37';ctx.lineWidth=4;ctx.stroke();
      ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke();
      for (const side of [-1,1]) {
        line(ctx,'#ecf6d8',2,[side*(radius-2),0, side*(radius+4),0]);
      }
    }
    ctx.restore();
  }

  function surgeSignal(ctx, marker, phase, scale, now, reduced) {
    ctx.save();
    ctx.translate(marker.x, marker.y);
    ctx.scale(scale,scale);
    function ring(radius, y, color, thickness) {
      ctx.beginPath();
      ctx.ellipse(0,y,radius,radius*.56,0,0,TAU);
      ctx.strokeStyle=color;
      ctx.lineWidth=thickness;
      ctx.stroke();
    }
    if (phase==='warning') {
      // Broken perimeter and four inward-facing arrows mark the relay being primed.
      const travel=reduced ? 2 : 2.4*(1+Math.cos(now*TAU/1900));
      ctx.setLineDash([8,5]);
      ctx.lineDashOffset=reduced ? 0 : -now/110;
      ring(43,1,'rgba(44,30,23,.87)',5);
      ring(43,1,'#ffc467',2.4);
      ctx.setLineDash([]);
      for (let i=0;i<4;i++) {
        const a=Math.PI/4+i*Math.PI/2, dx=Math.cos(a),dy=Math.sin(a)*.56;
        const x=dx*(48+travel),y=1+dy*(48+travel),normal=Math.hypot(dx,dy);
        ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(dy/normal,dx/normal));
        polygon(ctx,'#543e2a',[5,-6,-4,0,5,6,9,5,2,0,9,-5]);
        line(ctx,'#ffce78',2,[6,-4,-.7,0,6,4]);
        ctx.restore();
      }
    } else {
      // Two outward waves and a column of light distinguish a live surge at table distance.
      const column=ctx.createLinearGradient(0,-83,0,7);
      column.addColorStop(0,'rgba(255,220,137,0)');
      column.addColorStop(.44,'rgba(255,219,119,.22)');
      column.addColorStop(1,'rgba(255,170,47,.50)');
      polygon(ctx,column,[-24,-83,24,-83,12,5,-12,5]);
      polygon(ctx,column,[-6,-82,6,-82,4,3,-4,3]);
      ring(41,1,'rgba(72,42,22,.85)',5.5);
      ring(41,1,'#ffe59d',2.8);
      const progress=reduced ? .25 : (now%2500)/2500;
      for(const wave of [progress,(progress+.5)%1]) {
        ctx.globalAlpha=1-wave*.8;
        ring(46+wave*24,1,'#ffb745',2.1);
      }
      ctx.globalAlpha=1;
      for(const side of [-1,1]) {
        const y=reduced ? -50 : -48-3*Math.sin(now*TAU/2500);
        line(ctx,'#ffdd7e',1.9,[side*10,y+5,side*15,y,side*10,y-5]);
      }
    }
    ctx.restore();
  }

  function mount(canvas, handlers = {}) {
    const ctx = canvas.getContext('2d', { alpha: false });
    let view = null, selection = {}, cachedTerrain = null, cachedKey = '';
    let frame = 0, effectTimer = 0, lastPaint = -Infinity, disposed = false;
    let surge = null, surgeEnds = 0;
    let relaySignalAt = 0;
    let width = 0, height = 0, pixelRatio = 1, spriteScale = 1, transform = null;
    let hits = [], previousFleets = new Map(), previousMissiles = new Map(), targetsAt = 0, tweenMs = 150;
    const headings=new Map(), seenShots=new Set(), pulses=new Map(), nextRapidPort=new Map();
    const structures=new Map(),mineSprites=new Map(),deliveries=new Map();
    let seaTile=null;
    let needsFrame = true, inViewport = true, turning = false;
    const motionPreference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let reduced = !!motionPreference?.matches;
    function changeMotion(event) {
      reduced=event.matches;
      schedule();
    }
    motionPreference?.addEventListener?.('change',changeMotion);
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
    const visible = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
      inViewport = entries[0].isIntersecting;
      if (inViewport) schedule();
    }) : null;
    if (resize) resize.observe(canvas);
    if (visible) visible.observe(canvas);
    window.addEventListener('resize', schedule);
    document.addEventListener('visibilitychange', schedule);

    function schedule() {
      needsFrame = true;
      if (!frame && !disposed && inViewport && !document.hidden) frame = requestAnimationFrame(paint);
    }

    // Clear timed effects even on a static reduced-motion board or a paused network feed.
    function scheduleEffectExpiry() {
      clearTimeout(effectTimer);
      effectTimer=0;
      const now=performance.now(),elapsed=now-targetsAt;
      let next=surge && surgeEnds>now ? surgeEnds-now : Infinity;
      for (const impact of view?.impacts || []) {
        const remaining=Number(impact.ttl)*1000-elapsed;
        if (remaining>0) next=Math.min(next,remaining);
      }
      for(const cue of pulses.values()) {
        const remaining=cue.ends-now;
        if(remaining>0) next=Math.min(next,remaining);
      }
      for(const until of deliveries.values()) if(until>now) next=Math.min(next,until-now);
      if (Number.isFinite(next)) effectTimer=setTimeout(()=>{
        schedule();
        scheduleEffectExpiry();
      },Math.ceil(next)+1);
    }

    function hitAt(clientX,clientY) {
      const rect=canvas.getBoundingClientRect();
      const x=(clientX-rect.left)*canvas.clientWidth/rect.width;
      const y=(clientY-rect.top)*canvas.clientHeight/rect.height;
      // A visible nameplate is its own target. On small screens it can extend
      // over a neighbouring building's touch radius or overlap an earlier label.
      for (let i=hits.length-1;i>=0;i--) {
        const box=hits[i].label;
        if (x>=box.x && x<=box.x+box.w && y>=box.y && y<=box.y+box.h) return {chosen:hits[i],x,y};
      }
      let chosen, best = Infinity;
      for (const hit of hits) {
        const d = Math.hypot(x - hit.x, y - hit.y);
        if (d <= Math.max(22, 30*spriteScale) && d < best) { best = d; chosen = hit; }
      }
      return {chosen,x,y};
    }

    let lastTap=null, tapTimer=0, touch=null, mouseDown=null, touchEnded=-Infinity;
    const doubleTapMs=380, dragPixels=10;
    function finishTap() {
      clearTimeout(tapTimer);
      tapTimer=0;
      if (!lastTap?.pending) return;
      lastTap.pending=false;
      handlers.onSelect(lastTap.id,'destination');
    }
    function resetTaps() {
      clearTimeout(tapTimer);
      tapTimer=0;
      lastTap=null;
    }
    function tapAt(clientX,clientY,nativeDouble=false) {
      if (disposed || !handlers.onSelect || !hits.length || selection.projector || selection.preview) return;
      const {chosen,x,y}=hitAt(clientX,clientY);
      if (!chosen) {
        finishTap();
        lastTap=null;
        if (handlers.onGround && transform) handlers.onGround({
          x:transform.portrait ? (y-transform.y)/transform.h : (x-transform.x)/transform.w,
          y:transform.portrait ? 1-(x-transform.x)/transform.w : (y-transform.y)/transform.h,
        });
        return;
      }
      const id=chosen.node.id, now=performance.now();
      const owned=!!selection.me && chosen.node.owner===selection.me;
      const same=lastTap?.id===id && Math.hypot(clientX-lastTap.x,clientY-lastTap.y)<=24;
      if (same && (now-lastTap.at<=doubleTapMs || nativeDouble)) {
        clearTimeout(tapTimer);
        tapTimer=0;
        lastTap.pending=false;
        if (owned && !lastTap.double) {
          lastTap.double=true;
          handlers.onSelect(id,'source',{previousTo:lastTap.previousTo});
        }
        return;
      }
      finishTap();
      lastTap={id,at:now,x:clientX,y:clientY,previousTo:selection.to ?? null,pending:owned,double:false};
      if (nativeDouble && owned) {
        lastTap.pending=false;
        lastTap.double=true;
        handlers.onSelect(id,'source',{previousTo:lastTap.previousTo});
      } else if (owned) {
        // Only an owned site has a second action. Other destinations respond immediately.
        tapTimer=setTimeout(finishTap,doubleTapMs);
      } else handlers.onSelect(id,'destination');
    }
    function startTouch(event) {
      if (event.touches.length!==1) {touch=null;return;}
      const finger=event.touches[0];
      touch={id:finger.identifier,x:finger.clientX,y:finger.clientY};
    }
    function moveTouch(event) {
      const finger=event.touches[0];
      if (touch && (event.touches.length!==1 || finger.identifier!==touch.id ||
        Math.hypot(finger.clientX-touch.x,finger.clientY-touch.y)>dragPixels)) touch=null;
    }
    function endTouch(event) {
      touchEnded=performance.now();
      const finger=event.changedTouches[0];
      if (touch && !event.touches.length && finger?.identifier===touch.id &&
        Math.hypot(finger.clientX-touch.x,finger.clientY-touch.y)<=dragPixels) {
        tapAt(finger.clientX,finger.clientY);
      }
      touch=null;
    }
    function cancelTouch() {
      touchEnded=performance.now();
      touch=null;
    }
    function startMouse(event) {
      mouseDown={x:event.clientX,y:event.clientY,dragged:false};
    }
    function moveMouse(event) {
      if (mouseDown && event.buttons && Math.hypot(event.clientX-mouseDown.x,event.clientY-mouseDown.y)>dragPixels) mouseDown.dragged=true;
    }
    function clickMap(event) {
      const dragged=mouseDown?.dragged;
      mouseDown=null;
      if (dragged || event.button!==0 || performance.now()-touchEnded<700) return;
      tapAt(event.clientX,event.clientY,event.detail===2);
    }
    function doubleClickMap(event) {
      if(event.button!==0 || performance.now()-touchEnded<700) return;
      tapAt(event.clientX,event.clientY,true);
    }
    // Passive touch events leave browser scrolling and pinch zoom available.
    canvas.addEventListener('touchstart',startTouch,{passive:true});
    canvas.addEventListener('touchmove',moveTouch,{passive:true});
    canvas.addEventListener('touchend',endTouch,{passive:true});
    canvas.addEventListener('touchcancel',cancelTouch,{passive:true});
    canvas.addEventListener('mousedown',startMouse);
    canvas.addEventListener('mousemove',moveMouse);
    canvas.addEventListener('click',clickMap);
    canvas.addEventListener('dblclick',doubleClickMap);

    function paint() {
      frame = 0;
      if (disposed || !inViewport || document.hidden || !view) return;
      const now=performance.now();
      const moving = (view.fleets || []).length || (view.pings || []).length ||
        (view.missiles || []).length || pulses.size || (view.impacts || []).some(impact => impact.ttl > (now-targetsAt)/1000);
      const showSurge=surge && now<surgeEnds;
      const hauling=view.phase==='playing' && view.miningConvoys?.length && now-targetsAt<850;
      const replaySignal = selection.ownershipReplay && selection.focusNode && now-relaySignalAt<1050;
      const animated = !reduced && (replaySignal || (view.phase !== 'ended' && (moving || turning || hauling || selection.preview || selection.to || showSurge)));
      const minDelay = moving ? 45 : 90;
      if (needsFrame || now - lastPaint >= minDelay) {
        width = canvas.clientWidth;
        height = canvas.clientHeight;
        if (!width || !height) return;
        pixelRatio = Math.min(window.devicePixelRatio || 1, width > 1600 ? 1.25 : 2);
        if (canvas.width !== Math.round(width*pixelRatio) || canvas.height !== Math.round(height*pixelRatio)) {
          canvas.width = Math.round(width*pixelRatio);
          canvas.height = Math.round(height*pixelRatio);
        }
        draw(now,showSurge);
        lastPaint = now;
        needsFrame = false;
      }
      if (animated || (!reduced && turning)) frame = requestAnimationFrame(paint);
    }

    function cameraFor(world,nodes) {
      if (selection.ownershipReplay) {
        const relays=nodes.filter(n=>n.kind==='relay');
        const xs=relays.map(n=>n.x),ys=relays.map(n=>n.y);
        const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
        const scale=Math.min(width/(world.width*Math.max(.60,right-left+.22)),height/(world.height*Math.max(.55,bottom-top+.25)));
        const w=world.width*scale,h=world.height*scale;
        return {x:width/2-(left+right)*w/2,y:height/2-(top+bottom)*h/2,w,h,
          sx:scale,sy:scale,portrait:false,bounds:{left:0,right:width,top:0,bottom:height}};
      }
      const hud=selection.battleHud && !selection.projector && !selection.preview;
      if(!hud) {
        const s=Math.min(width/world.width,height/world.height);
        return {x:(width-world.width*s)/2,y:(height-world.height*s)/2,w:world.width*s,h:world.height*s,
          sx:s,sy:s,portrait:false,bounds:{left:0,right:width,top:0,bottom:height}};
      }
      const viewport=canvas.closest('.map-window');
      const vw=viewport?.clientWidth || width,vh=viewport?.clientHeight || height;
      const zx=width/vw,zy=height/vh;
      const portrait=vw<vh*.98,logicalW=portrait?world.height:world.width,logicalH=portrait?world.width:world.height;
      const insets=selection.hudInsets || {};
      const defaults={left:0,right:0,top:vh<500?49:portrait?104:64,bottom:vh<500?54:portrait?72:86};
      // Trays can legally cover more than half an edge. Fit inside the measured opening.
      const edge=(key,dimension)=>clamp(Number.isFinite(insets[key])?insets[key]:defaults[key],0,dimension);
      const left=edge('left',vw),right=Math.max(left+1,vw-edge('right',vw));
      const top=edge('top',vh),bottom=Math.max(top+1,vh-edge('bottom',vh));
      const spaceX=right-left,spaceY=bottom-top;
      const padX=Math.min(spaceX*.24,clamp(spaceX*.09,26,58));
      const padTop=Math.min(spaceY*.27,clamp(spaceY*.09,29,66)),padBottom=Math.min(spaceY*.19,clamp(spaceY*.065,22,46));
      const xs=nodes.map(n=>portrait?1-n.y:n.x),ys=nodes.map(n=>portrait?n.x:n.y);
      const minX=xs.length?Math.min(...xs):0,maxX=xs.length?Math.max(...xs):1;
      const minY=ys.length?Math.min(...ys):0,maxY=ys.length?Math.max(...ys):1;
      const fitX=Math.max(1,spaceX-2*padX)/(logicalW*Math.max(.20,maxX-minX));
      const fitY=Math.max(1,spaceY-padTop-padBottom)/(logicalH*Math.max(.20,maxY-minY));
      const fit=Math.min(fitX,fitY);
      const sx=Math.min(fitX,fit*1.15)*zx,sy=Math.min(fitY,fit*1.15)*zy;
      const w=logicalW*sx,h=logicalH*sy;
      return {x:(left+right)*.5*zx-(minX+maxX)*.5*w,
        y:(top+padTop+bottom-padBottom)*.5*zy-(minY+maxY)*.5*h,w,h,sx,sy,portrait,
        bounds:{left:left*zx,right:right*zx,top:top*zy,bottom:bottom*zy}};
    }

    function openSea() {
      if(seaTile) return seaTile;
      const tile=document.createElement('canvas');
      tile.width=tile.height=112;
      const sea=tile.getContext('2d');
      sea.fillStyle='#204950';sea.fillRect(0,0,112,112);
      for(let i=0;i<48;i++) {
        const x=noiseValues[912+i]*112/256,y=noiseValues[719+i]*112/256;
        line(sea,i%4===0?'rgba(138,195,178,.16)':'rgba(16,54,66,.20)',1,[x-3,y+1,x,y,x+5,y]);
      }
      seaTile=ctx.createPattern(tile,'repeat');
      return seaTile;
    }

    function structureSprite(node,color) {
      const key=[node.kind==='base'?'base':relayKind(node),color,node.wall||0].join('|');
      if(structures.has(key)) return structures.get(key);
      // Only the independently turning turret and transient effects need vector work each frame.
      const sprite=document.createElement('canvas');
      sprite.width=160;sprite.height=144;
      const art=sprite.getContext('2d');
      art.setTransform(2,0,0,2,80,102);
      if(node.kind==='base') headquarters(art,color);
      else {
        if(node.wall>0) fortifications(art,color,node.wall,false);
        relayKinds[relayKind(node)](art,color);
        if(node.wall>0) fortifications(art,color,node.wall,true);
      }
      if(structures.size>=96) structures.delete(structures.keys().next().value);
      structures.set(key,sprite);
      return sprite;
    }

    function miningSprite(color,kind,load=0,tip=0) {
      const key=[color,kind,load,tip].join('|');
      if(mineSprites.has(key)) return mineSprites.get(key);
      const sprite=document.createElement('canvas');
      sprite.width=104;sprite.height=88;
      const art=sprite.getContext('2d');
      art.setTransform(2,0,0,2,52,58);
      if(kind==='pit') driftMine(art,color);
      else oreHauler(art,color,load,tip);
      if(mineSprites.size>=88) mineSprites.delete(mineSprites.keys().next().value);
      mineSprites.set(key,sprite);
      return sprite;
    }

    function drawMineSites(world,byId,owners,now) {
      const projected=new Map();
      const screen=p=>screenPoint({x:p.x/world.width,y:p.y/world.height});
      const loading=new Map();
      for(const rig of view.miningConvoys || []) {
        if(rig.progress>=.34 && rig.progress<.55) loading.set(rig.owner,rig);
      }
      for(const [id,site] of cachedTerrain.mines) {
        const hq=byId.get(id);
        if(!hq) continue;
        const color=owners.get(hq.node.owner)?.color || BRASS;
        const pit=screen(site.pit),control=screen(site.control);
        const length=Math.hypot(pit.x-hq.x,pit.y-hq.y);
        const scale=Math.min(spriteScale,Math.max(.45,length/90));
        const start=clamp(27*spriteScale/Math.max(1,length),.15,.43);
        const work={home:hq,control,pit,color,scale,start};
        projected.set(hq.node.owner,work);
        ctx.save();ctx.translate(pit.x,pit.y);ctx.scale(scale,scale);
        ctx.drawImage(miningSprite(color,'pit'),-26,-29,52,44);
        const rig=loading.get(hq.node.owner);
        if(rig && !reduced && view.phase==='playing') {
          cuttingHead(ctx,(rig.progress*rig.durationSeconds+clamp(now-targetsAt,0,800)/1000)*5);
        }
        ctx.restore();
        const bay=roadPoint(work,start),until=deliveries.get(hq.node.owner)||0;
        const receipt=until>now;
        ctx.save();ctx.translate(bay.x,bay.y);ctx.scale(scale,scale);
        polygon(ctx,'#42504c',[-11,2,-1,-3,11,1,12,5,1,10,-11,5]);
        polygon(ctx,receipt?'#fbc272':'#9b9b7a',[-11,2,-1,-3,11,1,1,6]);
        polygon(ctx,'#444d43',[-8,2,-1,-1,7,1,0,4]);
        line(ctx,receipt?'#fff5ad':'#dcb86a',1.5,[-10,4,-4,6]);line(ctx,receipt?'#fff5ad':'#dcb86a',1.5,[5,5,10,3]);
        if(receipt) {
          const rise=reduced?2:(1-(until-now)/700)*5;
          oreCrystal(ctx,1,1-rise,.7);
        }
        ctx.restore();
      }
      return projected;
    }

    function drawHauler(rig,site,now) {
      if(!site || !Number.isFinite(rig.progress) || !(rig.durationSeconds>0)) return;
      // Between snapshots extend the current trip very briefly. Only a server snapshot
      // starts the next trip; a stalled connection can never visually pay a second delivery.
      const elapsed=!reduced && view.phase==='playing' ? clamp(now-targetsAt,0,800)/1000 : 0;
      const p=clamp(rig.progress+elapsed/rig.durationSeconds,0,1);
      const outward=p<.34,loading=!outward && p<.55,returning=!outward && !loading && p<.93;
      const unload=clamp((p-.93)/.07,0,1);
      const fraction=outward?p/.34:loading?1:returning?1-(p-.55)/.38:0;
      const {home,pit,control,color,scale,start}=site;
      const t=lerp(start,.965,fraction),q=1-t;
      const point=roadPoint(site,t);
      const tx=q*(control.x-home.x)+t*(pit.x-control.x);
      const ty=q*(control.y-home.y)+t*(pit.y-control.y);
      const l=Math.hypot(tx,ty)||1,dx=tx/l,dy=ty/l;
      const lane=[0,-1,1][rig.index] || 0;
      const x=point.x-dy*lane*7*scale,y=point.y+dx*lane*7*scale+3*scale;
      const facing=(outward || loading ? 1 : -1)*(dx<0?-1:1);
      ctx.save();ctx.translate(x,y);ctx.scale(scale*facing,scale);
      ctx.rotate(clamp(Math.atan2(dy*(dx<0?-1:1),Math.abs(dx)),-.27,.27)*facing);
      const fill=outward?0:loading?(p-.34)/.21:returning?1:1-unload;
      const load=fill>.60?1:fill>.15?.5:0;
      const tip=unload>.12 && unload<.86 ? 1 : 0;
      ctx.drawImage(miningSprite(color,'truck',load,tip),-26,-29,52,44);
      if(loading || (unload>0 && unload<.88)) {
        const cycle=loading?(p-.34)*rig.durationSeconds*1.8:unload*3;
        for(let i=0;i<2;i++) {
          const fall=reduced ? .25+i*.45 : (cycle+i*.5)%1;
          const px=loading?-3:-10-fall*5,py=loading?-17+fall*11:-5+fall*7;
          polygon(ctx,i?'#ffc975':'#ffedab',[px-1.3,py,px,py-2.5,px+1.8,py-.8,px+.4,py+1.1]);
        }
      }
      ctx.restore();
    }

    function draw(now,showSurge) {
      const nodes = view.nodes || [], players = view.players || [];
      const world=view.mapSize?.width>0 && view.mapSize?.height>0 ? view.mapSize : originalMap;
      transform=cameraFor(world,nodes);
      const hasMining=!!view.miningConvoys?.length || !!view.mineSites;
      const key = world.width+'x'+world.height+'|'+transform.portrait+'|'+hasMining+'|'+nodes.map(n => n.id + '/' + n.x + '/' + n.y + '/' + n.kind).join('|');
      if (!cachedTerrain || key !== cachedKey) {
        cachedKey = key;
        cachedTerrain = makeTerrain(nodes,world,transform.portrait,hasMining);
      }
      ctx.setTransform(pixelRatio,0,0,pixelRatio,0,0);
      ctx.fillStyle=openSea();
      ctx.fillRect(0,0,width,height);
      const {x:ox,y:oy,sx,sy}=transform,s=Math.min(sx,sy);
      // Terrain is continuous even in a magnified, high-DPI viewport. Preserve the
      // separate strategy-sprite filtering after compositing the cached land and water.
      ctx.imageSmoothingEnabled=true;
      ctx.imageSmoothingQuality='medium';
      const terrain=cachedTerrain.canvas;
      ctx.drawImage(terrain,ox+cachedTerrain.left*sx,oy+cachedTerrain.top*sy,terrain.width*sx,terrain.height*sy);
      ctx.imageSmoothingEnabled=s<1;
      ctx.imageSmoothingQuality='low';
      if(transform.portrait) {
        // The table stays north-up while a portrait controller looks across the same coast.
        const x=transform.bounds.left+12,y=transform.bounds.bottom-12;
        ctx.save();
        ctx.font='600 10px system-ui,sans-serif';ctx.textBaseline='middle';
        ctx.lineWidth=3;ctx.strokeStyle='rgba(16,39,43,.85)';ctx.strokeText('N',x,y);
        ctx.fillStyle='#dbe0c6';ctx.fillText('N',x,y);
        polygon(ctx,'#244346',[x+8,y-5,x+21,y,x+8,y+5]);
        polygon(ctx,'#e1d8b0',[x+9,y-3,x+18,y,x+9,y+3,x+11,y]);
        ctx.restore();
      }
      const symbolBoost=world.width>=1000 ? 1.22 : 1;
      spriteScale = clamp(s*symbolBoost*(selection.projector ? 1.12 : 1),selection.battleHud ? .80:.61,selection.projector ? 1.9 : 1.65);
      const ownerById = new Map(players.map((p, i) => [p.id, { color:p.color, slot:i, name:p.name }]));
      const markers = nodes.map(n => ({ node:n, ...screenPoint(n) }));
      const byId = new Map(markers.map(m => [m.node.id,m]));
      const workings=drawMineSites(world,byId,ownerById,now);
      if (showSurge) surgeSignal(ctx,byId.get(surge.nodeId),surge.phase,spriteScale,now,reduced);
      const from = byId.get(selection.from), to = byId.get(selection.to);
      const myColor = ownerById.get(selection.me)?.color || '#eae3a8';
      const fleets = view.fleets || [];
      const flashByNode=new Map(),flashByFleet=new Map();
      for (const [id,cue] of pulses) {
        if(cue.ends<=now) {pulses.delete(id);continue;}
        flashByNode.set(cue.node,cue);
        flashByFleet.set(cue.target,cue);
      }
      const craft=new Map();
      for (const f of fleets) {
        const a = byId.get(f.from), b = byId.get(f.to);
        if (a && b) {
          ctx.save();
          ctx.setLineDash([2,6]);
          ctx.globalAlpha=.38;
          line(ctx,ownerById.get(f.owner)?.color || BRASS,1,[a.x,a.y,b.x,b.y]);
          ctx.restore();
          craft.set(f.id,fleetPosition(f,a,b,flashByFleet.get(f.id),now));
        }
      }
      if (from && to && from!==to && !selection.projector && !selection.preview) {
        const route=window.RelayTravel?.scout(view,from.node.id,to.node.id,selection.me);
        if(route) drawRoute(from,to,myColor,route.approach,now);
      }
      const sorted = markers.slice().sort((a,b) => a.y-b.y);
      turning=false;
      for (const m of sorted) {
        const n = m.node, color = ownerById.get(n.owner)?.color || BRASS;
        ctx.save();
        ctx.translate(m.x,m.y);
        ctx.scale(spriteScale,spriteScale);
        if (selection.ownershipReplay && n.kind==='base') {
          ctx.scale(.65,.65);
          ctx.globalAlpha=.72;
        }
        if (m === from || m === to) {
          positionMarker(ctx,n.kind === 'base' ? 38 : 32,m === to,myColor);
        }
        ctx.drawImage(structureSprite(n,color),-40,-51,80,72);
        if (n.kind !== 'base') {
          const kind=relayKind(n);
          if (n.turret) {
            const pivot=mountPoint(m);
            const cue=flashByNode.get(n.id);
            const useLastAim=n.turretAim && (n.turretTarget!=null || !headings.has(n.id));
            const aim=cue ? screenPoint(cue) : craft.get(n.turretTarget) || (useLastAim && screenPoint(n.turretAim));
            const angle=turretAngle(n.id,pivot,aim,cue,now);
            ctx.save();ctx.translate(turretOffset.x,turretOffset.y);
            emplacement(ctx,color,angle,n.turretUpgrade);
            ctx.restore();
          } else headings.delete(n.id);
          if (selection.preview && !reduced) {
            const phase = (now/2900 + n.x + n.y) % 1;
            ctx.globalAlpha = (1-phase)*.54;
            ctx.strokeStyle = color;
            ctx.lineWidth = 1;
            const [tipX,tipY] = relayTips[kind];
            ctx.beginPath(); ctx.arc(tipX,tipY, 2+phase*10,0,TAU); ctx.stroke();
          }
        }
        ctx.restore();
      }
      for (const rig of view.miningConvoys || []) drawHauler(rig,workings.get(rig.owner),now);
      for (const f of fleets) {
        const pos=craft.get(f.id);
        if(pos) drawFleet(f,pos,ownerById);
      }
      for (const shot of view.missiles || []) drawMissile(shot,byId,ownerById,now);
      if (selection.ownershipReplay) {
        const focus=byId.get(selection.focusNode);
        if (focus) {
          const elapsed=Math.max(0,now-relaySignalAt);
          const color=ownerById.get(focus.node.owner)?.color || BRASS;
          const r=clamp(spriteScale*33,19,38),x=focus.x,y=focus.y-spriteScale*9;
          ctx.save();
          ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.lineWidth=5;ctx.strokeStyle='#17382f';ctx.stroke();
          ctx.lineWidth=2.6;ctx.strokeStyle='#fff5c5';ctx.stroke();
          if (!reduced && elapsed<1050) {
            const t=elapsed/1050;
            ctx.globalAlpha=(1-t)*.95;ctx.lineWidth=4-2*t;ctx.strokeStyle=color;
            ctx.beginPath();ctx.arc(x,y,r+5+t*24,0,TAU);ctx.stroke();
          }
          ctx.restore();
        }
        hits=labelNodes(markers.filter(m=>m.node.kind==='relay'),ownerById,workings);
      } else hits=labelNodes(markers,ownerById,workings);
      for(const cue of pulses.values()) {
        const m=byId.get(cue.node);
        if(m) drawPulse(m,cue,now);
      }
      for (const impact of view.impacts || []) drawImpact(impact,byId,now);
      for (const ping of view.pings || []) {
        const m = byId.get(ping.node);
        if (!m) continue;
        const p = reduced ? .5 : (now/1100) % 1;
        ctx.save();
        ctx.globalAlpha = 1 - .65*p;
        ctx.strokeStyle = ownerById.get(ping.owner)?.color || BRASS;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(m.x,m.y, (24+p*26)*spriteScale,0,TAU); ctx.stroke();
        ctx.restore();
      }
    }

    function screenPoint(point) {
      const x=transform.portrait?1-point.y:point.x,y=transform.portrait?point.x:point.y;
      return {x:transform.x+x*transform.w,y:transform.y+y*transform.h};
    }

    function mountPoint(m) {
      return {x:m.x+turretOffset.x*spriteScale,y:m.y+turretOffset.y*spriteScale};
    }

    function turretAngle(id,pivot,aim,cue,now) {
      const prev=headings.get(id);
      const wanted=aim ? Math.atan2(aim.y-pivot.y,aim.x-pivot.x) : prev?.angle ?? -.7;
      let angle=wanted;
      if(prev && !reduced && !(cue && now>=cue.fireAt)) {
        const dt=Math.max(0,now-prev.at);
        const delta=Math.atan2(Math.sin(wanted-prev.angle),Math.cos(wanted-prev.angle));
        const maxTurn=dt*(cue ? .026 : .0105);
        angle=prev.angle+clamp(delta,-maxTurn,maxTurn);
        if(Math.abs(delta)>maxTurn+.012) turning=true;
      }
      headings.set(id,{angle,at:now});
      return angle;
    }

    function fleetPosition(f,a,b,cue,now) {
      const target=clamp(Number(f.progress)||0,0,1),start=previousFleets.get(f.id) ?? target;
      const t=reduced ? target : lerp(start,target,clamp((now-targetsAt)/tweenMs,0,1));
      let x=lerp(a.x,b.x,t),y=lerp(a.y,b.y,t);
      if(cue) {
        // The hit and the lead craft meet at the exact server sample. A survivor then resumes its route.
        const hit=screenPoint(cue);
        const release=reduced ? 0 : clamp((now-cue.fireAt-120)/Math.max(60,cue.ends-cue.fireAt-120),0,1);
        x=lerp(hit.x,x,release);y=lerp(hit.y,y,release);
      }
      return {x,y,angle:Math.atan2(b.y-a.y,b.x-a.x)};
    }

    function drawPulse(m,cue,now) {
      if(now<cue.fireAt || now>=cue.ends) return;
      const pivot=mountPoint(m),end=screenPoint(cue);
      const angle=Math.atan2(end.y-pivot.y,end.x-pivot.x);
      const port=cue.port;
      const cos=Math.cos(angle),sin=Math.sin(angle);
      const x=pivot.x+(cos*port.x-sin*port.y)*spriteScale;
      const y=pivot.y+(sin*port.x+cos*port.y)*spriteScale;
      const elapsed=(now-cue.fireAt)/(cue.ends-cue.fireAt);
      const weight=reduced ? .85 : Math.max(0,1-elapsed);
      ctx.save();ctx.lineCap='round';
      if(reduced || elapsed<.72) {
        ctx.globalAlpha=weight*.7;
        line(ctx,'#27415b',Math.max(3,8*spriteScale),[x,y,end.x,end.y]);
        ctx.globalAlpha=weight;
        line(ctx,'#73f1ce',Math.max(2,4*spriteScale),[x,y,end.x,end.y]);
        line(ctx,'#f2ffcc',Math.max(1,1.6*spriteScale),[x,y,end.x,end.y]);
        ctx.translate(x,y);ctx.rotate(Math.atan2(end.y-y,end.x-x));ctx.scale(spriteScale,spriteScale);
        polygon(ctx,'#d6ffad',[-2,-2,3,-4,10,0,3,4,-2,2]);
        ctx.setTransform(pixelRatio,0,0,pixelRatio,0,0);
      }
      ctx.globalAlpha=weight;
      const r=(reduced ? 9 : 5+elapsed*12)*spriteScale;
      ellipse(ctx,'#ffefa6',end.x,end.y,Math.max(1.5,3.6*weight*spriteScale),Math.max(1.5,3.6*weight*spriteScale));
      for(let i=0;i<6;i++) {
        const a=i*TAU/6+.3,dx=Math.cos(a),dy=Math.sin(a);
        line(ctx,'#ffcb7e',Math.max(1,1.8*spriteScale),[end.x+dx*r*.45,end.y+dy*r*.45,end.x+dx*r,end.y+dy*r]);
      }
      ctx.restore();
    }

    function drawMissile(shot,byId,owners,now) {
      const a=byId.get(shot.from), b=byId.get(shot.to);
      if (!a || !b) return;
      const target=clamp(Number(shot.progress)||0,0,1);
      const t=reduced ? target : lerp(previousMissiles.get(shot.id) ?? target,target,clamp((now-targetsAt)/tweenMs,0,1));
      const span=Math.hypot(b.x-a.x,b.y-a.y);
      const lift=Math.min(70*spriteScale,span*.24);
      const point=u=>[lerp(a.x,b.x,u),lerp(a.y,b.y,u) - 4*u*(1-u)*lift];
      const trail=[];
      const tail=Math.max(0,t-.17);
      for(let i=0;i<=6;i++) trail.push(...point(lerp(tail,t,i/6)));
      ctx.save();
      ctx.lineCap='round';
      line(ctx,'rgba(119,70,52,.8)',4.8*spriteScale,trail);
      line(ctx,'#ffc276',2.4*spriteScale,trail);
      const [x,y]=point(t);
      ctx.translate(x,y);
      ctx.rotate(Math.atan2(b.y-a.y-4*(1-2*t)*lift,b.x-a.x));
      ctx.scale(spriteScale,spriteScale);
      polygon(ctx,'#663745',[-6,0,-9,-4,-2,-2,4,-2,8,0,4,2,-2,2,-9,4]);
      polygon(ctx,'#fff5c7',[-5,-1,3,-2,7,0,3,2,-5,1]);
      line(ctx,owners.get(shot.owner)?.color || BRASS,1.5,[-1,-1.6,-1,1.6]);
      ctx.restore();
    }

    function drawImpact(impact,byId,now) {
      const m=byId.get(impact.node), ttl=(Number(impact.ttl)||0)-(now-targetsAt)/1000;
      if (!m || ttl<=0) return;
      const age=clamp((3-ttl)/3,0,1);
      const shieldOnly=impact.absorbed>0 && !impact.damage;
      const color=shieldOnly ? '#bdedef' : '#ffd38b';
      const radius=(reduced ? 24 : 18+age*21)*spriteScale;
      ctx.save();
      ctx.globalAlpha=reduced ? .94 : Math.min(1,ttl*1.5);
      ctx.strokeStyle=color;ctx.lineWidth=1.8*spriteScale;
      ctx.beginPath();ctx.ellipse(m.x,m.y,radius,radius*.68,0,0,TAU);ctx.stroke();
      for (let i=0;i<8;i++) {
        const a=i*TAU/8+Math.PI/8, dx=Math.cos(a),dy=Math.sin(a)*.68;
        line(ctx,color,1.6*spriteScale,[m.x+dx*(radius-4),m.y+dy*(radius-4), m.x+dx*(radius+4),m.y+dy*(radius+4)]);
      }
      const message = impact.damage>0 ? '−'+impact.damage : shieldOnly ? 'Blocked' : 'Impact';
      const f=clamp(12*spriteScale,10,21), y=Math.max(f+3,m.y-(40+(reduced?0:age*6))*spriteScale);
      ctx.font='700 '+f+'px system-ui, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
      const w=ctx.measureText(message).width+8;
      ctx.fillStyle='#352e28';ctx.fillRect(m.x-w/2,y-f*.72,w,f*1.44);
      ctx.fillStyle=color;ctx.fillText(message,m.x,y);
      ctx.restore();
    }

    function drawRoute(a,b,color,approach,now) {
      const dx=b.x-a.x,dy=b.y-a.y,distance=Math.hypot(dx,dy);
      if(distance<1) return;
      const ux=dx/distance,uy=dy/distance,nx=-uy,ny=ux;
      const entry=1-approach;
      ctx.save();
      ctx.lineCap='round';
      line(ctx,'rgba(13,31,32,.88)',5.5,[a.x,a.y,b.x,b.y]);
      const ex=lerp(a.x,b.x,entry),ey=lerp(a.y,b.y,entry);
      ctx.setLineDash([8,5]);
      ctx.lineDashOffset=reduced ? 0 : -now/68;
      line(ctx,color,2.6,[a.x,a.y,ex,ey]);
      ctx.setLineDash([]);
      if(approach) {
        // This turret only locks fleets destined for this relay. Show the vulnerable stretch of this route.
        line(ctx,'rgba(100,53,41,.82)',10,[ex,ey,b.x,b.y]);
        line(ctx,'#ffac75',2.1,[ex,ey,b.x,b.y]);
        const exposed=distance*approach;
        for(let along=9;along<exposed;along+=15) {
          const x=ex+along*ux,y=ey+along*uy;
          line(ctx,'#ffbd8c',1.5,[x-3*ux-3*nx,y-3*uy-3*ny,x+3*ux+3*nx,y+3*uy+3*ny]);
        }
        const gate=[ex-7*nx,ey-7*ny,ex+7*nx,ey+7*ny];
        line(ctx,'#583e33',5,gate);
        line(ctx,'#ffe2ad',2.4,gate);
      }
      // Direction chevrons stay visible when motion is reduced.
      const arrows=Math.max(1,Math.min(5,Math.floor(distance/75)));
      for(let i=1;i<=arrows;i++) {
        const fraction=i/(arrows+1);
        const x=a.x+dx*fraction,y=a.y+dy*fraction;
        const points=[x-5*ux+4*nx,y-5*uy+4*ny,x+2*ux,y+2*uy,x-5*ux-4*nx,y-5*uy-4*ny];
        line(ctx,'#233437',4.3,points);
        line(ctx,approach && fraction>=entry ? '#ffce98' : '#edffe0',2,points);
      }
      ctx.restore();
    }

    function drawFleet(f,pos,owners) {
      const color=owners.get(f.owner)?.color || BRASS;
      ctx.save();
      ctx.translate(pos.x,pos.y);
      ctx.rotate(pos.angle);
      ctx.scale(spriteScale,spriteScale);
      const ships = f.units > 4 ? [[-12,8],[-12,-8],[0,0]] : [[0,0]];
      for (const [dx,dy] of ships) {
        ctx.save(); ctx.translate(dx,dy);
        if(dx) ctx.scale(.78,.78);
        line(ctx,'rgba(190,226,208,.61)',1.2,[-19,-7,-10,-4,-6,-3]);
        line(ctx,'rgba(190,226,208,.61)',1.2,[-19,7,-10,4,-6,3]);
        polygon(ctx,'#253733',[-8,-4,2,-5,12,-1,13,1,3,6,-8,5,-10,1]);
        polygon(ctx,'#929d82',[-8,-4,3,-4,12,0,2,3,-8,3,-9,0]);
        polygon(ctx,color,[-6,-3.6,3,-3.8,10,-.4,3,-1,-6,-.8]);
        polygon(ctx,color,[-6,1.6,4,.8,9,.2,1,3.5,-6,3.5]);
        polygon(ctx,'#364e50',[-1,-2,4,-1.8,7,0,3,1.6,-1,1.4]);
        line(ctx,'#c1e0d3',.85,[1,-1.6,4,-1.2,5.5,-.3]);
        for(const side of [-1,1]) {
          const y=side*3.4;
          ctx.fillStyle='#485d55';ctx.fillRect(-9,y-1.15,4,2.3);
          ctx.fillStyle='#e8ce96';ctx.fillRect(-9.5,y-.8,1.5,1.6);
        }
        ctx.restore();
      }
      ctx.restore();
    }

    function recordShots(next,now) {
      const fresh=(next.turretShots || []).filter(shot=>shot.id!=null && !seenShots.has(shot.id) &&
        Number.isFinite(shot.x) && Number.isFinite(shot.y) && Number(shot.ttl)>0);
      if(!fresh.length) return;
      // Polls may deliver several shots together. Keep their server ordering and discard spent flashes.
      fresh.sort((a,b)=>a.ttl-b.ttl);
      const latestTTL=new Map(fresh.map(shot=>[shot.node,Number(shot.ttl)]));
      for(const shot of fresh) {
        if(seenShots.has(shot.id)) continue;
        seenShots.add(shot.id);
        if(seenShots.size>512) seenShots.delete(seenShots.values().next().value);
        const kind=hasKey(shot,'turretUpgrade') ? shot.turretUpgrade : next.nodes?.find(n=>n.id===shot.node)?.turretUpgrade;
        let port=kind==='range' ? rangePort : standardPort;
        if(kind==='rapid') {
          const chosen=(shot.barrel===0 || shot.barrel===1) ? shot.barrel : (nextRapidPort.get(shot.node) ?? 0);
          port=rapidPorts[chosen];
          nextRapidPort.set(shot.node,1-chosen);
        }
        const ttl=Number(shot.ttl)*1000;
        const newest=latestTTL.get(shot.node)*1000;
        const age=newest-ttl + Math.max(0,1750-newest-550);
        const start=now-age;
        const duration=kind==='rapid' ? (reduced ? 300 : 430) : (reduced ? 520 : 650);
        const ends=Math.min(start+duration,now+ttl);
        if(ends<=now) continue;
        const windup=reduced ? 0 : Math.min(duration*.24,120);
        for(const [id,cue] of pulses) {
          if(cue.node===shot.node) pulses.delete(id);
        }
        const heading=headings.get(shot.node);
        if(heading) heading.at=now;
        pulses.set(shot.id,{...shot,port,fireAt:start+windup,ends});
      }
    }

    function labelNodes(markers,owners,workings) {
      const compact = width < 530 && !selection.projector;
      const font = selection.ownershipReplay ? clamp(width/37,11,16) : selection.projector ? clamp(width/86,14,24) : compact ? (selection.battleHud?11:10) : clamp(width/76,11,15);
      ctx.font = '600 ' + font + 'px system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      const ordered = markers.slice().sort((a,b) =>
        Number(b.node.id === selection.from) - Number(a.node.id === selection.from) || a.y-b.y
      );
      const blocked = markers.map(m => ({
        x:m.x-18*spriteScale, y:m.y-27*spriteScale, w:36*spriteScale, h:34*spriteScale,
      }));
      for(const site of workings.values()) {
        const {pit,scale,start}=site;
        blocked.push({x:pit.x-16*scale,y:pit.y-19*scale,w:32*scale,h:22*scale});
        // Keep HQ placards off the unloading bay and the first stretch of the haul road.
        for(const t of [start,(start+1)*.5]) {
          const p=roadPoint(site,t);
          blocked.push({x:p.x-14*scale,y:p.y-9*scale,w:28*scale,h:17*scale});
        }
      }
      const labels = [];
      for (const m of ordered) {
        const n = m.node, owner = owners.get(n.owner);
        const color = owner?.color || BRASS;
        let name = n.kind === 'base' && owner ? owner.name : (n.name || n.id);
        if (selection.ownershipReplay) name=name.replace(/\s+Relay$/i,'');
        if (compact) name = name.replace(/\s+Relay$/i,'').slice(0,12);
        const role = n.id===selection.to ? 'TO' : n.id===selection.from ? 'FROM' : '';
        const text = (role ? role+'  ' : '')+name+(Number.isFinite(n.units) ? ' · ' + n.units : '');
        const h = Math.round(font+7), w = Math.ceil(ctx.measureText(text).width + font + 13);
        const below = m.y + (n.kind === 'base' || n.wall>0 ? 16 : 12)*spriteScale + 2;
        const above = m.y - 40*spriteScale - h - 2;
        const candidates = [
          [m.x-w/2,below], [m.x-w/2,above], [m.x+18*spriteScale,m.y-7*spriteScale],
          [m.x-w-18*spriteScale,m.y-7*spriteScale],
        ];
        let best = null, score = Infinity;
        for (const [x,y] of candidates) {
          const bounds=transform.bounds;
          const box = { x:clamp(x,bounds.left+2,Math.max(bounds.left+2,bounds.right-w-2)),
            y:clamp(y,bounds.top+2,Math.max(bounds.top+2,bounds.bottom-h-2)),w,h };
          const penalty = labels.filter(a => intersects(a,box)).length * 3 + blocked.filter(a => intersects(a,box)).length;
          if (penalty < score) { best=box; score=penalty; }
          if (!score) break;
        }
        const box = best, cy = box.y + box.h / 2;
        ctx.fillStyle = 'rgba(13,31,34,.93)';
        ctx.fillRect(Math.round(box.x),Math.round(box.y),box.w,box.h);
        ctx.fillStyle = n.id === selection.to ? '#fff1bd' : color;
        ctx.fillRect(Math.round(box.x),Math.round(box.y),2,box.h);
        if(role) {
          ctx.lineWidth=1;
          ctx.strokeStyle=role==='TO' ? '#ffe0a0' : (owners.get(selection.me)?.color || color);
          ctx.strokeRect(Math.round(box.x)+.5,Math.round(box.y)+.5,box.w-1,box.h-1);
        }
        ownerShape(ctx,owner ? owner.slot : 1,box.x+font*.65+2,cy,font*.27,color);
        ctx.fillStyle = '#f0efda';
        ctx.fillText(text,box.x+font+6,cy);
        labels.push(box);
        m.label=box;
      }
      return ordered;
    }

    function update(nextView, nextSelection = {}) {
      if (disposed || !nextView) return;
      const changed=nextView!==view;
      if (view?.matchId!==nextView.matchId || selection.me!==nextSelection?.me ||
        selection.projector!==nextSelection?.projector || nextView.phase!=='playing') resetTaps();
      if (changed) {
        const now = performance.now();
        const newRound=view?.matchId!==nextView.matchId || !!selection.preview!==!!nextSelection?.preview ||
          (view?.phase==='ended' && nextView.phase==='playing');
        if(newRound) {
          headings.clear();seenShots.clear();pulses.clear();nextRapidPort.clear();deliveries.clear();
        } else {
          if(view?.phase==='playing' && nextView.phase==='playing' && view.miningConvoys?.length) {
            const prior=new Map(view.miningConvoys.map(rig=>[rig.owner+'/'+rig.index,rig.progress]));
            for(const rig of nextView.miningConvoys || []) {
              if(rig.progress<.04 && prior.get(rig.owner+'/'+rig.index)>.90) deliveries.set(rig.owner,now+700);
            }
          }
          for(const node of nextView.nodes || []) {
            const heading=headings.get(node.id);
            if(heading && node.turretTarget!=null &&
              view?.nodes?.find(old=>old.id===node.id)?.turretTarget!==node.turretTarget) heading.at=now;
          }
        }
        const blend=clamp((now-targetsAt)/tweenMs,0,1);
        const positions=(actors,previous)=>{
          const result=new Map();
          for(const item of actors || []) {
            const target=Number(item.progress) || 0;
            result.set(item.id,lerp(previous.get(item.id) ?? target,target,blend));
          }
          return result;
        };
        previousFleets=newRound ? new Map() : positions(view?.fleets,previousFleets);
        previousMissiles=newRound ? new Map() : positions(view?.missiles,previousMissiles);
        tweenMs = clamp(now-targetsAt,60,650);
        targetsAt = now;
        recordShots(nextView,now);
      }
      view = nextView;
      if (nextSelection.focusKey!==selection.focusKey || nextSelection.focusNode!==selection.focusNode) relaySignalAt=performance.now();
      selection = nextSelection || {};
      const priorSurge=surge;
      const candidate=view.surge;
      surge=selection.projector && !selection.preview && view.phase==='playing' && candidate?.secondsLeft>0 &&
        (candidate.phase==='warning' || candidate.phase==='active') &&
        view.nodes?.some(n=>n.id===candidate.nodeId && n.kind==='relay') ? candidate : null;
      surgeEnds=surge ? targetsAt+surge.secondsLeft*1000 : 0;
      if (changed || priorSurge!==surge) scheduleEffectExpiry();
      schedule();
    }

    function destroy() {
      disposed = true;
      resetTaps();
      cancelAnimationFrame(frame);
      clearTimeout(effectTimer);
      motionPreference?.removeEventListener?.('change',changeMotion);
      resize?.disconnect();
      visible?.disconnect();
      window.removeEventListener('resize',schedule);
      document.removeEventListener('visibilitychange',schedule);
      canvas.removeEventListener('touchstart',startTouch);
      canvas.removeEventListener('touchmove',moveTouch);
      canvas.removeEventListener('touchend',endTouch);
      canvas.removeEventListener('touchcancel',cancelTouch);
      canvas.removeEventListener('mousedown',startMouse);
      canvas.removeEventListener('mousemove',moveMouse);
      canvas.removeEventListener('click',clickMap);
      canvas.removeEventListener('dblclick',doubleClickMap);
      cachedTerrain = null;
      structures.clear();
      mineSprites.clear();
      hits = [];
    }
    return { update, destroy };
  }

  window.BasinAtlas = { mount, drawThumbnail };
})();
