'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createMatch, tick, command, publicView, playerView, travelSeconds } = require('../engine.cjs');

const pair = () => createMatch([{ id: 'a' }, { id: 'b' }]);
const teams = (bot = false) => createMatch(['a', 'b', 'c', 'd'].map((id, i) => ({
  id, teamId: i < 2 ? 'amber' : 'teal', bot
})), { mode: '2v2' });
const view = match => publicView(match);
const site = (match, id) => match.nodes.find(n => n.id === id);
const order = (match, id, input) => assert.equal(command(match, id, input), null);
const home = (match, id) => match.players.find(p => p.id === id).home;
const send = (match, id, amount) => order(match, id, { type: 'send', from: home(match, id), to: 'crown', amount });

function land(match) {
  for (let t = 0; t < 30 && view(match).fleets.length; t += 0.25) tick(match, 0.25);
  assert.equal(view(match).fleets.length, 0);
}

test('reports count executed orders, squads in upgraded batches, captures and only paid ore', () => {
  const m = pair();
  tick(m, 180);
  order(m, 'a', { type: 'upgrade', branch: 'training' });
  order(m, 'a', { type: 'train', batches: 3 });
  order(m, 'a', { type: 'missile', batches: 3, from: home(m, 'a'), to: 'gale' });
  for (const invalid of [{ type: 'train', batches: 3 }, { type: 'train', batches: 4 },
    { type: 'send', from: home(m,'a'), to: 'crown', amount: 1000 },
    { type: 'missile', from: home(m,'a'), to: 'gale' }]) assert.equal(typeof command(m, 'a', invalid), 'string');

  send(m, 'a', 8); land(m); // Take the neutral garrison with 3 survivors.
  send(m, 'b', 2); land(m); // Successful defense.
  send(m, 'a', 1); land(m); // Reinforce the same owner.
  send(m, 'b', 2); land(m); // A tie leaves the relay neutral.
  assert.equal(site(m,'crown').owner, null);
  send(m, 'a', 2); land(m);
  send(m, 'b', 4); land(m);
  assert.equal(site(m,'crown').owner, 'b');
  assert.equal(view(m).report, null);
  for (const key of ['squadsSent', 'oreDelivered', 'timeline', 'tracking']) {
    assert.ok(!JSON.stringify(view(m)).includes(key));
    assert.ok(!Object.hasOwn(playerView(m, 'a'),key));
  }
  tick(m, 540);
  const { report } = view(m);
  assert.equal(report.reason, 'time');
  assert.deepEqual(report.stats, [
    { id:'a', captures:2, squadsSent:11, squadsTrained:18, oreDelivered:216, missilesLaunched:3 },
    { id:'b', captures:1, squadsSent:8, squadsTrained:0, oreDelivered:216, missilesLaunched:0 }
  ]);
});

test('allied assault credits one captor and an allied reinforcement leaves the capture count alone', () => {
  const m = teams();
  const relay = site(m, 'crown');
  const waves = [['a',4],['b',7]].map(([id,amount]) => ({
    id, amount, eta: travelSeconds(m,site(m,home(m,id)),relay)
  })).sort((a,b) => b.eta-a.eta);
  send(m,waves[0].id,waves[0].amount);
  tick(m,waves[0].eta-waves[1].eta);
  send(m,waves[1].id,waves[1].amount);
  land(m);
  assert.equal(relay.owner,'b');
  send(m,'a',3); land(m);
  send(m,'c',9); land(m);
  assert.equal(relay.owner,null);
  tick(m,540);
  const report=view(m).report;
  assert.deepEqual(report.stats.map(p => [p.id,p.captures,p.squadsSent]), [
    ['a',0,7],['b',1,7],['c',0,9],['d',0,0]
  ]);
});

test('simultaneous mining returns credit each rig at its locked payout, including the last match tick', () => {
  const m = pair();
  tick(m,60);
  order(m,'a',{type:'upgrade',branch:'cargo'});
  order(m,'a',{type:'upgrade',branch:'rigs'});
  tick(m,29.75);
  m.players[0].score=99;
  m.players[0].chargeTicks=23;
  site(m,'crown').owner='a';
  tick(m,0.25);
  const {report} = view(m);
  assert.equal(report.durationSeconds,90);
  assert.equal(report.reason,'charge');
  assert.deepEqual(report.stats.map(p=>p.oreDelivered),[24+12+16,36]);
  assert.equal(report.timeline.filter(p=>p.seconds===90).length,1);
});

