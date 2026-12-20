/** Tablet and phone rules for the newspaper sheet. The desktop sheet is the base style; these only fold it. */
export const NARROW = `
@media(max-width:940px){
.sheet{padding:10px 16px 0}
.band,footer{margin:0 -16px}
.front{grid-template-columns:repeat(2,minmax(0,1fr));column-gap:26px;padding-top:12px}
.side,.side.last{display:contents}
.mid{order:0;grid-column:1/-1;border:0;padding:0 0 14px;margin-bottom:14px;border-bottom:1px solid var(--ink)}
#gate{order:1}
#caught{order:2}
#obituaries{order:3}
#trust{order:4}
.story:last-child{border-bottom:1px solid var(--ink)}
.box dl{grid-template-columns:repeat(6,1fr)}
.ears{grid-template-columns:1fr}
.ears p,.ears .right{text-align:center}
.dateline{grid-template-columns:1fr;text-align:center}
.dateline .right{text-align:center}
}
@media(max-width:640px){
body{font-size:16px;line-height:1.55}
.sheet{padding:8px 14px 0;border-width:0}
.band,footer{margin:0 -14px}
.front{grid-template-columns:minmax(0,1fr)}
.plate{font-size:clamp(24px,10.6vw,60px)}
.sections{flex-wrap:nowrap;overflow-x:auto;font-size:11px}
.sections a{flex:none;padding:12px 14px}
.lead h2{font-size:clamp(26px,8vw,38px)}
.deck{font-size:18px}
.story h2{font-size:clamp(21px,6vw,27px)}
.story .byline,.byline{font-size:13px}
.story li{font-size:16px;line-height:1.5}
.empty{font-size:16px}
.body{columns:1;text-align:left;hyphens:manual}
.box dl{grid-template-columns:repeat(3,1fr)}
.box div:nth-child(4){border-left:0}
.box div:nth-child(n+4){border-top:1px dotted var(--faint)}
.box dt{font-size:13px}
.box p{font-size:14px}
.card h4{font-size:clamp(21px,6.4vw,26px);margin-right:0}
.stamp{position:static;display:inline-block;margin:0 0 10px 2px}
table{display:block;overflow-x:auto;font-size:15px}
.facts{font-size:16px}
figcaption{font-size:13.5px}
}
`;
