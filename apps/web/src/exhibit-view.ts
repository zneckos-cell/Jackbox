export type Feedback = {key:string;count:number;mine:boolean};
let latest: Feedback[] = [];
export function syncFeedback(rows: Feedback[]) {
  latest = rows;
  for (const button of document.querySelectorAll<HTMLButtonElement>(".art-feedback button")) {
    const row = rows.find(item=>item.key===button.dataset.feedback);
    if (!row) continue;
    const count = button.querySelector("span");
    if (count && count.textContent !== String(row.count)) {
      count.textContent = String(row.count);
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
        button.animate([{scale:1},{scale:1.25},{scale:1}],330);
    }
    button.setAttribute("aria-pressed",String(row.mine));
  }
}
function mount(root: HTMLElement) {
  function find<T extends HTMLElement = HTMLElement>(selector:string): T {
    const node = root.querySelector<T>(selector);
    if (!node) throw Error(selector);
    return node;
  }
  const cards = [...root.querySelectorAll<HTMLElement>(".art-tile")];
  const dialog = find<HTMLDialogElement>("dialog");
  const play = find("[data-play]");
  const full = find("[data-full]");
  const stage = find(".art-stage");
  const details = find(".art-details");
  const back = find<HTMLButtonElement>("[data-back]");
  const forward = find<HTMLButtonElement>("[data-forward]");
  const pages = Math.ceil(cards.length/6);
  let page = 0;
  let index = 0;
  let timer: number | undefined;
  function showPage(next:number) {
    page = next;
    cards.forEach((card,i)=>{card.hidden = Math.floor(i/6)!==page});
    back.disabled = page===0;
    forward.disabled = page===pages-1;
    find("[data-position]").textContent = `${page+1} / ${pages}`;
  }
  function show(i:number,direction=0) {
    index = (i+cards.length)%cards.length;
    const card = cards[index];
    if (!card) return;
    const content = card.querySelector("template")?.content.cloneNode(true);
    if (!content) return;
    details.replaceChildren(content);
    const title = find(".art-details h3");
    title.id="art-title";
    find(".art-focus").replaceChildren(title);
    const meta = card.querySelector(".art-meta");
    if (meta) find(".art-caption").replaceChildren(meta.cloneNode(true));
    find("output").textContent = `${index+1} / ${cards.length}`;
    stage.replaceChildren();
    for(const offset of cards.length===1 ? [0] : cards.length===2 ? [0,1] : [-1,0,1]) {
      const tile = cards[(index+offset+cards.length)%cards.length];
      const preview = tile?.querySelector<HTMLImageElement>(".art-open img");
      if (!preview) continue;
      const frame = document.createElement(offset===0?"div":"button");
      frame.dataset.offset=String(offset);
      const img = preview.cloneNode() as HTMLImageElement;
      img.loading="eager";
      frame.append(img);
      if(offset!==0) {
        frame.tabIndex=-1;
        frame.addEventListener("click",()=>step(offset));
      }
      stage.append(frame);
    }
    if(direction && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      stage.animate([{translate:direction>0?"15%":"-15%",opacity:.45},{translate:"0",opacity:1}],{duration:420,easing:"ease-out"});
    syncFeedback(latest);
  }
  function playback(run:boolean) {
    clearInterval(timer);
    timer = run ? window.setInterval(()=>show(index+1,1),4800) : undefined;
    play.textContent = (run ? play.dataset.stop : play.dataset.start) ?? "";
    play.setAttribute("aria-pressed",String(run));
  }
  function step(delta:number) {
    playback(false);
    show(index+delta,delta);
  }
  function open(i:number,auto=false) {
    show(i);
    dialog.showModal();
    playback(auto);
  }
  cards.forEach((card,i)=>{card.querySelector(".art-open")?.addEventListener("click",()=>open(i))});
  back.onclick = ()=>showPage(page-1);
  forward.onclick = ()=>showPage(page+1);
  find("[data-close]").onclick = ()=>dialog.close();
  find("[data-show]").onclick = ()=>open(page*6,true);
  play.onclick = ()=>playback(timer===undefined);
  find("[data-prev]").onclick = ()=>step(-1);
  find("[data-next]").onclick = ()=>step(1);
  if(cards.length===1) for(const key of ["show","prev","next","play"]) find(`[data-${key}]`).hidden=true;
  document.addEventListener('keydown',event=>{
    if(!dialog.open)return;
    if(event.key==="ArrowLeft" || event.key==="ArrowRight"){
      event.preventDefault();
      step(event.key==="ArrowLeft"?-1:1);
    }
  });
  let start=0;
  stage.addEventListener("touchstart",e=>{start=e.touches[0]?.clientX ?? 0},{passive:true});
  stage.addEventListener("touchend",e=>{
    const distance = (e.changedTouches[0]?.clientX ?? start)-start;
    if(Math.abs(distance)>55 && e.cancelable){e.preventDefault();step(distance<0?1:-1)}
  },{passive:false});
  // A modal dialog itself cannot enter fullscreen. Keep it in the document's top layer.
  let entered=false;
  full.hidden=!document.fullscreenEnabled;
  full.onclick = async ()=>{
    try {
      if(document.fullscreenElement) await document.exitFullscreen();
      else {await document.documentElement.requestFullscreen();entered=true}
    } catch {dialog.classList.toggle("expanded")}
  };
  document.addEventListener("fullscreenchange",()=>{
    full.textContent=(document.fullscreenElement?full.dataset.exit:full.dataset.start) ?? "";
    if(!document.fullscreenElement) entered=false;
  });
  dialog.onclose = ()=>{
    playback(false);
    if(entered && document.fullscreenElement) void document.exitFullscreen();
    showPage(Math.floor(index/6));
    cards[index]?.querySelector<HTMLButtonElement>(".art-open")?.focus();
  };
  document.addEventListener("visibilitychange",()=>{if(document.hidden)playback(false)});
  details.onclick = async event=>{
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button[data-feedback]") : null;
    if(!button || button.disabled || button.ariaBusy==='true') return;
    playback(false);
    const status = find('[role="status"]');
    status.textContent="";
    button.ariaBusy='true';
    try {
      const body = new URLSearchParams({action:"gallery-feedback",key:button.dataset.feedback ?? "",
        csrf:document.querySelector<HTMLMetaElement>('meta[name="player-csrf"]')?.content ?? "",
        session:document.body.dataset.viewKey?.split(":")[0] ?? ""});
      const result = await fetch(location.pathname,{method:"POST",body,redirect:"error"});
      if(!result.ok)throw Error();
      syncFeedback(await result.json() as Feedback[]);
    }catch{status.textContent=root.dataset.error ?? ""}
    finally{button.ariaBusy='false'}
  };
  showPage(0);
}
const exhibition = document.querySelector<HTMLElement>(".exhibit");
if(exhibition) mount(exhibition);
