import { STYLE } from "./reportHtmlStyle";

/** Back-link on a report page in the site build only; the report the Scribe files at night never carries it. */
const BACK_LINK_STYLE = `.all{display:block;text-align:right;padding:10px 0 0;font:600 12px/1.2 var(--head);letter-spacing:.08em;text-transform:uppercase;color:var(--ink)}
footer .plain{margin:6px 0 0}footer .plain a{color:var(--ink)}`;

/** The page canvas takes the ticker's ink, so a pull past the top of a site page never shows a pale band above it. */
const CANVAS_STYLE = `html{background:var(--ink);overscroll-behavior-y:none}body{min-height:100vh}
@media print{html{background:#fff}}`;

/** What every site page adds to the report's own style. */
export const SITE_STYLE = `${BACK_LINK_STYLE}
${CANVAS_STYLE}`;

/** The front page reuses the report sheet and adds only its two-column layout and the index list. */
export const INDEX_STYLE = `${STYLE}
${SITE_STYLE}
.plate{margin-top:10px}
.frontpage{display:grid;grid-template-columns:minmax(0,2.1fr) minmax(0,1fr);padding:18px 0 20px}
.frontpage .lead{padding-right:26px;border-right:1px solid var(--ink)}
.frontpage .lead h2{font-size:clamp(34px,6vw,78px);line-height:.98;letter-spacing:-.02em;margin:12px 0 14px}
.frontpage .deck{font-size:19px}
.rail{padding-left:26px;display:flex;flex-direction:column}
.rail .box dl{grid-template-columns:repeat(3,1fr)}
.rail .box div:nth-child(4){border-left:0}
.rail .box div:nth-child(n+4){border-top:1px dotted var(--faint)}
.rail .story p{margin:0;font-size:14.5px;overflow-wrap:anywhere}
.rail .story a,.edition a{color:var(--ink);text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px}
.editions{list-style:none;margin:0;padding:18px 0 22px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.edition{border:1px solid var(--ink);border-left-width:5px;padding:14px 16px 12px;position:relative}
.edition.ok{border-left-color:var(--ok)}.edition.bad{border-left-color:var(--bad)}
.edition h3{font-size:19px;line-height:1.1;margin:0 0 6px}
.edition a::after{content:"";position:absolute;inset:0}
.edition p{margin:0 0 6px}
.edition .outcome{font-style:italic;font-family:var(--ital);color:var(--soft)}
.edition .nums{font-size:13px;color:var(--faint)}.edition .reach{font-size:14px}
.edition .gate{font:700 11px/1.4 var(--head);letter-spacing:.08em;text-transform:uppercase;margin:0}
.edition .gate.ok{color:var(--ok)}.edition .gate.bad{color:var(--bad)}.edition .gate.none{color:var(--faint)}
@media(max-width:940px){.frontpage{grid-template-columns:minmax(0,1fr)}.frontpage .lead{padding:0 0 16px;border:0;margin-bottom:16px;border-bottom:1px solid var(--ink)}.rail{padding-left:0}.editions{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:640px){.frontpage .lead h2{font-size:clamp(30px,9.4vw,44px)}.frontpage .deck{font-size:18px}.rail .story p{font-size:16px}.editions{grid-template-columns:minmax(0,1fr)}.edition{padding:14px}.edition h3{font-size:22px}.edition .outcome{font-size:16px}.edition .nums{font-size:14px}.edition .gate{font-size:12px}}
`;
