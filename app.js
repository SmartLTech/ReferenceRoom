(() => {
const $ = id => document.getElementById(id);
const palette = ["#d18a68","#8fa58b","#d9b96e","#849db2","#b49ab9","#d78f91","#8b8b83","#c7c1b5"];
const DB_NAME = "reference-room-db", STORE = "assets";
let db, data, activeBoard, editingId = null, zoom = 1, panX = 0, panY = 0, spaceDown = false, panning = false, dragCard = null, dragOffset = null, toastTimer, previewUrl=null, objectUrls=[], editingOriginalColour=null, keepEditorColour=false, selectedColour=null, dragMoved=false, saveQueue=Promise.resolve(), contextItemId=null, contextScaleHistory=false, touchPointers=new Map(), pinchState=null;
const undoStack=[], redoStack=[]; const HISTORY_LIMIT=60; let historyRestoring=false;
const uid = () => "r" + Date.now().toString(36) + Math.random().toString(36).slice(2,7);
const seed = () => ({boards:[
{id:"characters",name:"Characters",description:"Faces, silhouettes and character details worth keeping.",items:[]},
{id:"environments",name:"Environments",description:"Places, architecture, landscapes and atmosphere.",items:[]},
{id:"clothing",name:"Clothing",description:"Garments, materials, styling and costume details.",items:[]},
{id:"objects",name:"Objects & props",description:"Useful shapes, textures and everyday objects.",items:[]}
],active:"characters"});
function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,2);req.onupgradeneeded=()=>{const d=req.result;if(!d.objectStoreNames.contains(STORE))d.createObjectStore(STORE);if(!d.objectStoreNames.contains("state"))d.createObjectStore("state")};req.onsuccess=()=>{db=req.result;resolve()};req.onerror=()=>reject(req.error)})}
function stateGet(){return new Promise((res,rej)=>{const r=db.transaction("state").objectStore("state").get("library");r.onsuccess=()=>res(r.result||null);r.onerror=()=>rej(r.error)})}
function statePut(serialized){return new Promise((res,rej)=>{const tx=db.transaction("state","readwrite");tx.objectStore("state").put(serialized,"library");tx.oncomplete=res;tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error||new Error("Save transaction aborted"))})}
function assetPut(id,blob){return new Promise((res,rej)=>{const tx=db.transaction(STORE,"readwrite");tx.objectStore(STORE).put(blob,id);tx.oncomplete=res;tx.onerror=()=>rej(tx.error)})}
function assetGet(id){return new Promise((res,rej)=>{const r=db.transaction(STORE).objectStore(STORE).get(id);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
function assetDelete(id){return new Promise(res=>{const tx=db.transaction(STORE,"readwrite");tx.objectStore(STORE).delete(id);tx.oncomplete=res})}
function save(){
 const serialized=JSON.stringify(data);let localOK=true;
 try{localStorage.setItem("reference-room-data",serialized)}catch(err){localOK=false;console.error("Local save failed",err)}
 const status=$("saveStatus");if(status){status.textContent="Saving…";status.dataset.state="saving"}
 saveQueue=saveQueue.catch(()=>{}).then(()=>statePut(serialized)).then(()=>{if(status){status.textContent=localOK?"Saved on this device":"Saved to device storage";status.dataset.state="saved"}}).catch(err=>{console.error("IndexedDB save failed",err);if(status){status.textContent="Save problem — export a backup";status.dataset.state="error"}toast("There was a problem saving. Please export a backup.")});
 return saveQueue;
}
function cloneData(){return JSON.parse(JSON.stringify(data))}
function recordHistory(){if(historyRestoring)return;undoStack.push(cloneData());if(undoStack.length>HISTORY_LIMIT)undoStack.shift();redoStack.length=0;updateHistoryButtons()}
function updateHistoryButtons(){$("undoBtn").disabled=!undoStack.length;$("redoBtn").disabled=!redoStack.length}
async function restoreHistory(snapshot,from,to){if(!snapshot)return;to.push(cloneData());if(to.length>HISTORY_LIMIT)to.shift();historyRestoring=true;data=snapshot;activeBoard=data.active||data.boards[0]?.id;historyRestoring=false;save();await render();updateHistoryButtons()}
async function undo(){if(!undoStack.length)return;await restoreHistory(undoStack.pop(),undoStack,redoStack);toast("Undo")}
async function redo(){if(!redoStack.length)return;await restoreHistory(redoStack.pop(),redoStack,undoStack);toast("Redo")}
async function cleanupUnusedAssets(){try{const tx=db.transaction(STORE,"readonly"),req=tx.objectStore(STORE).getAllKeys();const keys=await new Promise((res,rej)=>{req.onsuccess=()=>res(req.result);req.onerror=()=>rej(req.error)});const used=new Set(data.boards.flatMap(b=>(b.items||[]).map(i=>i.assetId)));const orphaned=keys.filter(k=>!used.has(k));if(orphaned.length){await new Promise((res,rej)=>{const del=db.transaction(STORE,"readwrite");orphaned.forEach(k=>del.objectStore(STORE).delete(k));del.oncomplete=res;del.onerror=()=>rej(del.error)})}}catch(e){console.warn("Storage cleanup skipped",e)}}
function saveView(){const b=current();b.view={zoom,panX,panY};save()}
function clampZoom(z){return Math.max(.1,Math.min(5,z))}
function cardBaseWidth(){return window.matchMedia("(max-width:760px)").matches?180:220}
function applyCardScale(card,item){const base=cardBaseWidth(),scale=Math.max(20,Math.min(500,Number(item.scale)||100))/100,ratio=Number(item.aspectRatio)||.75;const imageWidth=base*scale,imageHeight=base*ratio*scale,visualWidth=Math.max(base,imageWidth);const wrap=card.querySelector(".card-image"),img=wrap.querySelector("img");card.style.width=visualWidth+"px";wrap.style.width=visualWidth+"px";wrap.style.height=imageHeight+"px";wrap.style.setProperty("--image-colour",item.colour||palette[0]);if(img){img.style.width=imageWidth+"px";img.style.height=imageHeight+"px";img.style.maxWidth="none";img.style.objectFit="contain"}card.querySelector(".card-meta").style.width=base+"px"}
function loadView(){const v=current().view;if(v){zoom=v.zoom??1;panX=v.panX??0;panY=v.panY??0}else{zoom=1;const r=$("canvasWrap").getBoundingClientRect();panX=r.width/2;panY=r.height/2}applyTransform()}
function current(){return data.boards.find(b=>b.id===activeBoard)||data.boards[0]}
function toast(msg){$("toast").textContent=msg;$("toast").classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").classList.remove("show"),2300)}
function esc(s=""){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function renderBoards(){
 $("boardList").innerHTML=data.boards.map(b=>`<button class="board-link ${b.id===activeBoard?"active":""}" data-board="${b.id}"><i class="board-dot"></i><span>${esc(b.name)}</span><span class="board-number">${b.items.length}</span></button>`).join("");
 $("boardList").querySelectorAll("[data-board]").forEach(btn=>btn.onclick=()=>{saveView();activeBoard=btn.dataset.board;data.active=activeBoard;save();render()});
}
async function renderCards(){
 hideContextMenu();
 objectUrls.forEach(u=>URL.revokeObjectURL(u));objectUrls=[];
 const board=current(), q=$("searchInput").value.trim().toLowerCase();
 $("cardsLayer").innerHTML="";
 for(const item of board.items){
  const matches=!q || (item.title+" "+item.notes).toLowerCase().includes(q);
  const card=document.createElement("article");card.className="ref-card"+(matches?"":" search-dim");card.dataset.id=item.id;card.style.left=item.x+"px";card.style.top=item.y+"px";card.style.setProperty("--note-colour",item.colour||palette[0]);
  const blob=await assetGet(item.assetId);let url=blob?URL.createObjectURL(blob):"";if(url)objectUrls.push(url);
  card.innerHTML=`<div class="card-image">${url?`<img src="${url}" alt="">`:`<span class="card-placeholder">Image unavailable</span>`}</div><div class="card-meta"><div class="card-heading"><div class="card-title">${esc(item.title||"Untitled reference")}</div><button class="card-edit" title="Edit details" aria-label="Edit reference">···</button></div>${item.notes?`<div class="card-note">${esc(item.notes)}</div>`:""}<div class="card-foot"><span class="colour-chip" style="background:${item.colour||palette[0]}"></span>${item.url?`<a class="card-link" href="${esc(item.url)}" target="_blank" rel="noopener">↗ source</a>`:""}</div></div>`;
  const cardImg=card.querySelector(".card-image img");
  if(cardImg){cardImg.onload=()=>{if(cardImg.naturalWidth){item.aspectRatio=cardImg.naturalHeight/cardImg.naturalWidth;save()}applyCardScale(card,item)};if(cardImg.complete&&cardImg.naturalWidth){item.aspectRatio=cardImg.naturalHeight/cardImg.naturalWidth;applyCardScale(card,item)}}else{item.aspectRatio=item.aspectRatio||.75;applyCardScale(card,item)}
  card.querySelector(".card-edit").onclick=e=>{e.stopPropagation();openEditor(item.id)};
  card.onclick=e=>{if(e.target.closest("a,button"))return;if(!dragMoved)showContextMenu(item.id,card);dragMoved=false};
  card.ondblclick=e=>{if(e.target.closest("a,button"))return;hideContextMenu();openEditor(item.id)};
  card.onpointerdown=e=>{if(e.button!==0||e.target.closest("a,button"))return;if(spaceDown||e.pointerType==="touch"&&touchPointers.size>1)return;e.stopPropagation();dragCard=item.id;dragMoved=false;const rect=card.getBoundingClientRect();dragOffset={x:(e.clientX-rect.left)/zoom,y:(e.clientY-rect.top)/zoom,startX:e.clientX,startY:e.clientY};card.setPointerCapture(e.pointerId);card.style.zIndex=100;};
  card.onpointermove=e=>{if(dragCard!==item.id||!dragOffset)return;if(Math.hypot(e.clientX-dragOffset.startX,e.clientY-dragOffset.startY)>4&&!dragMoved){dragMoved=true;recordHistory()}if(!dragMoved)return;const pos=screenToWorld(e.clientX,e.clientY);item.x=pos.x-dragOffset.x;item.y=pos.y-dragOffset.y;card.style.left=item.x+"px";card.style.top=item.y+"px"};
  card.onpointerup=()=>{if(dragCard===item.id){if(dragMoved)save();dragCard=null;dragOffset=null;card.style.zIndex=""}};
  $("cardsLayer").appendChild(card);
 }
 $("dropHint").classList.toggle("hidden",board.items.length>0);
 $("imageCount").textContent=board.items.length+" reference"+(board.items.length===1?"":"s");renderBoards();
}
function render(){
 const b=current();$("boardTitle").textContent=b.name;$("heading").textContent=b.name;$("boardDescription").textContent=b.description||"A place for visual ideas and inspiration.";
 $("boardEyebrow").textContent="MOODBOARD / "+String(data.boards.indexOf(b)+1).padStart(2,"0");
 renderBoards();renderCards();loadView();
}
function applyTransform(){$("world").style.transform=`translate(${panX}px,${panY}px) scale(${zoom})`;$("zoomValue").textContent=Math.round(zoom*100)+"%"}
function screenToWorld(x,y){const r=$("canvasWrap").getBoundingClientRect();return{x:(x-r.left-panX)/zoom,y:(y-r.top-panY)/zoom}}
function resetView(){zoom=1;const r=$("canvasWrap").getBoundingClientRect();panX=r.width/2;panY=r.height/2;applyTransform()}
function setZoom(z,cx,cy){const r=$("canvasWrap").getBoundingClientRect(),x=cx??r.left+r.width/2,y=cy??r.top+r.height/2,wx=(x-r.left-panX)/zoom,wy=(y-r.top-panY)/zoom;zoom=clampZoom(z);panX=x-r.left-wx*zoom;panY=y-r.top-wy*zoom;applyTransform();saveView()}
async function addFiles(fileList,atX,atY){
 const files=[...fileList].filter(f=>f.type.startsWith("image/"));if(!files.length){toast("Please choose image files.");return}
 const b=current();let point=atX!=null?screenToWorld(atX,atY):(()=>{const r=$("canvasWrap").getBoundingClientRect();return screenToWorld(r.left+r.width/2,r.top+r.height/2)})();
 recordHistory();
 for(let i=0;i<files.length;i++){const f=files[i],id=uid(),assetId=uid();await assetPut(assetId,f);b.items.push({id,assetId,title:f.name.replace(/\.[^.]+$/,""),notes:"",url:"",colour:palette[0],scale:100,x:Math.round(point.x+(i%3)*245),y:Math.round(point.y+Math.floor(i/3)*245)})}
 save();await render();toast(files.length+" image"+(files.length===1?"":"s")+" added");
}
function applyItemColour(item,colour){item.colour=colour;const card=document.querySelector(`.ref-card[data-id="${item.id}"]`);if(card){card.style.setProperty("--note-colour",colour);const chip=card.querySelector(".colour-chip");if(chip)chip.style.background=colour}save()}
function showContextMenu(id,card){
 const item=current().items.find(x=>x.id===id);if(!item)return;contextItemId=id;contextScaleHistory=false;
 const menu=$("noteContextMenu"),r=card.getBoundingClientRect();menu.classList.remove("hidden");
 menu.style.left=Math.max(10,Math.min(window.innerWidth-menu.offsetWidth-10,r.left))+"px";
 menu.style.top=Math.max(10,Math.min(window.innerHeight-menu.offsetHeight-10,r.bottom+8))+"px";
 $("contextScale").value=item.scale||100;$("contextScaleValue").textContent=(item.scale||100)+"%";$("contextCustomColour").value=item.colour||palette[0];
 $("contextColourChoices").innerHTML=palette.map(c=>`<button class="colour-choice ${item.colour===c?"active":""}" data-colour="${c}" style="background:${c}" title="${c}" aria-label="Use ${c}"></button>`).join("");
 $("contextColourChoices").querySelectorAll("button").forEach(btn=>btn.onclick=()=>{recordHistory();applyItemColour(item,btn.dataset.colour);$("contextColourChoices").querySelectorAll("button").forEach(x=>x.classList.toggle("active",x===btn));$("contextCustomColour").value=btn.dataset.colour});
}
function hideContextMenu(){$("noteContextMenu").classList.add("hidden");contextItemId=null;contextScaleHistory=false}
function openEditor(id){
 const item=current().items.find(x=>x.id===id);if(!item)return;hideContextMenu();editingId=id;editingOriginalColour=item.colour||palette[0];selectedColour=item.colour||palette[0];keepEditorColour=false;
 assetGet(item.assetId).then(blob=>{if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=blob?URL.createObjectURL(blob):null;$("editPreview").src=previewUrl||""});
 $("editTitle").value=item.title||"";$("editNotes").value=item.notes||"";$("editUrl").value=item.url||"";
 $("colourChoices").innerHTML=palette.map(c=>`<button class="colour-choice ${item.colour===c?"active":""}" data-colour="${c}" style="background:${c}" title="${c}"></button>`).join("");
 $("colourChoices").querySelectorAll("button").forEach(btn=>btn.onclick=()=>selectEditorColour(btn.dataset.colour));
 $("customColour").value=selectedColour;$("customColour").oninput=e=>selectEditorColour(e.target.value);
 $("editor").style.setProperty("--editor-colour",item.colour||palette[0]);$("editor").querySelector(".editor-modal").style.background=item.colour||palette[0];
 $("noteScale").value=item.scale||100;$("scaleValue").textContent=(item.scale||100)+"%";
 $("targetBoard").innerHTML=data.boards.filter(b=>b.id!==activeBoard).map(b=>`<option value="${b.id}">${esc(b.name)}</option>`).join("");$("moveCard").disabled=!$("targetBoard").options.length;$("copyCard").disabled=!$("targetBoard").options.length;
 $("editor").classList.remove("hidden");
}
function selectEditorColour(colour){selectedColour=colour;$("colourChoices").querySelectorAll("button").forEach(x=>x.classList.toggle("active",x.dataset.colour===colour));$("customColour").value=colour;const liveCard=document.querySelector(`.ref-card[data-id="${editingId}"]`);if(liveCard)liveCard.style.setProperty("--note-colour",colour);$("editor").style.setProperty("--editor-colour",colour);$("editor").querySelector(".editor-modal").style.background=colour}
function closeEditor(){$("editor").classList.add("hidden");if(!keepEditorColour&&editingId){const liveCard=document.querySelector(`.ref-card[data-id="${editingId}"]`);const original=current().items.find(x=>x.id===editingId);if(liveCard){liveCard.style.setProperty("--note-colour",editingOriginalColour||palette[0]);if(original)applyCardScale(liveCard,original)}}keepEditorColour=false;editingOriginalColour=null;editingId=null;selectedColour=null;if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=null}}
async function pasteFromClipboard(){
 try{
  if(!navigator.clipboard?.read)throw new Error("Clipboard image access is not available in this browser.");
  const items=await navigator.clipboard.read();const files=[];
  for(const item of items){const type=item.types.find(t=>t.startsWith("image/"));if(type){const blob=await item.getType(type);files.push(new File([blob],"pasted-reference."+((type.split("/")[1]||"png").replace("jpeg","jpg")),{type}))}}
  if(!files.length){toast("No image found in the clipboard.");return}
  await addFiles(files);toast(files.length+" clipboard image"+(files.length===1?"":"s")+" added");
 }catch(err){toast(err.message||"Could not read an image from the clipboard. Try the Paste command again.");}
}
function handleClipboardPaste(e){const files=[...(e.clipboardData?.items||[])].filter(i=>i.kind==="file"&&i.type.startsWith("image/")).map(i=>i.getAsFile()).filter(Boolean);if(files.length){e.preventDefault();addFiles(files)}}
function pointerDistance(a,b){return Math.hypot(a.x-b.x,a.y-b.y)}
function installTouchGestures(){
 const canvas=$("canvasWrap");
 canvas.addEventListener("pointerdown",e=>{if(e.pointerType!=="touch")return;touchPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(touchPointers.size===2){if(dragCard){const moving=document.querySelector(`.ref-card[data-id="${dragCard}"]`);if(moving)moving.style.zIndex="";if(dragMoved)save()}dragCard=null;dragOffset=null;dragMoved=false;panning=false;const pts=[...touchPointers.values()],mid={x:(pts[0].x+pts[1].x)/2,y:(pts[0].y+pts[1].y)/2},r=canvas.getBoundingClientRect();pinchState={distance:pointerDistance(pts[0],pts[1]),zoom,worldX:(mid.x-r.left-panX)/zoom,worldY:(mid.y-r.top-panY)/zoom};hideContextMenu();e.preventDefault();e.stopPropagation()}},{capture:true});
 canvas.addEventListener("pointermove",e=>{if(e.pointerType!=="touch"||!touchPointers.has(e.pointerId))return;touchPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(touchPointers.size>=2&&pinchState){const pts=[...touchPointers.values()],mid={x:(pts[0].x+pts[1].x)/2,y:(pts[0].y+pts[1].y)/2},r=canvas.getBoundingClientRect(),dist=pointerDistance(pts[0],pts[1]);zoom=clampZoom(pinchState.zoom*(dist/Math.max(1,pinchState.distance)));panX=mid.x-r.left-pinchState.worldX*zoom;panY=mid.y-r.top-pinchState.worldY*zoom;applyTransform();e.preventDefault();e.stopPropagation()}},{capture:true});
 const end=e=>{if(e.pointerType!=="touch")return;touchPointers.delete(e.pointerId);if(touchPointers.size<2&&pinchState){pinchState=null;saveView()}};
 canvas.addEventListener("pointerup",end,{capture:true});canvas.addEventListener("pointercancel",end,{capture:true});
}
async function init(){
 await openDB();try{const durable=await stateGet();data=durable?JSON.parse(durable):(JSON.parse(localStorage.getItem("reference-room-data"))||seed())}catch{try{data=JSON.parse(localStorage.getItem("reference-room-data"))||seed()}catch{data=seed()}}
 if(!data.boards?.length)data=seed();activeBoard=data.active||data.boards[0].id;await cleanupUnusedAssets();await save();render();updateHistoryButtons();
 $("undoBtn").onclick=undo;$("redoBtn").onclick=redo;
 $("closeContextMenu").onclick=hideContextMenu;$("contextEdit").onclick=()=>{const id=contextItemId;hideContextMenu();if(id)openEditor(id)};
 $("contextScale").oninput=e=>{const item=current().items.find(x=>x.id===contextItemId);if(!item)return;if(!contextScaleHistory){recordHistory();contextScaleHistory=true}item.scale=Number(e.target.value);$("contextScaleValue").textContent=item.scale+"%";const card=document.querySelector(`.ref-card[data-id="${item.id}"]`);if(card)applyCardScale(card,item);save()};
 $("contextScale").onchange=()=>{contextScaleHistory=false};
 $("contextCustomColour").onchange=e=>{const item=current().items.find(x=>x.id===contextItemId);if(!item)return;recordHistory();applyItemColour(item,e.target.value);$("contextColourChoices").querySelectorAll("button").forEach(x=>x.classList.toggle("active",x.dataset.colour===e.target.value))};
 document.addEventListener("click",e=>{if(!e.target.closest("#noteContextMenu,.ref-card"))hideContextMenu()});installTouchGestures();
 window.addEventListener("pagehide",()=>{try{localStorage.setItem("reference-room-data",JSON.stringify(data))}catch{}});
 $("mobileMenu").onclick=()=>document.body.classList.toggle("mobile-nav-open");$("mobileScrim").onclick=()=>document.body.classList.remove("mobile-nav-open");
 $("boardList").addEventListener("click",e=>{if(e.target.closest("[data-board]"))document.body.classList.remove("mobile-nav-open")});

 $("addImages").onclick=()=>$("imageInput").click();$("pasteImages").onclick=pasteFromClipboard;document.addEventListener("paste",handleClipboardPaste);$("imageInput").onchange=e=>{addFiles(e.target.files);e.target.value=""};
 $("canvasWrap").ondragover=e=>{e.preventDefault();$("canvasWrap").classList.add("panning")};
 $("canvasWrap").ondragleave=()=> $("canvasWrap").classList.remove("panning");
 $("canvasWrap").ondrop=e=>{e.preventDefault();$("canvasWrap").classList.remove("panning");addFiles(e.dataTransfer.files,e.clientX,e.clientY)};
 $("canvasWrap").onpointerdown=e=>{if(dragCard)return;if(e.button===1||e.button===2||spaceDown||e.target===$("canvasWrap")||e.target===$("world")||e.target===$("cardsLayer")){e.preventDefault();panning=true;$("canvasWrap").classList.add("panning");dragOffset={x:e.clientX-panX,y:e.clientY-panY};$("canvasWrap").setPointerCapture(e.pointerId)}};
 $("canvasWrap").onpointermove=e=>{if(panning){panX=e.clientX-dragOffset.x;panY=e.clientY-dragOffset.y;applyTransform()}};
 $("canvasWrap").onpointerup=()=>{if(panning)saveView();panning=false;$("canvasWrap").classList.remove("panning")};$("canvasWrap").onpointercancel=()=>{panning=false;$("canvasWrap").classList.remove("panning")};
 $("canvasWrap").oncontextmenu=e=>e.preventDefault();
 $("canvasWrap").onwheel=e=>{e.preventDefault();setZoom(zoom*(e.deltaY<0?1.1:.9),e.clientX,e.clientY)};
 window.addEventListener("keydown",e=>{const typing=["INPUT","TEXTAREA","SELECT"].includes(document.activeElement.tagName);if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"&&!typing){e.preventDefault();e.shiftKey?redo():undo();return}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="y"&&!typing){e.preventDefault();redo();return}if(e.code==="Space"&&!typing){spaceDown=true;$("canvasWrap").classList.add("panning")}if(e.key==="Escape"){closeEditor();$("boardModal").classList.add("hidden");$("helpModal").classList.add("hidden");document.body.classList.remove("mobile-nav-open")}});
 window.addEventListener("keyup",e=>{if(e.code==="Space"){spaceDown=false;if(!panning)$("canvasWrap").classList.remove("panning")}});
 $("zoomIn").onclick=()=>setZoom(zoom*1.1);$("zoomOut").onclick=()=>setZoom(zoom/1.1);$("fitBoard").onclick=()=>{const b=current();if(!b.items.length){resetView();saveView();return}const layer=$("cardsLayer"),rects=b.items.map(it=>{const el=layer.querySelector(`[data-id="${it.id}"]`);return{x:it.x,y:it.y,w:el?.offsetWidth||cardBaseWidth(),h:el?.offsetHeight||300}}),minX=Math.min(...rects.map(v=>v.x)),minY=Math.min(...rects.map(v=>v.y)),maxX=Math.max(...rects.map(v=>v.x+v.w)),maxY=Math.max(...rects.map(v=>v.y+v.h)),r=$("canvasWrap").getBoundingClientRect();zoom=clampZoom(Math.min((r.width-100)/Math.max(1,maxX-minX),(r.height-100)/Math.max(1,maxY-minY)));panX=(r.width-(maxX-minX)*zoom)/2-minX*zoom;panY=(r.height-(maxY-minY)*zoom)/2-minY*zoom;applyTransform();saveView()};$("resetView").onclick=()=>{resetView();saveView()};
 $("searchInput").oninput=renderCards;
 $("themeToggle").onclick=()=>{document.body.classList.toggle("dark");localStorage.setItem("reference-room-dark",document.body.classList.contains("dark")?"1":"0")};if(localStorage.getItem("reference-room-dark")==="1")document.body.classList.add("dark");
 $("arrangeBoard").onclick=async()=>{const b=current();if(!b.items.length)return;await renderCards();const layer=$("cardsLayer");await Promise.all([...layer.querySelectorAll("img")].map(img=>img.complete?Promise.resolve():new Promise(resolve=>{img.onload=resolve;img.onerror=resolve})));await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 const entries=b.items.map(it=>{const el=layer.querySelector(`[data-id="${it.id}"]`);return{item:it,w:Math.max(cardBaseWidth(),el?.offsetWidth||cardBaseWidth()),h:el?.offsetHeight||300}}).sort((a,b)=>b.h-a.h);
 const area=entries.reduce((s,e)=>s+e.w*e.h,0),base=Math.sqrt(area),candidates=[.72,.82,.92,1,1.08,1.18,1.3,1.45,1.62].map(v=>base*v);let best=null;
 for(const target of candidates){let rows=[],row=[],rw=0;for(const e of entries){if(row.length&&rw+e.w>target){rows.push(row);row=[];rw=0}row.push(e);rw+=e.w}if(row.length)rows.push(row);let y=0,maxW=0;for(const rr of rows){let x=0;for(const e of rr){x+=e.w}maxW=Math.max(maxW,x);y+=Math.max(...rr.map(e=>e.h))}const score=maxW*y+Math.abs(Math.log(Math.max(.01,maxW/y)))*area*.12;if(!best||score<best.score)best={rows,maxW,totalH:y,score}}
 recordHistory();let y=0,minX=Infinity,minY=0,maxX=0,maxY=0;for(const rr of best.rows){let x=0,rowH=Math.max(...rr.map(e=>e.h));for(const e of rr){e.item.x=x;e.item.y=y;x+=e.w}maxX=Math.max(maxX,x);y+=rowH;maxY=y}
 const cx=maxX/2,cy=maxY/2;for(const e of entries){e.item.x-=cx;e.item.y-=cy}
 const r=$("canvasWrap").getBoundingClientRect();zoom=clampZoom(Math.min((r.width-90)/Math.max(1,maxX),(r.height-90)/Math.max(1,maxY)));panX=r.width/2;panY=r.height/2;save();saveView();renderCards();applyTransform();toast("References packed and centred")};
 $("deleteBoard").onclick=()=>{const b=current();if(data.boards.length<=1){toast("You need to keep at least one board.");return}if(!confirm(`Delete board “${b.name}” and its ${b.items.length} references? You can undo this until the app is closed.`))return;recordHistory();data.boards=data.boards.filter(x=>x.id!==b.id);activeBoard=data.boards[0].id;data.active=activeBoard;save();render();toast("Board deleted")};
 $("addBoard").onclick=()=>$("boardModal").classList.remove("hidden");$("closeBoardModal").onclick=()=>$("boardModal").classList.add("hidden");
 $("createBoard").onclick=()=>{const name=$("newBoardName").value.trim();if(!name){toast("Give your board a name first.");return}recordHistory();const b={id:uid(),name,description:$("newBoardDesc").value.trim(),items:[]};data.boards.push(b);activeBoard=b.id;data.active=activeBoard;$("newBoardName").value="";$("newBoardDesc").value="";$("boardModal").classList.add("hidden");save();resetView();saveView();render()};
 $("closeEditor").onclick=closeEditor;$("noteScale").oninput=e=>{
  const value=Math.max(20,Math.min(500,Number(e.target.value)||100));
  $("scaleValue").textContent=value+"%";
  const liveCard=document.querySelector(`.ref-card[data-id="${editingId}"]`);
  const img=liveCard?.querySelector(".card-image img");
  if(liveCard){const item=current().items.find(x=>x.id===editingId);if(item){const previewItem={...item,scale:value};if(img?.naturalWidth)previewItem.aspectRatio=img.naturalHeight/img.naturalWidth;applyCardScale(liveCard,previewItem)}}
};
 $("saveCard").onclick=()=>{recordHistory();const item=current().items.find(x=>x.id===editingId);if(!item)return;item.title=$("editTitle").value.trim()||"Untitled reference";item.notes=$("editNotes").value.trim();let url=$("editUrl").value.trim();if(url&&!/^https?:\/\//i.test(url))url="https://"+url;item.url=url;item.colour=selectedColour||item.colour;item.scale=Number($("noteScale").value)||100;keepEditorColour=true;save();closeEditor();renderCards();toast("Reference updated")};
 $("moveCard").onclick=()=>transferCard(false);$("copyCard").onclick=()=>transferCard(true);
 async function transferCard(copy){recordHistory();const source=current(),item=source.items.find(x=>x.id===editingId),target=data.boards.find(b=>b.id===$("targetBoard").value);if(!item||!target)return;const clone={...item,id:uid(),x:0,y:0};if(copy){const newAssetId=uid(),blob=await assetGet(item.assetId);if(blob)await assetPut(newAssetId,blob);clone.assetId=newAssetId}target.items.push(clone);if(!copy)source.items.splice(source.items.indexOf(item),1);save();closeEditor();render();toast(copy?"Reference copied to board":"Reference moved to board")}
 $("deleteCard").onclick=async()=>{if(!editingId||!confirm("Delete this reference?"))return;recordHistory();const b=current(),i=b.items.findIndex(x=>x.id===editingId);if(i>=0){b.items.splice(i,1)}save();closeEditor();renderBoards();renderCards();toast("Reference deleted")};
 $("helpBtn").onclick=()=>$("helpModal").classList.remove("hidden");$("closeHelp").onclick=$("doneHelp").onclick=()=>$("helpModal").classList.add("hidden");
 $("exportData").onclick=async()=>{const out={version:1,boards:[]};for(const b of data.boards){const nb={...b,items:[]};for(const it of b.items){const blob=await assetGet(it.assetId);let base64="";if(blob)base64=await new Promise(res=>{const r=new FileReader();r.onload=()=>res(r.result);r.readAsDataURL(blob)});nb.items.push({...it,imageData:base64})}out.boards.push(nb)}const a=document.createElement("a"),url=URL.createObjectURL(new Blob([JSON.stringify(out)],{type:"application/json"}));a.href=url;a.download="reference-room-backup.json";a.click();URL.revokeObjectURL(url);toast("Backup exported")};
 $("importData").onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const incoming=JSON.parse(await f.text());if(!Array.isArray(incoming.boards))throw Error();recordHistory();for(const b of incoming.boards){for(const it of b.items||[]){if(it.imageData){const blob=await (await fetch(it.imageData)).blob();await assetPut(it.assetId,blob);delete it.imageData}}}data=incoming;activeBoard=data.boards[0]?.id;data.active=activeBoard;save();render();toast("Backup imported")}catch{toast("That backup file could not be read.")}e.target.value=""};
 if("serviceWorker" in navigator)navigator.serviceWorker.register("service-worker.js").catch(()=>{});
}
init().catch(err=>{console.error(err);toast("Could not initialise local storage. Try a normal browser tab.")});
})();