import displayFace from "./art/press-display.txt" with { type: "text" };
import textFace from "./art/press-headline.txt" with { type: "text" };
import nameplateFace from "./art/press-nameplate.txt" with { type: "text" };
import { NARROW } from "./reportHtmlNarrow";

/**
 * The newspaper sheet. Text is a Latin subset of Geist Serif (github.com/vercel/geist-font) and headlines
 * a heavy Latin subset of Newsreader (github.com/productiontype/Newsreader), both under the SIL Open Font
 * License 1.1. The nameplate is Old English Text MT cut down to the title's letters. All three travel
 * inside the page so nothing is fetched.
 */
export const STYLE = `
@font-face{font-family:Nameplate;src:url(data:font/woff2;base64,${nameplateFace.trim()}) format("woff2");font-display:block}
@font-face{font-family:Display;src:url(data:font/woff2;base64,${displayFace.trim()}) format("woff2");font-weight:500 800;font-display:block}
@font-face{font-family:Press;src:url(data:font/woff2;base64,${textFace.trim()}) format("woff2");font-display:block}
:root{--ink:#111;--soft:#3d3d3d;--faint:#6a6a6a;--sheet:#fff;--desk:#ececea;--hair:#bcb8ad;--ok:#1f7a4a;--bad:#a8321f;--head:Display,Georgia,"Times New Roman",serif;--text:Press,Georgia,"Times New Roman",serif;--ital:Georgia,"Times New Roman",serif}
*{box-sizing:border-box}
body{margin:0;background:var(--desk);color:var(--ink);font:14.5px/1.5 var(--text)}
.ticker{background:var(--ink);color:#f4f2ec;overflow:hidden;white-space:nowrap;font:600 12px/1 var(--head);letter-spacing:.08em;text-transform:uppercase}
.tape{display:inline-flex;padding:9px 0;animation:tape 60s linear infinite}
.tape span{padding:0 22px}
.tape .ok::before{content:"\\25B2  ";color:#4fd08a}
.tape .bad::before{content:"\\25BC  ";color:#ff7a66}
.tape .none::before{content:"\\25C6  ";color:#9a978e}
@keyframes tape{to{transform:translateX(-50%)}}
.sheet{max-width:1240px;margin:0 auto 28px;background:var(--sheet);padding:12px 22px 0;border:2px solid var(--ink);border-top:0}
.ears{display:grid;grid-template-columns:1fr auto 1fr;align-items:end;gap:16px;font-size:13px;border-top:1px solid var(--ink);padding-top:6px}
.ears p{margin:0}
.ears .motto{font-style:italic;font-family:var(--ital)}
.ears .mid,.dateline,.sections,.tag,.label,th{font-family:var(--head);font-weight:700;text-transform:uppercase;letter-spacing:.1em}
.ears .mid{font-size:11px;font-weight:700}
.ears .right{text-align:right}
.plate{font:400 clamp(24px,8.4vw,112px)/1.05 Nameplate,var(--head);text-align:center;margin:6px 0 8px;white-space:nowrap}
.dateline{display:grid;grid-template-columns:1fr auto 1fr;gap:16px;border-top:4px solid var(--ink);border-bottom:1px solid var(--ink);padding:7px 0;font-size:11px;font-weight:600}
.dateline .day{font-size:13px;font-weight:700}
.dateline .right{text-align:right}
.sections{display:flex;flex-wrap:wrap;border-bottom:4px solid var(--ink);font-size:10.5px;font-weight:700}
.sections a{color:inherit;text-decoration:none;padding:8px 14px;border-right:1px solid var(--ink)}
.sections a:first-child{border-left:1px solid var(--ink)}
.sections a:hover{background:var(--ink);color:var(--sheet)}
.front{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2.15fr) minmax(0,1fr);padding:16px 0 18px}
.side{padding-right:20px;display:flex;flex-direction:column;justify-content:space-between}
.side.last{padding:0 0 0 20px}
.mid{padding:0 22px;border-left:1px solid var(--ink);border-right:1px solid var(--ink);display:flex;flex-direction:column}
.mid .box{margin:auto 0 0}
.tag{display:inline-block;background:var(--ink);color:var(--sheet);font-size:10px;font-weight:700;padding:4px 7px 3px}
h2,h3,h4{font-family:var(--head);font-weight:800;text-transform:uppercase;overflow-wrap:anywhere;margin:0}
.lead h2{font-size:clamp(28px,3.5vw,46px);line-height:1;letter-spacing:-.015em;margin:10px 0 12px;text-wrap:balance}
.deck{font-style:italic;font-family:var(--ital);font-size:17px;line-height:1.35;color:var(--soft);margin:0 0 12px}
.byline{font-style:italic;font-family:var(--ital);font-size:13px;border-top:1px solid var(--ink);border-bottom:1px solid var(--ink);padding:5px 0;margin:0 0 14px}
.byline b{font:700 12px var(--head);text-transform:uppercase;letter-spacing:.05em;border-left:1px solid var(--ink);margin-left:8px;padding-left:8px}
figure{margin:0 0 14px;border:1px solid var(--ink);padding:5px}
figure img{display:block;width:100%;height:auto}
figcaption{font-style:italic;font-family:var(--ital);font-size:12.5px;line-height:1.35;color:var(--faint);padding:6px 2px 1px}
.body{columns:2;column-gap:26px;column-rule:1px solid var(--hair);text-align:justify;hyphens:auto}
.body p{margin:0 0 10px;overflow-wrap:anywhere}
.body p:first-child::first-letter{font:800 4.3em/.8 var(--head);float:left;padding:.06em .08em 0 0}
.story{border-bottom:1px solid var(--ink);padding-bottom:14px;margin-bottom:14px}
.story:last-child{border-bottom:0}
.story h2{font-size:19px;line-height:1.08;margin:9px 0 8px}
.story .byline{font-size:12px;margin-bottom:10px}
.story ul{list-style:none;margin:0;padding:0}
.story li{border-top:1px solid var(--hair);padding:6px 0;font-size:13.5px;line-height:1.45;overflow-wrap:anywhere}
.story li:first-child{border-top:0;padding-top:0}
.empty{font-style:italic;font-family:var(--ital);color:var(--faint);margin:0;font-size:14.5px}
.box{border:1px solid var(--ink);margin-bottom:14px}
.box h3{background:var(--ink);color:var(--sheet);font:700 11px/1 var(--head);letter-spacing:.12em;padding:8px 10px}
.box dl{margin:0;display:grid;grid-template-columns:repeat(6,1fr)}
.box div{display:flex;flex-direction:column-reverse;justify-content:flex-end;align-items:center;gap:5px;text-align:center;padding:10px 6px 9px;border-left:1px dotted var(--faint)}
.box div:first-child{border-left:0}
.box dt{font-size:12px;line-height:1.25}
.box dd{margin:0;font:800 30px/1 var(--head)}
.box p{margin:0;padding:8px 10px;border-top:1px solid var(--ink);font-size:12.5px;font-style:italic;font-family:var(--ital);color:var(--soft)}
.band{background:var(--ink);color:var(--sheet);margin:0 -22px;padding:9px 0 8px;text-align:center}
.band h3{font:700 12px/1 var(--head);letter-spacing:.34em}
.band h3::before,.band h3::after{content:"\\2726";margin:0 .9em;letter-spacing:0}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));column-gap:28px;padding-bottom:6px}
.card{position:relative;border-bottom:1px solid var(--ink);padding:16px 0 12px;min-width:0}
.card h4{font-size:23px;line-height:1.05;margin:0 120px 2px 0}
.outcome{margin:0 0 10px;color:var(--soft);font-style:italic;font-family:var(--ital)}
.stamp{position:absolute;top:16px;right:2px;transform:rotate(-5deg);border:2px solid;padding:2px 8px;font:700 12px/1.4 var(--head);letter-spacing:.06em;text-transform:uppercase}
.stamp.ok{color:var(--ok)}.stamp.bad{color:var(--bad)}.stamp.none{color:var(--faint)}
table{width:100%;border-collapse:collapse;font-size:13.5px;margin:0 0 10px;border-top:2px solid var(--ink)}
th{font-size:10px;font-weight:700}
th,td{text-align:left;border-bottom:1px solid var(--hair);padding:5px 6px 4px 0;vertical-align:top}
code{font:600 13px var(--head);overflow-wrap:anywhere}
.facts{margin:0;font-size:14.5px;columns:330px;column-gap:28px;column-rule:1px solid var(--hair)}
.facts div{break-inside:avoid;padding-bottom:8px}
.facts dt{font-size:10px;font-weight:700}
.facts dd{margin:0;overflow-wrap:anywhere}
footer{margin:0 -22px;border-top:2px solid var(--ink);padding:10px 22px 12px;color:var(--faint);font-size:12.5px;font-style:italic;font-family:var(--ital);text-align:center}
${NARROW}
@media(prefers-reduced-motion:reduce){.tape{animation:none}}
@media print{body{background:#fff}.ticker{display:none}.sheet{border:0;max-width:none}}
`;
