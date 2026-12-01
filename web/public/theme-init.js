// Apply the saved choice before the page paints. Same-origin file, so it runs under the existing CSP (script-src 'self').
// Brand book: white is the default ground on grainpad.fun; Silo defaults to skin b (Cold Brew). Rules mirror lib/theme/theme-core.mjs (tested to agree).
// data-skin = the skin id (b, a, c). data-theme stays the old light/dark pair that existing site rules select on.
(function(){var root=document.documentElement,silo=location.pathname==="/app";function get(k){try{return localStorage.getItem(k);}catch(e){return null;}}
var ready=silo?["b","a","c"]:["b","c"],legacy={light:"c",dark:"b"},skin=silo?"b":"c",saved=get(silo?"silo-skin-v1":"grain-skin-v1"),old=get(silo?"silo-display-theme-v1":"grainpad-theme");
if(ready.indexOf(saved)>-1)skin=saved;else if(Object.prototype.hasOwnProperty.call(legacy,old)&&ready.indexOf(legacy[old])>-1)skin=legacy[old];
root.dataset.skin=skin;
var theme=skin==="c"?"light":"dark";
if(silo){theme="light";var site=get("grainpad-theme");if(site==="light"||site==="dark")theme=site;}
root.dataset.theme=theme;var meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=silo?({b:"#101010",a:"#14110e",c:"#e9dac6"})[skin]:(theme==="light"?"#ffffff":"#101010");})();
