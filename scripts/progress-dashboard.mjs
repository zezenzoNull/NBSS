// Live build dashboard: http://localhost:4599
// Shows Claude + Codex task states, a merged live log (Claude events + tail of every Codex log),
// and an estimated finish time computed from task estimates and dependencies.
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '.progress')
const PORT = Number(process.env.PORT ?? 4599)

function tail(file, maxLines) {
  if (!existsSync(file)) return []
  const size = statSync(file).size
  const text = readFileSync(file).subarray(Math.max(0, size - 64 * 1024)).toString('utf8')
  return text.split(/\r?\n/).filter(l => l.trim()).slice(-maxLines)
}

function computeEta(status) {
  const now = Date.now()
  const finish = {}
  const byId = Object.fromEntries(status.tasks.map(t => [t.id, t]))
  const resolve = (t, seen = new Set()) => {
    if (finish[t.id] !== undefined) return finish[t.id]
    if (seen.has(t.id)) return now
    seen.add(t.id)
    let f
    if (t.state === 'done' || t.state === 'failed') f = Date.parse(t.endedAt ?? new Date().toISOString())
    else if (t.state === 'running') {
      const planned = Date.parse(t.startedAt) + t.estMin * 60_000
      f = Math.max(planned, now + Math.max(2, t.estMin * 0.2) * 60_000) // overrun: assume 20% left
    } else {
      f = Math.max(now, ...t.after.map(id => resolve(byId[id], seen))) + t.estMin * 60_000
    }
    finish[t.id] = f
    return f
  }
  status.tasks.forEach(t => resolve(t))
  return { finish, overall: Math.max(...Object.values(finish)) }
}

