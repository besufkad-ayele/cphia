import test from 'node:test'
import assert from 'node:assert/strict'
import {Workbook} from 'exceljs'
import {analyze,dateKey,range,duration} from '../app/lib/alerts/analytics'
import {populateWorkbook} from '../app/lib/alerts/workbook'
import {cast,practiceDesk} from '../app/lib/alerts/practice'
import {create,defaultSettings,type Incident} from '../app/lib/alerts/model'
const now=Date.parse('2026-12-14T09:00:00Z')
const day=86400000
const f=range(now,1)
function example(extra:Partial<Incident>={}):Incident{
 const record=create({action:'Send',id:crypto.randomUUID(),area:'hall',category:'General assistance',place:'Private location',details:'Restricted narrative',priority:'Normal'},cast[1],defaultSettings,[],now-3600000)
 return {...record,...extra}
}
test('EAT cutoffs, inclusive end date, previous period and invalid ranges',()=>{
 const midnight=Date.parse('2026-12-13T21:00:00Z')
 assert.equal(dateKey(midnight),f.from)
 const items=[midnight-1,midnight,midnight-day,now,now+1,midnight-day-1].map(created=>example({created}))
 const a=analyze(items,f,now)!
 assert.equal(a.summary.total,2)
 assert.equal(a.previous.total,2)
 assert.equal(a.hours[0].total,1)
 assert.equal(analyze(items,{...f,from:''},now),null)
 assert.equal(analyze(items,range(now,367),now),null)
 assert.equal(analyze(items,{...f,to:'2026-12-15'},now),null)
})
test('first acknowledgment survives handover, targets exclude cancellations and waiting reports',()=>{
 const i=example()
 const early=example({ack:now-4000,status:'Responding',cycle:now-5000,timeline:[...i.timeline,{action:'Respond',at:i.created+10000,by:'Demo',text:''},{action:'Hand over',at:now-5000,by:'Demo',text:''}]})
 const boundary=example({ack:i.created+600000,status:'Closed',resolved:now})
 const rows=[early,boundary,i,example({created:now,cycle:now}),example({status:'Cancelled'})]
 const m=analyze(rows,f,now)!.summary
 assert.equal(m.onTime,2)
 assert.equal(m.missed,1)
 assert.equal(m.rate,67)
 assert.equal(m.median,305)
 assert.equal(m.handovers,1)
 assert.equal(m.resolution,3600)
 assert.equal(duration(m.median),'5m 5s')
 assert.equal(analyze([],f,now)!.summary.rate,null)
})
test('recurrence and drill-down filters respect category, space, event and confidentiality',()=>{
 const data=[example(),example(),example({status:'Cancelled'}),example({confidential:true}),example({category:'Registration issue'})]
 assert.equal(analyze(data,f,now)!.recurring.length,0)
 data.push(example())
 assert.equal(analyze(data,f,now)!.recurring[0].total,3)
 for(const patch of [{event:'other'},{space:'gate'},{priority:'Medium'},{status:'Closed'}])assert.equal(analyze(data,{...f,...patch},now)!.rows.length,0)
 assert.equal(analyze(data,{...f,category:'Registration issue'},now)!.rows.length,1)
})
test('filtered Excel round trip excludes confidential data, names, coordinates and free text',async()=>{
 const items=[example(),example({confidential:true,category:'Sexual harassment'}),example({created:now-day,confidential:true})]
 const a=analyze(items,f,now)!
 assert.equal(a.previous.total,0)
 const book=new Workbook()
 populateWorkbook(book,a,f,true,now)
 const copy=new Workbook()
 await copy.xlsx.load(await book.xlsx.writeBuffer())
 assert.equal(copy.worksheets.length,8)
 assert.equal(copy.getWorksheet('Incidents')!.rowCount,2)
 assert.doesNotMatch(JSON.stringify(copy.worksheets.map(s=>s.getSheetValues())),/Sexual harassment|Abebe|Private location|Restricted narrative/)
})
test('fictional history leaves active queues unchanged and respects role visibility',()=>{
 const desk=practiceDesk(),board=desk(cast[0])
 const a=analyze(board.items,range(board.now),board.now)!
 assert.equal(a.summary.active,1)
 assert.ok(a.previous.total>0)
 assert.ok(a.recurring.length>0)
 assert.equal(desk(cast[5]).items.length,0)
 assert.equal(desk(cast[7]).items.length,1)
})
