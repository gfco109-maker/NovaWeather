
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
let deferredPrompt=null;
let globe=null, heroGlobe=null;

const map=L.map("map2d").setView([28,10],2);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:18,attribution:"© OpenStreetMap"}).addTo(map);

const layers={earthquake:L.layerGroup().addTo(map),natural:L.layerGroup().addTo(map),weather:L.layerGroup().addTo(map),radar:null};

let state={place:null,weather:null,air:null,quakes:[],events:[],radarFrames:[],radarIndex:0,radarPlaying:false,radarTimer:null,radarHost:"",mapMode:"2d",favorites:JSON.parse(localStorage.getItem("novaFavorites")||'["München","Nürnberg","Berlin","Tokio"]')};

async function getJSON(url){const r=await fetch(url);if(!r.ok)throw new Error("API-Fehler "+r.status);return r.json()}
function fmt(n,d=0){if(n===null||n===undefined||Number.isNaN(Number(n)))return "–";return Number(n).toLocaleString("de-DE",{minimumFractionDigits:d,maximumFractionDigits:d})}
function row(label,value){return `<div class="detail-row"><span>${label}</span><strong>${value}</strong></div>`}
function weatherInfo(code){const m={0:["☀️","Klar"],1:["🌤️","Überwiegend klar"],2:["⛅","Teilweise bewölkt"],3:["☁️","Bewölkt"],45:["🌫️","Nebel"],48:["🌫️","Reifnebel"],51:["🌦️","Leichter Nieselregen"],53:["🌦️","Nieselregen"],55:["🌧️","Starker Nieselregen"],61:["🌦️","Leichter Regen"],63:["🌧️","Regen"],65:["🌧️","Starker Regen"],71:["🌨️","Leichter Schnee"],73:["🌨️","Schnee"],75:["❄️","Starker Schnee"],80:["🌦️","Schauer"],81:["🌧️","Regenschauer"],82:["⛈️","Starke Schauer"],95:["⛈️","Gewitter"]};return m[code]||["◌","Unbekannt"]}
function quakeColor(m){return m>=6?"#ff1f3c":m>=5?"#ff6c2f":m>=4?"#f5b52e":"#f24f62"}
function aqiLabel(a){return a<=20?"Sehr gut":a<=40?"Gut":a<=60?"Mäßig":a<=80?"Schlecht":a<=100?"Sehr schlecht":"Extrem"}

function initHeroGlobe(){
  heroGlobe=Globe()($("#heroGlobe"))
    .globeImageUrl("https://unpkg.com/three-globe/example/img/earth-blue-marble.jpg")
    .bumpImageUrl("https://unpkg.com/three-globe/example/img/earth-topology.png")
    .backgroundImageUrl("https://unpkg.com/three-globe/example/img/night-sky.png");
  heroGlobe.controls().autoRotate=true;heroGlobe.controls().autoRotateSpeed=.55;
}