function state() {
  const sf = join(dir, 'status.json')
  if (!existsSync(sf)) return { status: null }
  const status = JSON.parse(readFileSync(sf, 'utf8'))
  const { finish, overall } = computeEta(status)
  const events = tail(join(dir, 'events.log'), 200).map(l => {
    const [ts, who, ...m] = l.split('\t')
    return { ts, who, msg: m.join('\t') }
  })
  const codex = {}
  for (const t of status.tasks) if (t.log) codex[t.id] = tail(join(dir, t.log), 80)
  return { now: Date.now(), status, finish, overall, events, codex }
}

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Swar Studio - live build</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{--bg:#0b0d12;--s:#141821;--s2:#1c2230;--b:#2a3142;--t:#e8ebf2;--m:#9aa3b5;--a:#f2a93b;--c:#4fb3bf;--g:#4cc38a;--r:#ef5d5d}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--t);font:14px/1.45 "Segoe UI",system-ui,sans-serif}
header{display:flex;flex-wrap:wrap;gap:16px;align-items:center;justify-content:space-between;padding:14px 18px;border-bottom:1px solid var(--b);background:var(--s)}
h1{font-size:17px;margin:0}.eta{font-size:22px;font-weight:700;color:var(--a)}.sub{color:var(--m);font-size:12px}
main{display:grid;grid-template-columns:minmax(300px,420px) 1fr;gap:14px;padding:14px;height:calc(100vh - 74px)}
@media(max-width:900px){main{grid-template-columns:1fr;height:auto}}
section{background:var(--s);border:1px solid var(--b);border-radius:12px;padding:12px;overflow:auto;min-height:0}
h2{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:var(--m);margin:0 0 8px}
.task{display:grid;grid-template-columns:auto 1fr auto;gap:8px;align-items:center;padding:8px;border-radius:8px;background:var(--s2);margin-bottom:6px}
.dot{width:10px;height:10px;border-radius:50%;background:var(--b)}.running .dot{background:var(--a);animation:p 1.6s infinite}
.done .dot{background:var(--g)}.failed .dot{background:var(--r)}@keyframes p{0%{box-shadow:0 0 0 0 #f2a93b88}100%{box-shadow:0 0 0 8px #f2a93b00}}
.own{font-size:11px;padding:1px 6px;border-radius:99px;margin-right:6px}.own.claude{background:#f2a93b22;color:var(--a)}.own.codex{background:#4fb3bf22;color:var(--c)}
.bar{height:4px;background:var(--b);border-radius:4px;margin-top:5px;overflow:hidden}.bar i{display:block;height:100%;background:var(--a)}
.done .bar i{background:var(--g)}.small{font-size:12px;color:var(--m)}
#log{font:12px/1.5 "Cascadia Mono",ui-monospace,monospace;white-space:pre-wrap;word-break:break-word;flex:1;overflow:auto}
.l{padding:1px 0;border-bottom:1px dashed #ffffff08}.w-claude{color:var(--a);font-weight:600}.w-codex{color:var(--c);font-weight:600}
.tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}.tabs button{background:var(--s2);color:var(--t);border:1px solid var(--b);border-radius:8px;padding:4px 10px;cursor:pointer}
.tabs button.on{border-color:var(--a);color:var(--a)}
</style></head><body>
<header><div><h1>Swar Studio - live build (Claude + Codex)</h1><div class="sub" id="started"></div></div>
<div style="text-align:right"><div class="sub">Estimated finish</div><div class="eta" id="eta">-</div><div class="sub" id="remain"></div></div></header>
<main><section><h2>Tasks</h2><div id="tasks"></div><p class="small">Estimates are planning figures; they update as tasks start, finish or overrun.</p></section>
<section style="display:flex;flex-direction:column"><h2>Live log</h2><div class="tabs" id="tabs"></div><div id="log"></div></section></main>
<script>
let view='all', last=null, stick=true
const fmt=t=>new Date(t).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})
function h(tag, attrs, ...kids){const e=document.createElement(tag);for(const k in (attrs||{})){if(k==='class')e.className=attrs[k];else if(k==='style')e.style.cssText=attrs[k];else e.setAttribute(k,attrs[k])}
  for(const c of kids.flat()){if(c==null)continue;e.append(c instanceof Node?c:document.createTextNode(String(c)))}return e}
const logEl=document.getElementById('log')
logEl.addEventListener('scroll',()=>{stick=logEl.scrollTop+logEl.clientHeight>=logEl.scrollHeight-30})
function render(d){
  if(!d||!d.status){document.getElementById('tasks').textContent='Waiting for plan...';return}
  const now=d.now, allDone=d.status.tasks.every(t=>t.state==='done')
  document.getElementById('started').textContent='Started '+new Date(d.status.startedAt).toLocaleString()
  document.getElementById('eta').textContent=allDone?'Finished':fmt(d.overall)
  const mins=Math.max(0,Math.round((d.overall-now)/60000))
  document.getElementById('remain').textContent=allDone?'':'about '+(mins>=60?Math.floor(mins/60)+' h '+(mins%60)+' min':mins+' min')+' remaining'
  document.getElementById('tasks').replaceChildren(...d.status.tasks.map(t=>{
    let pct=t.state==='done'?100:0
    if(t.state==='running')pct=Math.min(95,(now-Date.parse(t.startedAt))/(t.estMin*600))
    const when=t.state==='done'?'done '+fmt(Date.parse(t.endedAt)):t.state==='failed'?'failed':'ETA '+fmt(d.finish[t.id])
    return h('div',{class:'task '+t.state},h('span',{class:'dot'}),
      h('div',null,h('span',{class:'own '+t.owner},t.owner),t.title,t.note?h('div',{class:'small'},t.note):null,
        h('div',{class:'bar'},h('i',{style:'width:'+pct+'%'}))),h('span',{class:'small'},when))}))
  const ids=Object.keys(d.codex)
  document.getElementById('tabs').replaceChildren(...['all','claude',...ids.map(i=>'codex-'+i)].map(v=>h('button',{class:v===view?'on':'','data-v':v},v)))
  let rows=[]
  if(view==='all'||view==='claude') rows=d.events.map(e=>h('div',{class:'l'},h('span',{class:'small'},fmt(Date.parse(e.ts))+' '),h('span',{class:'w-'+e.who},e.who),' '+e.msg))
  if(view==='all') for(const id of ids){const ls=d.codex[id].slice(-6);if(ls.length)rows.push(h('div',{class:'l'},h('span',{class:'w-codex'},'codex '+id+' (latest output)')),...ls.map(l=>h('div',{class:'l small'},'  '+l)))}
  if(view.startsWith('codex-')) rows=(d.codex[view.slice(6)]||[]).map(l=>h('div',{class:'l'},l))
  logEl.replaceChildren(...(rows.length?rows:[h('span',{class:'small'},'No output yet.')]))
  if(stick) logEl.scrollTop=logEl.scrollHeight
}
document.getElementById('tabs').addEventListener('click',e=>{const v=e.target.dataset&&e.target.dataset.v;if(v){view=v;stick=true;render(last)}})
async function poll(){try{last=await (await fetch('/api/state')).json();render(last)}catch{}setTimeout(poll,3000)}
poll()
</script></body></html>`

createServer((req, res) => {
  if (req.url === '/api/state') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    res.end(JSON.stringify(state()))
  } else {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end(PAGE)
  }
}).listen(PORT, '127.0.0.1', () => console.log(`dashboard on http://localhost:${PORT}`))
