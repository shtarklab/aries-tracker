(function(){const t=document.createElement("link").relList;if(t&&t.supports&&t.supports("modulepreload"))return;for(const o of document.querySelectorAll('link[rel="modulepreload"]'))s(o);new MutationObserver(o=>{for(const a of o)if(a.type==="childList")for(const i of a.addedNodes)i.tagName==="LINK"&&i.rel==="modulepreload"&&s(i)}).observe(document,{childList:!0,subtree:!0});function n(o){const a={};return o.integrity&&(a.integrity=o.integrity),o.referrerPolicy&&(a.referrerPolicy=o.referrerPolicy),o.crossOrigin==="use-credentials"?a.credentials="include":o.crossOrigin==="anonymous"?a.credentials="omit":a.credentials="same-origin",a}function s(o){if(o.ep)return;o.ep=!0;const a=n(o);fetch(o.href,a)}})();const re="https://fullnode.mainnet.aptoslabs.com/v1",M="0x9770fa9c725cbd97eb50b2be5f7416efdfd1f1554beb0750d4dae4c64e860da3",Te={[`${M}::fa_to_coin_wrapper::WrappedUSDT`]:{symbol:"USDT",name:"USDT",decimals:6,color:"#26A17B",icon:"usdt"},"0xf22bede237a07e121b56d91a491eb7bcdfd1f5907926a9e58338f964a01b17fa::asset::USDT":{symbol:"USDT",name:"USDT",decimals:6,color:"#26A17B",icon:"usdt"},"0xf22bede237a07e121b56d91a491eb7bcdfd1f5907926a9e58338f964a01b17fa::asset::USDC":{symbol:"USDC",name:"USD Coin",decimals:6,color:"#2775CA",icon:"💲"},"0x1::aptos_coin::AptosCoin":{symbol:"APT",name:"Aptos",decimals:8,color:"#2ED4A9",icon:"⚡"},"0xf22bede237a07e121b56d91a491eb7bcdfd1f5907926a9e58338f964a01b17fa::asset::WETH":{symbol:"WETH",name:"Wrapped Ethereum",decimals:6,color:"#627EEA",icon:"💎"}};function R(e){if(Te[e])return{...Te[e],type:e};const t=(e==null?void 0:e.split("::"))||[],n=t[t.length-1]||"UNKNOWN",s=n.replace(/^Wrapped/,"")||n;return{type:e,symbol:s,name:s,decimals:6,color:"#888888",icon:"🪙"}}async function xe(e,t=[],n=[]){const s=await fetch(`${re}/view`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({function:e,type_arguments:t,arguments:n})});if(!s.ok){const o=await s.text();throw new Error(`View ${e} failed (${s.status}): ${o}`)}return s.json()}async function Pe(e,t){const n=await fetch(`${re}/accounts/${e}/resource/${encodeURIComponent(t)}`);return n.ok?n.json():null}async function Ve(e,t,n,s){const o=await fetch(`${re}/tables/${e}/item`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({key_type:t,value_type:n,key:s})});return o.ok?o.json():null}async function Ge(e){var t;try{const n=await xe(`${M}::reserve::reserve_state`,[e],[]);return n&&n[0]?n[0]:null}catch(n){return console.warn(`Reserve state failed for ${e}:`,(t=n.message)==null?void 0:t.slice(0,100)),null}}async function ze(e){try{const t=await xe(`${M}::profile::is_registered`,[],[e]);return t&&t[0]===!0}catch{return!1}}async function Xe(e){var s;const t=await Pe(e,`${M}::profile::Profiles`);return t!=null&&t.data?(((s=t.data.profile_signers)==null?void 0:s.data)||[]).map(o=>{var a;return{profileName:o.key,profileAddress:(a=o.value)==null?void 0:a.account}}):[]}function $e(e){if(!e)return"";const t=e.startsWith("0x")?e.slice(2):e;let n="";for(let s=0;s<t.length;s+=2)n+=String.fromCharCode(parseInt(t.substr(s,2),16));return n}function Ze(e){const t=e.account_address,n=$e(e.module_name),s=$e(e.struct_name);return`${t}::${n}::${s}`}async function Qe(e){var l,d,f,g,S,m;const t=await Pe(e,`${M}::profile::Profile`);if(!(t!=null&&t.data))return[];const n=t.data.deposited_reserves;if(!n)return[];const s=(d=(l=n.inner)==null?void 0:l.inner)==null?void 0:d.handle,o=Number(((f=n.inner)==null?void 0:f.length)||0),a=n.head;if(!s||o===0||!((g=a==null?void 0:a.vec)!=null&&g.length))return[];const i=[];let r=a.vec[0],c=0;for(;r&&c<30;){c++;try{const w=await Ve(s,"0x1::type_info::TypeInfo",`${M}::iterable_table::IterableValue<0x1::type_info::TypeInfo, ${M}::profile::Deposit>`,r);if(!w)break;const I=Number(((S=w.val)==null?void 0:S.collateral_amount)||0),A=Ze(r),x=R(A);console.log(`  Deposit found: ${x.symbol} = ${I} (raw), coinType = ${A}`),i.push({coinType:A,symbol:x.symbol,name:x.name,decimals:x.decimals,collateralAmount:I,lpAmount:I});const E=(m=w.next)==null?void 0:m.vec;r=E&&E.length>0?E[0]:null}catch(w){console.warn("Error reading deposit entry:",w.message);break}}return i}async function Oe(e){let t={},n=[],s="unknown";try{const a=await ze(e);if(console.log(`[Aries] User registered: ${a}`),!a)return s="aptos-view-functions",console.log("[Aries] User not registered on Aries Markets."),{reserves:t,profiles:null,source:s};const i=await Xe(e);if(console.log(`[Aries] Found ${i.length} profile(s):`,i.map(r=>r.profileName)),i.length===0)return s="aptos-view-functions",{reserves:t,profiles:null,source:s};for(const{profileName:r,profileAddress:c}of i){console.log(`[Aries] Reading deposits from profile "${r}" at ${c}...`);const l=await Qe(c);n.push(...l)}if(console.log(`[Aries] Total deposits found: ${n.length}`),n.length>0){const r=[...new Set(n.map(l=>l.coinType))],c=await Promise.allSettled(r.map(l=>Ge(l)));for(let l=0;l<r.length;l++){const d=r[l],f=c[l];if(f.status==="fulfilled"&&f.value){const g=R(d);t[d]={...f.value,coinType:d,symbol:g.symbol,decimals:g.decimals}}}}s="aptos-direct-read",console.log(`[Aries] Reserves fetched: ${Object.keys(t).length}`)}catch(a){console.error("[Aries] Data fetch error:",a)}const o=n.length>0?[{address:e,deposits:n.map(a=>({coinType:a.coinType,collateral_amount:a.collateralAmount,amount:a.collateralAmount}))}]:null;return{reserves:t,profiles:o,source:s}}const et=365.25*24*60*60,D={MOMENT:60*1e3,AVERAGE:600*1e3,DAILY:1440*60*1e3,WEEKLY:10080*60*1e3},tt=1e18;function W(e){if(!e)return 0;const t=e.val!==void 0?e.val:e;return Number(t)/tt}function oe(e){if(!e)return 0;const t=e.val!==void 0?e.val:e;return Number(t)}function nt(e){const t=W(e.total_borrowed||e.totalBorrowed),s=oe(e.total_cash_available||e.totalCashAvailable)+t;return s<=0?0:t/s}function V(e){var i;if(e.supplyAPY&&e.supplyAPY>0){let r=e.supplyAPY;return r>1&&r<100&&(r=r/100),r}const t=nt(e),n=st(t,e),s=(i=e.reserve_config)==null?void 0:i.reserve_ratio,o=s!==void 0?Number(s)/100:.1,a=n*t*(1-o);return console.debug("[APY Calc]",{utilization:(t*100).toFixed(2)+"%",borrowRate:(n*100).toFixed(2)+"%",reserveRatio:s,protocolFee:(o*100).toFixed(1)+"%",resultAPY:(a*100).toFixed(3)+"%",hasConfig:!!(e!=null&&e.interest_rate_config)}),Math.max(0,a)}function st(e,t){const n=t==null?void 0:t.interest_rate_config;if(n){const r=Number(n.optimal_utilization)/100,c=Number(n.min_borrow_rate)/100,l=Number(n.optimal_borrow_rate)/100,d=Number(n.max_borrow_rate)/100;return e<=r?c+(l-c)*(e/r):l+(d-l)*((e-r)/(1-r))}let s=.8,o=.02,a=.1,i=3;return((t==null?void 0:t.symbol)==="USDT"||(t==null?void 0:t.symbol)==="USDC")&&(s=.9,o=.05,a=.15,i=5),e<=s?o+(a-o)*(e/s):a+(i-a)*((e-s)/(1-s))}function le(e){const t=oe(e.total_lp_supply||e.totalLpSupply),n=W(e.initial_exchange_rate||e.initialExchangeRate);if(t<=0)return n||1;const s=oe(e.total_cash_available||e.totalCashAvailable),o=W(e.total_borrowed||e.totalBorrowed),a=W(e.reserve_amount||e.reserveAmount),i=(s+o-a)/t;return i>0?i:n||1}function G(e,t){const n=le(t);return e*n}function ot(e,t){const n=V(t);return n<=0||e<=0?0:G(e,t)*n/et}function _e(e){if(e==null||isNaN(e))return"—";const t=e*100;return t<.01&&t>0?"<0.01%":t>=100?t.toFixed(1)+"%":t>=10?t.toFixed(2)+"%":t.toFixed(3)+"%"}const at="8645778701:AAEr492TjdaP9RlDe2rL3LdDJyU9Z6okL-A",De=`https://api.telegram.org/bot${at}`,ke={},rt=600*1e3;async function ie(){var t,n,s,o,a;const e=localStorage.getItem("telegram_chat_id");if(e)return e;try{const i=await fetch(`${De}/getUpdates?limit=5`);if(!i.ok)throw new Error(`Telegram API error: ${i.status}`);const r=await i.json();if(r.ok&&r.result&&r.result.length>0){const c=r.result[r.result.length-1],l=((n=(t=c.message)==null?void 0:t.chat)==null?void 0:n.id)||((a=(o=(s=c.callback_query)==null?void 0:s.message)==null?void 0:o.chat)==null?void 0:a.id);if(l)return localStorage.setItem("telegram_chat_id",String(l)),String(l)}}catch(i){console.error("Failed to auto-detect Telegram chat ID:",i)}return null}async function Le(e,t,n="HTML"){try{const s=await fetch(`${De}/sendMessage`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:e,text:t,parse_mode:n,disable_web_page_preview:!0})});if(!s.ok){const a=await s.json();throw new Error(a.description||`Telegram error: ${s.status}`)}return(await s.json()).ok}catch(s){return console.error("Failed to send Telegram message:",s),!1}}async function lt(e,t,n){const s=await ie();if(!s)return console.warn("No Telegram chat ID available. User needs to message the bot first."),!1;const o=ke[e.symbol];if(o&&Date.now()-o<rt)return console.debug(`APY alert for ${e.symbol} throttled (cooldown)`),!1;const a=(t*100).toFixed(3),i=(n*100).toFixed(3),r=`🚨 <b>APY Alert — ${e.symbol}</b>

⬇️ APY dropped below your threshold!

📊 Current APY: <code>${a}%</code>
🎯 Threshold: <code>${i}%</code>
💰 Asset: ${e.name} (${e.symbol})
🔗 Protocol: Aries Markets

⏰ ${new Date().toLocaleString()}

<i>Check your positions at app.ariesmarkets.xyz</i>`,c=await Le(s,r);return c&&(ke[e.symbol]=Date.now()),c}async function it(e,t){const n=[];for(const s of e){const o=t[s.symbol];if(o==null)continue;const a=o>1?o/100:o;s.currentAPY<a&&s.currentAPY>=0&&await lt(s,s.currentAPY,a)&&n.push({symbol:s.symbol,currentAPY:s.currentAPY,threshold:a,time:Date.now()})}return n}async function ct(){const e=await ie();if(!e)return{success:!1,error:"No chat ID. Please message the Telegram bot first."};const t=`✅ <b>Aries DeFi Tracker</b>

Test notification successful!
Your alerts are configured correctly.

⏰ ${new Date().toLocaleString()}`;return{success:await Le(e,t),chatId:e}}function z(e,t){return`${e?e.slice(-8):"unknown"}:${t}`}function dt(){const e=JSON.parse(localStorage.getItem("asset_history")||"{}");let t=!1;for(const[n,s]of Object.entries(e)){if(!n.includes(":")){t=!0;break}if(s.length>0&&s[0].length<3){t=!0;break}}if(t){const n=localStorage.getItem("wallet_address")||"";if(n){const s={};for(const[o,a]of Object.entries(e)){const i=o.includes(":")?o.split(":")[1]:o,r=z(n,i),c=a.filter(l=>l.length>=3&&l[2]>0);c.length>0&&(s[r]=c)}return localStorage.setItem("asset_history",JSON.stringify(s)),s}else return localStorage.removeItem("asset_history"),{}}return e}function ut(){const e=JSON.parse(localStorage.getItem("tracking_enabled")||"{}");let t=!1;for(const n of Object.keys(e))if(!n.includes(":")){t=!0;break}if(t){const n=localStorage.getItem("wallet_address")||"";if(n){const s={};for(const[o,a]of Object.entries(e)){const i=o.includes(":")?o.split(":")[1]:o;s[z(n,i)]=a}return localStorage.setItem("tracking_enabled",JSON.stringify(s)),s}return localStorage.removeItem("tracking_enabled"),{}}return e}function ft(){const e=JSON.parse(localStorage.getItem("apy_thresholds")||"{}");let t=!1;for(const n of Object.keys(e))if(!n.includes(":")){t=!0;break}if(t){const n=localStorage.getItem("wallet_address")||"";if(n){const s={};for(const[o,a]of Object.entries(e)){const i=o.includes(":")?o.split(":")[1]:o;s[z(n,i)]=a}return localStorage.setItem("apy_thresholds",JSON.stringify(s)),s}return localStorage.removeItem("apy_thresholds"),{}}return e}function mt(){const e=localStorage.getItem("wallet_address")||"";return e&&JSON.parse(localStorage.getItem("sync_counts")||"{}")[e.slice(-8)]||0}function yt(e,t){const n=JSON.parse(localStorage.getItem("sync_counts")||"{}");n[e.slice(-8)]=t,localStorage.setItem("sync_counts",JSON.stringify(n))}const v={walletAddress:localStorage.getItem("wallet_address")||"",isLoading:!1,error:null,reserves:{},profiles:null,assets:[],dataSource:"",lastSyncTime:null,nextSyncTime:null,isSyncing:!1,syncCount:mt(),balanceHistory:{},trackingEnabled:ut(),assetHistory:dt(),thresholds:ft(),lastAlerts:[],telegramChatId:localStorage.getItem("telegram_chat_id")||"",telegramEnabled:localStorage.getItem("telegram_enabled")==="true"},pt=new Map;function b(e){const t={...v};Object.assign(v,e),e.walletAddress!==void 0&&localStorage.setItem("wallet_address",e.walletAddress),e.thresholds!==void 0&&localStorage.setItem("apy_thresholds",JSON.stringify(e.thresholds)),e.telegramEnabled!==void 0&&localStorage.setItem("telegram_enabled",String(e.telegramEnabled)),e.telegramChatId!==void 0&&localStorage.setItem("telegram_chat_id",e.telegramChatId),e.trackingEnabled!==void 0&&localStorage.setItem("tracking_enabled",JSON.stringify(e.trackingEnabled)),e.assetHistory!==void 0&&localStorage.setItem("asset_history",JSON.stringify(e.assetHistory)),e.syncCount!==void 0&&v.walletAddress&&yt(v.walletAddress,e.syncCount);for(const n of pt.values())try{n(v,t)}catch(s){console.error("State listener error:",s)}}function C(){return{...v}}function N(e){return z(v.walletAddress,e)}function gt(e,t){const n=N(e),s={...v.thresholds};t==null||t===""?delete s[n]:s[n]=Number(t),b({thresholds:s})}function Me(e){const t=N(e);return v.thresholds[t]}function ht(e,t){const n=N(e),s={...v.trackingEnabled};s[n]=t,b({trackingEnabled:s})}function bt(e){const t=N(e);return v.trackingEnabled[t]||!1}const vt=720*60*60*1e3;function St(e,t,n){const s=Date.now(),o=N(e),a={...v.balanceHistory};a[o]||(a[o]=[]);const i=a[o][a[o].length-1];(!i||s-i.timestamp>=1e3)&&(a[o].push({balance:t,exchangeRate:n||0,timestamp:s}),a[o].length>200&&(a[o]=a[o].slice(-200)),b({balanceHistory:a}));const r={...v.assetHistory};r[o]||(r[o]=[]);const c=r[o][r[o].length-1];if(!c||s-c[0]>=5e4){r[o].push([s,t,n||0]);const l=s-vt;r[o]=r[o].filter(d=>d[0]>=l),b({assetHistory:r})}}function At(e){const t=N(e);return v.assetHistory[t]||[]}const ae="ticker_state";function Ie(e,t){const n=N(e),s=JSON.parse(localStorage.getItem(ae)||"{}");s[n]={firstBalance:t.firstBalance,firstTime:t.firstTime,lastBlockchainBalance:t.lastBlockchainBalance,lastSyncTime:t.lastSyncTime,yieldPerSecond:t.yieldPerSecond,protocolAPY:t.protocolAPY,isCalibrated:t.isCalibrated,calibratedAPY:t.calibratedAPY,syncCount:t.syncCount,cycleDeltas:(t.cycleDeltas||[]).filter(o=>o.timestamp>Date.now()-720*3600*1e3)},localStorage.setItem(ae,JSON.stringify(s))}function wt(e){const t=N(e);return JSON.parse(localStorage.getItem(ae)||"{}")[t]||null}function Tt(e){const n=JSON.parse(localStorage.getItem("sync_counts")||"{}")[e.slice(-8)]||0;v.syncCount=n}function $t(e){const t=document.createElement("div");t.className="wallet-input-container",t.id="wallet-input";const n=C();t.innerHTML=`
    <div class="wallet-input-wrapper">
      <input
        type="text"
        class="wallet-input"
        id="wallet-address-input"
        placeholder="Введите адрес кошелька Aptos (0x...)"
        value="${n.walletAddress}"
        spellcheck="false"
        autocomplete="off"
      />
      <button class="wallet-btn" id="wallet-submit-btn">
        <span class="spinner"></span>
        <span class="btn-text">🔍 Отследить</span>
      </button>
    </div>
    <div class="wallet-error" id="wallet-error" style="display:none"></div>
  `;const s=t.querySelector("#wallet-address-input"),o=t.querySelector("#wallet-submit-btn"),a=t.querySelector("#wallet-error");function i(f){const g=f.trim();return g?g.startsWith("0x")?g.length<10?"Адрес слишком короткий":/^0x[a-fA-F0-9]+$/i.test(g)?null:"Неверный формат адреса":"Адрес должен начинаться с 0x":"Пожалуйста, введите адрес кошелька"}function r(f){a.textContent=f,a.style.display="block"}function c(){a.style.display="none"}function l(f){f?(o.classList.add("loading"),o.disabled=!0,s.disabled=!0):(o.classList.remove("loading"),o.disabled=!1,s.disabled=!1)}async function d(){c();const f=s.value.trim(),g=i(f);if(g){r(g);return}l(!0),b({walletAddress:f,error:null});try{await e(f)}catch(S){r(S.message||"Не удалось получить данные")}finally{l(!1)}}return o.addEventListener("click",d),s.addEventListener("keydown",f=>{f.key==="Enter"&&d()}),s.addEventListener("input",c),t._setLoading=l,t._showError=r,t._hideError=c,t}function _t(){const e=document.createElement("div");return e.className="sync-bar",e.id="sync-indicator",e.style.display="none",e.innerHTML=`
    <div class="sync-status">
      <div class="sync-dot" id="sync-dot"></div>
      <span id="sync-status-text">Ожидание первой синхронизации...</span>
    </div>
    <div class="sync-countdown" id="sync-countdown"></div>
    <div class="sync-progress" id="sync-progress" style="width: 0%"></div>
  `,e}function kt(e){return e?e.includes("direct")?"прямое чтение":e.includes("api")?"API":e.includes("fullnode")?"полный узел":"блокчейн":"блокчейн"}function It(e){if(e<60)return`${e} сек назад`;const t=Math.floor(e/60),n=e%60;return t<60?`${t} мин ${n} сек назад`:`${Math.floor(t/60)} ч ${t%60} мин назад`}function Et(e){const t=document.getElementById("sync-indicator");if(!t)return;t.style.display="";const n=document.getElementById("sync-dot"),s=document.getElementById("sync-status-text"),o=document.getElementById("sync-countdown"),a=document.getElementById("sync-progress");if(e.isSyncing)n.className="sync-dot syncing",s.textContent="Синхронизация с блокчейном...",o.textContent="",a.style.width="100%";else if(e.error)n.className="sync-dot error",s.textContent="Ошибка синхронизации",o.textContent="";else if(e.lastSyncTime){n.className="sync-dot";const i=Math.floor((Date.now()-e.lastSyncTime)/1e3),r=kt(e.dataSource);if(s.textContent=`Обновлено ${It(i)} · ${r}`,e.nextSyncTime){const c=Math.max(0,Math.floor((e.nextSyncTime-Date.now())/1e3));o.textContent=`Обновление через: ${c} сек`;const l=e.nextSyncTime-e.lastSyncTime,d=Date.now()-e.lastSyncTime,f=Math.min(100,d/l*100);a.style.width=`${f}%`}}}let se=null;function Ct(e){se&&clearInterval(se),se=setInterval(()=>{const t=e();Et(t)},1e3)}function Ee(e){let t=document.getElementById("global-toast");t||(t=document.createElement("div"),t.id="global-toast",document.body.appendChild(t)),t.textContent=e,t.className="global-toast show",setTimeout(()=>{t.className="global-toast"},3e3)}const j=365.25*24*60*60,T={},J={};function Ye(e){if(e<=0)return"$ 0.00000000";const t=Math.floor(e),n=e-t,s=t.toString().replace(/\B(?=(\d{3})+(?!\d))/g," "),o=n.toFixed(8).slice(1);return`$ ${s}${o}`}function Nt(e,t,n){if(!e||!t||e<=0||t<=0||n<10||e===t)return null;const o=(t/e-1)/n;if(o<=0||!isFinite(o))return null;const a=o*j;return a<=0||a>5||!isFinite(a)||isNaN(a)?null:a}function xt(e){if(!e)return"—";const t=new Date(e),n=Date.now(),s=Math.floor((n-e)/6e4);if(s<1)return"только что";if(s<60)return`${s} мин назад`;const o=Math.floor(s/60);if(o<24)return`${o} ч назад`;const a=t.getDate().toString().padStart(2,"0"),i=(t.getMonth()+1).toString().padStart(2,"0"),r=t.getHours().toString().padStart(2,"0"),c=t.getMinutes().toString().padStart(2,"0");return`${a}.${i}, ${r}:${c}`}function Be(e){var ge,he,be,ve,Se;const t=document.createElement("div");t.className="asset-card",t.dataset.symbol=e.symbol;const n=R(e.coinType),s=n.decimals||8,a=(e.underlyingAmount||G(e.collateralAmount||0,e.reserve||{}))/Math.pow(10,s),i=ot(e.collateralAmount||0,e.reserve||{})/Math.pow(10,s),r=V(e.reserve||{}),c=e.reserve?le(e.reserve):0,l=(ge=e.reserve)!=null&&ge.interest_accrue_timestamp?Number(e.reserve.interest_accrue_timestamp)*1e3:null,d=Date.now();let f=i,g=r,S=!1;if(!T[e.symbol]){const u=wt(e.symbol);u&&(T[e.symbol]={...u},T[e.symbol].lastBlockchainBalance=a,T[e.symbol].lastSyncTime=d)}const m=T[e.symbol];if(!m)T[e.symbol]={firstBalance:a,firstTime:d,lastBlockchainBalance:a,lastSyncTime:d,yieldPerSecond:i,protocolAPY:r,isCalibrated:!1,calibratedAPY:null,syncCount:1,cycleDeltas:[]},Ie(e.symbol,T[e.symbol]);else{m.syncCount++,m.syncCount;const u=a-m.lastBlockchainBalance,h=(d-m.lastSyncTime)/1e3;if(h>10){m.cycleDeltas.push({delta:u,time:h,balance:m.lastBlockchainBalance,timestamp:d});const y=d-720*3600*1e3;m.cycleDeltas=m.cycleDeltas.filter(p=>p.timestamp>y)}r>0&&a>0&&(f=r/j*a,g=r,S=!0),m.lastBlockchainBalance=a,m.lastSyncTime=d,m.yieldPerSecond=f,m.isCalibrated=S,m.protocolAPY=r,S&&(m.calibratedAPY=g),Ie(e.symbol,m)}const w=Me(e.symbol)||"",I=bt(e.symbol),A=At(e.symbol),x=A.length>0?A[0][0]:null;function E(u,h){if(A.length<2||c<=0)return{apy:null,isObserved:!1};const y=d-u,p=A[0];if(h){const B=y+u*.1;if(p[0]>B)return{apy:null,isObserved:!1}}else if(d-p[0]<3e4)return{apy:null,isObserved:!1};let $=A[0],P=Math.abs(A[0][0]-y);for(let B=1;B<A.length;B++){const we=Math.abs(A[B][0]-y);we<P&&(P=we,$=A[B])}const O=$[2],Y=(d-$[0])/1e3,Ae=Nt(O,c,Y);return Ae!==null?{apy:Ae,isObserved:!0}:{apy:null,isObserved:!1}}const _=E(D.MOMENT,!1),k=E(D.AVERAGE,!0),X=E(D.DAILY,!0),Z=E(D.WEEKLY,!0),We=_.isObserved?_.apy:r;k.isObserved&&k.apy,X.isObserved&&X.apy,Z.isObserved&&Z.apy;let Q=(k.isObserved&&k.apy||_.isObserved&&_.apy||r)/j*a;Q<=0&&(Q=i),T[e.symbol]&&(T[e.symbol].yieldPerSecond=Q);let U,q="";const ee=k.isObserved&&k.apy||_.isObserved&&_.apy||null;if(ee!==null){U=`${_e(ee)} ✓`;const u=ee*100;q=u<5?"low":u<15?"medium":"good"}else if(r>0){U=`${_e(r)}`;const u=r*100;q=u<5?"low":u<15?"medium":"good"}else U="Ожидание...",q="waiting";J[e.symbol]||(J[e.symbol]="min");const je=J[e.symbol];function te(u,h){if(u==null)return"—";const y=`${(u*100).toFixed(2)}%`;return h?`${y} <span class="stat-source observed">наблюд.</span>`:`${y} <span class="stat-source">формула</span>`}function ne(u,h,y){const p=x?d-x:0,$=p<y*.9;if(u.isObserved&&u.apy!==null)return te(u.apy,!0);if(h>0){if($){const P=y-p,O=Math.ceil(P/6e4);let Y="";return O<60?Y=`обновл. через ${O} мин`:O<1440?Y=`обновл. через ${Math.ceil(O/60)} ч`:Y=`обновл. через ${Math.ceil(O/1440)} дн`,`${(h*100).toFixed(2)}% <span class="stat-source">${Y}</span>`}return te(h,!1)}return"—"}const ce=l?`Последнее начисление: ${xt(l)}`:"";let de="";I&&(de=`
      <div class="tracking-stats-grid">
        <div class="stat-item">
          <span class="stat-label">В моменте</span>
          <span class="stat-value">${te(We,_.isObserved)}</span>
        </div>
        <div class="stat-item">
          <span class="stat-label">Средний</span>
          <span class="stat-value">${ne(k,r,D.AVERAGE)}</span>
        </div>
        <div class="stat-item">
          <span class="stat-label">Суточный</span>
          <span class="stat-value">${ne(X,r,D.DAILY)}</span>
        </div>
        <div class="stat-item">
          <span class="stat-label">Недельный</span>
          <span class="stat-value">${ne(Z,r,D.WEEKLY)}</span>
        </div>
      </div>
      ${ce?`<div class="accrual-timestamp">${ce}</div>`:""}
    `);function ue(u){const y=(k.isObserved&&k.apy||_.isObserved&&_.apy||r)/j*a;let p=y*60;return u==="hour"?p=y*3600:u==="day"&&(p=y*86400),p<=0?"Синхронизация...":`+${p.toFixed(6)} ${n.symbol}/<span class="yield-unit-selector">
        <button class="yield-unit-btn ${u==="min"?"active":""}" data-unit="min">мин</button>
        <button class="yield-unit-btn ${u==="hour"?"active":""}" data-unit="hour">час</button>
        <button class="yield-unit-btn ${u==="day"?"active":""}" data-unit="day">день</button>
       </span>`}const H=((be=(he=T[e.symbol])==null?void 0:he.cycleDeltas)==null?void 0:be.length)||0;let F="";H>=50?F="● Высокая точность":H>=10?F="◐ Хорошая точность":H>=2?F="○ Базовая точность":F="◌ Сбор данных";const Ke=n.icon==="usdt"?'<img src="/icons/usdt.svg" alt="USDT" class="asset-icon-img" width="40" height="40">':`<span>${n.icon}</span>`,fe=(Se=(ve=e.reserve)==null?void 0:ve.reserve_config)==null?void 0:Se.reserve_ratio,me=fe?`Комиссия протокола: ${fe}%`:"";t.innerHTML=`
    <div class="asset-card-main">
      <div class="asset-header">
        <div class="asset-info">
          <div class="asset-icon">${Ke}</div>
          <div>
            <div class="asset-name">${n.symbol}</div>
          </div>
        </div>
        <div class="asset-apy-container" style="text-align: right;">
          <div class="asset-apy-badge ${q}" id="apy-badge-${e.symbol}">
            APY: ${U}
          </div>
          ${H>0?`<div class="accuracy-indicator">${F} (${H} цикл.)</div>`:""}
        </div>
      </div>

      <div class="asset-deposit-live">
        <div class="deposit-label">Баланс (Live)</div>
        <div class="deposit-live-value" id="live-balance-${e.symbol}">
          ${Ye(a)}
        </div>
        <div class="deposit-rate" id="deposit-rate-${e.symbol}">
          ${ue(je)}
        </div>
      </div>
    </div>

    <div class="asset-card-footer">
      <div class="tracking-row" style="margin-bottom: var(--space-md);">
        <span class="tracking-label">APY</span>
        <label class="tracking-toggle-switch">
          <input type="checkbox" id="track-${e.symbol}" ${I?"checked":""}>
          <span class="tracking-slider"></span>
        </label>
      </div>
      
      ${de}
      
      ${I&&me?`<div class="protocol-fee-info">${me}</div>`:""}

      ${I?`
      <div class="save-tracking-action">
        <button class="btn-save-tracking" id="save-track-${e.symbol}">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg>
          Сохранить отслеживание
        </button>
      </div>`:""}

      <div class="threshold-section" style="margin-top: var(--space-md);">
        <label for="threshold-${e.symbol}">🔔 APY &lt;</label>
        <div class="threshold-input-wrapper">
          <input
            type="number"
            class="threshold-input"
            id="threshold-${e.symbol}"
            placeholder="0.00"
            step="0.01"
            min="0"
            value="${w}"
          />
          <span class="threshold-unit">%</span>
        </div>
        ${w?'<div class="threshold-active">Активно</div>':""}
      </div>
    </div>
  `;function ye(){const u=t.querySelector(`#threshold-${e.symbol}`);if(u){let p;u.addEventListener("input",$=>{clearTimeout(p),p=setTimeout(()=>{const P=$.target.value;gt(e.symbol,P?parseFloat(P):null)},500)})}const h=t.querySelector(`#track-${e.symbol}`);h&&h.addEventListener("change",p=>{ht(e.symbol,p.target.checked),p.target.checked&&Ee("Отслеживание включено. Данные сохраняются.")});const y=t.querySelector(`#save-track-${e.symbol}`);y&&y.addEventListener("click",()=>{Ee("✓ Данные отслеживания успешно сохранены локально"),y.classList.add("success-bump"),setTimeout(()=>y.classList.remove("success-bump"),300)}),pe()}function pe(){t.querySelectorAll(".yield-unit-btn").forEach(h=>{h.addEventListener("click",y=>{const p=y.target.dataset.unit;J[e.symbol]=p;const $=t.querySelector(`#deposit-rate-${e.symbol}`);$&&($.innerHTML=ue(p),pe())})})}return ye(),t.update=u=>{const h=Be(u);h.innerHTML!==t.innerHTML&&(t.innerHTML=h.innerHTML,ye())},t}let L=null;function Pt(){L&&cancelAnimationFrame(L);function e(){const t=Date.now();for(const[n,s]of Object.entries(T)){if(s.yieldPerSecond<=0)continue;const o=(t-s.lastSyncTime)/1e3,a=s.lastBlockchainBalance+s.yieldPerSecond*o,i=document.getElementById(`live-balance-${n}`);i&&(i.textContent=Ye(a))}L=requestAnimationFrame(e)}L=requestAnimationFrame(e)}function Re(){L&&(cancelAnimationFrame(L),L=null)}function Ot(){const e=document.createElement("div");return e.id="dashboard",e.style.display="none",e.innerHTML=`
    <div class="assets-section" style="margin-top: 24px;">
      <div class="section-title">
        Активы депозита <span class="count" id="asset-count">0</span>
      </div>
      <div class="assets-grid" id="assets-grid"></div>
    </div>
  `,e}function He(e){const{reserves:t,profiles:n}=e,s=[];if(!n||!t)return s;const o=Array.isArray(n)?n:[n];for(const a of o){const i=a.deposits||a.deposited_reserves||[];if(Array.isArray(i))for(const r of i){const c=r.coinType||r.coin_type||r.type;if(!c)continue;const l=Number(r.collateralAmount||r.collateral_amount||r.amount||0);if(l<=0)continue;let d=null;for(const[m,w]of Object.entries(t))if(m===c||c.includes(m)||m.includes(c)){d=w;break}const f=R(c),g=d?V(d):0,S=d?G(l,d):l;s.push({coinType:c,symbol:f.symbol,name:f.name,collateralAmount:l,underlyingAmount:S,currentAPY:g,reserve:d||{},profileAddress:a.address||a.profile_address,lastBalance:S})}if(typeof i=="object"&&!Array.isArray(i))for(const[r,c]of Object.entries(i)){const l=Number((c==null?void 0:c.collateral_amount)||(c==null?void 0:c.amount)||c||0);if(l<=0)continue;let d=t[r]||null;if(!d){for(const[m,w]of Object.entries(t))if(m.includes(r)||r.includes(m)){d=w;break}}const f=R(r),g=d?V(d):0,S=d?G(l,d):l;s.push({coinType:r,symbol:f.symbol,name:f.name,collateralAmount:l,underlyingAmount:S,currentAPY:g,reserve:d||{},profileAddress:a.address||a.profile_address,lastBalance:S})}}return s}function Fe(e){const t=document.getElementById("dashboard");if(!t)return;t.style.display="",Re();const n=document.getElementById("assets-grid"),s=document.getElementById("asset-count");if(!n||!s)return;if(s.textContent=e.length,e.length===0){n.innerHTML=`
      <div class="empty-state" style="grid-column: 1 / -1">
        <div class="empty-icon">📭</div>
        <div class="empty-title">Депозиты не найдены</div>
        <div class="empty-text">На этом кошельке нет активных депозитов на Aries Markets.</div>
      </div>
    `;return}const o=n.querySelector(".empty-state");o&&o.remove();const a=new Set(e.map(r=>r.symbol));Array.from(n.querySelectorAll(".asset-card")).forEach(r=>{a.has(r.dataset.symbol)||r.remove()});for(const r of e){R(r.coinType);const c=r.reserve?le(r.reserve):0;St(r.symbol,r.underlyingAmount,c);const l=n.querySelector(`.asset-card[data-symbol="${r.symbol}"]`);if(l&&typeof l.update=="function")l.update(r);else{const d=Be(r);n.appendChild(d)}}if(b({assets:e}),Pt(),C().telegramEnabled){const r={};for(const c of e){const l=Me(c.symbol);l!=null&&(r[c.symbol]=l)}Object.keys(r).length>0&&it(e,r).catch(console.error)}}function Dt(e){Re(),Fe(e)}const Ce=50*1e3,Lt=80*1e3;let K=null;function Mt(){return Math.floor(Math.random()*(Lt-Ce+1))+Ce}function Ue(){const e=document.getElementById("app");e.innerHTML="";const t=document.createElement("header");t.className="app-header",t.innerHTML=`
    <h1 class="app-logo">Aries DeFi Tracker</h1>
    <p class="app-subtitle">Мониторинг доходности в реальном времени · Блокчейн Aptos</p>
  `,e.appendChild(t);const n=$t(Ne);e.appendChild(n);const s=_t();e.appendChild(s);const o=Bt(),a=Ot();e.appendChild(a),e.appendChild(o);const i=document.createElement("footer");i.className="app-footer",i.innerHTML=`
    <p>Aries DeFi Tracker · Данные из <a href="https://app.ariesmarkets.xyz" target="_blank" rel="noopener">Aries Markets</a> на Aptos</p>
    <p style="margin-top: 4px; opacity: 0.6">Читается напрямую из блокчейна (Баланс обновляется только при новых транзакциях или капитализации процентов)</p>
  `,e.appendChild(i),Ct(C);const r=C().walletAddress;r&&setTimeout(()=>Ne(r),500)}async function Ne(e){Je(),Tt(e),b({isLoading:!0,error:null,isSyncing:!0,walletAddress:e});try{const t=await Oe(e);b({reserves:t.reserves,profiles:t.profiles,dataSource:t.source,lastSyncTime:Date.now(),isSyncing:!1,isLoading:!1,syncCount:C().syncCount+1});const n=He(t);Fe(n),n.length===0&&!t.profiles&&console.warn("No deposits found. The wallet might not have positions on Aries Markets."),qe(e)}catch(t){throw console.error("Data fetch error:",t),b({isLoading:!1,isSyncing:!1,error:t.message}),t}}async function Yt(e){b({isSyncing:!0});try{const t=await Oe(e);b({reserves:t.reserves,profiles:t.profiles,dataSource:t.source,lastSyncTime:Date.now(),isSyncing:!1,syncCount:C().syncCount+1});const n=He(t);Dt(n),console.log(`[Sync #${C().syncCount}] Refreshed at ${new Date().toLocaleTimeString()} via ${t.source}`)}catch(t){console.error("Sync error:",t),b({isSyncing:!1,error:t.message})}qe(e)}function qe(e){Je();const t=Mt(),n=Date.now()+t;b({nextSyncTime:n}),console.log(`Next sync in ${(t/1e3).toFixed(0)}s (at ${new Date(n).toLocaleTimeString()})`),K=setTimeout(()=>{Yt(e)},t)}function Je(){K&&(clearTimeout(K),K=null)}function Bt(){const e=C(),t=document.createElement("div");t.className="telegram-panel",t.id="telegram-panel",t.innerHTML=`
    <div class="telegram-header" id="telegram-header">
      <div class="telegram-title">
        <span class="tg-icon">📲</span>
        Уведомления Telegram
      </div>
      <div class="accordion-icon" id="telegram-accordion-icon">v</div>
    </div>
    <div class="telegram-body" id="telegram-body" style="display: none;">
      <p class="tg-description">Получайте уведомления, когда APY вашего актива падает ниже заданного порога.</p>
      
      <div class="telegram-toggle-row">
        <span>Включить уведомления</span>
        <label class="toggle-switch">
          <input type="checkbox" id="telegram-toggle" ${e.telegramEnabled?"checked":""} />
          <span class="toggle-slider"></span>
        </label>
      </div>

      <div class="telegram-chat-id">
        <input
          type="text"
          id="telegram-chat-input"
          placeholder="ID Чата (авто или вручную)"
          value="${e.telegramChatId}"
        />
        <button class="telegram-test-btn" id="telegram-test-btn">Тест 🔔</button>
      </div>
      <div id="telegram-status-msg" class="telegram-status" style="display:none"></div>
    </div>
  `;const n=t.querySelector("#telegram-toggle"),s=t.querySelector("#telegram-chat-input"),o=t.querySelector("#telegram-test-btn"),a=t.querySelector("#telegram-status-msg");n&&n.addEventListener("change",l=>{b({telegramEnabled:l.target.checked})}),s&&s.addEventListener("change",l=>{const d=l.target.value.trim();b({telegramChatId:d}),localStorage.setItem("telegram_chat_id",d)}),o&&o.addEventListener("click",async()=>{if(o.disabled=!0,o.textContent="Отправка...",!s.value.trim()){const d=await ie();d&&(s.value=d,b({telegramChatId:d}))}const l=await ct();a.style.display="",l.success?(a.className="telegram-status success",a.textContent=`✅ Уведомление отправлено! ID: ${l.chatId}`,l.chatId&&(s.value=l.chatId,b({telegramChatId:l.chatId}))):(a.className="telegram-status error",a.textContent=`❌ ${l.error||"Ошибка отправки. Сначала напишите боту в Telegram."}`),o.disabled=!1,o.textContent="Тест 🔔"});const i=t.querySelector("#telegram-header"),r=t.querySelector("#telegram-body"),c=t.querySelector("#telegram-accordion-icon");return i&&r&&i.addEventListener("click",l=>{l.target.closest(".toggle-switch")||(r.style.display==="none"?(r.style.display="block",c.style.transform="rotate(180deg)"):(r.style.display="none",c.style.transform="rotate(0deg)"))}),t}document.addEventListener("DOMContentLoaded",Ue);document.readyState!=="loading"&&Ue();
