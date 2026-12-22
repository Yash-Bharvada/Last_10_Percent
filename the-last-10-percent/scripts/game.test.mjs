import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Journey,rules} from '../src/game.ts'

function walking(){const g=new Journey();g.start();return g}
function visit(g,id){g.location=id;assert(g.interact(id))}
test('only active play advances the clock, including phone and conversations',()=>{
 const g=new Journey();g.tick(80);assert.equal(g.minutes,0);g.start();g.tick(60)
 assert.equal(g.clock,'22:42');assert.equal(g.battery,9.5);g.openPhone()
 g.phoneAction('saver');g.tick(60);assert.equal(g.battery,9.25)
 g.phoneAction('torch');g.tick(30);assert.equal(g.battery,8.125)
 g.pause();const before={...g};g.tick(300);assert.deepEqual({...g},before)
 g.start();visit(g,'tea');g.tick(5);assert.equal(g.minutes,31)
})
test('phone costs are charged once per opening and respect available power',()=>{
 const g=walking();assert(g.openPhone());assert(g.phoneAction('map'));assert.equal(g.battery,8)
 assert.equal(g.phoneAction('map'),false);g.page='apps';assert(g.phoneAction('call'))
 assert.equal(g.battery,5);g.leave();g.openPhone();g.phoneAction('call');g.leave()
 g.openPhone();assert.equal(g.phoneAction('call'),false);assert.equal(g.battery,2)
 assert(g.phoneAction('map'));assert.equal(g.battery,0);assert.equal(g.uses,4)
 assert.equal(g.mode,'walk');assert.equal(g.openPhone(),false)
})
test('phone shutdown preserves the offline route and can be reversed at the kiosk',()=>{
 const g=walking();g.openPhone();g.phoneAction('torch');g.phoneAction('saver');g.tick(300)
 assert.equal(g.battery,0);assert.equal(g.torch,false);assert.equal(g.saver,false)
 visit(g,'barrier');g.leave();visit(g,'tea');assert(g.sawBarrier);assert.equal(g.directions,1)
 g.leave();visit(g,'kiosk');assert(g.buy('kiosk'));assert.equal(g.battery,15)
 assert.equal(g.buy('kiosk'),false);assert.equal(g.cash,30);assert.equal(g.minutes,70)
 assert(g.openPhone())
})
test('transactions enforce location, funds, time and charge cap',()=>{
 const g=walking();visit(g,'bus');assert.equal(g.buy('kiosk'),false)
 assert(g.buy('bus'));assert(g.rodeBus);assert.equal(g.cash,20);assert.equal(g.minutes,12)
 assert.equal(g.buy('bus'),false);visit(g,'bus');assert.equal(g.buy('bus'),false);assert.equal(g.cash,20)
 g.leave();g.battery=96;visit(g,'kiosk');assert(g.buy('kiosk'));assert.equal(g.cash,0);assert.equal(g.battery,100)
 visit(g,'kiosk');assert.equal(g.buy('kiosk'),false);assert.equal(g.minutes,22)
})
test('gate outcomes are final and restart resets every journey field',()=>{
 for(const [battery,ending] of [[.01,'Connected'],[0,'Resourceful']]){
  const g=walking();g.battery=battery;visit(g,'home');assert.equal(g.ending,ending)
  g.tick(450);assert.equal(g.ending,ending);assert.equal(g.interact('home'),false)
  g.restart();assert.deepEqual(g,walking())
 }
})
test('midnight wins the deadline race during travel or a timed purchase',()=>{
 for(const action of ['walk','bus','kiosk']){
  const g=walking();g.tick(449);assert.equal(g.ending,null)
  if(action==='walk')g.tick(100);else {visit(g,action);g.buy(action)}
  assert.equal(g.minutes,rules.deadline);assert.equal(g.clock,'00:00');assert.equal(g.ending,'Late')
  g.location='home';assert.equal(g.interact('home'),false);g.restart();assert.deepEqual(g,walking())
 }
})
test('cinematic does not drain battery or clock, and new phone apps/contacts work',()=>{
 const g=new Journey();g.beginCinematic();g.tick(25)
 assert.equal(g.battery,rules.startBattery);assert.equal(g.minutes,0);assert.equal(g.clock,'22:30')
 g.start();assert(g.openPhone());assert(g.openPhonePage('messages'));assert.equal(g.unreadMessages,0)
 assert(g.openPhonePage('wallet'));assert(g.openPhonePage('battery'))
 assert(g.startCall('dad'));assert.equal(g.battery,7);assert.equal(g.activeCall?.contact,'dad')
 g.endCall();assert.equal(g.activeCall,null);assert.equal(g.page,'apps')
})