async function geocode(name){const d=await getJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=de&format=json`);if(!d.results?.length)throw new Error("Ort nicht gefunden");return d.results[0]}

async function loadLocation(place){
  const {latitude:lat,longitude:lon}=place;
  const weatherURL=`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,rain,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m&hourly=temperature_2m,precipitation_probability,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,daylight_duration,sunshine_duration,uv_index_max,precipitation_probability_max,wind_speed_10m_max&forecast_days=7&timezone=auto`;
  const airURL=`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=european_aqi,pm10,pm2_5,nitrogen_dioxide,ozone,sulphur_dioxide,carbon_monoxide,dust&timezone=auto`;
  const [weather,air]=await Promise.all([getJSON(weatherURL),getJSON(airURL)]);
  state.place=place;state.weather=weather;state.air=air;renderLocation();
}
async function loadGlobal(){const [q,e]=await Promise.all([getJSON("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson"),getJSON("https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=120")]);state.quakes=q.features||[];state.events=e.events||[];renderGlobal()}
async function loadRadar(){const d=await getJSON("https://api.rainviewer.com/public/weather-maps.json");state.radarHost=d.host||"https://tilecache.rainviewer.com";state.radarFrames=[...(d.radar?.past||[]),...(d.radar?.nowcast||[])];state.radarIndex=Math.max(0,(d.radar?.past||[]).length-1);$("#radarSlider").max=Math.max(0,state.radarFrames.length-1);updateRadarLayer()}

function updateRadarLayer(){
  if(!state.radarFrames.length)return;
  const frame=state.radarFrames[state.radarIndex],opacity=+$("#radarOpacity").value/100,tile=`${state.radarHost}${frame.path}/256/{z}/{x}/{y}/2/1_1.png`;
  if(layers.radar)map.removeLayer(layers.radar);
  layers.radar=L.tileLayer(tile,{opacity,zIndex:250,maxNativeZoom:7,maxZoom:18,attribution:"RainViewer"});
  if($('[data-layer="radar"]').checked)layers.radar.addTo(map);
  $("#radarSlider").value=state.radarIndex;$("#radarFrameLabel").textContent=new Date(frame.time*1000).toLocaleString("de-DE");
}
function playRadar(){state.radarPlaying=!state.radarPlaying;$("#radarPlay").textContent=state.radarPlaying?"⏸ Pause":"▶ Abspielen";clearInterval(state.radarTimer);if(state.radarPlaying)state.radarTimer=setInterval(()=>{state.radarIndex=(state.radarIndex+1)%state.radarFrames.length;updateRadarLayer()},850)}

function renderLocation(){
  const p=state.place,w=state.weather.current,a=state.air.current,[icon,text]=weatherInfo(w.weather_code);
  $("#metricLocation").textContent=p.name;$("#metricCountry").textContent=p.country||"";$("#metricTemp").textContent=fmt(w.temperature_2m,1)+" °C";$("#metricRain").textContent=fmt(w.rain??w.precipitation,1);$("#metricAqi").textContent=a.european_aqi??"–";
  $("#weatherTitle").textContent=`${p.name}, ${p.country||""}`;$("#weatherIcon").textContent=icon;$("#weatherTemp").textContent=fmt(w.temperature_2m,1)+" °C";$("#weatherText").textContent=text;
  const details=[["Gefühlt",fmt(w.apparent_temperature,1)+" °C"],["Luftfeuchte",fmt(w.relative_humidity_2m)+" %"],["Bewölkung",fmt(w.cloud_cover)+" %"],["Regen",fmt(w.rain??w.precipitation,1)+" mm"],["Wind",fmt(w.wind_speed_10m,1)+" km/h"],["Böen",fmt(w.wind_gusts_10m,1)+" km/h"],["Luftdruck",fmt(w.pressure_msl)+" hPa"],["Windrichtung",fmt(w.wind_direction_10m)+"°"]];
  $("#weatherDetails").innerHTML=details.map(x=>row(...x)).join("");$("#weatherModuleDetails").innerHTML=$("#weatherDetails").innerHTML;
  const aqi=a.european_aqi??0;$("#aqValue").textContent=aqi;$("#aqText").textContent=aqiLabel(aqi);$("#aqRing").style.setProperty("--score",Math.min(100,aqi));
  $("#airDetails").innerHTML=[["PM2,5",fmt(a.pm2_5,1)+" µg/m³"],["PM10",fmt(a.pm10,1)+" µg/m³"],["NO₂",fmt(a.nitrogen_dioxide,1)+" µg/m³"],["Ozon",fmt(a.ozone,1)+" µg/m³"],["SO₂",fmt(a.sulphur_dioxide,1)+" µg/m³"]].map(x=>row(...x)).join("");
  const d=state.weather.daily;$("#sunDetails").innerHTML=[["Sonnenaufgang",new Date(d.sunrise[0]).toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"})],["Sonnenuntergang",new Date(d.sunset[0]).toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"})],["Tageslicht",fmt(d.daylight_duration[0]/3600,1)+" h"],["Sonnenschein",fmt(d.sunshine_duration[0]/3600,1)+" h"],["UV-Maximum",fmt(d.uv_index_max[0],1)]].map(x=>row(...x)).join("");
  layers.weather.clearLayers();L.circleMarker([p.latitude,p.longitude],{radius:9,color:"#2bc0d6",fillColor:"#2bc0d6",fillOpacity:.85}).addTo(layers.weather).bindPopup(`<b>${p.name}</b><br>${fmt(w.temperature_2m,1)} °C`);
  map.setView([p.latitude,p.longitude],7);if(globe)globe.pointOfView({lat:p.latitude,lng:p.longitude,altitude:1.7},900);
  renderForecast();drawHourlyChart();renderReports();updateGlobeData();renderFavorites();
}

function renderForecast(){const d=state.weather.daily;$("#forecastGrid").innerHTML=d.time.map((date,i)=>{const [icon,text]=weatherInfo(d.weather_code[i]);return `<article class="forecast-card"><strong>${new Date(date).toLocaleDateString("de-DE",{weekday:"short"})}</strong><div class="icon">${icon}</div><span>${fmt(d.temperature_2m_max[i])}° / ${fmt(d.temperature_2m_min[i])}°</span><small>${text}</small><small>Regen ${fmt(d.precipitation_probability_max[i])}%</small></article>`}).join("")}

function renderGlobal(){
  $("#metricQuakes").textContent=state.quakes.length;$("#metricEvents").textContent=state.events.length;layers.earthquake.clearLayers();layers.natural.clearLayers();
  state.quakes.forEach(q=>{const [lon,lat,depth]=q.geometry.coordinates,p=q.properties,c=quakeColor(p.mag||0);L.circleMarker([lat,lon],{radius:Math.max(4,(p.mag||2)*1.8),color:c,fillColor:c,fillOpacity:.66}).addTo(layers.earthquake)});
  state.events.forEach(e=>{const g=e.geometry?.at(-1);if(g?.type==="Point")L.circleMarker([g.coordinates[1],g.coordinates[0]],{radius:7,color:"#f29b40",fillColor:"#f29b40",fillOpacity:.75}).addTo(layers.natural)});
  $("#quakeList").innerHTML=state.quakes.slice(0,35).map(q=>{const p=q.properties,d=q.geometry.coordinates[2];return `<article class="event"><span class="badge">M ${fmt(p.mag,1)}</span><h3>${p.place||"Unbekannt"}</h3><p>${new Date(p.time).toLocaleString("de-DE")} · ${fmt(d,1)} km tief</p></article>`}).join("");
  $("#naturalList").innerHTML=state.events.slice(0,35).map(e=>`<article class="event"><span class="badge">${e.categories?.map(c=>c.title).join(", ")||"Natur"}</span><h3>${e.title}</h3></article>`).join("");
  renderReports();updateGlobeData();
}
function initGlobe(){
  const el=$("#globe3d");
  globe=Globe()(el).globeImageUrl("https://unpkg.com/three-globe/example/img/earth-blue-marble.jpg").bumpImageUrl("https://unpkg.com/three-globe/example/img/earth-topology.png").backgroundImageUrl("https://unpkg.com/three-globe/example/img/night-sky.png").pointLat("lat").pointLng("lng").pointRadius("size").pointColor("color").pointLabel("label").width(el.clientWidth).height(el.clientHeight);
  globe.controls().autoRotate=$("#autoRotate").checked;globe.controls().autoRotateSpeed=.35;updateGlobeData();
}
function updateGlobeData(){if(!globe)return;const pts=[];state.quakes.slice(0,150).forEach(q=>pts.push({lat:q.geometry.coordinates[1],lng:q.geometry.coordinates[0],size:.2,color:quakeColor(q.properties.mag||0),label:q.properties.place||"Erdbeben"}));state.events.slice(0,100).forEach(e=>{const g=e.geometry?.at(-1);if(g?.type==="Point")pts.push({lat:g.coordinates[1],lng:g.coordinates[0],size:.25,color:"#f29b40",label:e.title})});if(state.place)pts.push({lat:state.place.latitude,lng:state.place.longitude,size:.32,color:"#2bc0d6",label:state.place.name});globe.pointsData(pts)}

function switchMapMode(mode){state.mapMode=mode;$$(".map-view").forEach(v=>v.classList.remove("active"));$$("[data-map-mode]").forEach(b=>b.classList.toggle("active",b.dataset.mapMode===mode));if(mode==="2d"){ $("#map2d").classList.add("active");$("#radarControls").style.display="grid";setTimeout(()=>map.invalidateSize(),50)}else{$("#globe3d").classList.add("active");$("#radarControls").style.display="none";if(!globe)initGlobe();setTimeout(()=>globe.width($("#globe3d").clientWidth).height($("#globe3d").clientHeight),50)}}

function drawHourlyChart(){
  const c=$("#hourlyChart"),ctx=c.getContext("2d"),w=c.width,h=c.height;
  ctx.clearRect(0,0,w,h);ctx.fillStyle="#081321";ctx.fillRect(0,0,w,h);
  const hr=state.weather.hourly,now=Date.now();
  const rows=hr.time.map((t,i)=>({t:new Date(t),temp:hr.temperature_2m[i],rain:hr.precipitation_probability[i],wind:hr.wind_speed_10m[i]})).filter(x=>x.t.getTime()>=now-3600000).slice(0,24);
  if(!rows.length)return;
  const pad={l:54,r:54,t:18,b:34},gw=w-pad.l-pad.r,gh=h-pad.t-pad.b;
  const maxT=Math.max(...rows.map(x=>x.temp))+2,minT=Math.min(...rows.map(x=>x.temp))-2;
  const maxWind=Math.max(40,...rows.map(x=>x.wind));
  const x=i=>pad.l+gw*i/(rows.length-1);

  ctx.strokeStyle="#1d3047";ctx.font="11px Inter,Arial,sans-serif";ctx.textBaseline="middle";
  for(let i=0;i<=4;i++){
    const y=pad.t+gh*i/4;
    ctx.beginPath();ctx.moveTo(pad.l,y);ctx.lineTo(w-pad.r,y);ctx.stroke();
    ctx.fillStyle="#5f7793";
    ctx.textAlign="right";ctx.fillText(fmt(maxT-(maxT-minT)*i/4,0)+"°C",pad.l-8,y);
    ctx.textAlign="left";ctx.fillText(fmt(100-100*i/4,0)+"%",w-pad.r+8,y);
  }
  ctx.textAlign="center";ctx.textBaseline="top";ctx.fillStyle="#5f7793";
  rows.forEach((r,i)=>{if(i%3===0||i===rows.length-1)ctx.fillText(r.t.toLocaleTimeString("de-DE",{hour:"2-digit"})+" Uhr",x(i),h-pad.b+8)});

  function draw(vals,min,max,color){
    ctx.beginPath();
    vals.forEach((v,i)=>{const y=pad.t+gh-(v-min)/(max-min||1)*gh;i?ctx.lineTo(x(i),y):ctx.moveTo(x(i),y)});
    ctx.strokeStyle=color;ctx.lineWidth=3;ctx.lineJoin="round";ctx.stroke();
    ctx.fillStyle=color;
    vals.forEach((v,i)=>{const y=pad.t+gh-(v-min)/(max-min||1)*gh;ctx.beginPath();ctx.arc(x(i),y,2.6,0,Math.PI*2);ctx.fill()});
  }
  draw(rows.map(r=>r.temp),minT,maxT,"#3a8cff");
  draw(rows.map(r=>r.rain),0,100,"#2bc0d6");
  draw(rows.map(r=>r.wind),0,maxWind,"#9565e6");

  $("#hourlyValues").innerHTML=rows.filter((r,i)=>i%2===0).map(r=>`<div class="hour-cell"><span>${r.t.toLocaleTimeString("de-DE",{hour:"2-digit"})} Uhr</span><strong>${fmt(r.temp,0)}°C</strong><em>${fmt(r.rain,0)}% Regen · ${fmt(r.wind,0)} km/h</em></div>`).join("");
}

function windLabel(kmh){return kmh<20?"schwacher bis mäßiger Wind":kmh<40?"mäßiger bis frischer Wind":kmh<60?"starker bis stürmischer Wind":"Sturm"}
function dominantPollutant(a){
  const thresholds={pm2_5:15,pm10:45,nitrogen_dioxide:25,ozone:100,sulphur_dioxide:40};
  const labels={pm2_5:"Feinstaub (PM2,5)",pm10:"Feinstaub (PM10)",nitrogen_dioxide:"Stickstoffdioxid",ozone:"Ozon",sulphur_dioxide:"Schwefeldioxid"};
  let best=null,bestRatio=-1;
  for(const k in thresholds){const v=a[k];if(v==null)continue;const r=v/thresholds[k];if(r>bestRatio){bestRatio=r;best=k}}
  return best?{label:labels[best],ratio:bestRatio}:null;
}
function topEventCategories(events,n=3){
  const counts={};
  events.forEach(e=>(e.categories||[]).forEach(c=>{counts[c.title]=(counts[c.title]||0)+1}));
  return Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,n);
}

function renderReports(){
  if(!state.place||!state.weather||!state.air)return;
  const w=state.weather.current,a=state.air.current,d=state.weather.daily,p=state.place;
  const [icon,text]=weatherInfo(w.weather_code);
  const aqi=a.european_aqi??0;
  const severe=state.quakes.filter(q=>(q.properties.mag||0)>=6).length;
  const moderate=state.quakes.filter(q=>(q.properties.mag||0)>=4.5&&(q.properties.mag||0)<6).length;
  const strongest=state.quakes.reduce((m,q)=>(!m||(q.properties.mag||0)>(m.properties.mag||0))?q:m,null);
  const pollutant=dominantPollutant(a);
  const topCats=topEventCategories(state.events);

  const sections=[];

  sections.push(`<strong>${p.name}${p.country?", "+p.country:""}: aktuelles Lagebild</strong><br>${icon} ${text}, ${fmt(w.temperature_2m,1)} °C (gefühlt ${fmt(w.apparent_temperature,1)} °C). Luftfeuchte ${fmt(w.relative_humidity_2m)} %, Bewölkung ${fmt(w.cloud_cover)} %. ${windLabel(w.wind_speed_10m)} aus ${fmt(w.wind_direction_10m)}° mit ${fmt(w.wind_speed_10m,1)} km/h, Böen bis ${fmt(w.wind_gusts_10m,1)} km/h. Niederschlag aktuell ${fmt(w.rain??w.precipitation,1)} mm bei Luftdruck ${fmt(w.pressure_msl)} hPa.`);

  if(d?.time?.length>1){
    const todayMax=d.temperature_2m_max[0],todayMin=d.temperature_2m_min[0],tomorrowMax=d.temperature_2m_max[1],tomorrowMin=d.temperature_2m_min[1];
    const trend=tomorrowMax>todayMax+1?"ein Anstieg":tomorrowMax<todayMax-1?"ein Rückgang":"eine ähnliche Lage wie heute";
    sections.push(`<strong>Kurzfristige Entwicklung</strong><br>Heute liegt die Spanne bei ${fmt(todayMin,0)}° bis ${fmt(todayMax,0)}°C, morgen zeichnet sich ${trend} auf ${fmt(tomorrowMin,0)}° bis ${fmt(tomorrowMax,0)}°C ab. Die Regenwahrscheinlichkeit für morgen liegt bei ${fmt(d.precipitation_probability_max[1])} %, der UV-Index heute erreicht ${fmt(d.uv_index_max[0],1)}. Sonnenaufgang ${new Date(d.sunrise[0]).toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"})} Uhr, Sonnenuntergang ${new Date(d.sunset[0]).toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"})} Uhr, ${fmt(d.daylight_duration[0]/3600,1)} Stunden Tageslicht.`);
  }

  sections.push(`<strong>Luftqualität</strong><br>Der europäische Luftqualitätsindex liegt bei ${aqi} (${aqiLabel(aqi)}). PM2,5: ${fmt(a.pm2_5,1)} µg/m³, PM10: ${fmt(a.pm10,1)} µg/m³, NO₂: ${fmt(a.nitrogen_dioxide,1)} µg/m³, Ozon: ${fmt(a.ozone,1)} µg/m³, SO₂: ${fmt(a.sulphur_dioxide,1)} µg/m³.${pollutant&&pollutant.ratio>1?` Hauptbelastung derzeit durch ${pollutant.label}, mit einem Wert über dem üblichen Referenzniveau.`:" Alle gemessenen Werte liegen im unauffälligen Bereich."}`);

  sections.push(`<strong>Globale Lage: Erdbeben & Naturereignisse</strong><br>In den letzten 24 Stunden wurden weltweit ${state.quakes.length} Erdbeben ab Magnitude 2,5 erfasst, davon ${moderate} im Bereich M 4,5–5,9 und ${severe} ab M 6,0.${strongest?` Das stärkste registrierte Beben erreichte M ${fmt(strongest.properties.mag,1)} bei ${strongest.properties.place||"unbekanntem Ort"}.`:""} NASA EONET listet aktuell ${state.events.length} offene Naturereignisse weltweit${topCats.length?`, angeführt von den Kategorien ${topCats.map(([t,c])=>`${t} (${c})`).join(", ")}.`:"."}`);

  const tips=[];
  if((state.weather.daily?.precipitation_probability_max?.[0]??0)>=50)tips.push("Regenschirm einplanen");
  if((d?.uv_index_max?.[0]??0)>=6)tips.push("Sonnenschutz empfohlen");
  if(aqi>=60)tips.push("bei Empfindlichkeit körperliche Anstrengung im Freien reduzieren");
  if(w.wind_gusts_10m>=50)tips.push("mit stärkeren Windböen rechnen");
  sections.push(`<strong>NOVA-Einschätzung</strong><br>${tips.length?tips.map(t=>t[0].toUpperCase()+t.slice(1)).join(". ")+"." :"Keine besonderen Auffälligkeiten – die Lage vor Ort ist derzeit unkritisch."}`);

  const report=sections.join("<br><br>");
  $("#analysisText").innerHTML=report;$("#aiFullReport").innerHTML=report;
  $("#globalStats").innerHTML=[["Erdbeben 24 h",state.quakes.length],["Ab M 6",severe],["Naturereignisse",state.events.length]].map(x=>row(...x)).join("");
  $("#localStats").innerHTML=[["Ort",state.place.name],["Temperatur",fmt(w.temperature_2m,1)+" °C"],["Regen",fmt(w.rain??w.precipitation,1)+" mm"],["AQI",a.european_aqi??"–"],["Wind",fmt(w.wind_speed_10m,1)+" km/h"]].map(x=>row(...x)).join("");
}
function renderFavorites(){$("#favoritesList").innerHTML=state.favorites.map(f=>`<button class="favorite-chip" data-favorite="${f}"><i>★</i>${f}</button>`).join("");$$("[data-favorite]").forEach(b=>b.onclick=()=>searchPlace(b.dataset.favorite))}
function saveFavorites(){localStorage.setItem("novaFavorites",JSON.stringify(state.favorites));renderFavorites()}

async function searchPlace(name){$("#systemStatus").textContent="● Live-Abfrage läuft";try{const p=await geocode(name);await loadLocation(p);$("#mainSearch").value=p.name;$("#systemStatus").textContent="● Live-Daten verbunden"}catch(e){$("#systemStatus").textContent="● Fehler";alert(e.message)}}

function switchModule(name){$$(".module").forEach(m=>m.classList.remove("active"));$("#module-"+name).classList.add("active");$$(".nav").forEach(n=>n.classList.toggle("active",n.dataset.module===name));$("#sidebar").classList.remove("open");if(name==="earth")setTimeout(()=>map.invalidateSize(),50)}

function bind(){
  $("#enterButton").onclick=()=>{$("#hero").classList.add("hidden");$("#app").classList.remove("hidden");setTimeout(()=>map.invalidateSize(),50)};
  $("#menuBtn").onclick=()=>$("#sidebar").classList.toggle("open");
  $$(".nav").forEach(n=>n.onclick=()=>switchModule(n.dataset.module));
  $("#mainSearchBtn").onclick=()=>{const v=$("#mainSearch").value.trim();if(v)searchPlace(v)};
  $("#mainSearch").onkeydown=e=>{if(e.key==="Enter")$("#mainSearchBtn").click()};
  $$(".quick button").forEach(b=>b.onclick=()=>searchPlace(b.textContent));
  $$("[data-map-mode]").forEach(b=>b.onclick=()=>switchMapMode(b.dataset.mapMode));
  $$("[data-layer]").forEach(cb=>cb.onchange=()=>{const n=cb.dataset.layer,l=layers[n];if(n==="radar"){if(l)(cb.checked?l.addTo(map):map.removeLayer(l))}else if(l)(cb.checked?l.addTo(map):map.removeLayer(l));updateGlobeData()});
  $("#radarPrev").onclick=()=>{state.radarIndex=Math.max(0,state.radarIndex-1);updateRadarLayer()};$("#radarNext").onclick=()=>{state.radarIndex=Math.min(state.radarFrames.length-1,state.radarIndex+1);updateRadarLayer()};$("#radarPlay").onclick=playRadar;$("#radarSlider").oninput=e=>{state.radarIndex=+e.target.value;updateRadarLayer()};$("#radarOpacity").oninput=updateRadarLayer;
  $("#autoRotate").onchange=e=>{if(globe)globe.controls().autoRotate=e.target.checked};
  $("#fullscreenBtn").onclick=()=>document.querySelector(".map-panel").requestFullscreen?.();
  $("#addFavoriteBtn").onclick=()=>{if(!state.place)return;const n=state.place.name;if(!state.favorites.includes(n)){state.favorites.push(n);saveFavorites()}};
  $("#clearFavoritesBtn").onclick=()=>{state.favorites=[];saveFavorites()};
  $("#copyReportBtn").onclick=()=>navigator.clipboard.writeText($("#aiFullReport").innerText).then(()=>alert("Bericht kopiert."));
  $("#refreshBtn").onclick=async()=>{await Promise.all([loadGlobal(),loadRadar(),state.place?loadLocation(state.place):Promise.resolve()])};
  $("#locateBtn").onclick=()=>navigator.geolocation?.getCurrentPosition(async p=>loadLocation({name:"Mein Standort",country:"",latitude:p.coords.latitude,longitude:p.coords.longitude}),()=>alert("Standortfreigabe nicht erteilt."));
  window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferredPrompt=e;$("#installButton").classList.remove("hidden")});
  $("#installButton").onclick=async()=>{if(deferredPrompt){deferredPrompt.prompt();await deferredPrompt.userChoice;deferredPrompt=null;$("#installButton").classList.add("hidden")}};
}
document.addEventListener("DOMContentLoaded",async()=>{initHeroGlobe();bind();renderFavorites();try{await Promise.all([searchPlace("München"),loadGlobal(),loadRadar()]);$("#systemStatus").textContent="● Live-Daten verbunden"}catch(e){$("#systemStatus").textContent="● Teilweise verbunden"}if("serviceWorker"in navigator)navigator.serviceWorker.register("service-worker.js").catch(()=>{})});