test('FFA history includes the exact off-cycle finish without rounding away the final charge', () => {
  const m = pair();
  m.surgeNodeId=null;
  tick(m,0.25);
  for (const n of m.nodes) if (n.kind==='relay') n.owner='a';
  tick(m,540);
  const {report,winner,players}=view(m);
  assert.equal(winner,'a');
  assert.equal(report.reason,'charge');
  assert.deepEqual(report.seriesIds,['a','b']);
  assert.equal(report.durationSeconds,120.25);
  assert.deepEqual(report.timeline.map(point=>point.seconds),[0,15,30,45,60,75,90,105,120,120.25]);
  assert.deepEqual(report.timeline.at(-2),{seconds:120,scores:[99,0]});
  assert.deepEqual(report.timeline.at(-1).scores,players.map(p=>p.score));
  assert.deepEqual(report.timeline.at(-1).scores,[100,0]);
});

test('2v2 history follows actual pooled team charge even when both teams reach the target simultaneously', () => {
  const m = teams();
  m.surgeNodeId=null;
  for (const [relay,id] of [['crown','a'],['ember','b'],['tide','c'],['quarry','d']]) site(m,relay).owner=id;
  tick(m,15);
  assert.deepEqual(view(m).players.map(p=>p.score),[2,2,2,2]);
  assert.deepEqual(view(m).teams.map(t=>t.score),[5,5]);
  tick(m,540);
  const {report,teams:totals,winners}=view(m);
  assert.deepEqual(report.seriesIds,['amber','teal']);
  assert.deepEqual(report.timeline[1],{seconds:15,scores:[5,5]});
  assert.deepEqual(report.timeline.at(-1),{seconds:300,scores:totals.map(t=>t.score)});
  assert.deepEqual(report.timeline.at(-1).scores,[100,100]);
  assert.equal(report.timeline.length,21);
  assert.deepEqual(winners,['a','b','c','d']);
});

test('a quiet eight-seat draw records 37 bounded samples with real zeros and repeatable public copies', () => {
  const ids=Array.from({length:8},(_,i)=>'seat-'+i);
  const m=createMatch(ids.map(id=>({id})));
  tick(m,540);
  const {report,winners}=view(m);
  assert.equal(report.reason,'time');
  assert.deepEqual(winners,ids);
  assert.deepEqual(report.seriesIds,ids);
  assert.equal(report.durationSeconds,540);
  assert.equal(report.timeline.length,37);
  report.timeline.forEach((p,i)=>assert.deepEqual(p,{seconds:i*15,scores:ids.map(()=>0)}));
  assert.ok(report.stats.every(p=>p.captures===0 && p.squadsTrained===0 && p.squadsSent===0 && p.missilesLaunched===0));
  const expected=structuredClone(report);
  report.seriesIds.reverse();
  report.timeline.at(-1).scores[0]=99;
  report.stats[0].oreDelivered=-1;
  tick(m,60);
  assert.deepEqual(view(m).report,expected);
});

test('bot events and bounded history survive a mid-match JSON checkpoint and different poll intervals', () => {
  const m=teams(true);
  m.surgeNodeId='ember';
  tick(m,79.125);
  const restored=JSON.parse(JSON.stringify(m));
  tick(m,540);
  while (restored.phase==='playing') tick(restored,0.625);
  const report=view(m).report;
  assert.deepEqual(view(restored).report,report);
  assert.deepEqual(view(JSON.parse(JSON.stringify(m))).report,report);
  assert.ok(report.stats.some(p=>p.captures>0));
  assert.ok(report.stats.some(p=>p.missilesLaunched>0));
  assert.ok(report.stats.every(p=>p.squadsSent>0 && p.squadsTrained>0 && p.oreDelivered>0));
  assert.ok(report.timeline.length<=37);
});

test('existing saves continue play without starting partial statistics or inventing a finished report', () => {
  const m=pair();
  delete m.tracking;
  send(m,'a',8); land(m);
  order(m,'b',{type:'train'});
  order(m,'a',{type:'missile',from:home(m,'a'),to:'ember'});
  assert.equal(view(m).report,null);
  tick(m,540);
  assert.equal(m.phase,'ended');
  assert.equal(view(JSON.parse(JSON.stringify(m))).report,null);
  assert.equal(Object.hasOwn(m,'tracking'),false);
});
